import { createPage, inspectLayout, launch, runtimeErrors } from './qa-browser.ts'
import { compile, documentFor, resolveTarget } from './render.ts'
import type { Source, Target } from './types.ts'

// This is the only additional browser program the audit runs. It accepts no
// JS, selectors, expressions or file names from the audit policy.
function measure(components: string[]) {
  const root = document.querySelector<HTMLElement>('dialog:modal') ?? document.getElementById('forma-root')!
  const visible = (el: HTMLElement) =>
    el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
    !el.closest('script,style,option,[inert]')
  function selector(el: HTMLElement) {
    const parts: string[] = []
    for (let n: HTMLElement | null = el; n && n !== root; n = n.parentElement) {
      const id = n.dataset.id
      if (id && id.length <= 100) {
        const anchor = '[data-id="' + CSS.escape(id) + '"]'
        if (root.querySelectorAll(anchor).length === 1) {
          parts.unshift(anchor)
          break
        }
      }
      const parent: HTMLElement | null = n.parentElement
      parts.unshift(
        n.localName +
          (parent ? ':nth-child(' + (Array.prototype.indexOf.call(parent.children, n) + 1) + ')' : ''),
      )
    }
    return (
      (parts[0]?.startsWith('[') ? '' : root.matches('dialog') ? 'dialog:modal > ' : '#forma-root > ') +
      parts.join(' > ')
    )
  }
  const round = (v: number) => Math.round(v * 100) / 100
  const controls =
    'button,a[href],input,select,textarea,summary,[role="button"],[role="link"],[role="switch"],[role="checkbox"],[role="radio"],[role="tab"],[role="slider"],[role="menuitem"],[contenteditable="true"]'
  const heading = 'h1,h2,h3,h4,h5,h6,[role="heading"]'
  const regions = 'nav,header,aside,footer,form,table,[role="navigation"],[role="toolbar"],[role="tablist"]'
  function sample(el: HTMLElement) {
    if (!visible(el)) return
    const box = el.getBoundingClientRect()
    if (box.width < 2 || box.height < 2) return
    const inside = box.bottom > 0 && box.right > 0 && box.x < innerWidth && box.y < innerHeight
    const isControl = el.matches(controls)
    const text = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent?.trim())
    const role = isControl
      ? el.getAttribute('role') || (el.localName === 'a' ? 'link' : el.localName)
      : el.matches(heading)
        ? 'heading'
        : el.matches(regions)
          ? el.localName
          : el.matches('img,canvas,video,picture')
            ? 'media'
            : text
              ? 'text'
              : ''
    const css = getComputedStyle(el)
    const radius = parseFloat(css.borderTopLeftRadius)
    const filled = css.backgroundColor !== 'rgba(0, 0, 0, 0)' || css.backgroundImage !== 'none'
    const panel =
      !isControl &&
      box.width >= 100 &&
      box.height >= 64 &&
      radius >= 10 &&
      (filled || css.boxShadow !== 'none' || parseFloat(css.borderTopWidth) > 0)
    const gradient = css.backgroundImage.includes('gradient(')
    const glass = css.backdropFilter.includes('blur(')
    const component =
      el.dataset.component || (components.includes(el.dataset.id ?? '') ? el.dataset.id : undefined)
    if (!role && !component && !panel && !gradient && !glass) return
    const interactive = isControl && !el.matches(':disabled,[aria-disabled="true"]')
    const disabled = isControl && !interactive
    const selected = el.matches(
      ':checked,[aria-selected="true"],[aria-pressed="true"],[aria-checked="true"],[aria-current]:not([aria-current="false"])',
    )
    const hit =
      interactive &&
      inside &&
      el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
    // Wrapping a checkbox in a label can create a substantially larger hit area.
    let target = box
    if (hit && el instanceof HTMLInputElement && el.matches('[type=checkbox],[type=radio]')) {
      for (const label of el.labels ?? []) {
        if (!label.contains(el) || label.querySelectorAll(controls).length > 1 || !visible(label)) continue
        const r = label.getBoundingClientRect()
        if (r.width >= box.width && r.height >= box.height) target = r
      }
    }
    const inline =
      role === 'link' &&
      css.display === 'inline' &&
      Array.from(el.parentElement?.childNodes ?? []).some((n) => n.nodeType === 3 && n.textContent?.trim())
    const size = round(parseFloat(css.fontSize))
    return {
      selector: selector(el),
      role,
      inside,
      hit,
      inline,
      interactive,
      selected,
      disabled,
      component: component?.slice(0, 100),
      family: isControl ? el.classList.item(0)?.slice(0, 60) : undefined,
      variant:
        el.dataset.variant?.slice(0, 80) ||
        (!component && isControl ? Array.from(el.classList).slice(1, 4).sort().join('.').slice(0, 80) : '') ||
        'default',
      style: {
        color: css.color,
        backgroundColor: css.backgroundColor,
        borderRadius: css.borderRadius.slice(0, 100),
        fontSize: css.fontSize,
        fontWeight: css.fontWeight,
        paddingInlineStart: css.paddingInlineStart,
      },
      size,
      weight: parseFloat(css.fontWeight),
      filled,
      panel,
      glass,
      gradient,
      pill: isControl && box.width > box.height * 1.4 && radius >= box.height * 0.45,
      box: { x: round(box.x), y: round(box.y), width: round(box.width), height: round(box.height) },
      target: {
        x: round(target.x),
        y: round(target.y),
        width: round(target.width),
        height: round(target.height),
      },
      dir: css.direction,
      alignment: css.textAlign,
      region: el.matches(regions),
      inRegion: !!el.closest(regions),
      peer:
        !!el.closest('table,[role="grid"],[role="tablist"],[role="radiogroup"]') ||
        el.hasAttribute('aria-pressed'),
      placeholder:
        text &&
        /\b(?:lorem ipsum|your (?:company|brand) here|unlock your potential|supercharge your workflow|revolutionize your)\b/i.test(
          Array.from(el.childNodes)
            .filter((n) => n.nodeType === 3)
            .map((n) => n.textContent)
            .join(' ')
            .slice(0, 500),
        ),
    }
  }
  const all = root.querySelectorAll<HTMLElement>('*')
  const elements: NonNullable<ReturnType<typeof sample>>[] = []
  let i = 0
  for (; i < Math.min(all.length, 5000) && elements.length < 1800; i++) {
    const el = all[i]
    if (!(el instanceof HTMLElement)) continue
    const node = sample(el)
    if (node) elements.push(node)
  }
  const main = root.querySelector<HTMLElement>('main,[role="main"]') ?? root.firstElementChild ?? root
  return {
    elements,
    truncated: i < all.length,
    dir: getComputedStyle(main).direction,
    renderedKey: document.documentElement.dataset.formaReady,
  }
}

