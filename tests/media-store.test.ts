import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { mediaEntries, mediaRequest } from '../src/media-store.ts'
import { serve } from '../src/server.ts'
import { Store } from '../src/store.ts'

function library(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'forma-media-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return root
}

const id = '4a57cbb9-bd4a-4fc8-bd7f-050803142862'
const geometry = { width: 1280, height: 720, duration: 2.75 }
const doc = { id, title: 'صباح الخير', ...geometry, layers: [{ id: 'intro', start: 0.2 }] }
const create = { op: 'save', id, base: 0, doc }

test('Compositions retain immutable history across library reopens and reject stale writers', (t) => {
  const root = library(t)
  const run = (payload: unknown) => mediaRequest(root, payload)
  assert.deepEqual(run({ op: 'list' }), [])
  assert.deepEqual(readdirSync(root), [])
  assert.throws(() => run({ op: 'read', id }), /not found/)
  const initial = run(create) as { updated: number }
  assert.deepEqual(initial, { id, title: doc.title, ...geometry, version: 1, updated: initial.updated })
  const second = run({ ...create, id: 'print', doc: { id: 'print', title: 'Poster' } })
  assert.deepEqual(run({ op: 'list' }), [second, initial])
  assert.throws(() => run(create), /conflict/)
  const revised = { ...doc, title: 'Morning sun' }
  const next = run({ ...create, base: 1, doc: revised }) as { updated: number }
  assert.throws(() => run({ ...create, base: 1 }), /conflict/)
  assert.deepEqual(run({ op: 'list' }), [next, second])
  assert.deepEqual(run({ op: 'history', id }), [next, initial])
  assert.deepEqual(run({ op: 'read', id, version: 1 }), { id, version: 1, updated: initial.updated, doc })
  assert.deepEqual(run({ op: 'read', id }), { id, version: 2, updated: next.updated, doc: revised })
  assert.throws(() => run({ op: 'read', id, version: 3 }), /not found/)
  for (const invalid of [
    { id: '../test' },
    { base: -1 },
    { base: 2, doc: { ...doc, id: 'other' } },
    { base: 2, doc: { ...doc, title: ' ' } },
    { base: 2, doc: { ...doc, title: 'x'.repeat(257) } },
    { base: 2, doc: { ...doc, content: 'س'.repeat(5 * 1024 * 1024) } },
  ]) {
    assert.throws(() => run({ ...create, ...invalid }))
  }
  assert.deepEqual(run({ op: 'history', id }), [next, initial])
})

test('Existing compositions gain compact gallery metadata without changing snapshots or reading assets', (t) => {
  const root = library(t)
  const path = join(root, 'media.sqlite')
  const old = new DatabaseSync(path)
  old.exec(`CREATE TABLE media_versions (
    seq INTEGER PRIMARY KEY, id TEXT NOT NULL, version INTEGER NOT NULL, title TEXT NOT NULL,
    updated INTEGER NOT NULL, doc TEXT NOT NULL, UNIQUE(id,version)) STRICT`)
  const src = 'data:image/png;base64,' + 'A'.repeat(256000)
  const original = JSON.stringify({ ...doc, layers: [{ kind: 'image', src }] })
  old
    .prepare('INSERT INTO media_versions(id,version,title,updated,doc) VALUES(?,1,?,42,?)')
    .run(id, doc.title, original)
  old.close()

  const movie = { id, title: doc.title, ...geometry, version: 1, updated: 42 }
  assert.deepEqual(mediaEntries(root), [movie])
  const still = mediaRequest(root, { ...create, base: 1, doc: { ...doc, duration: 0 } }) as typeof movie
  assert.equal(still.duration, 0)
  assert(still.updated > 1_000_000_000_000)
  assert.deepEqual(mediaEntries(root), [still])
  assert.deepEqual(mediaEntries(root, id), [still, movie])

  const db = new DatabaseSync(path, { readOnly: true })
  t.after(() => db.close())
  assert.equal(db.prepare('SELECT doc FROM media_versions WHERE version=1').get()?.doc, original)
  assert.equal(db.prepare('SELECT count(*) AS n FROM media_versions').get()?.n, 2)
  // The list must not reparse each saved document at every Home refresh.
  const plan = db.prepare('EXPLAIN SELECT * FROM media_latest ORDER BY seq DESC').all()
  assert(!plan.some((row) => String(row.p4).startsWith('json_')))
})

