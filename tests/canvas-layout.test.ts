import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Store } from '../src/store.ts'
import { readSource, sourceFrom } from '../src/validate.ts'
import { layoutFor, workspacePages } from '../src/review-pages.ts'
import { focusRequest, showProject } from '../src/desktop.ts'

function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'forma-layout-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const store = new Store(join(dir, 'library'))
  const source = readSource(join(import.meta.dirname, '../examples/motion'))
  const { id, revision } = store.create(source, 'initial')
  const key = 'postcard/draft'
  const page = { id: 'review:' + randomUUID(), name: 'Selected states', keys: ['postcard/sent', key] }
  const position = { page: page.id, key, x: -10, y: 400 }
  const draft = { base: null, pages: [page], positions: [position, { ...position, page: 'all', x: 400 }] }
  return { store, dir, id, revision, source, key, page, position, draft }
}

test('canvas pages round-trip through reopen and backup while focus and approvals remain separate', (t) => {
  const { store, dir, id, revision, source, key, page, draft } = fixture(t)
  store.approve(id, revision, 'direction:' + source.project.directions[0].id, 'Simulated selection')
  store.approve(id, revision, 'handoff', 'Simulated approval')
  const before = store.summary(id)
  const saved = store.layout(id, revision, draft)
  const reopened = new Store(store.root)
  const event = showProject(reopened, id, revision, page.id, key)
  assert.deepEqual(focusRequest(reopened), event)
  assert.deepEqual(reopened.summary(id), { ...before, layout: saved })
  assert.equal(reopened.summary(id).handoffApproved, true)
  assert.deepEqual(reopened.source(id).files['project.json'], source.files['project.json'])
  const copy = new Store(join(dir, 'copy'))
  copy.recover(reopened.backup(id, join(dir, 'archive')).path)
  assert.deepEqual(copy.summary(id), reopened.summary(id))
  assert.equal(focusRequest(copy), null)
  const pages = workspacePages(before.project, saved)
  assert.deepEqual(
    pages.find((p) => p.id === page.id)?.frames.map((f) => f.key),
    page.keys,
  )
  assert.equal(pages.find((p) => p.id === page.id)?.frames[1].x, -10)
  assert.equal(pages[0].frames.find((f) => f.key === key)?.x, 400)
})

test('canvas stale writers cannot overwrite newer placements across windows or revisions', (t) => {
  const { store, id, revision, source, draft } = fixture(t)
  const other = new Store(store.root)
  const saved = store.layout(id, revision, draft)
  assert.throws(() => other.layout(id, revision, draft), /changed in another window/)
  const update = { ...draft, base: saved.id, positions: [] }
  const next = store.propose(
    id,
    revision,
    sourceFrom({
      ...source.files,
      'project.json': Buffer.from(JSON.stringify({ ...source.project, name: 'New name' })),
    }),
    'Rename',
    'rename',
  )
  assert.throws(() => store.layout(id, revision, update), /Stale/)
  assert.deepEqual(store.summary(id).layout, saved)
  const updated = other.layout(id, next.revision, update)
  assert.notEqual(updated.id, saved.id)
  assert.deepEqual(store.summary(id).layout, updated)
  assert.deepEqual(store.summary(id, revision).layout, saved)
  assert.throws(() => store.layout(id, next.revision, update), /changed in another window/)
})

test('invalid positions, duplicate entries and orphaned frame references leave layout intact', (t) => {
  const { store, id, revision, page, key, position, draft } = fixture(t)
  const saved = store.layout(id, revision, draft)
  for (const invalid of [
    { pages: [page, page] },
    { pages: [{ ...page, name: ' ' }] },
    { pages: [{ ...page, id: 'all' }] },
    { pages: [{ ...page, keys: [key, key] }] },
    { pages: [{ ...page, keys: ['missing/key'] }] },
    { positions: [position, position] },
    { positions: [{ ...position, x: 1.2 }] },
    { positions: [{ ...position, x: -10000001 }] },
    { positions: [{ ...position, y: 10000001 }] },
    { positions: [{ ...position, page: 'missing' }] },
    { positions: [{ ...position, key: 'postcard/keepsake' }] },
  ])
    assert.throws(() => store.layout(id, revision, { ...draft, base: saved.id, ...invalid }))
  assert.deepEqual(store.summary(id).layout, saved)
  const afterRemoval = workspacePages({ ...store.summary(id).project, screens: [] }, saved)
  assert.deepEqual(layoutFor(afterRemoval, saved), { pages: [{ ...page, keys: [] }], positions: [] })
})
