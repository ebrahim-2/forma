import { homeProject } from './home.ts'
import { saveLayout } from './layout-store.ts'
import type { WorkEntry } from './work-journal.ts'
import { reportFor, publishReport, type CheckReport } from './reports.ts'
import { permissions, workScope, choiceId, progress, validateContribution } from './pipeline.ts'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { libraryRoot, inboxId } from './desktop.ts'
import { DatabaseSync } from 'node:sqlite'
import { anchorSchema } from './validate.ts'
import type { Anchor, Source } from './types.ts'
import type { EvidenceInput, Summary } from './store-types.ts'
import {
  assert,
  commit,
  digest,
  initHistory,
  prepare,
  publishDirectory,
  readHistory,
  regular,
  sha,
  slug,
} from './store-history.ts'
import {
  assertKey,
  asset,
  changes,
  current,
  activeChoice,
  note,
  put,
  record,
  request,
  row,
  schemaSQL,
  summary,
  text,
} from './store-records.ts'
import { backup, handoff, recover } from './store-transfer.ts'
export type * from './store-types.ts'

const dbFile = 'records.sqlite'
type ProjectRef = { id: string; name: string; revision: string }

function withDB<T>(
  directory: string,
  write: boolean,
  fn: (db: DatabaseSync, history: string) => T,
  initialize = false
): T {
  regular(directory, true)
  const location = join(directory, dbFile)
  if (!initialize) regular(location)
  const db = new DatabaseSync(location, { timeout: 10000 })
  try {
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL')
    db.exec(write ? 'BEGIN IMMEDIATE' : 'BEGIN')
    if (initialize) db.exec(schemaSQL)
    const result = fn(db, join(directory, 'history.git'))
    db.exec('COMMIT')
    return result
  } finally {
    // Closing rolls back a failed transaction. Published revisions are only
    // discoverable via this DB, even when git fast-import completed first.
    db.close()
  }
}

function replay(db: DatabaseSync, requestId: string, fingerprint: string): ProjectRef | undefined {
  const existing = db.prepare('SELECT revision,fingerprint FROM revisions WHERE request=?').get(requestId)
  if (!existing) return
  assert(existing.fingerprint === fingerprint, 'Request ID was already used for a different change')
  const { project, revision } = row(db, String(existing.revision))
  return { id: project.id, name: project.name, revision }
}
function append(
  db: DatabaseSync,
  history: string,
  parent: string | null,
  source: Source,
  message: string,
  requestId: string,
  checksum: string,
  fingerprint: string,
  signatures?: Map<string, string>
) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS dependencies(revision TEXT PRIMARY KEY REFERENCES revisions(revision), signatures TEXT NOT NULL) STRICT'
  )
  const previous = parent && fingerprints(db, parent)
  if (signatures) {
    const expected = source.project.screens.flatMap((s) => s.states.map((t) => s.id + '/' + t.id))
    assert(
      expected.length === signatures.size &&
        expected.every((k) => /^[a-f0-9]{64}$/.test(signatures.get(k) ?? '')),
      'Missing dependency signature'
    )
  }
  const changed =
    previous && signatures
      ? [...new Set([...previous.keys(), ...signatures.keys()])].filter(
          (k) => previous.get(k) !== signatures.get(k)
        )
      : changes(parent ? readHistory(history, parent) : undefined, source)
  const at = new Date().toISOString()
  const revision = commit(history, source, parent, message, at)
  const { id, name } = source.project
  db.prepare(
    `INSERT INTO revisions(revision,parent,message,at,changed,project,checksum,request,fingerprint)
    VALUES(?,?,?,?,?,?,?,?,?)`
  ).run(
    revision,
    parent,
    message,
    at,
    JSON.stringify(changed),
    JSON.stringify(source.project),
    checksum,
    requestId,
    fingerprint
  )
  if (signatures)
    db.prepare('INSERT INTO dependencies VALUES(?,?)').run(revision, JSON.stringify([...signatures]))
  return { id, name, revision }
}
function fingerprints(db: DatabaseSync, revision: string): Map<string, string> | undefined {
  if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='dependencies'").get()) return
  const prior = db.prepare('SELECT signatures FROM dependencies WHERE revision=?').get(revision)
  return prior ? new Map(JSON.parse(String(prior.signatures))) : undefined
}

