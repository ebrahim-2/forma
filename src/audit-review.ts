import type { Project, Target } from './types.ts'
import type { Sample, Scene } from './audit-observe.ts'

export type AuditIssue = {
  code: string
  severity: 'error' | 'warning' | 'review'
  target: Required<Target>
  selector?: string
  platform?: string
  evidence: string
  repair: string
}
export type RecordIssue = (issue: AuditIssue) => void

export function groupBy<T>(values: T[], key: (value: T) => string) {
  const result = new Map<string, T[]>()
  for (const item of values) {
    const k = key(item)
    const group = result.get(k)
    if (group) group.push(item)
    else result.set(k, [item])
  }
  return result
}

const rtl = (locale: string) => /^(ar|fa|he|ur|ps)(-|$)/i.test(locale)
const narrow = (box: Sample['target'], size: number) => Math.min(box.width, box.height) < size

// WCAG 2.2 SC 2.5.8 spacing test. A small target's circle must clear
// every other box as well as every other undersized target's circle.
function collision(a: Sample, b: Sample) {
  if (a === b) return false
  const r = a.target,
    t = b.target
  const x = r.x + r.width / 2,
    y = r.y + r.height / 2
  const dx = Math.max(t.x - x, 0, x - t.x - t.width)
  const dy = Math.max(t.y - y, 0, y - t.y - t.height)
  return (
    Math.hypot(dx, dy) < 12 ||
    (narrow(t, 24) && Math.hypot(x - t.x - t.width / 2, y - t.y - t.height / 2) < 24)
  )
}

export function reviewPlatform(p: Project, scene: Scene, add: RecordIssue) {
  const { target, elements, screen } = scene
  const controls = elements.filter((el) => el.hit)
  const platforms = screen.platforms ?? p.platforms
  for (const platform of platforms) {
    const name = platform.toLowerCase()
    const web = /\b(web|browser)\b/.test(name)
    const apple = /\b(ios|ipados|iphone|ipad)\b/.test(name)
    if (!apple && !web && !/\bandroid\b/.test(name)) continue
    const size = apple ? 44 : web ? 24 : 48
    for (const el of controls) {
      const box = el.target
      if (!narrow(box, size)) continue
      const neighbor = web ? controls.find((b) => collision(el, b)) : undefined
      if (web && (el.inline || !neighbor)) continue
      const measure = box.width + ' × ' + box.height + ' CSS px'
      const evidence = web
        ? measure +
          '. The 24px spacing circle intersects ' +
          neighbor!.selector +
          ' or its own spacing circle.'
        : measure +
          '. Compare the native hit area with ' +
          (apple
            ? 'the 44 × 44 pt iOS default' + (narrow(box, 28) ? ' and 28 × 28 pt minimum' : '')
            : '48 × 48 dp on Android') +
          '.'
      add({
        code: 'touch-target',
        severity: apple && !narrow(box, 28) ? 'review' : 'warning',
        target,
        platform,
        selector: el.selector,
        evidence,
        repair: web
          ? 'Increase to 24 × 24 CSS px, separate adjacent controls, or verify an applicable WCAG exception.'
          : 'Enlarge the tappable area with padding. Verify the actual native hit bounds and neighboring actions.',
      })
    }
  }
  if (!rtl(target.locale)) return
  const unmirrored = elements.filter((el) => el.inside && el.region && el.dir !== 'rtl')
  if (scene.dir !== 'rtl' || unmirrored.length)
    add({
      code: 'rtl-direction',
      severity: 'warning',
      target,
      selector: scene.dir === 'rtl' ? unmirrored[0].selector : undefined,
      evidence:
        'Main direction is ' +
        scene.dir +
        ' with ' +
        unmirrored.length +
        ' LTR regions in ' +
        target.locale +
        '.',
      repair:
        'Inherit document direction and use logical start/end placement. Isolate intentionally LTR content.',
    })
  const aligned = elements.filter(
    (el) => el.inside && ['text', 'heading'].includes(el.role) && el.dir === 'rtl' && el.alignment === 'left',
  )
  if (aligned.length >= 2)
    add({
      code: 'rtl-alignment',
      severity: 'review',
      target,
      selector: aligned[0].selector,
      evidence: aligned.length + ' RTL text blocks use physical left alignment.',
      repair: 'Try text-align: start. Keep explicit alignment where mixed-direction values require it.',
    })
}

