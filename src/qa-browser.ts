import { existsSync } from 'node:fs'
import { chromium, type Browser, type Page } from 'playwright'
import axe from 'axe-core'
import type { State } from './types.ts'
import type { Finding } from './qa.ts'

export function launch() {
  const executablePath = process.env.FORMA_CHROMIUM
  const options = executablePath
    ? { executablePath }
    : existsSync(chromium.executablePath())
      ? {}
      : { channel: 'chrome' }
  return chromium.launch({
    ...options,
    chromiumSandbox: true,
    timeout: 25000,
    args: [
      '--host-resolver-rules=MAP * ~NOTFOUND',
      '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
    ],
  })
}

export async function createPage(browser: Browser) {
  const context = await browser.newContext({
    locale: 'en-US',
    timezoneId: 'UTC',
    reducedMotion: 'reduce',
    colorScheme: 'light',
    deviceScaleFactor: 1,
    acceptDownloads: false,
    serviceWorkers: 'block',
    permissions: [],
    offline: true,
  })
  // Only the initial HTML is supplied by the runner. Assets are in the bundle.
  let nextDocument: string | undefined
  let html = ''
  const errors: string[] = []
  await context.route('**/*', (route) => {
    const req = route.request()
    if (req.url() === nextDocument && req.isNavigationRequest() && !req.frame().parentFrame()) {
      nextDocument = undefined
      return route.fulfill({
        status: 200,
        body: html,
        contentType: 'text/html; charset=utf-8',
        headers: { 'Content-Security-Policy': 'sandbox allow-scripts' },
      })
    }
    return route.abort('blockedbyclient')
  })
  await context.addInitScript({
    content: `
    Object.defineProperty(window,'__name',{value:func=>func,configurable:true})
    {
      const now=Date.UTC(2027,0,12,12)
      const Original=Date
      window.Date=new Proxy(Original,{
        apply:()=>new Original(now).toString(),
        construct(t,args,cls){return Reflect.construct(t,args.length?args:[now],cls)},
        get(t,p){return p==='now'?()=>now:Reflect.get(t,p)}
      })
      let seed=31051996
      Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
    }
    ${axe.source}
  `,
  })
  const page = await context.newPage()
  page.on('pageerror', (e) => {
    if (errors.length < 5) errors.push(e.message.slice(0, 300))
  })
  page.setDefaultTimeout(2000)
  return {
    close: () => context.close(),
    async load(markup: string, width: number, height: number, theme: string) {
      errors.length = 0
      const size = page.viewportSize()
      if (size?.width !== width || size.height !== height) await page.setViewportSize({ width, height })
      await page.emulateMedia({ colorScheme: theme === 'dark' ? 'dark' : 'light', reducedMotion: 'reduce' })
      html = markup
      nextDocument = 'https://forma.invalid/preview'
      await page.goto(nextDocument, { waitUntil: 'domcontentloaded', timeout: 5000 })
      if (errors.length) throw Error(errors.join(', '))
      const error = await page.evaluate(async () => {
        const doc = document.documentElement
        await Promise.all([
          document.fonts.ready,
          ...Array.from(document.images, (im) =>
            im.loading === 'lazy' ? null : im.decode().catch(() => null),
          ),
        ])
        await new Promise<void>((res) => requestAnimationFrame(() => requestAnimationFrame(() => res())))
        if (doc.dataset.formaError) return doc.dataset.formaError
        if (!doc.dataset.formaReady) return 'Preview did not confirm it had rendered'
        const root = document.getElementById('forma-root')
        if (!root?.childElementCount && !root?.textContent?.trim())
          return 'The component rendered an empty page'
        return null
      })
      if (error || errors.length) throw Error(error || errors.join(', '))
      return page
    },
    errors,
  }
}