export class Store {
  readonly root: string
  constructor(root = libraryRoot(resolve(import.meta.dirname, '..'))) {
    this.root = resolve(root)
    mkdirSync(this.root, { recursive: true, mode: 0o700 })
    regular(this.root, true)
    for (const child of ['projects', 'reports']) {
      const path = join(this.root, child)
      mkdirSync(path, { recursive: true, mode: 0o700 })
      regular(path, true)
    }
  }
  private folder(id: string) {
    return join(this.root, 'projects', slug(id))
  }
  private run<T>(id: string, write: boolean, fn: (db: DatabaseSync, history: string) => T): T {
    const folder = this.folder(id)
    assert(existsSync(folder), 'Unknown project')
    return withDB(folder, write, (db, history) => {
      assert(row(db).project.id === id, 'Project ID mismatch')
      return fn(db, history)
    })
  }

  private projectIds() {
    return readdirSync(join(this.root, 'projects'), { withFileTypes: true })
      .filter(
        (d) =>
          d.isDirectory() &&
          /^[a-z0-9][a-z0-9-]{0,79}$/.test(d.name) &&
          existsSync(join(this.folder(d.name), dbFile))
      )
      .map(({ name }) => name)
  }

  home({ covers = true } = {}) {
    return this.projectIds()
      .sort()
      .map((id) => withDB(this.folder(id), false, (db) => homeProject(db, this.root, id, covers)))
  }

  list(): ProjectRef[] {
    return this.projectIds()
      .map((id) =>
        this.run(id, false, (db) => {
          const { project, revision } = row(db)
          return { id, name: project.name, revision }
        })
      )
      .sort((a, b) => a.id.localeCompare(b.id))
  }

  // Independent project databases cannot enforce uniqueness across a library.
  // Serializing intake on the inbox database also makes crash recovery safe.
  // The committed project's initial request is the durable source of truth.
  beginTicket(source: Source, ticket: string, signatures: Map<string, string>) {
    const key = 'intake-' + inboxId.parse(ticket)
    const lock = join(this.root, 'inbox', 'intake.sqlite')
    regular(join(this.root, 'inbox'), true)
    if (existsSync(lock)) regular(lock)
    const db = new DatabaseSync(lock, { timeout: 10000 })
    try {
      db.exec('BEGIN IMMEDIATE')
      for (const id of this.projectIds()) {
        const match = withDB(this.folder(id), false, (records) =>
          records
            .prepare(
              "SELECT revision, json_extract(project, '$.id') AS id, json_extract(project, '$.name') AS name FROM revisions WHERE parent IS NULL AND request=?"
            )
            .get(key)
        )
        if (match) {
          assert(match.id === id, 'Project ID mismatch')
          return { id, name: String(match.name), revision: sha(String(match.revision)) }
        }
      }
      return this.create(source, key, signatures)
    } finally {
      db.close()
    }
  }

  publishCheck(id: string, report: CheckReport) {
    return this.run(id, true, (db) => {
      row(db, report.revision)
      return publishReport(this, id, report)
    })
  }

  create(source: Source, requestId: string, signatures?: Map<string, string>): ProjectRef {
    const id = slug(source.project.id)
    const checksum = prepare(source, id)
    const key = request.parse(requestId)
    const fingerprint = digest(JSON.stringify(['create', checksum]))
    const folder = this.folder(id)
    const retry = () =>
      this.run(id, false, (db) => {
        const result = replay(db, key, fingerprint)
        assert(result, 'Project already exists')
        return result
      })
    if (existsSync(folder)) return retry()
    try {
      return publishDirectory(folder, (stage) =>
        withDB(
          stage,
          true,
          (db, history) => {
            initHistory(history)
            return append(db, history, null, source, 'Initial design', key, checksum, fingerprint, signatures)
          },
          true
        )
      )
    } catch (error) {
      if (existsSync(folder)) return retry()
      throw error
    }
  }

  source(id: string, revision?: string): Source {
    return this.run(id, false, (db, history) => {
      const saved = row(db, revision)
      const src = readHistory(history, saved.revision)
      assert(prepare(src, id) === saved.checksum, 'Source checksum mismatch')
      return src
    })
  }