export type Measurement = ReturnType<typeof measure>
export type Sample = Measurement['elements'][number]
export type View = ReturnType<typeof resolveTarget>
export type Scene = View & Measurement
type Worker = Awaited<ReturnType<typeof createPage>>
type Capture = { scene: Scene; layout: Awaited<ReturnType<typeof inspectLayout>> } | { failure: string }

export async function captureAudit(source: Source, targets: Target[]) {
  const views = targets.map((t) => resolveTarget(source, t))
  const bundle = await compile(source)
  const browser = await launch()
  const cases: Capture[] = new Array(views.length)
  let index = 0
  async function capture(worker: Worker, view: View): Promise<Capture> {
    const { target } = view
    const page = await worker.load(
      documentFor(source, target, bundle),
      target.width,
      target.height,
      target.theme,
    )
    const observed = await page.evaluate(measure, view.screen.components ?? [])
    if (observed.renderedKey !== target.key) throw Error('The preview navigated away from ' + target.key)
    const layout = (await inspectLayout(page)).filter((f) =>
      ['overflow', 'clipped-text', 'text-overlap'].includes(f.code),
    )
    const errors = await runtimeErrors(page, worker.errors)
    if (errors.length) throw Error(errors[0].message)
    return { scene: { ...view, ...observed }, layout }
  }
  async function run() {
    let worker: Worker | undefined
    try {
      while (index < views.length) {
        const i = index++
        let timer: ReturnType<typeof setTimeout> | undefined
        try {
          worker ??= await createPage(browser)
          cases[i] = await Promise.race([
            capture(worker, views[i]),
            new Promise<never>((_, reject) => {
              timer = setTimeout(() => reject(Error('Audit timed out for this preview')), 18000)
            }),
          ])
        } catch (e) {
          if (worker) await worker.close().catch(() => {})
          worker = undefined
          cases[i] = { failure: String(e).slice(0, 500) }
        } finally {
          clearTimeout(timer)
        }
      }
    } finally {
      if (worker) await worker.close().catch(() => {})
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(3, views.length) }, run))
    return { cases, renderer: 'Chromium ' + browser.version() }
  } finally {
    await browser.close()
  }
}