export async function inspectLayout(page: Page): Promise<Finding[]> {
  return page.evaluate(async () => {
    const findings: { code: string; message: string; selector?: string }[] = []
    const root = document.documentElement
    if (root.scrollWidth > innerWidth + 1)
      findings.push({
        code: 'overflow',
        message: 'Page is ' + (root.scrollWidth - innerWidth) + 'px wider than the viewport.',
      })
    for (const el of document.querySelectorAll<HTMLElement>('#forma-root *')) {
      if (!(el instanceof HTMLElement) || !el.clientWidth || !el.clientHeight) continue
      const text = Array.from(el.childNodes)
        .filter((node) => node.nodeType === 3)
        .map((node) => node.textContent)
        .join(' ')
        .trim()
      if (!text) continue
      const style = getComputedStyle(el)
      const clips = (overflow: string) => ['hidden', 'clip'].includes(overflow)
      const x =
        clips(style.overflowX) && el.scrollWidth > el.clientWidth + 1 && style.textOverflow !== 'ellipsis'
      const y =
        clips(style.overflowY) && el.scrollHeight > el.clientHeight + 1 && style.webkitLineClamp === 'none'
      if (x || y)
        findings.push({
          code: 'clipped-text',
          selector: el.dataset.id ? '[data-id="' + el.dataset.id + '"]' : el.tagName.toLowerCase(),
          message:
            'Clipped ' +
            (x ? 'width' : 'height') +
            ' of “' +
            text.slice(0, 75) +
            '” in ' +
            root.lang +
            ' at ' +
            innerWidth +
            'px.',
        })
    }
    // Element bounds miss text spilling from fixed grid tracks and table cells.
    // Measure the individual rendered lines, cropped to their visible scrollports.
    type Line = {
      el: HTMLElement
      text: string
      x: number
      y: number
      right: number
      bottom: number
      height: number
      layer: Element | null
    }
    const lines: Line[] = []
    const scope = document.querySelector('dialog:modal') ?? document.getElementById('forma-root')!
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT)
    const range = document.createRange()
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement
      const value = node.textContent ?? ''
      const start = value.search(/\S/)
      if (
        start < 0 ||
        !(el instanceof HTMLElement) ||
        !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
      )
        continue
      if (el.closest('style,script,option,[aria-hidden="true"]')) continue
      let x = 0,
        y = 0,
        right = innerWidth,
        bottom = innerHeight,
        layer: Element | null = null
      for (let parent: HTMLElement | null = el; parent; parent = parent.parentElement) {
        const css = getComputedStyle(parent)
        if (
          css.clipPath !== 'none' ||
          css.clip !== 'auto' ||
          (parent === el && css.color === 'rgba(0, 0, 0, 0)')
        ) {
          right = 0
          break
        }
        if (!layer && ['fixed', 'sticky'].includes(css.position)) layer = parent
        if (css.overflowX === 'visible' && css.overflowY === 'visible') continue
        const r = parent.getBoundingClientRect()
        if (css.overflowX !== 'visible') {
          x = Math.max(x, r.left)
          right = Math.min(right, r.right)
        }
        if (css.overflowY !== 'visible') {
          y = Math.max(y, r.top)
          bottom = Math.min(bottom, r.bottom)
        }
      }
      if (right <= x || bottom <= y) continue
      range.setStart(node, start)
      range.setEnd(node, value.trimEnd().length)
      for (const r of range.getClientRects()) {
        const line = {
          el,
          text: value.trim().slice(0, 50),
          layer,
          height: r.height,
          x: Math.max(x, r.left),
          y: Math.max(y, r.top),
          right: Math.min(right, r.right),
          bottom: Math.min(bottom, r.bottom),
        }
        if (line.right - line.x > 2 && line.bottom - line.y > 2) lines.push(line)
      }
    }
    lines.sort((a, b) => a.y - b.y)
    const seen = new Map<HTMLElement, Set<HTMLElement>>()
    for (let i = 0; i < lines.length; i++) {
      const a = lines[i]
      for (let j = i + 1; j < lines.length && lines[j].y < a.bottom; j++) {
        const b = lines[j]
        if (a.layer !== b.layer || a.el === b.el || seen.get(a.el)?.has(b.el) || seen.get(b.el)?.has(a.el))
          continue
        const dx = Math.min(a.right, b.right) - Math.max(a.x, b.x)
        const dy = Math.min(a.bottom, b.bottom) - b.y
        // Small overlaps of font metrics are common with tight leading or kerning.
        if (dx < 3 || dy < Math.max(3, Math.min(a.height, b.height) * 0.34)) continue
        const top = document.elementFromPoint(Math.max(a.x, b.x) + dx / 2, b.y + dy / 2)
        if (!top || ![a.el, b.el].some((el) => top.contains(el) || el.contains(top))) continue
        const selector = (el: HTMLElement) => {
          const parent = el.closest('[data-id]')
          const id = parent?.getAttribute('data-id')
          const prefix = id ? '[data-id="' + CSS.escape(id) + '"]' : ''
          if (parent === el && id) return prefix
          return (
            (prefix ? prefix + ' ' : '') +
            el.tagName.toLowerCase() +
            (el.classList[0] ? '.' + CSS.escape(el.classList[0]) : '')
          )
        }
        const pairs = seen.get(a.el) ?? new Set()
        pairs.add(b.el)
        seen.set(a.el, pairs)
        findings.push({
          code: 'text-overlap',
          selector: selector(a.el) + ', ' + selector(b.el),
          message:
            '“' +
            a.text +
            '” and “' +
            b.text +
            '” overlap by ' +
            Math.round(dx) +
            ' × ' +
            Math.round(dy) +
            ' px at ' +
            innerWidth +
            'px. Check column widths and row heights.',
        })
      }
    }
    const result = await (window as unknown as { axe: typeof axe }).axe.run(document, {
      runOnly: {
        type: 'rule',
        values: [
          'color-contrast',
          'button-name',
          'image-alt',
          'label',
          'link-name',
          'aria-required-attr',
          'aria-valid-attr-value',
          'aria-hidden-focus',
          'aria-input-field-name',
          'nested-interactive',
          'scrollable-region-focusable',
        ],
      },
      resultTypes: ['violations'],
      preload: false,
    })
    for (const v of result.violations)
      for (const node of v.nodes) {
        findings.push({
          code: v.id,
          selector: node.target.join(' '),
          message: (node.failureSummary || v.help).slice(0, 500),
        })
      }
    return findings
  })
}

