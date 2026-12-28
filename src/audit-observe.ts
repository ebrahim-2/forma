import { createPage, inspectLayout, launch, runtimeErrors } from './qa-browser.ts'
import { compile, documentFor, resolveTarget } from './render.ts'
import type { Source, Target } from './types.ts'

// This is the only additional browser program the audit runs. It accepts no
// JS, selectors, expressions or file names from the audit policy.
type Scan = 'audit' | 'consistency' | 'combined'
type WeightRange = [number, number]
type FontGap = {
  selector: string
  font: {
    family: string
    style: string
    requested: number
    ranges: WeightRange[]
    synthesis: string
    stroke: string
    tag: string
    instances: number
  }
}
function measure({ components, mode }: { components: string[]; mode: Scan }) {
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
  // FontFaceSet contains document faces. System and generic fallbacks cannot
  // be inventoried here. Never load a font just to inspect its descriptors.
  const faces = new Map<string, WeightRange[]>()
  const gaps = new Map<string, FontGap>()
  const typography = { checked: 0, unsupported: 0, limited: false }
  const familyName = (value: string) => {
    const first = value.trim().match(/^(?:"([^"]+)"|'([^']+)'|([^,]+))/)
    return (first?.[1] ?? first?.[2] ?? first?.[3] ?? '').trim()
  }
  const faceKey = (family: string, style: string) => JSON.stringify([family.toLowerCase(), style])
  if (mode !== 'audit') {
    if (document.fonts.size > 512) typography.limited = true
    else
      for (const face of document.fonts) {
        if (face.status !== 'loaded') continue
        const family = familyName(face.family)
        if (!family || family.length > 120) continue
        const numbers = face.weight
          .trim()
          .split(/\s+/)
          .map((w) => (w === 'normal' ? 400 : w === 'bold' ? 700 : Number(w)))
        const [min, max = min] = numbers
        if (!(1 <= min && min <= max && max <= 1000)) continue
        const key = faceKey(family, face.style)
        const ranges = faces.get(key) ?? []
        if (!ranges.some(([a, b]) => a === min && b === max)) ranges.push([min, max])
        faces.set(key, ranges)
      }
    for (const ranges of faces.values()) ranges.sort(([a], [b]) => a - b)
  }
  const synthesis = (css: CSSStyleDeclaration) =>
    css.getPropertyValue('font-synthesis-weight') || css.fontSynthesis
  function checkWeight(el: HTMLElement, css: CSSStyleDeclaration) {
    const family = familyName(css.fontFamily)
    const style = css.fontStyle
    const ranges = faces.get(faceKey(family, style))
    const requested = Number(css.fontWeight)
    if (!ranges || !Number.isFinite(requested)) return
    typography.checked++
    if (ranges.some(([min, max]) => requested >= min && requested <= max)) return
    typography.unsupported++
    const tag = el.localName.slice(0, 40)
    const stroke = css.webkitTextStrokeWidth
    const key = JSON.stringify([family, style, requested, synthesis(css), stroke, tag])
    const previous = gaps.get(key)
    if (previous) {
      previous.font.instances++
      return
    }
    if (gaps.size >= 24 || ranges.length > 32) {
      typography.limited = true
      return
    }
    const path = selector(el)
    if (path.length > 1000) {
      typography.limited = true
      return
    }
    gaps.set(key, {
      selector: path,
      font: { family, style, requested, ranges, synthesis: synthesis(css), stroke, tag, instances: 1 },
    })
  }
  function sample(el: HTMLElement) {
    // Compare named parts only. Generic roles, CSS classes and text are not
    // reliable identities across screens, locales and revisions.
    const designRole = el.dataset.role?.trim()
    const named = mode !== 'audit' && !!(el.dataset.component || designRole || el.dataset.id)
    if (!named && mode === 'consistency' && !faces.size) return
    if (!visible(el)) return
    const box = el.getBoundingClientRect()
    if (box.width < 2 || box.height < 2) return
    const inside = box.bottom > 0 && box.right > 0 && box.x < innerWidth && box.y < innerHeight
    const isControl = el.matches(controls)
    const text = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent?.trim())
    // Check the actual text owner, including unlabelled <b> and <strong>
    // descendants whose computed weight can exceed that of their component.
    const css = getComputedStyle(el)
    if (text && faces.size) checkWeight(el, css)
    if (!named && mode === 'consistency') return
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
    const extra = !role && !component && !panel && !gradient && !glass
    if (extra && !named) return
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
      consistency: named
        ? {
            extra,
            key: component || designRole || el.dataset.id!,
            kind: component ? ('component' as const) : designRole ? ('role' as const) : ('id' as const),
            variant: el.dataset.variant || 'default',
            expanded: el.getAttribute('aria-expanded')?.slice(0, 10),
            busy: el.matches('[aria-busy="true"]'),
            invalid: el.matches('[aria-invalid]:not([aria-invalid="false"])'),
            style: {
              fontFamily: css.fontFamily.slice(0, 180),
              fontStyle: css.fontStyle,
              fontSynthesisWeight: synthesis(css),
              textStrokeWidth: css.webkitTextStrokeWidth,
              fontVariationSettings: css.fontVariationSettings.slice(0, 120),
              letterSpacing: css.letterSpacing,
              lineHeight: css.lineHeight,
              textTransform: css.textTransform,
              paddingInlineEnd: css.paddingInlineEnd,
              paddingBlockStart: css.paddingBlockStart,
              paddingBlockEnd: css.paddingBlockEnd,
              gap: css.gap.slice(0, 100),
              borderWidth: css.borderWidth,
              borderColor: css.borderWidth === '0px' ? 'none' : css.borderColor.slice(0, 180),
              role: (el.getAttribute('role') || (el instanceof HTMLInputElement ? el.type : role)).slice(
                0,
                80,
              ),
              tabStop: String(el.tabIndex >= 0),
              pointerEvents: css.pointerEvents,
              cursor: css.cursor.split(',').at(-1)!.trim().slice(0, 40),
              targetHeight: isControl ? round(target.height) + 'px' : 'none',
            },
          }
        : undefined,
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
  let incomplete = false
  let i = 0
  for (; i < Math.min(all.length, 5000) && elements.length < 1800; i++) {
    const el = all[i]
    if (!(el instanceof HTMLElement)) continue
    const node = sample(el)
    const named = node?.consistency
    if (named && (named.key.length > 100 || named.variant.length > 80 || node.selector.length > 1000)) {
      incomplete = true
      continue
    }
    if (node) elements.push(node)
  }
  const main = root.querySelector<HTMLElement>('main,[role="main"]') ?? root.firstElementChild ?? root
  return {
    elements,
    typography: { ...typography, gaps: [...gaps.values()] },
    truncated: incomplete || i < all.length,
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

export async function captureAudit(source: Source, targets: Target[], mode: Scan = 'audit') {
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
    const observed = await page.evaluate(measure, { components: view.screen.components ?? [], mode })
    if (observed.renderedKey !== target.key) throw Error('The preview navigated away from ' + target.key)
    const layout =
      mode === 'consistency'
        ? []
        : (await inspectLayout(page)).filter((f) =>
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
