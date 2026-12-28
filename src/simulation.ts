import { z } from 'zod'
import type { Browser, Locator, Page } from 'playwright'
import type { Store } from './store.ts'
import type { Source, Target } from './types.ts'
import { revision, slug, targetSchema, stateKey } from './validate.ts'
import { inspectProfile, type Profile, type Problem } from './simulation-profile.ts'

const selector = z
  .string()
  .trim()
  .min(1)
  .max(300)
  .regex(/^(?!.*>>).+$/)
  .describe('Unique CSS selector inside #forma-root')
const name = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/)
const literal = z.string().max(500)
const number = z.number().min(-1e12).max(1e12)
const operands = z
  .array(z.union([number, name]))
  .min(2)
  .max(12)
const stepSchema = z.union([
  z.strictObject({ click: selector }),
  z.strictObject({ fill: selector, value: literal }),
  z.strictObject({ select: selector, value: literal }),
  z.strictObject({ select: selector, index: z.number().int().min(0).max(9999) }),
  z.strictObject({
    press: z.enum([
      'Enter',
      'Space',
      'Tab',
      'Shift+Tab',
      'Escape',
      'ArrowUp',
      'ArrowDown',
      'ArrowRight',
      'ArrowLeft',
    ]),
  }),
  z.strictObject({ state: stateKey }),
  z.strictObject({ interrupt: z.enum(['compact', 'restore']) }),
  z.strictObject({ capture: selector, as: name, read: z.enum(['text', 'number', 'value']) }),
  z.strictObject({ assert: selector, text: literal }),
  z.strictObject({ assert: selector, contains: literal.trim().min(1) }),
  z.strictObject({ assert: selector, excludes: literal.trim().min(1) }),
  z.strictObject({ assert: selector, value: literal }),
  z.strictObject({ assert: selector, checked: z.boolean() }),
  z.strictObject({ assert: selector, aria: z.enum(['pressed', 'checked', 'selected']), active: z.boolean() }),
  z.strictObject({ assert: selector, enabled: z.boolean() }),
  z.strictObject({ assert: selector, focused: z.boolean() }),
  z.strictObject({ assert: selector, number }),
  z.strictObject({ assert: selector, valueRef: name }),
  z.strictObject({ assert: selector, containsRef: name }),
  z.strictObject({ assert: selector, textRef: name }),
  z.strictObject({ assert: selector, numberRef: name }),
  z.strictObject({ assert: selector, sum: operands }),
  z.strictObject({ assert: selector, product: operands }),
])

const taskInput = targetSchema.extend({
  profiles: z
    .array(z.enum(['web', 'ios', 'android', 'rtl']))
    .min(1)
    .max(4)
    .default(['web']),
  steps: z.array(stepSchema).min(1).max(64),
})
export const taskSchema = taskInput.superRefine((task, ctx) => {
  const issue = validateTask(task)
  if (issue) ctx.addIssue({ code: 'custom', message: issue })
})
type Task = z.output<typeof taskInput>
type Step = Task['steps'][number]
type Captures = Map<string, string | number>

export const simulationOps = {
  simulate: [
    'Run an offline browser task across profiles. Use CSS actions, capture values, then assert persistence, prices, sums or products through recovery. Requires an explicit assertion. No native or live-service verification.',
    { id: slug, revision: revision.optional(), spec: taskSchema },
  ],
} as const

function validateTask({ steps, profiles }: Task) {
  if (new Set(profiles).size !== profiles.length) return 'Use each profile once.'
  if (!steps.some((s) => 'assert' in s)) return 'Add an acceptance assertion beyond navigation.'
  const types = new Map<string, 'number' | 'string'>()
  for (const [i, s] of steps.entries()) {
    if ('capture' in s) {
      if (types.has(s.as)) return 'Duplicate capture at step ' + (i + 1)
      types.set(s.as, s.read === 'number' ? 'number' : 'string')
    }
    if (!('assert' in s)) continue
    for (const [key, value] of Object.entries(s)) {
      if (!key.endsWith('Ref') && key !== 'sum' && key !== 'product') continue
      const type = ['numberRef', 'sum', 'product'].includes(key) ? 'number' : 'string'
      for (const ref of [value].flat()) {
        if (typeof ref === 'string' && types.get(ref) !== type)
          return 'Step ' + (i + 1) + ' needs an earlier ' + type + ' capture.'
      }
    }
  }
}

// Reject ambiguous totals, including ranges and two prices in one label.
function amount(text: string) {
  const formatted = text
    .replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15))
    .replace(/[٬]/g, ',')
    .replace(/[٫]/g, '.')
    .replace(/−/g, '-')
    .replace(/[\u061c\u200e\u200f]/g, '')
  const token = formatted.match(/^[^\d+\-.,]*([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)[^\d+\-.,]*$/)?.[1]
  const n = token && Number(token.replaceAll(',', ''))
  if (typeof n !== 'number' || Math.abs(n) > 1e12)
    throw new Failure(
      'ambiguous-number',
      'Select just one signed amount. Use decimal points and optional thousands separators.',
    )
  return n
}

