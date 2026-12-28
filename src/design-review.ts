import { createHash } from 'node:crypto'
import { constants, closeSync, fstatSync, openSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PNG } from 'pngjs'
import { z } from 'zod'
import { indexProduct } from './intelligence.ts'
import { progress } from './pipeline.ts'
import { reportDir, runId } from './reports.ts'
import { digest, regular } from './store-history.ts'
import type { Store, Summary } from './store.ts'
import type { Project } from './types.ts'
import { revision, stateKey, targetSchema } from './validate.ts'

type Query = { offset?: number; limit?: number; run?: string }
const reportHeader = z.object({
  revision,
  run: runId.optional(),
  at: z.iso.datetime(),
  ok: z.boolean(),
  scope: z.enum(['all', 'affected', 'subset']),
  cases: z.array(z.unknown()),
  regressions: z.array(z.unknown()).optional(),
  supplemental: z.array(z.unknown()).optional(),
})
export const capture = z.object({
  key: stateKey,
  target: targetSchema.required(),
  status: z.enum(['passed', 'failed']),
  screenshot: z.string().optional(),
})
type Capture = z.infer<typeof capture>

// Reports are local artifacts, including after an import. Never follow a
// link, open a device, or trust an unbounded header from a damaged export.
function readFile(path: string, maxBytes: number) {
  regular(path)
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const stat = fstatSync(fd)
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > maxBytes) throw Error('Invalid report file')
    return readFileSync(fd)
  } finally {
    closeSync(fd)
  }
}

export function loadReport(directory: string, sha: string, run?: string) {
  try {
    for (const path of [join(directory, '../..'), join(directory, '..'), directory]) regular(path, true)
    const file = run ? 'run-' + runId.parse(run) + '.json' : 'report.json'
    const bytes = readFile(join(directory, file), 64 * 1024 * 1024)
    const data = reportHeader.parse(JSON.parse(bytes.toString('utf8')))
    if (data.revision !== sha || (run && data.run !== run)) return { status: 'mismatch' as const }
    return { status: 'available' as const, data }
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === 'ENOENT'
    return { status: missing ? ('missing' as const) : ('invalid' as const) }
  }
}

// Hash one decoded capture at a time. PNG encoders and metadata can differ
// for the very same screen. Keep only digests, never a page of image buffers.
export function verifiedImage(directory: string, row: Capture) {
  const file = row.screenshot
  if (!file || !/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,192}\.png$/.test(file)) return
  try {
    const png = readFile(join(directory, file), 32 * 1024 * 1024)
    // Older reports use a render cache key as the filename, not a content digest.
    const { width, height } = row.target
    // The local renderer saves non-interlaced PNGs at device scale 1.
    // Validate dimensions before pngjs can allocate its output buffer.
    if (
      png.length < 33 ||
      png.readUInt32BE(8) !== 13 ||
      png.toString('ascii', 12, 16) !== 'IHDR' ||
      png.readUInt32BE(16) !== width ||
      png.readUInt32BE(20) !== height ||
      png[28] !== 0
    )
      return
    // A second header could override those bounds inside the decoder.
    for (let pos = 33; pos + 12 <= png.length;) {
      if (png.toString('ascii', pos + 4, pos + 8) === 'IHDR') return
      pos += 12 + png.readUInt32BE(pos)
    }
    const image = PNG.sync.read(png)
    const pixels = createHash('sha256')
      .update(width + 'x' + height + ':')
      .update(image.data)
      .digest('hex')
    return { pixels, fileHash: digest(png), image }
  } catch {
    return
  }
}

function pixelDigest(directory: string, row: Capture) {
  const decoded = verifiedImage(directory, row)
  if (decoded) return { pixels: decoded.pixels, fileHash: decoded.fileHash }
}

function systemSummary(project: Project) {
  const tokens = new Set(project.directions.flatMap((d) => Object.keys(d.tokens)))
  const components = new Set(project.screens.flatMap((s) => s.components ?? []))
  const library = project.library
  const usage = (names: Set<string>, guides: object = {}) => ({
    declared: names.size,
    documented: [...names].filter((name) => Object.hasOwn(guides, name)).length,
  })
  return {
    tokens: usage(tokens, library?.tokens),
    components: usage(components, library?.components),
    patterns: library?.patterns?.length ?? 0,
    bindings: Object.keys(library?.bindings ?? {}).length,
    pinnedLibrary: !!library?.pin,
  }
}

