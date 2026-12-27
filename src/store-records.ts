import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import type { Project, Source } from './types.ts'
import type {
  Approval,
  Comment,
  Coverage,
  Evidence,
  EvidenceInput,
  Reply,
  Review,
  Revision,
  Summary,
} from './store-types.ts'
import { assert, digest, sha } from './store-history.ts'

export const text = z.string().trim().min(1).max(10000)
export const note = z.string().trim().max(10000)
export const request = z.string().trim().min(1).max(250)
const label = z.string().trim().min(1).max(500)
const evidenceSchema = z.strictObject({
  key: label,
  platform: label,
  kind: z.enum(['link', 'behavior', 'visual', 'release']),
  status: z.enum(['linked', 'passed', 'failed', 'missing', 'stale', 'excluded']),
  build: label,
  artifact: z.string().trim().min(1).max(2048),
  environment: label.optional(),
  note: note.optional(),
  at: z.iso.datetime({ offset: true }).optional(),
})

export type Row = Revision & { seq: number; project: Project; checksum: string }
export type EventMap = {
  comment: Omit<Comment, 'resolved' | 'stale' | 'replies'>
  reply: Reply & { commentId: string }
  checkpoint: { id: string; revision: string; at: string }
  approval: Approval
  review: Review
  evidence: Omit<Evidence, 'stale'>
}
export const schemaSQL = `
  PRAGMA user_version = 1;
  CREATE TABLE revisions(
    seq INTEGER PRIMARY KEY, revision TEXT UNIQUE NOT NULL, parent TEXT REFERENCES revisions(revision),
    message TEXT NOT NULL, at TEXT NOT NULL, changed TEXT NOT NULL, project TEXT NOT NULL,
    checksum TEXT NOT NULL, request TEXT UNIQUE NOT NULL, fingerprint TEXT NOT NULL
  ) STRICT;
  CREATE TABLE events(
    seq INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL, kind TEXT NOT NULL,
    revision TEXT NOT NULL REFERENCES revisions(revision), data TEXT NOT NULL
  ) STRICT;
  CREATE INDEX by_kind ON events (kind, seq DESC);
  CREATE TABLE assets(hash TEXT PRIMARY KEY, bytes BLOB NOT NULL) STRICT;
`
export function row(db: DatabaseSync, revision?: string): Row {
  const result =
    revision === undefined
      ? db.prepare('SELECT * FROM revisions ORDER BY seq DESC LIMIT 1').get()
      : db.prepare('SELECT * FROM revisions WHERE revision=?').get(sha(revision))
  assert(result, 'Unknown revision')
  return {
    seq: Number(result.seq),
    revision: sha(String(result.revision)),
    parent: result.parent as string | null,
    message: String(result.message),
    at: String(result.at),
    changed: JSON.parse(String(result.changed)),
    checksum: String(result.checksum),
    project: JSON.parse(String(result.project)),
  }
}
// A new creative checkpoint ends the previous mandate without discarding its history.
export function activeChoice(db: DatabaseSync, seq: number): Approval | undefined {
  const item = db
    .prepare(
      `SELECT e.kind,e.data FROM events e JOIN revisions r ON e.revision=r.revision
   WHERE r.seq<=? AND (e.kind='checkpoint' OR (e.kind='approval' AND json_extract(e.data,'$.scope') LIKE 'direction:%'))
   ORDER BY e.seq DESC LIMIT 1`,
    )
    .get(seq)
  return item?.kind === 'approval' ? JSON.parse(String(item.data)) : undefined
}
export function current(db: DatabaseSync, revision: string) {
  const current = row(db)
  assert(current.revision === revision, 'Stale revision. Refresh and retry against the current revision.')
  return current
}
export function put<K extends keyof EventMap>(
  db: DatabaseSync,
  kind: K,
  value: Omit<EventMap[K], 'id' | 'at'> & { at?: string },
): EventMap[K] {
  const event = { ...value, id: randomUUID(), at: value.at ?? new Date().toISOString() } as EventMap[K]
  db.prepare('INSERT INTO events(id,kind,revision,data) VALUES(?,?,?,?)').run(
    event.id,
    kind,
    event.revision,
    JSON.stringify(event),
  )
  return event
}
export function events<K extends keyof EventMap>(db: DatabaseSync, kind: K, seq: number): EventMap[K][] {
  return db
    .prepare(
      'SELECT data FROM events e JOIN revisions r ON e.revision=r.revision WHERE e.kind=? AND r.seq<=? ORDER BY e.seq DESC',
    )
    .all(kind, seq)
    .map((item) => JSON.parse(String(item.data)))
}