class Failure extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

async function read(item: Locator, mode: 'value' | 'text' | 'number') {
  const raw = await item.evaluate((el, mode) => {
    if (
      !(el instanceof HTMLElement) ||
      !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    )
      return null
    if (el.matches('input[type=password i],input[type=file i]')) return null
    if (mode === 'value') {
      if (!(
        el instanceof HTMLInputElement ||
        el instanceof HTMLSelectElement ||
        el instanceof HTMLTextAreaElement
      ))
        return null
      return el.value.slice(0, 8193)
    }
    return el.innerText.slice(0, 8193)
  }, mode)
  if (raw === null || raw.length > 8192)
    throw new Failure('unreadable', 'Choose a visible, non-sensitive field or a shorter text target.')
  if (mode === 'number') return amount(raw)
  return mode === 'text' ? raw.trim().replace(/\s+/g, ' ') : raw
}

type Check = Extract<Step, { assert: string }>
async function matches(item: Locator, check: Check, refs: Captures) {
  if ('aria' in check) return (await item.getAttribute('aria-' + check.aria)) === String(check.active)
  if ('checked' in check) return (await item.isChecked()) === check.checked
  if ('enabled' in check) return (await item.isEnabled()) === check.enabled
  if ('focused' in check)
    return (await item.evaluate((el) => el === document.activeElement)) === check.focused
  if ('value' in check || 'valueRef' in check)
    return (await read(item, 'value')) === ('value' in check ? check.value : refs.get(check.valueRef))
  if ('excludes' in check) return !String(await read(item, 'text')).includes(check.excludes)
  if ('contains' in check || 'containsRef' in check) {
    const expected = 'contains' in check ? check.contains : String(refs.get(check.containsRef))
    return expected.trim().length > 0 && String(await read(item, 'text')).includes(expected)
  }
  if ('text' in check || 'textRef' in check)
    return (await read(item, 'text')) === ('text' in check ? check.text : refs.get(check.textRef))
  const value = (arg: string | number) => (typeof arg === 'number' ? arg : Number(refs.get(arg)))
  const expected =
    'sum' in check
      ? check.sum.map(value).reduce((a, b) => a + b)
      : 'product' in check
        ? check.product.map(value).reduce((a, b) => a * b)
        : 'numberRef' in check
          ? value(check.numberRef)
          : check.number
  return Math.abs(Number(await read(item, 'number')) - expected) < 0.000001
}

async function perform(page: Page, step: Step, refs: Captures, target: Required<Target>) {
  if ('press' in step) return page.keyboard.press(step.press)
  if ('interrupt' in step)
    return page.setViewportSize({
      width: target.width,
      height: step.interrupt === 'compact' ? Math.round(target.height * 0.55) : target.height,
    })
  if ('state' in step) {
    await page.waitForFunction((key) => document.documentElement.dataset.formaReady === key, step.state)
    return
  }
  const css =
    'click' in step
      ? step.click
      : 'fill' in step
        ? step.fill
        : 'select' in step
          ? step.select
          : 'capture' in step
            ? step.capture
            : step.assert
  const item = page.locator('#forma-root').locator('css=' + css)
  await item.waitFor({ state: 'visible' })
  if (!(await item.evaluate((el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }))))
    throw new Failure('hidden', 'The selected target is hidden.')
  if ('click' in step) return item.click()
  if ('select' in step || 'fill' in step) {
    if (await item.evaluate((el) => el.matches('input[type=password i],input[type=file i]')))
      throw new Failure('sensitive-field', 'Use a synthetic, non-sensitive field.')
    if ('index' in step) {
      await item.selectOption({ index: step.index })
      await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())))
      if ((await item.evaluate((el) => (el as HTMLSelectElement).selectedIndex)) !== step.index)
        throw new Failure('selection', 'The chosen option was not retained.')
      return
    }
    if ('fill' in step) await item.fill(step.value)
    else await item.selectOption({ value: step.value })
    // A controlled field can silently replace the typed value on re-render.
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())))
    if ((await read(item, 'value')) !== step.value)
      throw new Failure(
        'rejected-input',
        'The field did not retain the input. Check its handler and formatting.',
      )
    return
  }
  if ('capture' in step) {
    refs.set(step.as, await read(item, step.read))
    return
  }
  // Leave a bounded window for asynchronous transitions in local prototypes.
  const deadline = Date.now() + 1200
  while (!(await matches(item, step, refs))) {
    if (Date.now() >= deadline)
      throw new Failure(
        'assertion',
        'Acceptance check failed. Inspect the selected content after the preceding action.',
      )
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    )
  }
}

function operation(s: Step) {
  if ('assert' in s) return 'assert.' + Object.keys(s).find((k) => k !== 'assert')
  if ('capture' in s) return 'capture.' + s.read
  if ('fill' in s) return 'fill'
  if ('select' in s) return 'select'
  return Object.keys(s)[0]
}