// These are navigation hints for the critic, not a classification of whether a
// journey works. A shared requirement links even unrelated screen IDs.
export function priorities(project: Project, nodes: ReturnType<typeof indexProduct>['nodes']) {
  const starts = new Set(project.directions.map((d) => d.start))
  const shared = new Set<string>()
  const roles = new Map<string, string[]>()
  const setbacks = new Set<string>()
  const failure =
    /(?:^|[-/])(error|fail(?:ed|ure)?|conflict|retry|offline|blocked|unavailable|empty|denied|sold-out|timeout|recover(?:y)?|invalid)(?:$|[-/])/
  for (const { key, screen } of nodes.values()) {
    const id = screen.direction
    const role =
      screen.id === id
        ? key.slice(id.length)
        : key.startsWith(id + '-')
          ? key.slice(id.length + 1)
          : undefined
    if (role) {
      const keys = roles.get(role) ?? []
      keys.push(key)
      roles.set(role, keys)
    }
    if (failure.test(key)) setbacks.add(key)
  }
  function link(keys: string[]) {
    if (new Set(keys.map((k) => nodes.get(k)?.screen.direction)).size > 1)
      for (const key of keys) shared.add(key)
  }
  for (const keys of roles.values()) link(keys)
  for (const requirement of project.product?.requirements ?? []) {
    link(requirement.targets)
    if (failure.test(requirement.id)) for (const key of requirement.targets) setbacks.add(key)
  }
  return { starts, shared, setbacks }
}

type View = {
  key: string
  index?: number
  fileHash?: string
  row?: Capture
  issue?: 'unchecked' | 'missing' | 'unreadable'
}

function groupCaptures(directory: string, nodes: ReturnType<typeof indexProduct>['nodes'], cases: unknown[]) {
  const positions = new Map<string, number>()
  const files = new Map<string, ReturnType<typeof pixelDigest>>()
  const clusters = new Map<string, View[]>()
  const unavailable: View[] = []
  const targets = new Map<
    string,
    { settings: Omit<Capture['target'], 'key'>; cases: number; passed: number }
  >()
  let invalidCases = 0,
    images = 0,
    failed = 0
  for (const raw of cases) {
    // Preserve the per-key position snapshot uses, even if an earlier row
    // was damaged. Unknown rows cannot claim coverage of the viewed draft.
    const name = (raw as { key?: unknown } | null)?.key
    const key = typeof name === 'string' && nodes.has(name) ? name : undefined
    if (!key) {
      invalidCases++
      continue
    }
    const parsed = capture.safeParse(raw)
    const index = positions.get(key) ?? 0
    positions.set(key, index + 1)
    if (!parsed.success || parsed.data.target.key !== key) {
      invalidCases++
      unavailable.push({ key, issue: 'unreadable' })
      continue
    }
    const row = parsed.data
    const { key: ignored, ...settings } = row.target
    const group = JSON.stringify(settings)
    const target = targets.get(group) ?? { settings, cases: 0, passed: 0 }
    target.cases++
    if (row.status === 'passed') target.passed++
    else failed++
    targets.set(group, target)
    const identity = JSON.stringify([row.screenshot, settings.width, settings.height])
    if (!files.has(identity)) files.set(identity, pixelDigest(directory, row))
    const hash = files.get(identity)
    if (!hash) {
      unavailable.push({ key, row, issue: row.screenshot ? 'unreadable' : 'missing' })
      continue
    }
    const views = clusters.get(hash.pixels) ?? []
    views.push({ key, index, row, fileHash: hash.fileHash })
    clusters.set(hash.pixels, views)
    images++
  }
  for (const key of nodes.keys()) if (!positions.has(key)) unavailable.push({ key, issue: 'unchecked' })
  const snapshots = [...clusters.values()]
  const contacts = [...snapshots, ...unavailable.map((v) => [v])]
  return {
    snapshots,
    contacts,
    targets,
    summary: {
      states: nodes.size,
      cases: cases.length,
      failed,
      invalidCases,
      uncheckedStates: nodes.size - positions.size,
      images,
      unavailableImages: cases.length - images,
      uniqueImages: clusters.size,
      repeatedClusters: snapshots.filter((group) => group.length > 1).length,
      repeatedAcrossDirections: snapshots.filter(
        (group) => new Set(group.map((v) => nodes.get(v.key)!.screen.direction)).size > 1,
      ).length,
    },
  }
}

export type ReviewImage = { key: string; bytes: Buffer }

