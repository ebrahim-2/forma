import { z } from 'zod'
import type { Store } from './store.ts'
import type { Project, Source, Target } from './types.ts'
import { slug, stateKey, view } from './validate.ts'
import { inspectJourney, type Frame } from './journey-lab-observe.ts'
import { explore, plans, type Branch } from './journey-lab-run.ts'
import type { Browser } from 'playwright'
import type { Bundle } from './render.ts'

export const journeyArgs = {
  direction: slug.optional(),
  key: stateKey.optional(),
  ...view,
  limit: z
    .number()
    .int()
    .min(1)
    .max(30)
    .optional()
    .describe('Maximum states to sample, interleaved across directions. Default 12.'),
}
const schema = z.strictObject(journeyArgs)
export type JourneyOptions = z.input<typeof schema>
type Candidate = { key: string; direction: string; preferred?: string; rank: number; match: string }
type Structure = { controls: string[]; regions: string[]; geometry: string[]; limited: boolean }
type Observation = {
  key: string
  direction: string
  structure?: Structure
  branches: Branch[]
  note?: string
}

// A saved action is only a ranking hint. Never execute an authored selector,
// supplied value or arbitrary command from the project metadata.
function candidates(project: Project, options: JourneyOptions) {
  const starts = new Map(project.directions.map((d) => [d.id, d.start]))
  const groups = new Map<string, Candidate[]>()
  for (const screen of project.screens) {
    const direction = screen.direction
    if (options.direction && direction !== options.direction) continue
    const group = groups.get(direction) ?? []
    const suffix =
      screen.id === direction
        ? ''
        : screen.id.startsWith(direction + '-')
          ? screen.id.slice(direction.length + 1)
          : screen.id
    for (const state of screen.states) {
      const key = screen.id + '/' + state.id
      if (options.key && key !== options.key) continue
      const preferred = state.steps?.find((step) => step.click)?.click
      const start = starts.get(direction) === key
      const rank = start
        ? 100
        : state.steps?.some((step) => step.fill)
          ? 90
          : /filter|search|report|form|query|choose|edit|select|list|checkout|review|confirm|preferences|sort/i.test(
                key + ' ' + preferred,
              )
            ? 80
            : Math.min(20, state.next?.length ?? 0)
      group.push({ direction, key, rank, preferred, match: start ? 'start' : suffix + '/' + state.id })
    }
    if (group.length) groups.set(direction, group)
  }
  if (!groups.size) throw Error('No matching direction and state in this revision.')
  const queue = [...groups.values()].map((group) => group.sort((a, b) => b.rank - a.rank))
  const result: Candidate[] = []
  const limit = options.limit ?? 12
  for (let i = 0; result.length < limit; i++) {
    const count = result.length
    for (const group of queue) {
      if (group[i]) result.push(group[i])
      if (result.length === limit) break
    }
    if (count === result.length) break
  }
  return { sample: result, available: queue.reduce((n, x) => n + x.length, 0) }
}

function shape(frame: Frame): Structure {
  return {
    controls: frame.controls.map((c) => c.kind),
    geometry: frame.controls.map((c) => c.geometry),
    regions: frame.regions,
    limited: frame.limited,
  }
}

function compare(sample: Candidate[], rows: Observation[]) {
  const pairs = []
  const matches = new Map(sample.map((row) => [row.key, row.match]))
  const route = (row: Observation) =>
    row.branches
      .filter((b) => b.interruption === 'return')
      .map((b) => [
        b.mode,
        b.path.map(
          (key) =>
            matches.get(key) ??
            (key.startsWith(row.direction + '-') || key.startsWith(row.direction + '/')
              ? key.slice(row.direction.length)
              : key),
        ),
      ])
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
  for (const [i, a] of rows.entries()) {
    for (const b of rows.slice(i + 1)) {
      if (
        !a.structure ||
        !b.structure ||
        a.direction === b.direction ||
        matches.get(a.key) !== matches.get(b.key)
      )
        continue
      const aTrips = route(a),
        bTrips = route(b)
      const controls = same(a.structure.controls, b.structure.controls)
      const regions = same(a.structure.regions, b.structure.regions)
      const geometry = controls && same(a.structure.geometry, b.structure.geometry)
      const returns =
        aTrips.length && bTrips.length ? (same(aTrips, bTrips) ? 'same' : 'different') : 'unverified'
      const candidate =
        controls &&
        regions &&
        geometry &&
        !a.structure.limited &&
        !b.structure.limited &&
        a.structure.controls.length > 0
      pairs.push({
        keys: [a.key, b.key],
        sameControls: controls,
        sameRegions: regions,
        samePlacement: geometry,
        returns,
        inspect: candidate
          ? 'Matching control layout. Check whether the decision and recovery are intentionally shared.'
          : 'Inspect how the person chooses and recovers. Structural differences alone do not establish a better journey.',
      })
      if (pairs.length === 60) return pairs
    }
  }
  return pairs
}