export async function testFocus(page: Page): Promise<Finding[]> {
  const count = await page.evaluate(() => {
    const candidates = Array.from(
      document.querySelectorAll<HTMLElement>('a[href],button,input,select,textarea,[tabindex]'),
    ).filter((el) => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length)
    return candidates.length
  })
  if (!count) return []
  // Browser-generated Tab events exercise the app's own keyboard handlers.
  let same = 0,
    previous = ''
  for (let i = 0; i < Math.min(count + 2, 12); i++) {
    await page.keyboard.press('Tab')
    const focused = await page.evaluate(() => {
      const el = document.activeElement
      if (!el || el === document.body || el === document.documentElement) return ''
      // Chromium traverses native date/time segments while retaining the same DOM focus.
      if (
        el instanceof HTMLInputElement &&
        ['date', 'time', 'datetime-local', 'month', 'week', 'color'].includes(el.type)
      )
        return ''
      return (
        (el.getAttribute('data-id') || el.id || el.tagName) +
        ' @ ' +
        Array.from(document.querySelectorAll('*')).indexOf(el)
      )
    })
    same = focused && focused === previous ? same + 1 : 0
    previous = focused
    if (same >= 2)
      return [
        {
          code: 'keyboard-trap',
          message:
            'Repeated Tab presses could not leave ' + focused + '. Check the focus handler and exit path.',
        },
      ]
  }
  return []
}

export async function testSteps(page: Page, state: State): Promise<Finding[]> {
  for (const [i, step] of (state.steps ?? []).entries()) {
    try {
      if (!step.click && !step.fill && !step.press && !step.expect)
        throw Error('Missing action or expectation')
      if (step.fill) await page.locator(step.fill).fill(step.value ?? '')
      if (step.press) await page.keyboard.press(step.press)
      if (step.click) await page.locator(step.click).click()
      if (step.expect) {
        const item = page.locator(step.expect)
        await item.waitFor({ state: 'visible' })
        if (step.value !== undefined && !step.fill) {
          const actual = await item.evaluate((el: any) =>
            'value' in el ? String(el.value) : String(el.textContent).trim(),
          )
          if (actual !== step.value)
            return [
              {
                code: 'lost-value',
                selector: step.expect,
                message:
                  'Step ' +
                  (i + 1) +
                  ' expected “' +
                  step.value +
                  '” and found “' +
                  actual.slice(0, 100) +
                  '”.',
              },
            ]
        }
      }
    } catch (error) {
      return [
        {
          code: 'interaction',
          selector: step.expect || step.click || step.fill,
          message: 'Step ' + (i + 1) + ' failed. ' + String(error).slice(0, 450),
        },
      ]
    }
  }
  return []
}

export async function runtimeErrors(page: Page, errors: string[]): Promise<Finding[]> {
  const { error, history } = await page.evaluate(() => ({
    error: document.documentElement.dataset.formaError,
    history: document.documentElement.dataset.formaHistory,
  }))
  const result: Finding[] = []
  if (error || errors.length) result.push({ code: 'runtime', message: error || errors.join(', ') })
  const route: string[] = JSON.parse(history || '[]')
  if (
    route.length >= 6 &&
    route.slice(-6, -4).join(' ') == route.slice(-4, -2).join(' ') &&
    route.slice(-4, -2).join(' ') == route.slice(-2).join(' ')
  ) {
    result.push({
      code: 'navigation-loop',
      message: 'The last two destinations repeated three times. ' + route.slice(-6).join(' → '),
    })
  }
  return result
}
