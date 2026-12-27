import { readFileSync, writeFileSync, copyFileSync, mkdirSync, existsSync, renameSync } from 'node:fs'
import { resolve, join, relative } from 'node:path'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { Source, Target, Project } from './types.ts'
import type { Summary, Coverage } from './store-types.ts'
import type { Store } from './store.ts'
import { readSource, slug, revision, exportSource, schema, sourceFrom, targetSchema } from './validate.ts'

export const base = resolve(import.meta.dirname, '..')
export const dataRoot = resolve(process.env.FORMA_HOME || join(base, '.forma'))
export const keyOf = (screen: string, state: string) => screen + '/' + state
export function describe(p: Project, key: string) {
  const [sid, st] = key.split('/')
  const screen = p.screens.find((a) => a.id === sid)
  const state = screen?.states.find((a) => a.id === st)
  if (!screen || !state) throw Error('Unknown screen/state ' + key)
  const direction = p.directions.find((d) => d.id === screen.direction)!
  return { screen, state, direction }
}
export function reportDir(store: Store, id: string, rev: string) {
  return join(store.root, 'reports', slug.parse(id), revision.parse(rev))
}
export function reportFor(store: Store, id: string, rev: string) {
  const path = join(reportDir(store, id, rev), 'report.json')
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null
}
export const allKeys = (p: Project) => p.screens.flatMap((s) => s.states.map((st) => keyOf(s.id, st.id)))
export function coverageTotals(rows: Coverage[]) {
  const ret: Record<string, Record<string, number>> = Object.create(null)
  for (const row of rows) {
    const counts = (ret[row.platform] ??= {
      required: 0,
      passed: 0,
      failed: 0,
      missing: 0,
      linked: 0,
      unknown: 0,
      stale: 0,
      excluded: 0,
    })
    counts[row.status]++
    if (row.status !== 'excluded') counts.required++
  }
  return ret
}
export function resume(r: Summary) {
  const { project: p, revision, latest, selected, comments, approvals, reviews, history, handoffApproved } = r
  const ids = new Set(p.screens.filter((s) => !selected || s.direction === selected).map((s) => s.id))
  const open = comments.filter((c) => !c.resolved)
  const review = reviews.find((x) => x.revision === revision)
  const next =
    revision !== latest
      ? 'Inspect history only. Resume latest to edit.'
      : open.length
        ? 'Read pending comments before revising.'
        : !selected
          ? 'Present directions for a creative decision.'
          : handoffApproved
            ? 'Approved for handoff. Inspect implementation gaps.'
            : review
              ? 'Review requested. Await the reviewer.'
              : 'Expand or check the selected design, then request review.'
  return {
    id: p.id,
    name: p.name,
    brief: p.brief,
    revision,
    latest,
    selected,
    handoffApproved,
    directions: p.directions.map(({ id, name, start, rationale, recommended }) => ({
      id,
      name,
      start,
      rationale,
      recommended,
    })),
    decisions: p.decisions,
    scenarios: p.scenarios,
    screens: p.screens.length,
    states: allKeys(p).length,
    coverage: coverageTotals(r.coverage.filter((x) => ids.has(x.key.split('/')[0]))),
    pending: open.length,
    comments: open
      .slice(0, 8)
      .map(({ id, body, anchor, revision, stale }) => ({ id, body, anchor, revision, stale })),
    approvals: approvals.slice(0, 3),
    latestReview: review,
    changes: history.slice(0, 3).map((x) => ({ ...x, changed: x.changed.slice(0, 12) })),
    next,
  }
}
export async function preflight(src: Source) {
  const { compile } = await import('./render.ts')
  const { signatures } = await import('./qa-graph.ts')
  return signatures(src, await compile(src))
}
export async function runCheck(
  store: Store,
  id: string,
  rev: string,
  targets: Target[],
  baseline?: string,
  force = false,
) {
  const { check } = await import('./qa.ts')
  const directory = reportDir(store, id, rev)
  const source = store.source(id, rev)
  for (const t of targets) describe(source.project, targetSchema.parse(t).key)
  const prev = baseline ? store.source(id, revision.parse(baseline)) : undefined
  mkdirSync(directory, { recursive: true })
  const cache = join(store.root, 'cache', id)
  const result = await check(source, targets, cache, { baseline: prev, force, selective: !!prev })
  const local = (path?: string) => {
    if (!path) return
    const rel = relative(cache, path)
    if (rel.startsWith('..') || !path.endsWith('.png')) throw Error('Invalid screenshot path')
    const name = rel.replaceAll('/', '-')
    if (!/^[a-zA-Z0-9_.-]+$/.test(name)) throw Error('Invalid screenshot path')
    if (!existsSync(join(directory, name))) copyFileSync(path, join(directory, name))
    return name
  }
  const cases = result.cases.map((c) => ({ ...c, screenshot: local(c.screenshot), diff: local(c.diff) }))
  const artifact = {
    ...result,
    cases,
    baseline,
    revision: rev,
    at: new Date().toISOString(),
    scope: targets.length ? 'subset' : baseline ? 'affected' : 'all',
  }
  const tmp = join(directory, randomUUID() + '.tmp')
  writeFileSync(tmp, JSON.stringify(artifact))
  renameSync(tmp, join(directory, 'report.json'))
  return { ...artifact, directory }
}
const common = { id: slug, revision: revision.optional() }
const write = { id: slug, revision }
const note = z.string().min(1).max(6000)
const page = {
  offset: z.number().int().nonnegative().optional(),
  limit: z.number().int().min(1).max(100).optional(),
}
const request = z
  .string()
  .regex(/^[a-zA-Z0-9_-]{1,100}$/)
  .optional()
