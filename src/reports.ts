import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { z } from 'zod'
import type { Store } from './store.ts'
import type { check, QAResult } from './qa.ts'
import { digest, regular } from './store-history.ts'
import { revision, slug } from './validate.ts'

export const runId = z.string().uuid()
export function reportDir(store: Store, id: string, rev: string) {
  return join(store.root, 'reports', slug.parse(id), revision.parse(rev))
}
export function reportFor(store: Store, id: string, rev: string, run?: string) {
  const file = run ? 'run-' + runId.parse(run) + '.json' : 'report.json'
  const path = join(reportDir(store, id, rev), file)
  if (!existsSync(path)) return null
  regular(path)
  return JSON.parse(readFileSync(path, 'utf8'))
}

export type CheckReport = Awaited<ReturnType<typeof check>> & {
  revision: string
  baseline?: string
  scope: 'all' | 'affected' | 'subset'
}
type Run = CheckReport & { run: string; at: string }
function describeRun({ run, at, scope, ok, cases }: Run) {
  return { run, at, scope, ok, count: cases.length }
}
type Published = Run & {
  runs?: ReturnType<typeof describeRun>[]
  regressions?: QAResult[]
  supplemental?: QAResult[]
}

// Several forced runs may reuse a QA cache path. Archive the actual bytes by
// digest so a later capture cannot replace the image cited by a comment.
export function saveImage(directory: string, cache: string, path?: string) {
  if (!path) return
  const rel = relative(cache, path)
  if (!/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.png$/.test(rel)) throw Error('Invalid screenshot path')
  regular(path)
  const bytes = readFileSync(path)
  const file = digest(bytes) + '.png'
  const destination = join(directory, file)
  if (existsSync(destination)) {
    regular(destination)
    if (digest(readFileSync(destination)) !== file.slice(0, -4)) throw Error('Damaged report image')
  } else {
    // A concurrent writer of the same digest has the exact same bytes.
    const temp = join(directory, randomUUID() + '.tmp')
    writeFileSync(temp, bytes, { mode: 0o600, flag: 'wx' })
    renameSync(temp, destination)
  }
  return file
}
function viewId({ target: t }: QAResult) {
  return JSON.stringify([t.key, t.locale, t.theme, t.width, t.height, t.fontScale ?? 1])
}

function archive(directory: string, run: Run) {
  writeFileSync(join(directory, 'run-' + runId.parse(run.run) + '.json'), JSON.stringify(run), {
    flag: 'wx',
    mode: 0o600,
  })
}

// The project transaction serializes this short publication step with other
// publishers and human decisions. Checking the design happens outside the lock.
export function publishReport(store: Store, id: string, data: CheckReport) {
  const directory = reportDir(store, id, data.revision)
  mkdirSync(directory, { recursive: true })
  regular(directory, true)
  const previous: Published | null = reportFor(store, id, data.revision)
  let runs = previous?.runs ?? []
  if (previous?.cases && !previous.runs) {
    // Upgrade a 2.1 report in place on first write, retaining its original
    // verification timestamp and any active invitation.
    const legacy = { ...previous, run: randomUUID() }
    archive(directory, legacy)
    runs = [describeRun(legacy)]
    previous.run = legacy.run
  }
  const last = Date.parse(runs[0]?.at ?? '')
  const at = new Date(Math.max(Date.now(), Number.isFinite(last) ? last + 1 : 0)).toISOString()
  const run: Run = { ...data, run: randomUUID(), at }
  archive(directory, run)
  const priorFull = previous?.cases && previous.scope !== 'subset' && data.scope === 'subset'
  const base: Run = priorFull ? reportFor(store, id, data.revision, previous.run) : run
  if (!base) throw Error('Missing archived review report. Run a complete check to rebuild it.')

  // A successful spot check leaves the broader invitation untouched. A
  // failed spot check remains blocking until that exact view is retested.
  const regressions = new Map((previous?.regressions ?? []).map((item) => [viewId(item), item]))
  for (const row of run.cases) regressions.delete(viewId(row))
  if (run.scope === 'subset')
    for (const row of run.cases) if (row.status === 'failed') regressions.set(viewId(row), row)
  const supplemental = new Map((previous?.supplemental ?? []).map((item) => [viewId(item), item]))
  for (const row of run.cases) {
    if (row.status === 'passed' && run.scope === 'subset') supplemental.set(viewId(row), row)
    else supplemental.delete(viewId(row))
  }
  const open = [...regressions.values()]
  const extra = open.filter((item) => !base.cases.includes(item))
  const published: Published = {
    ...base,
    ok: base.ok && !open.length,
    findings: [
      ...base.findings,
      ...extra.flatMap((item) => item.findings.map((f) => ({ ...f, key: item.key }))),
    ],
    runs: [describeRun(run), ...runs],
    regressions: open,
    supplemental: [...supplemental.values()],
  }
  const temp = join(directory, randomUUID() + '.tmp')
  writeFileSync(temp, JSON.stringify(published), { mode: 0o600, flag: 'wx' })
  renameSync(temp, join(directory, 'report.json'))
  return { ...run, directory, reviewBlocked: !published.ok || published.scope === 'subset' }
}