test('Images are shared across versions but never resolved from imported references', (t) => {
  const root = library(t)
  const run = (payload: unknown) => mediaRequest(root, payload)
  // This fixture and digest are also exercised by the native implementation.
  const src =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='
  const digest = 'ee125830650c3e8403ff7d5d349db6e8d87fa5cad3fcf422d38de95369c3eff3'
  const image = { kind: 'image', id: 'photo', src }
  const original = { ...doc, layers: [image] }
  const moved = { ...doc, layers: [{ kind: 'text' }, image, { ...image, id: 'second' }] }
  run({ ...create, doc: original })
  run({ ...create, base: 1, doc: moved })
  assert.equal(image.src, src)
  assert.throws(
    () =>
      run({ ...create, base: 1, doc: { ...doc, layers: [{ ...image, src: 'data:image/png;base64,AAAA' }] } }),
    /conflict/,
  )
  const load = (version: number) => (run({ op: 'read', id, version }) as { doc: unknown }).doc
  assert.deepEqual(load(1), original)
  assert.deepEqual(load(2), moved)
  const db = new DatabaseSync(join(root, 'media.sqlite'))
  t.after(() => db.close())
  assert.deepEqual(
    db
      .prepare('SELECT digest FROM media_assets')
      .all()
      .map((row) => row.digest),
    [digest],
  )
  assert.equal(db.prepare('SELECT count(*) AS n FROM media_images').get()?.n, 3)
  assert.equal(db.prepare('SELECT count(*) AS n FROM media_versions WHERE instr(doc,?)').get(src)?.n, 0)
  const other = { ...doc, id: 'foreign', layers: [{ ...image, src: '', digest }] }
  run({ ...create, id: other.id, doc: other })
  assert.deepEqual((run({ op: 'read', id: other.id }) as { doc: unknown }).doc, other)
  db.prepare('INSERT INTO media_versions(id,version,title,updated,doc) VALUES(?,3,?,?,?)').run(
    id,
    doc.title,
    Date.now(),
    JSON.stringify(original),
  )
  assert.deepEqual(load(3), original)
  db.exec("UPDATE media_assets SET src='damaged'")
  assert.throws(() => load(2), /Damaged/)
  assert.deepEqual(load(3), original)
})

test('Media files use distinct local paths and reject invalid data, traversal and links', (t) => {
  const root = library(t)
  const bytes = Buffer.from([0, 32, 239, 255])
  const payload = { op: 'export', name: 'Motion 01.mp4', base64: bytes.toString('base64') }
  const a = mediaRequest(root, payload) as { path: string }
  const b = mediaRequest(root, payload) as { path: string }
  assert.notEqual(a.path, b.path)
  assert(a.path.startsWith(join(root, 'exports', 'media-')))
  assert.deepEqual(readFileSync(a.path), bytes)
  assert.deepEqual(readFileSync(b.path), bytes)
  for (const name of ['../evil.png', 'stolen\\file.gif', '.hidden.svg', 'a/slide.svg', 'run.command']) {
    assert.throws(() => mediaRequest(root, { ...payload, name }))
  }
  for (const base64 of ['', '?', 'Zg==Zg==', 'YQ', 'AA==\n']) {
    assert.throws(() => mediaRequest(root, { ...payload, base64 }))
  }
  const outside = library(t)
  const target = join(root, 'linked')
  mkdirSync(target)
  symlinkSync(outside, join(target, 'exports'), 'dir')
  symlinkSync(join(outside, 'foreign.sqlite'), join(target, 'media.sqlite'))
  assert.throws(() => mediaRequest(target, payload))
  assert.throws(() => mediaRequest(target, create))
  assert.deepEqual(readdirSync(outside), [])
})

test('The authenticated localhost API and CLI edit the same compositions without a project', async (t) => {
  const root = library(t)
  const site = await serve(new Store(root), 0)
  t.after(() => site.close())
  const html = await (await fetch(site.origin)).text()
  const token = html.match(/name="forma" content="([^"]+)"/)?.[1]
  assert(token)
  const send = (data: unknown, origin = site.origin, key = token) =>
    fetch(site.origin + '/api/media', {
      method: 'POST',
      headers: { origin, authorization: 'Bearer ' + key, 'content-type': 'application/json' },
      body: JSON.stringify(data),
    })
  assert.equal((await send(create, site.origin, 'wrong')).status, 403)
  assert.equal((await send(create, site.previewOrigin)).status, 403)
  assert.deepEqual(mediaRequest(root, { op: 'list' }), [])
  const saved = await send(create)
  assert.equal(saved.status, 200)
  assert.deepEqual(mediaRequest(root, { op: 'list' }), [await saved.json()])
  const stale = await send(create)
  assert.equal(stale.status, 400)
  assert.match((await stale.json()).error, /conflict/)
  const cli = mediaRequest(root, { ...create, base: 1 })
  assert.deepEqual((await (await send({ op: 'list' })).json())[0], cli)
  const large = { ...create, base: 2, doc: { ...doc, notes: 'a'.repeat(2100000) } }
  assert.equal((await send(large)).status, 200)
  assert.deepEqual((await (await send({ op: 'read', id })).json()).doc, large.doc)
})
