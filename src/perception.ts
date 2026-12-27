import { z } from 'zod'
import { createPage, launch, runtimeErrors, testSteps } from './qa-browser.ts'
import { render, resolveTarget } from './render.ts'
import type { Source, Target } from './types.ts'

const optionsSchema = z.strictObject({
  element: z.string().trim().min(1).max(500).optional(),
  steps: z.number().int().min(0).max(100).default(0),
  limit: z.number().int().min(1).max(100).default(12),
})

// This fixed function runs inside the isolated preview. Callers supply data
// only. Text, event history and measured nodes are bounded independently.
async function measure({ element, limit }: z.output<typeof optionsSchema>) {
  await document.fonts.ready
  await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
  const doc = document.documentElement
  const root = document.getElementById('forma-root')!
  const attr = (node: Element, key: string) => node.getAttribute(key)?.slice(0, 100)
  const short = (s: string | null | undefined) => s?.trim().replace(/\s+/g, ' ').slice(0, 75) || undefined
  const px = (n: number) => Math.round(n * 10) / 10
  const controlsQuery =
    'button,a[href],input:not([type="hidden"]),select,textarea,summary,[role="button"],[role="link"],[role="switch"],[role="checkbox"],[role="radio"],[role="tab"],[role="slider"],[role="menuitem"],[contenteditable="true"],[tabindex]'
  function label(node: Element) {
    const by = node
      .getAttribute('aria-labelledby')
      ?.split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent)
      .join(' ')
    const caption =
      node instanceof HTMLInputElement ||
      node instanceof HTMLSelectElement ||
      node instanceof HTMLTextAreaElement
        ? node.labels?.item(0)?.textContent
        : undefined
    // Field values are intentionally omitted.
    return (
      short(by) ||
      short(attr(node, 'aria-label')) ||
      short(caption) ||
      short(attr(node, 'alt')) ||
      short(attr(node, 'placeholder')) ||
      short(attr(node, 'title')) ||
      (node.matches('input,select,textarea,[contenteditable]')
        ? undefined
        : short(node instanceof HTMLElement ? node.innerText : node.textContent))
    )
  }
  function styleOf(node: Element) {
    const s = getComputedStyle(node)
    return {
      font: s.fontFamily.split(',')[0].replaceAll('"', '').slice(0, 60),
      size: px(parseFloat(s.fontSize)),
      weight: s.fontWeight,
      lineHeight: s.lineHeight,
    }
  }
  function measureNode(node: Element) {
    const { x, y, width, height, left, top, right, bottom } = node.getBoundingClientRect()
    const displayed =
      node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && width > 0 && height > 0
    const outside = right <= 0 || bottom <= 0 || left >= innerWidth || top >= innerHeight
    const partial = left < 0 || top < 0 || right > innerWidth || bottom > innerHeight
    const viewport = !displayed ? 'hidden' : outside ? 'outside' : partial ? 'partial' : 'inside'
    const checked =
      node instanceof HTMLInputElement && ['checkbox', 'radio'].includes(node.type)
        ? node.checked
        : attr(node, 'aria-checked')
    return {
      id: attr(node, 'data-id') ?? (node.id || undefined)?.slice(0, 100),
      role: attr(node, 'role') ?? (node instanceof HTMLInputElement ? node.type : node.localName),
      label: label(node),
      box: [px(x), px(y), px(width), px(height)],
      viewport,
      disabled: node.matches(':disabled,[aria-disabled="true"]') || undefined,
      checked,
      pressed: attr(node, 'aria-pressed'),
      focused: node === document.activeElement || undefined,
    }
  }
  function focus(selector: string) {
    const byId = root.querySelectorAll('[data-id="' + CSS.escape(selector) + '"]')
    let matches: NodeListOf<Element>
    try {
      matches = byId.length ? byId : root.querySelectorAll(selector)
    } catch {
      throw Error('Invalid element selector')
    }
    if (!matches.length) throw Error('No matching element in the rendered state')
    if (matches.length !== 1) throw Error('Choose a unique element. Found ' + matches.length + ' matches.')
    const node = matches[0]
    const s = getComputedStyle(node)
    const path: string[] = []
    for (
      let n: Element | null = node.parentElement;
      n && n !== root && path.length < 6;
      n = n.parentElement
    ) {
      const id = attr(n, 'data-id')
      if (id) path.unshift(id)
    }
    return {
      ...measureNode(node),
      parents: path,
      style: {
        ...styleOf(node),
        color: s.color,
        background: s.backgroundColor,
        padding: s.padding,
        radius: s.borderRadius,
        spacing: s.letterSpacing,
        display: s.display,
        direction: s.direction,
        ...(s.display.includes('grid') ? { columns: s.gridTemplateColumns.slice(0, 125) } : {}),
      },
    }
  }
  const selection = element ? focus(element) : undefined
  const candidates = root.querySelectorAll(controlsQuery)
  const controls: Array<ReturnType<typeof measureNode>> = []
  const scanLimit = 2400
  for (let i = 0; i < Math.min(candidates.length, scanLimit); i++) {
    const control = measureNode(candidates[i])
    if (control.viewport !== 'hidden') controls.push(control)
  }
  // Prioritize controls in the current viewport. Keep logical DOM order within each group.
  controls.sort((a, b) => Number(a.viewport === 'outside') - Number(b.viewport === 'outside'))
  const titles = root.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"]')
  const headings: Array<ReturnType<typeof measureNode>> = []
  for (let i = 0; i < Math.min(titles.length, scanLimit) && headings.length < Math.min(6, limit); i++) {
    const heading = measureNode(titles[i])
    if (heading.viewport !== 'hidden') headings.push(heading)
  }
  const tree = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const groups = new Map<string, ReturnType<typeof styleOf> & { sample: string; runs: number }>()
  let scanned = 0
  while (tree.nextNode() && scanned++ < scanLimit) {
    const node = tree.currentNode.parentElement
    const sample = short(tree.currentNode.textContent)
    if (!node || !sample || node.closest('script,style,textarea,select,[contenteditable],svg')) continue
    if (!node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue
    const style = styleOf(node)
    const k = JSON.stringify(style)
    const group = groups.get(k)
    if (group) group.runs++
    else groups.set(k, { ...style, sample, runs: 1 })
  }
  const hierarchy = [...groups.values()]
    .sort((a, b) => b.size - a.size || Number(b.weight) - Number(a.weight))
    .slice(0, Math.min(8, limit))
  return {
    key: doc.dataset.formaReady,
    direction: doc.dir,
    history: (JSON.parse(doc.dataset.formaHistory || '[]') as string[]).slice(-12),
    scroll: [px(scrollX), px(scrollY)],
    selection,
    headings,
    hierarchy,
    controls: controls.slice(0, limit),
    controlsFound: controls.length,
    scanTruncated: candidates.length > scanLimit || titles.length > scanLimit || scanned > scanLimit,
  }
}