// The optional MCP attachment channel is separate from the text response.
// Read only representatives on this page, after grouping. Require the exact
// validated bytes so a replaced file cannot be attached to a different key.
function attach(directory: string, view: View, images: ReviewImage[]) {
  if (!view.fileHash || !view.row?.screenshot || images.length >= 3) return
  const budget = 3 * 1024 * 1024 - images.reduce((n, image) => n + image.bytes.length, 0)
  try {
    const bytes = readFile(join(directory, view.row.screenshot), budget)
    if (bytes.length <= budget && digest(bytes) === view.fileHash)
      return images.push({ key: view.key, bytes })
  } catch {
    // An oversized or unavailable preview never prevents a text review.
  }
}

export function designReview(
  store: Store,
  s: Summary,
  { run, offset = 0, limit = 24 }: Query,
  images?: ReviewImage[],
) {
  const { project, revision } = s
  const { id } = project
  const directory = reportDir(store, id, revision)
  const { status, data: report } = loadReport(directory, revision, run)
  const { nodes } = indexProduct(project)
  const { starts, shared, setbacks } = priorities(project, nodes)
  const step = report && progress(s, report)
  const check = step?.checked?.at === report?.at ? step?.checked : undefined
  const inspected = new Set(step?.critique?.inspected ?? [])
  const flags = new Map<string, Set<string>>()
  for (const issue of check?.issues ?? []) {
    if (!issue.key) continue
    const codes = flags.get(issue.key) ?? new Set<string>()
    codes.add(issue.code)
    flags.set(issue.key, codes)
  }

  const { snapshots, contacts, targets, summary } = groupCaptures(directory, nodes, report?.cases ?? [])
  const uninspected = (k: string) => !inspected.has(k)
  function priority(view: View) {
    if (starts.has(view.key)) return 0
    if (view.row?.status === 'failed') return 1
    if (setbacks.has(view.key)) return 2
    if (flags.has(view.key)) return 3
    return shared.has(view.key) ? 4 : 5
  }
  const sort = (a: View, b: View) =>
    priority(a) - priority(b) || Number(inspected.has(a.key)) - Number(inspected.has(b.key))
  for (const group of snapshots) group.sort(sort)
  contacts.sort((a, b) => sort(a[0], b[0]))
  const items = contacts.slice(offset, offset + limit).map((group) => {
    const { key, row, index, issue } = group[0]
    const keys = [...new Set(group.map((v) => v.key))]
    const pending = keys.filter(uninspected)
    const codes = new Set(keys.flatMap((k) => [...(flags.get(k) ?? [])]))
    return {
      key,
      directions: [...new Set(keys.map((k) => nodes.get(k)!.screen.direction))].slice(0, 8),
      start: keys.some((k) => starts.has(k)),
      possibleSetback: keys.some((k) => setbacks.has(k)),
      sharedTask: keys.some((k) => shared.has(k)),
      flags: [...codes],
      cases: group.length,
      failures: group.filter((v) => v.row?.status === 'failed').length,
      states: keys.length,
      examples: keys.slice(0, 6),
      uninspected: pending.length,
      uninspectedExamples: pending.slice(0, 6),
      target: row?.target,
      issue,
      image: images && attach(directory, group[0], images),
      snapshot: issue
        ? undefined
        : `snapshot ${id} --revision ${revision} --key ${key} --index ${index}` +
          (report?.run ? ' --run ' + report.run : ''),
    }
  })
  const missed = (set: Set<string>) => [...set].filter(uninspected).length
  return {
    id,
    revision,
    evidence: {
      status,
      scope: report?.scope,
      at: report?.at,
      run: report?.run,
      checksPassed: report?.ok,
      supplementalCases: report?.supplemental?.length ?? 0,
      openRegressions: report?.regressions?.length ?? 0,
    },
    summary: { directions: project.directions.length, ...summary },
    assessment: {
      method: step?.critique?.method ?? null,
      inspectedStates: inspected.size,
      imagesWithoutInspection: snapshots.filter((group) => group.every((v) => uninspected(v.key))).length,
      uninspectedStarts: missed(starts),
      uninspectedShared: missed(shared),
      uninspectedPossibleSetbacks: missed(setbacks),
    },
    audit: check
      ? { views: check.audited, counts: check.counts, codes: [...new Set(check.issues.map((i) => i.code))] }
      : null,
    system: systemSummary(project),
    targets: { total: targets.size, examples: [...targets.values()].slice(0, 12) },
    guidance:
      'Inspect the snapshots and test the task and setback in each direction. Reused pixels can be intentional. Settings describe requested captures, not verified localization. Inspection counts are reported by state, not per device. Supplemental runs are separate.',
    total: contacts.length,
    offset,
    items,
    nextOffset: offset + items.length < contacts.length ? offset + items.length : null,
  }
}