async function scan(
  browser: Browser,
  source: Source,
  bundle: Bundle,
  candidate: Candidate,
  target: Required<Target>,
  keys: Set<string>,
  budget: number,
) {
  const { createPage } = await import('./qa-browser.ts')
  const { documentFor } = await import('./render.ts')
  const worker = await createPage(browser)
  const { direction, key, preferred } = candidate
  const row: Observation = { key, direction, branches: [] }
  const markup = documentFor(source, target, bundle)
  let timer: ReturnType<typeof setTimeout> | undefined
  async function run() {
    const load = async () => {
      const page = await worker.load(markup, target.width, target.height, target.theme)
      const initial = await inspectJourney(page, keys, worker.errors)
      if (initial.key !== key) throw Error('Unstable starting state')
      return { page, initial }
    }
    const first = await load()
    row.structure = shape(first.initial)
    const attempts = plans(first.initial, preferred)
    if (!attempts.length)
      row.note = 'No supported editable control or detail action. This state has no verified detour.'
    for (const [i, attempt] of attempts.entries()) {
      const { page, initial } = i ? await load() : first
      row.branches.push(await explore(page, target, initial, attempt, keys, worker.errors, preferred))
    }
  }
  try {
    await Promise.race([
      run(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Error('timeout')), budget)
      }),
    ])
    return row
  } catch {
    return {
      key,
      direction,
      branches: [],
      note: 'Preview unavailable, unstable or over time budget. Run a focused check.',
    } as Observation
  } finally {
    clearTimeout(timer)
    await worker.close()
  }
}

export async function journeyLab(store: Store, id: string, revision: string, args: JourneyOptions = {}) {
  const options = schema.parse(args)
  const source = store.source(id, revision)
  const { sample, available } = candidates(source.project, options)
  const { compile, resolveTarget } = await import('./render.ts')
  const { launch } = await import('./qa-browser.ts')
  const { direction, key, limit, ...settings } = options
  const targets = sample.map((c) => resolveTarget(source, { ...settings, key: c.key }).target)
  const keys = new Map<string, Set<string>>()
  for (const s of source.project.screens) {
    const set = keys.get(s.direction) ?? new Set<string>()
    for (const state of s.states) set.add(s.id + '/' + state.id)
    keys.set(s.direction, set)
  }
  const bundle = await compile(source)
  const browser = await launch()
  const rows: Observation[] = []
  const until = Date.now() + 45000
  try {
    for (const [i, c] of sample.entries()) {
      const budget = Math.min(7000, until - Date.now())
      if (budget <= 0) break
      rows.push(await scan(browser, source, bundle, c, targets[i], keys.get(c.direction)!, budget))
    }
  } finally {
    await browser.close()
  }
  const branches = rows.flatMap((row) => row.branches)
  const summary = {
    available,
    scanned: rows.length,
    tested: branches.length,
    detours: branches.filter((b) => b.interruption === 'return').length,
    changed: branches.filter((b) => b.outcome === 'changed').length,
    preserved: branches.filter((b) => b.outcome === 'preserved').length,
    inconclusive: branches.filter((b) => b.outcome === 'inconclusive').length,
    untested: rows.filter((r) => !r.branches.length).length,
    timedOut: rows.length < sample.length,
  }
  return {
    id,
    revision,
    summary,
    comparisons: compare(sample, rows),
    observations: rows.map(({ structure, ...row }, i) => ({
      ...row,
      target: targets[i],
      ...(structure
        ? {
            structure: {
              controls: structure.controls.length,
              regions: structure.regions,
              limited: structure.limited,
              kinds: Object.fromEntries(
                [...new Set(structure.controls)].map((kind) => [
                  kind,
                  structure.controls.filter((k) => k === kind).length,
                ]),
              ),
            },
          }
        : {}),
    })),
    scope:
      'Offline Chromium sample. Controls and routes are inferred. Compare intended resets with observed changes before promoting a replay to simulation.json. No user preference, live service or native behavior is established.',
  }
}
