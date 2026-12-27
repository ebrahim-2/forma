import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { existsSync, mkdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { assert, regular, slug } from './store-history.ts'
import type { Store } from './store.ts'

// Ephemeral authoring metadata lives outside the design repository, exports and backups.
// The database serializes independent desktop, CLI and MCP writers on one Mac.
export function session<T>(store: Store, fn: (db: DatabaseSync) => T): T {
  const path = join(store.root, 'studio.sqlite')
  if (existsSync(path)) regular(path)
  const db = new DatabaseSync(path, { timeout: 4000 })
  try {
    db.exec(`PRAGMA trusted_schema=OFF;
      CREATE TABLE IF NOT EXISTS requests(seq INTEGER PRIMARY KEY, id TEXT NOT NULL, token TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL, status TEXT NOT NULL, at INTEGER NOT NULL, data TEXT NOT NULL) STRICT;
      CREATE INDEX IF NOT EXISTS studio_project ON requests(id,kind,status);
      BEGIN IMMEDIATE`)
    const result = fn(db)
    db.exec('COMMIT')
    return result
  } finally {
    db.close()
  }
}
export function insert(
  db: DatabaseSync,
  id: string,
  kind: string,
  status: string,
  data: unknown,
  token: string = randomUUID(),
) {
  db.prepare('INSERT INTO requests (id,token,kind,status,at,data) VALUES (?,?,?,?,?,?)').run(
    slug(id),
    token,
    kind,
    status,
    Date.now(),
    JSON.stringify(data),
  )
  return token
}
export function row<T>(db: DatabaseSync, id: string, kind: string, token: string) {
  const result = db
    .prepare('SELECT status,at,data FROM requests WHERE id=? AND kind=? AND token=?')
    .get(slug(id), kind, token)
  assert(result, 'Unknown ' + kind + ' in this project')
  return { status: String(result.status), at: Number(result.at), data: JSON.parse(String(result.data)) as T }
}
export function update(db: DatabaseSync, id: string, token: string, status: string, data: unknown) {
  assert(
    db
      .prepare('UPDATE requests SET status=?,data=? WHERE id=? AND token=?')
      .run(status, JSON.stringify(data), slug(id), token).changes === 1,
    'Unknown request',
  )
}
export function studioFolder(store: Store, id: string) {
  let path = store.root
  for (const part of ['studio', slug(id)]) {
    path = join(path, part)
    mkdirSync(path, { recursive: true, mode: 0o700 })
    regular(path, true)
  }
  return path
}
export type Focus = {
  id: string
  revision: string
  nonce: string
  page?: string
  key?: string
  at: number
  proposal?: string
  window?: string
}
export function enqueue(store: Store, event: Focus) {
  session(store, (db) => {
    db.prepare("DELETE FROM requests WHERE kind='focus' AND at < ?").run(Date.now() - 86400000)
    insert(db, event.id, 'focus', 'queued', event, event.nonce)
  })
  return { ...event, status: 'queued' }
}
export function nextFocus(store: Store, window: string) {
  if (!existsSync(join(store.root, 'studio.sqlite'))) return null
  return session(store, (db) => {
    const item = db
      .prepare(
        `SELECT data FROM requests WHERE kind='focus' AND status in ('queued','deferred')
    AND at>=? AND (json_extract(data,'$.window') IS NULL OR json_extract(data,'$.window')=?) ORDER BY seq LIMIT 1`,
      )
      .get(Date.now() - 90000, window)
    return item ? (JSON.parse(String(item.data)) as Focus) : null
  })
}
export function receipt(
  store: Store,
  id: string,
  nonce: string,
  status: string,
  window: string,
  page?: string,
  key?: string,
) {
  return session(store, (db) => {
    const item = row<Focus>(db, id, 'focus', nonce)
    if (item.status !== 'queued' && item.status !== 'deferred') return item.status
    assert(!item.data.window || item.data.window === window, 'Different viewer')
    if (status === 'visible')
      assert(
        (!item.data.page || item.data.page === page) && (!item.data.key || item.data.key === key),
        'Wrong target',
      )
    if (Date.now() - item.at > 90000) status = 'expired'
    update(db, id, nonce, status, {
      ...item.data,
      viewer: window,
      visible: status === 'visible' ? { page, key } : undefined,
    })
    return status
  })
}

// Watchers read compact identifiers only. Inspecting a selection requires a
// separate operation and checks the current revision, layout and expiration.
export function bridgeChanges(store: Store, id: string) {
  if (!existsSync(join(store.root, 'studio.sqlite'))) return []
  return session(store, (db) =>
    db
      .prepare(
        `SELECT kind,status,token FROM requests WHERE id=?
    AND at>=? ORDER BY seq DESC LIMIT 12`,
      )
      .all(id, Date.now() - 3600000),
  )
}
