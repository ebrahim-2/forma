import { z } from 'zod'
import { capture, loadReport, verifiedImage } from './design-review.ts'
import { reportDir } from './reports.ts'
import { catalog } from './assets-library.ts'
import { exploreProduct } from './exploration.ts'
import { revision, stateKey } from './validate.ts'
import type { Store } from './store.ts'
import type { PNG } from 'pngjs'

export const reviewArgs = {
  baseline: revision.optional(),
  key: stateKey.optional(),
  limit: z.number().int().min(1).max(36).optional(),
}
const item = capture.extend({
  findings: z.array(z.object({ code: z.string().max(100), message: z.string().max(3000) })).optional(),
})
type Case = z.infer<typeof item>
function index(store: Store, id: string, rev: string) {
  const directory = reportDir(store, id, rev)
  const { data, status } = loadReport(directory, rev)
  const frames = new Map<string, Case[]>()
  const views = new Map<string, Case>()
  // A later subset can supersede one target without replacing the full report.
  for (const raw of [...(data?.cases ?? []), ...(data?.supplemental ?? []), ...(data?.regressions ?? [])]) {
    const row = item.safeParse(raw).data
    if (!row || row.key !== row.target.key) continue
    views.set(row.key + '@' + target(row), row)
  }
  for (const row of views.values()) {
    if (!frames.has(row.key)) frames.set(row.key, [])
    frames.get(row.key)!.push(row)
  }
  return { directory, frames, status, at: data?.at }
}
function target(c: Case) {
  const { width, height, theme, locale, fontScale } = c.target
  return [width, height, theme, locale, fontScale].join('/')
}

// Edge energy by spatial cell ignores uniform surfaces and discounts recolouring.
// Keep an explicitly inconclusive result for nearly empty images.
export function edgeMap({ width: w, height: h, data }: Pick<PNG, 'width' | 'height' | 'data'>) {
  const bins = new Float64Array(12 * 16 * 2)
  const stride = Math.max(1, Math.floor(Math.sqrt((w * h) / 350000)))
  for (let y = stride; y < h; y += stride) {
    const row = Math.floor((y * 16) / h)
    for (let x = stride; x < w; x += stride) {
      const cell = (row * 12 + Math.floor((x * 12) / w)) * 2
      const k = 4 * (y * w + x)
      let horizontal = 0,
        vertical = 0
      for (let c = k; c < k + 3; c++) {
        horizontal += Math.abs(data[c] - data[c - 4 * stride])
        vertical += Math.abs(data[c] - data[c - 4 * stride * w])
      }
      if (horizontal > 48) bins[cell] += Math.min(1, horizontal / 120)
      if (vertical > 48) bins[cell + 1] += Math.min(1, vertical / 120)
    }
  }
  const total = bins.reduce((a, b) => a + b, 0)
  return total < 25 ? null : bins.map((n) => Math.sqrt(n / total))
}
function overlap(a: ReturnType<typeof edgeMap>, b: ReturnType<typeof edgeMap>) {
  if (!a || !b) return null
  return Math.min(100, Math.round(a.reduce((s, n, i) => s + n * b[i], 0) * 100))
}
function changes(before: Case, after: Case) {
  const list = (c: Case) => (c.findings ?? []).map((f) => f.code + ' · ' + f.message)
  const a = list(before),
    b = list(after)
  return {
    before: before.status,
    after: after.status,
    cleared: a.filter((f) => !b.includes(f)),
    introduced: b.filter((f) => !a.includes(f)),
  }
}