export function reviewMirroring(scenes: Scene[], add: RecordIssue) {
  for (const view of scenes.filter((s) => rtl(s.target.locale))) {
    const { target } = view
    const baseline = scenes.find(
      ({ target: t }) =>
        !rtl(t.locale) &&
        t.key === target.key &&
        t.width === target.width &&
        t.height === target.height &&
        t.theme === target.theme &&
        t.fontScale === target.fontScale,
    )
    if (!baseline) continue
    const start = new Map(
      baseline.elements
        .filter((n) => n.hit && n.inRegion && n.selector.startsWith('[data-id='))
        .map((n) => [n.selector, n]),
    )
    const fixed = view.elements.filter((n) => {
      const before = start.get(n.selector)
      if (!before || !n.inRegion || !n.hit) return false
      const center = n.box.x + n.box.width / 2
      return (
        Math.abs(center - target.width / 2) > target.width * 0.2 &&
        Math.abs(center - before.box.x - before.box.width / 2) < 8
      )
    })
    if (fixed.length >= 2)
      add({
        code: 'rtl-order',
        severity: 'review',
        target,
        selector: fixed[0].selector,
        evidence:
          fixed.length + ' edge controls in landmark regions stayed within 8px of their LTR positions.',
        repair:
          'Check navigation order and reading order in both locales. Preserve physical order for maps or media controls when appropriate.',
      })
  }
}

export function reviewComposition(scene: Scene, add: RecordIssue) {
  const { target } = scene
  const items = scene.elements.filter((n) => n.inside)
  const buttons = items.filter((n) => n.role === 'button' && n.hit)
  const headings = items.filter((n) => n.role === 'heading')
  const body = items.filter((n) => n.role === 'text').sort((a, b) => a.size - b.size)
  const panels = items.filter((n) => n.panel)
  const pills = buttons.filter((n) => n.pill)
  const effects = items.filter((n) => n.gradient || n.glass)
  const template = items.find((n) => n.placeholder)
  function review(code: string, node: Sample, evidence: string, repair: string) {
    add({ code, target, severity: 'review', selector: node.selector, evidence, repair })
  }
  if (template)
    review(
      'generic-copy',
      template,
      'A visible text run matches stock promotional or placeholder copy.',
      'Replace it with an action or outcome specific to this task and audience.',
    )
  if (panels.length >= 4)
    review(
      'panel-repetition',
      panels[0],
      panels.length + ' large rounded, filled or bordered panels share this viewport.',
      'Check whether these items genuinely need independent containers. Try a shared list, table or uninterrupted reading surface.',
    )
  if (pills.length >= 4 && pills.length >= 0.7 * buttons.length)
    review(
      'pill-repetition',
      pills[0],
      pills.length + ' of ' + buttons.length + ' buttons are pill-shaped.',
      'Check whether filter chips, actions and navigation can be distinguished without reading every label.',
    )
  if (effects.length >= 3 || effects.some((n) => n.glass && n.gradient))
    review(
      'layered-effects',
      effects[0],
      effects.length + ' gradient or frosted surfaces appear in one viewport.',
      'Compare with a plain surface. Keep effects that explain depth, status or brand.',
    )
  if (body.length >= 3 && headings.length) {
    const median = body[Math.floor(body.length / 2)]
    const strongest = headings.reduce((a, b) => (a.size > b.size ? a : b))
    if (
      headings.every(
        (h) =>
          h.size <= median.size * 1.1 &&
          h.weight < median.weight + 100 &&
          h.style.color === median.style.color,
      )
    )
      review(
        'flat-hierarchy',
        strongest,
        'Largest heading is ' +
          strongest.size +
          'px / ' +
          strongest.weight +
          ' and median body text is ' +
          median.size +
          'px / ' +
          median.weight +
          ' in the same color.',
        'Check scan order. Differentiate the section title using emphasis, positioning or whitespace.',
      )
  }
  const loud = groupBy(
    buttons.filter((b) => !b.peer && b.filled && b.box.height >= 36 && b.box.width >= 80),
    (n) => [n.style.backgroundColor, n.style.color, n.size, n.weight].join(' '),
  )
  for (const peers of loud.values()) {
    if (peers.length < 3) continue
    review(
      'competing-actions',
      peers[0],
      peers.length + ' substantial buttons share fill, text color, size and weight.',
      'Check which action advances the task. Preserve equal weight if these are deliberate peer choices.',
    )
    break
  }
}