  layout(id: string, revision: string, value: unknown) {
    return this.run(id, true, (db) => saveLayout(db, revision, value))
  }

  summary(id: string, revision?: string): Summary {
    return this.run(id, false, (db) => summary(db, revision))
  }

  comparisons(id: string, revision: string) {
    return this.run(id, false, (db) => {
      const { seq } = row(db, revision)
      // Resolve withdrawals across the entire event history before applying
      // the snapshot cutoff. An older view must never restore withdrawn data.
      const rows = db
        .prepare(
          `SELECT e.data FROM events e JOIN revisions r ON r.revision=e.revision
        WHERE r.seq <= ? AND e.seq IN (
          SELECT MAX(seq) FROM events WHERE kind='comparison' GROUP BY json_extract(data,'$.request')
        ) ORDER BY e.seq DESC`
        )
        .all(seq)
      return rows.map((result) => JSON.parse(String(result.data)) as import('./taste.ts').Comparison)
    })
  }

  comparison(id: string, revision: string, key: string, spec?: import('./taste.ts').Comparison['spec']) {
    return this.run(id, true, (db) => {
      const { project } = current(db, revision)
      const label = request.parse(key)
      const saved = db
        .prepare(
          `SELECT data FROM events WHERE kind='comparison'
        AND json_extract(data,'$.request')=? ORDER BY seq DESC LIMIT 1`
        )
        .get(label)
      if (saved) {
        const prior = JSON.parse(String(saved.data))
        if (!spec && !prior.spec) return prior
        if (spec && prior.revision === revision && JSON.stringify(prior.spec) === JSON.stringify(spec))
          return prior
        assert(!spec, 'Comparison ID already used. Supply a new request ID.')
      } else assert(spec, 'Unknown comparison request')
      if (spec)
        for (const option of spec.options)
          assert(
            project.directions.some((d) => d.id === option.direction),
            'Unknown comparison direction'
          )
      return put(db, 'comparison', { request: label, revision, ...(spec && { spec }) })
    })
  }

  propose(
    id: string,
    expected: string,
    source: Source,
    message: string,
    requestId: string,
    signatures?: Map<string, string>,
    reopen = false
  ): ProjectRef {
    const checksum = prepare(source, id)
    const key = request.parse(requestId)
    const title = text.parse(message)
    const fingerprint = digest(
      JSON.stringify(['propose', sha(expected), checksum, title, ...(reopen ? ['checkpoint'] : [])])
    )
    return this.run(id, true, (db, history) => {
      const result = replay(db, key, fingerprint)
      if (result) return result
      current(db, expected)
      const proposed = append(db, history, expected, source, title, key, checksum, fingerprint, signatures)
      if (reopen) put(db, 'checkpoint', { revision: proposed.revision })
      return proposed
    })
  }

  restore(id: string, expected: string, revision: string, requestId: string): ProjectRef {
    const key = request.parse(requestId)
    const fingerprint = digest(JSON.stringify(['restore', sha(expected), sha(revision)]))
    return this.run(id, true, (db, history) => {
      const result = replay(db, key, fingerprint)
      if (result) return result
      current(db, expected)
      const saved = row(db, revision)
      const source = readHistory(history, saved.revision)
      assert(prepare(source, id) === saved.checksum, 'Source checksum mismatch')
      return append(
        db,
        history,
        expected,
        source,
        'Restore ' + revision,
        key,
        saved.checksum,
        fingerprint,
        fingerprints(db, revision)
      )
    })
  }

  comment(id: string, revision: string, anchor: Anchor, body: string) {
    return this.run(id, true, (db) => {
      const point = anchorSchema.parse(anchor)
      assertKey(row(db, sha(revision)).project, point.key)
      const event = put(db, 'comment', { revision, anchor: point, body: text.parse(body) })
      return { ...event, stale: row(db).revision !== revision, resolved: false, replies: [] }
    })
  }

  reply(id: string, commentId: string, revision: string, body: string, resolveThread: boolean) {
    return this.run(id, true, (db) => {
      current(db, revision)
      assert(typeof resolveThread === 'boolean', 'Specify whether to resolve the thread')
      assert(
        db.prepare("SELECT id FROM events WHERE id=? AND kind='comment'").get(commentId),
        'Unknown comment'
      )
      return put(db, 'reply', { revision, commentId, body: text.parse(body), resolved: resolveThread })
    })
  }