export async function observe(source: Source, target: Target, options: z.input<typeof optionsSchema> = {}) {
  const opts = optionsSchema.parse(options)
  const { state, target: view } = resolveTarget(source, target)
  const available = state.steps?.length ?? 0
  if (opts.steps > available)
    throw Error('This state defines ' + available + ' steps. Choose a count between 0 and ' + available + '.')
  const markup = await render(source, view)
  const browser = await launch()
  let timer: ReturnType<typeof setTimeout> | undefined
  async function inspect() {
    const worker = await createPage(browser)
    const page = await worker.load(markup, view.width, view.height, view.theme)
    if (opts.steps) {
      const problems = await testSteps(page, { ...state, steps: state.steps!.slice(0, opts.steps) })
      if (problems.length) throw Error(problems[0].message)
    }
    const snapshot = await page.evaluate(measure, opts)
    const failures = await runtimeErrors(page, worker.errors)
    if (failures.length) throw Error(failures[0].message)
    if (!snapshot.key) throw Error('No rendered state')
    const result = resolveTarget(source, { ...view, key: snapshot.key })
    return { target: view, completed: opts.steps, available, goal: result.state.goal, ...snapshot }
  }
  try {
    return await Promise.race([
      inspect(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Error('Observation timed out')), 18000)
      }),
    ])
  } finally {
    clearTimeout(timer)
    await browser.close()
  }
}