function keys(project: Project) {
  const result = new Map<string, string>()
  for (const screen of project.screens) {
    const setup = JSON.stringify([
      project.directions.find((d) => d.id === screen.direction),
      { ...screen, states: undefined },
    ])
    for (const state of screen.states) result.set(screen.id + '/' + state.id, setup + JSON.stringify(state))
  }
  return result
}
export function assertKey(project: Project, key: string) {
  const [screen, state, extra] = key.split('/')
  const match = project.screens.find((item) => item.id === screen)
  assert(
    extra === undefined && match && match.states.some((item) => item.id === state),
    'Unknown screen state',
  )
  return match
}

// Project metadata is safe to compare per state. An arbitrary source edit can
// change any render, even if the catalog stays the same.
export function changes(before: Source | undefined, after: Source) {
  const old = before ? keys(before.project) : new Map<string, string>()
  const next = keys(after.project)
  const all = [...new Set([...old.keys(), ...next.keys()])]
  if (
    !before ||
    JSON.stringify([before.project.system, before.project.scenarios, before.project.platforms]) !==
      JSON.stringify([after.project.system, after.project.scenarios, after.project.platforms])
  )
    return all
  for (const name of new Set([...Object.keys(before.files), ...Object.keys(after.files)])) {
    if (
      name !== 'project.json' &&
      (!before.files[name] || !after.files[name] || !before.files[name].equals(after.files[name]))
    )
      return all
  }
  return all.filter((key) => old.get(key) !== next.get(key))
}

export function asset(db: DatabaseSync, ref: string) {
  const hash = ref.replace(/^sha256:/, '')
  assert(/^[0-9a-f]{64}$/.test(hash), 'Invalid asset digest')
  const found = db.prepare('SELECT bytes FROM assets WHERE hash=?').get(hash)
  assert(found && found.bytes instanceof Uint8Array, 'Unknown asset')
  const bytes = Buffer.from(found.bytes)
  assert(digest(bytes) === hash, 'Damaged asset')
  return bytes
}

