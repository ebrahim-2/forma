import type { Page } from 'playwright'
import type { Target } from './types.ts'
import { inspectJourney, type Frame, type Probe } from './journey-lab-observe.ts'
import { taskSchema } from './simulation.ts'
import type { z } from 'zod'

type Task = z.output<typeof taskSchema>
type Step = Task['steps'][number]
export type Attempt = {
  mode: 'draft' | 'other-route' | 'search' | 'selection' | 'select' | 'navigation'
  edits: Probe[]
}
type Difference = {
  selector: string
  change: 'missing' | 'reset' | 'different' | 'readout'
  before?: string
  after?: string
}

export type Branch = {
  mode: Attempt['mode']
  outcome: 'changed' | 'preserved' | 'inconclusive'
  path: string[]
  interruption: 'return' | 'resize' | 'none'
  evidence: Difference[]
  observed: number
  note: string
  replay?: Task
}

const editable = (x: Probe) => x.kind === 'input' && !!x.sample
const chosen = (x: Probe) => x.kind === 'choice' && x.snapshot === 'false'
const action = (x: Probe) => x.kind === 'link' || x.kind === 'button'
const matches = (x: Probe, css: string | undefined) =>
  css && x.css.replace(/["']/g, '') === css.replace(/["']/g, '')

export function plans(frame: Frame, preferred: string | undefined) {
  const controls = frame.controls
  const tasks: Attempt[] = []
  const search = controls.find((x) => x.kind === 'search' && x.sample)
  const select = controls.find((x) => x.kind === 'select' && x.index !== undefined)
  const toggle = controls.find((x) => x.kind === 'toggle')
  const choice = controls.find((x) => chosen(x) && matches(x, preferred)) ?? controls.find(chosen) ?? toggle
  const fields = controls.filter(editable).slice(0, 3)
  if (search) tasks.push({ mode: 'search', edits: [search] })
  if (fields.length) {
    const edits = toggle ? [...fields, toggle] : fields
    tasks.push({ mode: 'draft', edits })
    if (controls.some((x) => action(x) && x.isPrimary)) tasks.push({ mode: 'other-route', edits })
  }
  if (choice) tasks.push({ mode: 'selection', edits: [choice] })
  if (select) tasks.push({ mode: 'select', edits: [select] })
  if (!tasks.length && controls.some((x) => action(x) && x.isOpen && !x.isBack))
    tasks.push({ mode: 'navigation', edits: [] })
  return tasks.slice(0, 2)
}

function status(probe: Probe): Step {
  if (probe.aria) return { assert: probe.css, aria: probe.aria, active: probe.snapshot === 'true' }
  if (probe.kind === 'choice' || probe.kind === 'toggle')
    return { assert: probe.css, checked: probe.snapshot === 'true' }
  return { assert: probe.css, value: probe.sample! }
}

function openTarget(frame: Frame, mode: Attempt['mode'], preferred?: string) {
  const rows = frame.controls.filter((x) => action(x) && !x.isBack)
  const draft = mode === 'draft' || mode === 'other-route'
  return (
    rows.find((x) => matches(x, preferred)) ??
    (draft ? rows.find((x) => x.isPrimary) : rows.find((x) => x.isOpen)) ??
    rows.find((x) => !x.isPrimary && !x.isRecovery) ??
    rows[0]
  )
}

export async function explore(
  page: Page,
  target: Required<Target>,
  initial: Frame,
  attempt: Attempt,
  keys: Set<string>,
  errors: string[],
  preferred?: string,
): Promise<Branch> {
  const { mode, edits } = attempt
  const steps: Step[] = []
  const path = [initial.key]
  const evidence: Difference[] = []
  const current = () => inspectJourney(page, keys, errors)
  let frame = initial
  const result: Branch = {
    mode,
    path,
    outcome: 'inconclusive',
    evidence,
    observed: 0,
    interruption: 'none',
    note: '',
  }
  const stop = (note: string): Branch => ({ ...result, note })
  async function advance(control: Probe) {
    const item = page.locator('#forma-root').locator('css=' + control.css)
    if (control.sample) {
      await item.fill(control.sample, { timeout: 720 })
      steps.push({ fill: control.css, value: control.sample })
    } else if (control.index !== undefined) {
      await item.selectOption({ index: control.index }, { timeout: 720 })
      steps.push({ select: control.css, index: control.index })
    } else {
      await item.click({ timeout: 720 })
      steps.push({ click: control.css })
    }
    frame = await current()
    if (frame.key !== path.at(-1)) {
      path.push(frame.key)
      steps.push({ state: frame.key })
    }
  }
  try {
    for (const control of edits) {
      const actual = frame.controls.find((x) => x.css === control.css && x.kind === control.kind)
      if (!actual) return stop('A conditional field changed before setup completed.')
      await advance(control)
      if (frame.key !== initial.key) return stop('The edit led directly to another state.')
    }
    const baseline = frame
    const watched: Probe[] = []
    const assertions: Step[] = []
    for (const edit of edits) {
      const active = baseline.controls.find((x) => x.css === edit.css && x.kind === edit.kind)
      if (!active || active.snapshot === edit.snapshot || (edit.sample && active.snapshot !== edit.sample))
        return stop('The edit was rejected or reformatted. Check the input constraints.')
      watched.push(active)
      if (edit.index !== undefined) {
        steps.push({ capture: edit.css, read: 'value', as: 'selection' })
        assertions.push({ assert: edit.css, valueRef: 'selection' })
      } else {
        const check = status({ ...active, sample: edit.sample })
        steps.push(check)
        assertions.push(check)
      }
    }
    const readouts = baseline.readouts
    for (const [i, row] of readouts.entries()) {
      steps.push({ capture: row.css, read: 'text', as: 'output' + i })
      assertions.push({ assert: row.css, textRef: 'output' + i })
    }
    result.observed = assertions.length
    const changedField = () =>
      watched.some(
        (before) =>
          !frame.controls.some(
            (x) => x.css === before.css && x.kind === before.kind && x.snapshot === before.snapshot,
          ),
      )
    const first = openTarget(frame, mode, preferred)
    if (!first && !edits.length) return stop('No supported interaction.')
    if (edits.length) {
      for (const interrupt of ['compact', 'restore'] as const) {
        await page.setViewportSize({
          width: target.width,
          height: interrupt === 'compact' ? Math.round(target.height * 0.55) : target.height,
        })
        steps.push({ interrupt })
        frame = await current()
        if (frame.key !== initial.key) return stop('Resizing changed the route. Inspect the responsive flow.')
      }
      result.interruption = 'resize'
    }
    if (first && !changedField()) {
      await advance(first)
      if (
        frame.key === initial.key &&
        !frame.controls.some(
          (c) => (c.isBack || c.isRecovery) && !baseline.controls.some((x) => x.css === c.css),
        )
      ) {
        return stop('The candidate stayed on the same screen. No detour was verified.')
      }
      const options = frame.controls.filter(action)
      const back = options.find((x) => x.isBack)
      const retry = options.find((x) => x.isRecovery)
      if (mode === 'other-route' && (!retry || !back))
        return stop('No distinct back and recovery choices appeared.')
      const next = mode === 'other-route' ? back : (retry ?? back ?? options.find((x) => !x.isPrimary))
      if (!next) return stop('No safe return action was found.')
      await advance(next)
      if (frame.key !== initial.key && mode === 'other-route') {
        // A different item can exercise a less obvious path back to the draft.
        const reopen =
          frame.controls.find((x) => action(x) && x.isEntry && !x.isBack) ??
          frame.controls.find((x) => action(x) && x.isOpen && !x.isBack)
        if (reopen) await advance(reopen)
      }
      if (frame.key !== initial.key) return stop('The candidate path did not return to the starting state.')
      result.interruption = 'return'
    }
    if (!result.observed)
      return stop('The route returned but there was no changed control or readable measure to compare.')
    for (const before of watched) {
      const after = frame.controls.find((x) => x.css === before.css && x.kind === before.kind)
      if (!after) evidence.push({ selector: before.css, change: 'missing' })
      else if (after.snapshot !== before.snapshot) {
        const reset = edits.some((x) => x.css === before.css && x.snapshot === after.snapshot)
        const flag = before.kind === 'choice' || before.kind === 'toggle'
        evidence.push({
          selector: before.css,
          change: reset ? 'reset' : 'different',
          ...(flag ? { before: before.snapshot, after: after.snapshot } : {}),
        })
      }
    }
    for (const before of readouts) {
      const after = frame.readouts.find((x) => x.css === before.css)
      if (!after) evidence.push({ selector: before.css, change: 'missing' })
      else if (before.value !== after.value)
        evidence.push({ selector: before.css, change: 'readout', before: before.value, after: after.value })
    }
    steps.push(...assertions)
    const spec = taskSchema.safeParse({
      key: target.key,
      locale: target.locale,
      theme: target.theme,
      fontScale: target.fontScale,
      steps,
    })
    if (spec.success) {
      if (target.width >= 200 && target.width <= 2400) spec.data.width = target.width
      if (target.height >= 200 && target.height <= 2600) spec.data.height = target.height
      result.replay = spec.data
    }
    result.outcome = evidence.length ? 'changed' : 'preserved'
    result.note = evidence.length
      ? 'The original scope or value changed. Confirm the intended behavior before adding this replay.'
      : result.interruption === 'resize'
        ? 'Verified only the compact and restored viewport.'
        : 'The observed controls and readouts survived this return.'
    return result
  } catch {
    // Playwright logs can contain project data. Return only bounded observations.
    return stop('A control became unavailable or the preview failed during this attempt.')
  }
}