export function productReview(store: Store, id: string, rev: string, input: unknown = {}) {
  const { baseline, key, limit = 12 } = z.strictObject(reviewArgs).parse(input)
  const { project: p, files } = store.source(id, rev)
  if (baseline === rev) throw Error('Choose an earlier version to compare.')
  if (baseline) store.summary(id, baseline)
  const exploration = exploreProduct(p, key)
  const assets = catalog(files, { id, revision: rev, limit: Object.keys(files).length })
  const inventory = new Map<string, number>()
  for (const asset of assets.items) inventory.set(asset.kind, (inventory.get(asset.kind) ?? 0) + 1)
  const evidence = assets.items.filter((a) => a.status !== 'matched' || !a.license)
  const brands = p.directions.map((d) => {
    const entries = Object.entries(d.tokens)
    const used = (pattern: RegExp) => Object.fromEntries(entries.filter(([k]) => pattern.test(k)))
    const families = used(/font|family|typeface/i),
      motion = used(/motion|ease|duration/i)
    const authored = assets.items.filter((a) => a.generatedFrom?.direction === d.id)
    return {
      direction: d.id,
      accent: d.accent,
      families,
      motion,
      marks: authored.filter((a) => a.kind === 'mark').map((a) => a.path),
      inspect: [
        !Object.keys(families).length &&
          'No named font token. Verify the rendered family and weight in Typography.',
        !Object.keys(motion).length && 'No named motion token. Check feedback and the reduced motion state.',
        !inventory.has('icon') && 'No catalogued icon set. Inspect inline symbols before selecting a family.',
        !inventory.has('illustration') &&
          'Check whether a custom scene would clarify an empty or recovery state.',
      ].filter((v): v is string => !!v),
    }
  })
  const now = index(store, id, rev),
    old = baseline ? index(store, id, baseline) : undefined
  // Match explicit starts, direction-relative keys and shared requirements.
  const starts = new Set(p.directions.map((d) => d.start))
  const intents = new Map<string, string>()
  for (const req of p.product?.requirements ?? [])
    for (const ref of req.targets) if (!intents.has(ref)) intents.set(ref, req.id)
  const states = p.screens.flatMap((sc) =>
    sc.states.map((st) => {
      const k = sc.id + '/' + st.id
      const suffix =
        sc.id === sc.direction
          ? ''
          : sc.id.startsWith(sc.direction + '-')
            ? sc.id.slice(sc.direction.length + 1)
            : sc.id
      const group = starts.has(k)
        ? 'start'
        : intents.has(k)
          ? 'requirement ' + intents.get(k)
          : suffix + '/' + st.id
      return {
        key: k,
        group,
        direction: sc.direction,
        goal: st.goal,
        actions: (st.next ?? []).map((a) => a.action),
      }
    }),
  )
  const selected = states.find((s) => s.key === exploration.key)!
  const priority = (s: typeof selected) =>
    s.key === key ? 0 : s.group === selected.group ? 1 : starts.has(s.key) ? 2 : now.frames.has(s.key) ? 3 : 4
  const sample = states.sort((a, b) => priority(a) - priority(b)).slice(0, limit)
  const descriptors = new Map<string, ReturnType<typeof edgeMap>>()
  const shots = sample.map((state) => {
    const list = now.frames.get(state.key) ?? []
    const row = list.find((c) => c.status === 'failed') ?? list.find((c) => c.screenshot) ?? list[0]
    const decoded = row && verifiedImage(now.directory, row)
    const prior = old?.frames.get(state.key)?.find((c) => row && target(c) === target(row))
    const previous = old && prior && verifiedImage(old.directory, prior)
    if (decoded) descriptors.set(state.key, edgeMap(decoded.image))
    let changed: number | undefined
    if (decoded && previous) {
      const a = decoded.image.data,
        b = previous.image.data
      let n = 0
      for (let i = 0; i < a.length; i += 4)
        if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) n++
      changed = Math.round((n * 40000) / a.length) / 100
    }
    return {
      ...state,
      target: row && target(row),
      status: row?.status,
      screenshot: decoded ? row.screenshot : undefined,
      hash: decoded?.pixels,
      findings: row?.findings ?? [],
      ...(prior && row
        ? { delta: { ...changes(prior, row), changed, original: previous ? prior.screenshot : undefined } }
        : {}),
    }
  })
  const pairs = shots.flatMap((a, i) =>
    shots
      .slice(i + 1)
      .filter((b) => b.direction !== a.direction && b.group === a.group)
      .map((b) => {
        const sameActions = a.actions.length > 0 && JSON.stringify(a.actions) === JSON.stringify(b.actions)
        const compare = !!a.hash && !!b.hash && a.target === b.target
        const samePixels = compare && a.hash === b.hash
        const edges = compare ? overlap(descriptors.get(a.key)!, descriptors.get(b.key)!) : null
        const observation = !compare
          ? 'Need two checked screens at the same size, locale, theme and text scale.'
          : samePixels
            ? 'Identical pixels. Verify the next decision and recovery differ.'
            : edges === null
              ? 'Too little detail to compare structure. Inspect both screens at full size.'
              : edges >= 94 && sameActions
                ? 'Similar visual structure and identical action labels. Try changing the first decision.'
                : edges >= 94
                  ? 'Similar visual structure. Check whether the interaction makes a meaningful difference.'
                  : 'Inspect the hierarchy and the next decision at actual size.'
        return { a: a.key, b: b.key, group: a.group, sameActions, samePixels, edges, observation }
      }),
  )
  return {
    id,
    revision: rev,
    baseline,
    status: now.status,
    at: now.at,
    baselineStatus: old?.status,
    available: states.length,
    exploration,
    brand: {
      counts: Object.fromEntries(inventory),
      total: assets.total,
      issues: assets.issues,
      unverified: evidence.length,
      examples: evidence.slice(0, 8).map((i) => i.path),
      directions: brands,
    },
    shots,
    pairs,
    scope:
      'One view per sampled state. Edge overlap is a layout hint. Human judgment is required for quality and task equivalence. Assets reflect source declarations, not runtime use.',
  }
}
export type ReviewResult = ReturnType<typeof productReview>