async function run(
  browser: Browser,
  markup: string,
  target: Required<Target>,
  profile: Profile,
  task: Task,
  keys: Set<string>,
) {
  const { createPage, runtimeErrors, testFocus } = await import('./qa-browser.ts')
  const worker = await createPage(browser)
  const refs: Captures = new Map()
  const findings: (Problem & { step: number; key?: string })[] = []
  const trace: { step: number; action: string; key: string }[] = []
  let current = 0,
    assertions = 0,
    key = target.key
  const report = (p: Problem) => {
    if (!findings.some((f) => f.key === key && f.code === p.code && f.message === p.message)) {
      findings.push({ ...p, step: current, key })
    }
  }
  async function replay() {
    const page = await worker.load(markup, target.width, target.height, target.theme)
    const inspect = async (full: boolean) => {
      const active = await page.evaluate(async () => {
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        )
        return document.documentElement.dataset.formaReady
      })
      if (!active || !keys.has(active) || (await runtimeErrors(page, worker.errors)).length)
        throw new Failure(
          'runtime',
          'Preview failed or entered a navigation loop. Inspect its runtime in QA.',
        )
      const changed = key !== active
      key = active
      if (full || changed)
        for (const issue of await inspectProfile(page, profile, target.locale)) report(issue)
    }
    await inspect(true)
    for (const [i, step] of task.steps.entries()) {
      current = i + 1
      await perform(page, step, refs, target)
      await inspect('interrupt' in step || current === task.steps.length)
      if ('assert' in step) assertions++
      trace.push({ step: current, action: operation(step), key })
    }
    if (profile === 'web') {
      if ((await testFocus(page)).length)
        report({
          code: 'keyboard-trap',
          severity: 'error',
          message: 'Repeated Tab input did not advance. Verify focus and the exit path.',
        })
      await inspect(false)
    }
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      replay(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Failure('timeout', 'Task exceeded the 25 second profile limit.')),
          25000,
        )
      }),
    ])
  } catch (error) {
    // Do not forward Playwright call logs, preview exceptions or attempted values.
    const issue =
      error instanceof Failure
        ? error
        : new Failure(
            'interaction',
            current
              ? 'Check selector uniqueness, visibility, actionability and the active state.'
              : 'The preview could not load. Run QA on the starting state.',
          )
    report({ code: issue.code, message: issue.message, severity: 'error' })
  } finally {
    clearTimeout(timer)
    await worker.close()
  }
  const failed =
    trace.length < task.steps.length ? operation(task.steps[current - 1] ?? task.steps[0]) : undefined
  return {
    profile,
    target,
    taskCompleted: trace.length === task.steps.length,
    passed: !findings.some((f) => f.severity === 'error'),
    completed: trace.length,
    assertions,
    ...(failed ? { failedAction: current ? failed : 'load' } : {}),
    trace,
    findings,
  }
}

export async function simulationOperation(store: Store, op: string, args: unknown) {
  if (op !== 'simulate') throw Error('Unknown simulation operation.')
  const { id, revision, spec } = z.strictObject(simulationOps.simulate[1]).parse(args)
  const saved = store.summary(id, revision).revision
  const source = store.source(id, saved)
  const [results] = await simulateTasks(source, [spec])
  return {
    id,
    revision: saved,
    passed: results.every((result) => result.passed),
    results,
    scope:
      'Offline Chromium preview with synthetic interactions. Native gestures, keyboards, accessibility services, payments and backend state remain unverified.',
  }
}

export class InvalidTask extends Error {}

// Compile the saved draft once. Each profile still gets fresh browser state.
export async function simulateTasks(source: Source, tasks: Task[]) {
  const { compile, documentFor, resolveTarget } = await import('./render.ts')
  const { launch } = await import('./qa-browser.ts')
  const plans = tasks.map((spec, index) => {
    const { profiles, steps, ...view } = spec
    const { direction } = (() => {
      try {
        return resolveTarget(source, view)
      } catch {
        throw new InvalidTask('Task ' + (index + 1) + ' has an invalid starting state.')
      }
    })()
    const keys = new Set(
      source.project.screens
        .filter((s) => s.direction === direction.id)
        .flatMap((s) => s.states.map((st) => s.id + '/' + st.id)),
    )
    for (const s of steps)
      if ('state' in s && !keys.has(s.state))
        throw new InvalidTask('Task ' + (index + 1) + '. State outside the starting direction.')
    return { profiles, view, spec, keys }
  })
  const bundle = await compile(source)
  const browser = await launch()
  const batches = []
  try {
    for (const { profiles, view, spec, keys } of plans) {
      const results = []
      for (const profile of profiles) {
        const size =
          profile === 'ios'
            ? { width: 390, height: 844 }
            : profile === 'android'
              ? { width: 360, height: 800 }
              : {}
        const { target } = resolveTarget(source, {
          ...size,
          ...view,
          ...(profile === 'rtl' ? { locale: 'ar' } : {}),
        })
        results.push(await run(browser, documentFor(source, target, bundle), target, profile, spec, keys))
      }
      batches.push(results)
    }
    return batches
  } finally {
    await browser.close()
  }
}