export const ops = {
  list: ['List local projects and current revisions.', {}],
  schema: ['Get the manifest JSON schema and authoring contract.', {}],
  resume: ['Get a compact brief, coverage, open feedback and next creative checkpoint.', common],
  inspect: [
    'Read one state and its context or a filtered page of the screen catalog.',
    {
      ...common,
      key: z.string().optional(),
      flow: z.string().optional(),
      direction: slug.optional(),
      component: slug.optional(),
      ...page,
    },
  ],
  feedback: ['Read queued and resolved comments and replies.', { ...common, ...page }],
  history: ['Read a page of revision history.', { ...common, ...page }],
  coverage: [
    'Inspect implementation evidence by state or platform.',
    {
      ...common,
      ...page,
      key: z.string().optional(),
      platform: z.string().optional(),
      status: z.string().optional(),
    },
  ],
  read: [
    'Read project file names or the text of one source file.',
    { ...common, file: z.string().optional() },
  ],
  create: [
    'Create a project from a source folder, or a map of UTF-8 files.',
    { from: z.string().optional(), files: z.record(z.string(), z.string()).optional(), request },
  ],
  propose: [
    'Publish a validated new draft against the exact base revision. Pass a complete folder or an edited file map. Set reopen for a new creative checkpoint.',
    {
      ...write,
      reopen: z.boolean().optional(),
      from: z.string().optional(),
      files: z.record(z.string(), z.string().nullable()).optional(),
      message: note,
      request,
    },
  ],
  restore: ['Restore an earlier revision as a new draft.', { ...write, to: revision, request }],
  checkout: ['Copy project source into a new directory for drafting.', { ...common, out: z.string() }],
  review: ['Request human review of an exact revision.', { ...write, note }],
  reply: [
    'Reply to a thread with an explanation and optionally resolve it.',
    { ...write, comment: z.string(), note, resolve: z.boolean().optional() },
  ],
  check: [
    'Render and test named states or all states. Optional baseline compares affected states.',
    {
      ...common,
      targets: z.array(targetSchema).optional(),
      baseline: revision.optional(),
      force: z.boolean().optional(),
    },
  ],
  snapshot: [
    'Get a checked preview image for a screen/state, optionally a pixel comparison.',
    {
      ...common,
      key: z.string(),
      index: z.number().int().nonnegative().optional(),
      kind: z.enum(['screenshot', 'diff']).optional(),
    },
  ],
  report: ['Read the latest QA run and paths to screenshots and comparisons.', { ...common, ...page }],
  record: [
    'Import observed app evidence. Do not infer app tests from preview results.',
    {
      ...write,
      rows: z
        .array(
          z.object({
            key: z.string(),
            platform: z.string(),
            kind: z.enum(['link', 'behavior', 'visual', 'release']),
            status: z.enum(['linked', 'passed', 'failed', 'missing', 'stale', 'excluded']),
            artifact: z.string(),
            build: z.string(),
            environment: z.string().optional(),
            note: z.string().optional(),
            at: z.string().optional(),
            image: z.string().optional(),
          }),
        )
        .min(1),
    },
  ],
  handoff: [
    'Export an exact, human-approved design revision to a new directory.',
    { ...write, out: z.string() },
  ],
  backup: [
    'Back up one project with its source, history, feedback and evidence.',
    { id: slug, out: z.string() },
  ],
  recover: ['Recover a project into an empty slot from backup.', { from: z.string() }],
} as const
export type Operation = keyof typeof ops
export async function execute(
  store: Store,
  op: Operation,
  input: unknown,
  access: (s: string) => string = resolve,
) {
  if (!Object.hasOwn(ops, op)) throw Error('Unknown operation ' + op)
  const a: any = z.strictObject(ops[op][1]).parse(input)
  const { id, revision: rev } = a
  const select = <T>(items: T[]) => ({
    total: items.length,
    offset: a.offset ?? 0,
    items: items.slice(a.offset ?? 0, (a.offset ?? 0) + (a.limit ?? 24)),
  })
  switch (op) {
    case 'list':
      return store.list()
    case 'schema':
      return {
        manifest: z.toJSONSchema(schema),
        props: readFileSync(join(base, 'src/types.ts'), 'utf8'),
        entry:
          'App.tsx default React export. Use data-id for anchors. Screen/state keys have the form screen-id/state-id.',
      }
    case 'create':
    case 'propose': {
      if (!!a.from === !!a.files) throw Error('Provide one of --from or --files')
      let src: Source
      if (a.from) src = readSource(access(a.from))
      else {
        const files = Object.assign(Object.create(null), op === 'propose' ? store.source(id, rev).files : {})
        for (const [key, data] of Object.entries(a.files)) {
          if (data === null) delete files[key]
          else files[key] = Buffer.from(String(data))
        }
        src = sourceFrom(files)
      }
      const signatures = await preflight(src)
      return op === 'create'
        ? store.create(src, a.request || randomUUID(), signatures)
        : store.propose(id, rev, src, a.message, a.request || randomUUID(), signatures, a.reopen)
    }
    case 'recover':
      return store.recover(access(a.from))
    case 'backup':
      return store.backup(id, access(a.out))
    case 'checkout':
      return { path: exportSource(store.source(id, rev), access(a.out)) }
    case 'restore':
      return store.restore(id, rev, a.to, a.request || randomUUID())
    case 'review':
      return store.requestReview(id, rev, a.note)
    case 'reply':
      return store.reply(id, a.comment, rev, a.note, !!a.resolve)
    case 'record': {
      const entries = a.rows.map(({ image, ...e }: any) =>
        image ? { ...e, asset: readFileSync(access(image)) } : e,
      )
      return store.record(id, rev, entries)
    }
    case 'handoff':
      return store.handoff(id, rev, access(a.out))
    case 'read': {
      const { files } = store.source(id, rev)
      if (!a.file) return Object.keys(files)
      if (!Object.hasOwn(files, a.file) || !/[.](?:tsx?|jsx?|md|txt|css|json|svg)$/.test(a.file))
        throw Error('Select a known text source')
      return files[a.file].toString('utf8')
    }
  }
  const s = store.summary(id, rev)
  const p = s.project
  switch (op) {
    case 'resume':
      return resume(s)
    case 'history':
      return select(s.history)
    case 'feedback':
      return select(s.comments)
    case 'coverage':
      return select(
        s.coverage.filter(
          (c) =>
            (!a.key || c.key === a.key) &&
            (!a.platform || a.platform === c.platform) &&
            (!a.status || a.status === c.status),
        ),
      )
    case 'snapshot': {
      describe(p, a.key)
      const saved = reportFor(store, id, s.revision)
      const row = saved?.cases.filter((r: Target) => r.key === a.key)[a.index ?? 0]
      const file = row?.[a.kind || 'screenshot']
      if (!file || !/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*[.]png$/.test(file))
        throw Error('No matching image. Run check with this target first.')
      return {
        key: row.key,
        revision: s.revision,
        target: row.target,
        path: join(reportDir(store, id, s.revision), file),
      }
    }
    case 'inspect': {
      if (!a.key)
        return select(
          p.screens.filter(
            (d) =>
              (!a.direction || d.direction === a.direction) &&
              (!a.flow || d.flow === a.flow) &&
              (!a.component || d.components?.includes(a.component)),
          ),
        )
      const { screen, state, direction } = describe(p, a.key)
      const report = reportFor(store, id, s.revision)
      const preview = report
        ? {
            directory: reportDir(store, id, s.revision),
            cases: report.cases.filter((r: Target) => r.key === a.key),
            findings: report.findings.filter((r: Target) => r.key === a.key),
          }
        : undefined
      return {
        preview,
        screen: { ...screen, states: screen.states.map((s) => s.id) },
        state,
        direction,
        system: p.system,
        decisions: p.decisions,
        comments: s.comments.filter((c) => c.anchor.key === a.key),
        coverage: s.coverage.filter((c) => c.key === a.key),
      }
    }
    case 'check':
    case 'report': {
      const report =
        op === 'check'
          ? await runCheck(store, id, s.revision, a.targets ?? [], a.baseline, !!a.force)
          : reportFor(store, id, s.revision)
      if (!report) return { checked: false }
      const { cases, findings, groups, affected, removed, ...rest } = report
      return {
        ...rest,
        directory: reportDir(store, id, s.revision),
        cases: select(cases),
        findings: select(findings),
        groups: select(groups),
        affected: select(affected),
        removed: select(removed),
      }
    }
  }
}