function overlap(left: string[], right: string[]) {
  if (!left.length && !right.length) return null
  const counts = new Map<string, number>()
  for (const a of left) counts.set(a, (counts.get(a) ?? 0) + 1)
  let shared = 0
  for (const b of right) {
    const count = counts.get(b) ?? 0
    if (count > 0) {
      counts.set(b, count - 1)
      shared++
    }
  }
  return Math.round((200 * shared) / (left.length + right.length)) / 100
}

// Compare structure independently of labels, colors and class names. Two
// offset grids soften the effect of boundaries on similarly placed items.
function geometry(scene: Scene) {
  const marks = scene.elements.filter((n) => n.inside && n.role)
  const cells = marks.flatMap((n) => {
    const { width, height } = scene.target
    const { x, y, width: w, height: h } = n.box
    return [0, 0.5].map((offset) =>
      [
        n.role,
        offset,
        Math.floor(((x + w / 2) / width) * 6 + offset),
        Math.floor(((y + h / 2) / height) * 10 + offset),
        Math.round((w / width) * 4),
        Math.round((h / height) * 5),
      ].join('/'),
    )
  })
  return { cells, roles: marks.map((n) => n.role) }
}

function journey(p: Project, scene: Scene) {
  const states = new Map(
    p.screens
      .filter((s) => s.direction === scene.direction.id)
      .flatMap((s) => s.states.map((st) => [s.id + '/' + st.id, st] as const)),
  )
  const queue: [string, number][] = [[scene.target.key, 0]]
  const seen = new Set<string>()
  const routes: string[] = []
  for (const [key, depth] of queue) {
    if (seen.has(key)) continue
    seen.add(key)
    const next = states.get(key)?.next ?? []
    routes.push(depth + '/' + next.length)
    for (const n of next) queue.push([n.to, depth + 1])
  }
  return routes.length > 1 || states.get(scene.target.key)?.next?.length ? routes : []
}

export function compareDirections(p: Project, scenes: Scene[], add: RecordIssue) {
  const starts = scenes.filter((s) => s.target.key === s.direction.start)
  const representative = [...groupBy(starts, (s) => s.direction.id).values()].map(([s]) => ({
    scene: s,
    ...geometry(s),
    journey: journey(p, s),
  }))
  const comparisons = []
  for (let i = 0; i < representative.length; i++) {
    const a = representative[i]
    for (const b of representative.slice(i + 1)) {
      const x = a.scene.target,
        y = b.scene.target
      if (x.locale !== y.locale || x.theme !== y.theme || x.fontScale !== y.fontScale) continue
      const layout = overlap(a.cells, b.cells),
        roles = overlap(a.roles, b.roles),
        routes = overlap(a.journey, b.journey)
      const enough = Math.min(a.roles.length, b.roles.length) >= 3
      const similar = enough && (layout ?? 0) >= 0.8 && (roles ?? 0) >= 0.85
      comparisons.push({ from: x.key, to: y.key, layout, roles, routes, enough, similar })
      if (similar)
        add({
          code: 'similar-directions',
          severity: 'review',
          target: y,
          evidence:
            'Compared with ' +
            x.key +
            ', role/geometry overlap is ' +
            layout +
            ' and role overlap is ' +
            roles +
            '. Reachable route shape overlap is ' +
            (routes ?? 'unknown') +
            '.',
          repair:
            'Run both through the same task and setback. Change the sequence, information priority or interaction model if only styling differs.',
        })
    }
  }
  return comparisons
}
