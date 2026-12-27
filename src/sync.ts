import { existsSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, relative, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import type { Store } from './store.ts'
import type { Coverage, EvidenceInput } from './store-types.ts'
import { assert, regular } from './store-history.ts'
import { current, record, summary } from './store-records.ts'
import { revision, slug } from './validate.ts'
import {
  child,
  mapInventory,
  mappingSchema,
  platforms,
  readBounded,
  scanRepository,
  type Binding,
  type Mapped,
  type Platform,
  type Unit,
} from './sync-inventory.ts'
import { loadResults } from './sync-results.ts'

const path = z.string().min(1).max(4096)
const page = {
  platform: platforms,
  out: path.optional(),
  offset: z.number().int().min(0).default(0),
  limit: z.number().int().min(1).max(100).default(24),
}
const common = { ...page, from: path, mapping: path.optional() }
export const syncOps = {
  inventory: [
    'Read a local UI inventory without running the app. Optionally match an existing design.',
    { ...common, id: slug.optional(), revision: revision.optional() },
  ],
  'sync-app': [
    'Compare a local app with the design and optionally apply bounded, revision-pinned evidence.',
    {
      ...common,
      id: slug,
      revision,
      build: z.string().trim().min(1).max(500),
      results: path.optional(),
      mode: z.enum(['preview', 'apply']).default('preview'),
    },
  ],
  'app-baseline': [
    'Read the preserved app inventory before redesign or after the last sync.',
    { ...page, id: slug, mode: z.enum(['baseline', 'latest']).default('baseline') },
  ],
} as const

type Snapshot = ReturnType<typeof scanRepository> & {
  id?: string
  revision?: string
  build?: string
  platform: Platform
  bindings: Binding[]
  mappings: Mapped[]
  captured?: string
  evidence?: EvidenceInput[]
}
type Observation = EvidenceInput & { asset?: Buffer }
function delta(now: Snapshot, old: Snapshot | undefined) {
  if (!old) return null
  const files = new Map(old.files.map((f) => [f.file, f.hash])),
    added: string[] = [],
    changed: string[] = []
  for (const f of now.files) {
    if (!files.has(f.file)) added.push(f.file)
    else if (files.get(f.file) !== f.hash) changed.push(f.file)
    files.delete(f.file)
  }
  const identity = (m: Mapped) =>
    JSON.stringify([m.signature, m.confidence, m.file, m.symbol, m.tests, m.missing])
  const states = new Map(old.mappings.map((m) => [m.key, identity(m)]))
  const affected = now.mappings
    .filter((m) => !states.has(m.key) || states.get(m.key) !== identity(m))
    .map((m) => m.key)
  for (const row of now.mappings) states.delete(row.key)
  const routes = (snapshot: Snapshot) => new Set(snapshot.files.flatMap((u) => u.routes))
  const oldRoutes = routes(old),
    currentRoutes = routes(now)
  const tokens = (snapshot: Snapshot) =>
    new Set(snapshot.files.flatMap((u) => u.tokens.map((t) => t.name + '=' + t.value)))
  const oldTokens = tokens(old),
    currentTokens = tokens(now)
  const subtract = (from: Set<string>, other: Set<string>) =>
    [...from].filter((token) => !other.has(token)).sort()
  return {
    added,
    changed,
    removed: [...files.keys()],
    affected,
    retired: [...states.keys()],
    revision: old.revision,
    build: old.build,
    digest: old.digest,
    routes: { added: subtract(currentRoutes, oldRoutes), removed: subtract(oldRoutes, currentRoutes) },
    tokens: { added: subtract(currentTokens, oldTokens), removed: subtract(oldTokens, currentTokens) },
  }
}
function navigation(files: Unit[]) {
  const destinations = new Map<string, Set<string>>()
  for (const u of files)
    for (const route of [...u.routes, ...u.screens]) {
      if (!destinations.has(route)) destinations.set(route, new Set())
      destinations.get(route)!.add(u.file)
    }
  return files.flatMap((u) =>
    u.navigatesTo.map((to) => ({
      from: u.file,
      to,
      candidates: [...(destinations.get(to) ?? [])].slice(0, 8),
    })),
  )
}
function totals(files: Unit[]) {
  const count = (key: keyof Omit<Unit, 'file' | 'hash'>) =>
    files.reduce((total, u) => total + u[key].length, 0)
  return {
    files: files.length,
    screens: count('screens'),
    components: count('components'),
    routes: count('routes'),
    navigation: count('navigatesTo'),
    tokens: count('tokens'),
  }
}
function present(
  snapshot: Snapshot,
  a: any,
  output: string | undefined,
  extra: object = {},
  observations: Observation[] = [],
) {
  const { files, mappings, bindings, evidence = [], ...meta } = snapshot
  const flows = navigation(files)
  const actions = observations.map(({ asset, ...observation }) => observation)
  const info = {
    ...meta,
    totals: {
      ...totals(files),
      states: mappings.length,
      linked: mappings.filter((m) => m.signature).length,
      actions: actions.length,
    },
    ...extra,
  }
  if (output)
    writeFileSync(
      output,
      JSON.stringify({ ...info, files, mappings, bindings, flows, evidence, actions }, null, 2) + '\n',
      { flag: 'wx', mode: 0o600 },
    )
  const slice = <T>(rows: T[]) => rows.slice(a.offset, a.offset + a.limit)
  return {
    ...info,
    out: output,
    offset: a.offset,
    files: slice(files),
    mappings: slice(mappings),
    actions: slice(actions),
    flows: slice(flows),
    evidence: slice(evidence),
  }
}
function load(db: DatabaseSync, platform: Platform) {
  if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='app_snapshots'").get()) return
  const row = db.prepare('SELECT baseline,latest FROM app_snapshots WHERE platform=?').get(platform)
  if (row)
    return {
      baseline: JSON.parse(String(row.baseline)) as Snapshot,
      latest: JSON.parse(String(row.latest)) as Snapshot,
    }
}
function reconcile(
  snapshot: Snapshot,
  previous: Snapshot | undefined,
  coverage: Coverage[],
  imported: Observation[],
) {
  const cells = new Map(coverage.filter((c) => c.platform === snapshot.platform).map((c) => [c.key, c]))
  const before = new Map(previous?.mappings.map((m) => [m.key, m]))
  const actions: Observation[] = []
  const tests = new Map(imported.map((item) => [item.key + '/' + item.kind, item]))
  for (const mapping of snapshot.mappings) {
    const key = mapping.key,
      cell = cells.get(key)!,
      old = before.get(key)
    if (cell.status === 'excluded') continue
    const append = (observation: Observation) => {
      const prior = cell[observation.kind]
      if (prior?.status === 'excluded') return
      if (
        prior &&
        (!prior.stale || observation.status === 'stale') &&
        prior.status === observation.status &&
        prior.build === observation.build &&
        prior.artifact === observation.artifact &&
        prior.note === observation.note &&
        prior.environment === observation.environment
      )
        return
      actions.push(observation)
    }
    const missing = !mapping.signature
    if (!mapping.file && !old?.file && !cell.link?.note?.startsWith('App sync')) continue
    const base = {
      key,
      platform: snapshot.platform,
      build: snapshot.build!,
      artifact: mapping.file ?? old?.file ?? cell.link?.artifact ?? 'missing-source',
    }
    const reason = missing
      ? 'App sync missing source or state binding'
      : 'App sync ' + mapping.confidence + ' source ' + mapping.signature
    append({ ...base, kind: 'link', status: missing ? 'missing' : 'linked', note: reason })
    for (const kind of ['behavior', 'visual', 'release'] as const) {
      const item = tests.get(key + '/' + kind)
      if (item) {
        append(item)
        continue
      }
      const previousCheck = cell[kind]
      if (
        previousCheck &&
        (missing ||
          old?.signature !== mapping.signature ||
          previousCheck.build !== snapshot.build ||
          previousCheck.status === 'missing')
      ) {
        append({
          ...base,
          kind,
          status: missing ? 'missing' : 'stale',
          note: missing ? reason : 'App sync requires fresh ' + kind + ' evidence',
        })
      }
    }
  }
  return actions
}

export async function syncOperation(store: Store, op: string, input: any, access: (s: string) => string) {
  assert(Object.hasOwn(syncOps, op), 'Unknown sync operation')
  const a: any = z.strictObject(syncOps[op as keyof typeof syncOps][1]).parse(input)
  const out = a.out ? access(a.out) : undefined
  if (out) {
    assert(!existsSync(out) && out.endsWith('.json'), 'Choose an unused .json report path')
    const parent = realpathSync(dirname(out))
    const first = relative(realpathSync(store.root), parent).split(sep)[0]
    assert(!['projects', 'reports', 'cache'].includes(first), 'Keep reports outside the project database')
    if (a.from) {
      const dest = relative(realpathSync(access(a.from)), parent)
      assert(dest === '..' || dest.startsWith('..' + sep), 'Choose a report path outside the app')
    }
  }
  const platform: Platform = a.platform
  const inventory = op === 'app-baseline' ? undefined : scanRepository(access(a.from), platform)
  const explicit: Binding[] | undefined = a.mapping
    ? mappingSchema.parse(JSON.parse(readBounded(access(a.mapping)).toString())).bindings
    : undefined
  if (!a.id) {
    assert(!a.revision && !explicit, 'Matching a revision or mapping requires a project')
    return present({ ...inventory!, platform, mappings: [], bindings: [] }, a, out)
  }
  const apply = op === 'sync-app' && a.mode === 'apply'
  const dbFile = child(store.root, 'projects/' + a.id + '/records.sqlite')
  regular(dbFile)
  const db = new DatabaseSync(dbFile, { readOnly: !apply, timeout: 10000 })
  try {
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON; ' + (apply ? 'BEGIN IMMEDIATE' : 'BEGIN'))
    const saved = load(db, platform)
    if (op === 'app-baseline') {
      assert(saved, 'No saved inventory. Run sync-app --mode apply first.')
      return present(a.mode === 'latest' ? saved.latest : saved.baseline, a, out, { mode: a.mode })
    }
    const row = op === 'sync-app' ? current(db, a.revision) : undefined
    const state = summary(db, a.revision)
    assert(
      state.project.id === a.id && state.project.platforms.includes(platform),
      'Project does not target this platform',
    )
    const keys = new Set(state.coverage.filter((c) => c.platform === platform).map((c) => c.key))
    const bindings = explicit ?? saved?.latest.bindings.filter((b) => keys.has(b.key)) ?? []
    const mappings = mapInventory(inventory!.files, state.project, platform, bindings)
    const snapshot: Snapshot = {
      ...inventory!,
      id: a.id,
      revision: state.revision,
      platform,
      build: a.build,
      bindings,
      mappings,
    }
    const comparisons = {
      sinceBaseline: delta(snapshot, saved?.baseline),
      sinceLast: delta(snapshot, saved?.latest),
    }
    if (!row) return present(snapshot, a, out, comparisons)
    const imported = a.results
      ? loadResults(access(a.results), {
          root: store.root,
          id: a.id,
          revision: state.revision,
          platform,
          build: a.build,
          digest: snapshot.digest,
          mappings,
        })
      : undefined
    // An unchanged report cannot verify a different source tree under the same build ID.
    const provenance = imported?.provenance
    if (
      provenance &&
      db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='app_runs'").get()
    ) {
      const prior = db
        .prepare('SELECT digest FROM app_runs WHERE platform=? AND build=? AND provenance=?')
        .get(platform, a.build, provenance)
      assert(
        !prior || prior.digest === snapshot.digest,
        'Source changed after this report. Rerun with a new build ID.',
      )
    }
    const actions = reconcile(snapshot, saved?.latest, state.coverage, imported?.observations ?? [])
    snapshot.evidence = imported?.observations.map(({ asset, ...item }) => item) ?? []
    if (apply) {
      db.exec(
        'CREATE TABLE IF NOT EXISTS app_snapshots(platform TEXT PRIMARY KEY, baseline TEXT NOT NULL, latest TEXT NOT NULL) STRICT',
      )
      if (provenance) {
        db.exec(
          'CREATE TABLE IF NOT EXISTS app_runs(platform TEXT, build TEXT, provenance TEXT, digest TEXT, PRIMARY KEY(platform,build,provenance)) STRICT',
        )
        db.prepare('INSERT OR IGNORE INTO app_runs(platform,build,provenance,digest) VALUES(?,?,?,?)').run(
          platform,
          a.build,
          provenance,
          snapshot.digest,
        )
      }
      snapshot.captured = new Date().toISOString()
      const json = JSON.stringify(snapshot)
      db.prepare(
        'INSERT INTO app_snapshots(platform,baseline,latest) VALUES(?,?,?) ON CONFLICT(platform) DO UPDATE SET latest=excluded.latest',
      ).run(platform, json, json)
      for (const action of actions) record(db, row, action)
    }
    const report = present(
      snapshot,
      a,
      out,
      {
        ...comparisons,
        mode: a.mode,
        trust: imported?.trust ?? 'static-source',
        tests: imported?.tests,
        visuals: imported?.visuals,
      },
      actions,
    )
    db.exec('COMMIT')
    return report
  } finally {
    db.close()
  }
}