export function record(db: DatabaseSync, r: Row, input: EvidenceInput & { asset?: Buffer }): Evidence {
  const { asset: bytes, ...fields } = input
  const value = evidenceSchema.parse(fields)
  const screen = assertKey(r.project, value.key)
  assert((screen.platforms ?? r.project.platforms).includes(value.platform), 'Unknown target platform')
  if (value.status === 'excluded') assert(value.note, 'An exclusion requires a reason')
  if (value.status === 'passed') {
    assert(value.kind !== 'link', 'A link cannot verify an implementation')
    if (value.kind === 'behavior' || value.kind === 'visual')
      assert(value.environment, 'A passing check needs an environment')
  }
  if (value.status === 'linked') assert(value.kind === 'link', 'Only links may have linked status')
  if (bytes !== undefined) {
    assert(
      Buffer.isBuffer(bytes) &&
        bytes.length <= 16 * 1024 * 1024 &&
        bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')),
      'Expected a PNG evidence image up to 16 MiB',
    )
    const hash = digest(bytes)
    db.prepare('INSERT OR IGNORE INTO assets(hash,bytes) VALUES(?,?)').run(hash, bytes)
    value.artifact = 'sha256:' + hash
  } else if (value.artifact.startsWith('sha256:')) {
    asset(db, value.artifact)
  } else {
    const ref = value.artifact
    assert(
      !/[\\\x00-\x1f?#]/.test(ref) && !/(^|\/)\.\.(\/|$)/.test(ref),
      'Use a stable artifact ID, relative path or public HTTPS link',
    )
    if (/^[a-z][a-z0-9+.-]*:/i.test(ref)) {
      assert(ref.startsWith('https://'), 'Only HTTPS artifact links are supported')
      const u = new URL(ref)
      assert(!u.username && !u.password, 'Credentials do not belong in evidence')
    }
  }
  if (value.at) value.at = new Date(value.at).toISOString()
  return { ...put(db, 'evidence', { ...value, revision: r.revision }), stale: value.status === 'stale' }
}

export function summary(db: DatabaseSync, revision?: string): Summary {
  const latest = row(db)
  const selectedRow = revision === undefined ? latest : row(db, revision)
  const { project, seq } = selectedRow
  const history: Revision[] = []
  const lastChange = new Map<string, number>()
  const sequence = new Map<string, number>()
  for (const item of db
    .prepare('SELECT seq,revision,parent,message,at,changed FROM revisions ORDER BY seq DESC')
    .all()) {
    const changed: string[] = JSON.parse(String(item.changed))
    const index = Number(item.seq)
    sequence.set(String(item.revision), index)
    if (index <= seq) for (const key of changed) if (!lastChange.has(key)) lastChange.set(key, index)
    history.push({
      revision: sha(String(item.revision)),
      parent: item.parent as string | null,
      message: String(item.message),
      at: String(item.at),
      changed,
    })
  }
  const changedSince = (key: string, rev: string) => (lastChange.get(key) ?? 0) > (sequence.get(rev) ?? 0)
  const approvals = events(db, 'approval', seq)
  const choice = activeChoice(db, seq)
  const selected = project.directions.find((item) => 'direction:' + item.id === choice?.scope)?.id ?? null
  const handoffApproved =
    !!selected && approvals[0]?.revision === selectedRow.revision && approvals[0]?.scope === 'handoff'
  const threads = new Map<string, Reply[]>()
  for (const { commentId, ...item } of events(db, 'reply', seq).reverse()) {
    const thread = threads.get(commentId) ?? []
    thread.push(item)
    threads.set(commentId, thread)
  }
  const comments = events(db, 'comment', seq).map((item) => {
    const replies = threads.get(item.id) ?? []
    return {
      ...item,
      replies,
      resolved: replies.at(-1)?.resolved ?? false,
      stale: changedSince(item.anchor.key, item.revision),
    }
  })
  const coverage: Coverage[] = []
  const bySlot = new Map<string, Coverage>()
  for (const screen of project.screens) {
    const required = new Set([...screen.states.map((state) => state.id), ...(screen.requiredStates ?? [])])
    for (const state of required)
      for (const platform of screen.platforms ?? project.platforms) {
        const key = screen.id + '/' + state
        const cell: Coverage = { key, platform, status: 'unknown' }
        bySlot.set(key + '\0' + platform, cell)
        coverage.push(cell)
      }
  }
  const evidence: Evidence[] = events(db, 'evidence', seq).map((item) => ({
    ...item,
    stale: item.status === 'stale' || changedSince(item.key, item.revision),
  }))
  // Newest reported result wins for each kind. An old report imported later
  // remains evidence of its original build and cannot replace a newer result.
  const activeBuild = new Map<string, string>()
  evidence.sort((a, b) => b.at.localeCompare(a.at))
  for (const item of evidence) {
    const slot = item.key + '\0' + item.platform
    const cell = bySlot.get(slot)
    if (!cell) continue
    if (item.kind === 'behavior' || item.kind === 'visual') {
      if (!activeBuild.has(slot)) activeBuild.set(slot, item.build)
      if (item.build !== activeBuild.get(slot)) item.stale = true
    }
    cell[item.kind] ??= item
  }
  for (const cell of coverage) {
    const state = cell.behavior ?? cell.link
    if (state) cell.status = state.stale ? 'stale' : state.status
  }
  return {
    revision: selectedRow.revision,
    latest: latest.revision,
    project,
    history,
    comments,
    approvals,
    evidence,
    reviews: events(db, 'review', seq),
    coverage,
    selected,
    handoffApproved,
  }
}