  approve(id: string, revision: string, scope: string, body: string, reviewer = 'Local reviewer') {
    return this.run(id, true, (db) => {
      const { project, seq } = current(db, revision)
      if (scope === 'handoff') {
        const chosen = activeChoice(db, seq)
        assert(
          project.directions.some((d) => 'direction:' + d.id === chosen?.scope),
          'Select a direction before approving handoff'
        )
      } else {
        assert(
          project.directions.some((d) => 'direction:' + d.id === scope),
          'Unknown approval scope'
        )
      }
      const s = summary(db)
      const report = reportFor(this, id, revision)
      if (s.managed) {
        const allowed = permissions(s, report)
        assert(
          scope === 'handoff' ? allowed.handoff : allowed.direction,
          'Wait for a current review invitation. See Process for details.'
        )
      }
      assert(report?.ok !== false, 'Resolve failed design checks before approval.')
      return put(db, 'approval', { revision, scope, note: note.parse(body), reviewer: text.parse(reviewer) })
    })
  }

  saveWork(
    id: string,
    revision: string,
    data: WorkEntry['data'],
    report?: { ok: boolean; scope: string; at: string } | null
  ) {
    return this.run(id, true, (db) => {
      current(db, revision)
      const s = summary(db)
      const choice = choiceId(s)
      const match = s.work.find(
        (entry) => entry.revision === revision && entry.choice === choice && entry.data.kind === data.kind
      )
      if (match && JSON.stringify(match.data) === JSON.stringify(data)) {
        // The same conclusion can be reached after a new verification pass.
        // Reuse an assessment only within the pass that produced it.
        if (data.kind !== 'assessment' || progress(s, report).assessmentId === match.id) return match
      }
      if (data.kind !== 'verification') validateContribution(s, data, report)
      return put(db, 'work', { revision, choice, scope: workScope(s.project), data })
    })
  }

  presentWork(
    id: string,
    revision: string,
    workId: string,
    body: string,
    report: { ok: boolean; scope: string; at: string }
  ) {
    return this.run(id, true, (db) => {
      current(db, revision)
      const s = summary(db)
      const step = progress(s, reportFor(this, id, revision) ?? report)
      const posted = s.reviews.find((r) => r.workId === workId)
      if (posted) return posted
      assert(
        step.phase === 'present' && step.assessmentId === workId,
        'Review conditions have changed. Resume before presenting.'
      )
      return put(db, 'review', { revision, workId, note: text.parse(body) })
    })
  }

  requestReview(id: string, revision: string, body: string) {
    return this.run(id, true, (db) => {
      current(db, revision)
      assert(!summary(db).managed, 'Use run --mode advance to request a verified review.')
      return put(db, 'review', { revision, note: text.parse(body) })
    })
  }

  record(
    id: string,
    revision: string,
    input: (EvidenceInput & { asset?: Buffer }) | (EvidenceInput & { asset?: Buffer })[]
  ) {
    return this.run(id, true, (db) => {
      const design = current(db, revision)
      const entries = Array.isArray(input) ? input : [input]
      assert(entries.length > 0, 'Expected one or more evidence records')
      return entries.map((item) => record(db, design, item))
    })
  }

  asset(id: string, ref: string) {
    return this.run(id, false, (db) => asset(db, ref))
  }

  handoff(id: string, revision: string, outputPath: string) {
    return this.run(id, false, (db, history) => {
      current(db, revision)
      const state = summary(db)
      const report = reportFor(this, id, revision)
      assert(report?.ok !== false, 'Resolve failed design checks before exporting.')
      if (state.handoffApproved && state.managed)
        assert(progress(state, report).phase === 'approved', 'Review the latest check before exporting.')
      return handoff(db, history, this.root, id, revision, resolve(outputPath))
    })
  }

  backup(id: string, outputPath: string) {
    return backup(this.root, slug(id), resolve(outputPath))
  }

  recover(inputPath: string) {
    return recover(this.root, resolve(inputPath))
  }
}
