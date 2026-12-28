import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { execute, base } from '../src/core.ts'
import { packet } from '../src/conductor.ts'
import { Store } from '../src/store.ts'
import { readSource } from '../src/validate.ts'
import { insert, session } from '../src/bridge-store.ts'

const sample = {
  task: 'pick-room',
  source: 'Test fixture',
  reason: 'The location is easier to scan.',
  options: [
    { direction: 'room', votes: 5, attempts: 7, completed: 2 },
    { direction: 'book', votes: 2, attempts: 8, completed: 6 },
  ],
}
function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'forma-taste-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const store = new Store(join(dir, 'library'))
  const source = readSource(join(base, 'examples/service'))
  const { id, revision } = store.create(source, 'one')
  const learn = (request: string, spec: unknown = sample) =>
    execute(store, 'learn', { id, revision, mode: 'record', request, spec }) as Promise<any>
  const taste = (args = {}) => execute(store, 'taste', { id, ...args }) as Promise<any>
  return { dir, store, source, id, revision, learn, taste }
}
test('learning separates stated preferences and outcomes, handles ties, retries and withdrawal', async (t) => {
  const { store, id, revision, learn, taste, dir } = fixture(t)
  const cursor = packet(store, id).cursor
  const a = await learn('trial')
  assert.deepEqual(await learn('trial'), a)
  assert.notEqual(packet(store, id).cursor, cursor)
  await assert.rejects(learn('trial', { ...sample, reason: 'Changed' }), /already used/)
  const detail = await taste()
  const first = detail.comparisons.items[0]
  assert.equal(first.preference, 'room')
  assert.equal(first.completion, 'book')
  assert.match(first.guidance, /differ/)
  assert.equal(store.summary(id).managed, false)
  assert.equal(store.summary(id).selected, null)
  await learn('other', {
    ...sample,
    options: [
      { direction: 'book', votes: 3 },
      { direction: 'room', votes: 0 },
    ],
  })
  const group = (await taste()).comparisons.items[0]
  assert.equal(group.preference, null)
  assert.equal(group.completion, 'book')
  assert.equal(group.results[0].attempts, 8)
  await learn('third', { ...sample, task: 'change-time' })
  assert.equal((await taste({ task: 'change-time' })).observations.total, 1)
  assert.equal((await taste({ offset: 1, limit: 1 })).comparisons.total, 2)
  const withdraw = () => execute(store, 'learn', { id, revision, request: 'other', mode: 'withdraw' })
  assert.deepEqual(await withdraw(), await withdraw())
  await assert.rejects(learn('other'), /already used/)
  assert.equal((await taste({ task: 'pick-room' })).comparisons.items[0].preference, 'room')
  const backup = join(dir, 'backup')
  store.backup(id, backup)
  const restored = new Store(join(dir, 'restored'))
  restored.recover(backup)
  assert.deepEqual(await execute(restored, 'taste', { id }), await taste())
})
test('invalid or stale study results never create preferences', async (t) => {
  const { store, id, revision, source, learn, taste } = fixture(t)
  for (const options of [
    [{ direction: 'room' }, { direction: 'book' }],
    [
      { direction: 'room', votes: 1 },
      { direction: 'room', votes: 0 },
    ],
    [
      { direction: 'room', votes: 1 },
      { direction: 'unknown', votes: 0 },
    ],
    [{ direction: 'book', votes: 1 }, { direction: 'room' }],
    [
      { direction: 'room', attempts: 2, completed: 3 },
      { direction: 'book', attempts: 3, completed: 2 },
    ],
  ])
    await assert.rejects(learn('trial', { ...sample, options }))
  assert.equal((await taste()).comparisons.total, 0)
  await learn('real')
  const changed = store.propose(id, revision, source, 'New draft', 'revised')
  await assert.rejects(learn('late'), /Stale/)
  await execute(store, 'learn', {
    id,
    revision: changed.revision,
    request: 'new',
    mode: 'record',
    spec: sample,
  })
  const detail = await taste()
  assert.equal(detail.comparisons.total, 2)
  assert(detail.comparisons.items[1].historical)
  assert.deepEqual(
    detail.observations.items.map((row: any) => row.historical),
    [false, true],
  )
  const prior = await taste({ revision })
  assert.equal(prior.comparisons.total, 1)
  assert.equal(prior.observations.items[0].historical, true)
  assert.equal(prior.comparisons.items[0].historical, true)
  assert.match(prior.comparisons.items[0].guidance, /Prior design/)
})

test('a later withdrawal hides the study on every revision without exposing newer studies', async (t) => {
  const { store, id, revision, source, learn, taste } = fixture(t)
  await learn('other')
  await learn('withdrawn', { ...sample, reason: 'Withdrawn reason' })
  const next = store.propose(id, revision, source, 'New draft', 'next')
  await execute(store, 'learn', {
    id,
    revision: next.revision,
    mode: 'record',
    request: 'later',
    spec: sample,
  })
  const cursor = packet(store, id).cursor
  await execute(store, 'learn', { id, revision: next.revision, mode: 'withdraw', request: 'withdrawn' })
  assert.notEqual(packet(store, id).cursor, cursor)
  const current = await taste()
  assert.deepEqual(
    current.observations.items.map((row: any) => row.request),
    ['later', 'other'],
  )
  const prior = await taste({ revision })
  assert.deepEqual(
    prior.observations.items.map((row: any) => row.request),
    ['other'],
  )
  assert.deepEqual(prior.comparisons.items[0].observations, ['other'])
  assert(!JSON.stringify(prior).includes('Withdrawn reason'))
})
test('project choices, visual tokens, pins and discarded drafts retain evidence without attributing unspoken preferences', async (t) => {
  const { store, id, revision, source, taste } = fixture(t)
  const key = source.project.directions[0].start
  const comment = store.comment(id, revision, { key }, 'Keep: a legible booking date')
  store.reply(id, comment.id, revision, 'Avoid: invented agent preference', true)
  store.comment(id, revision, { key }, 'تجنب: الأرقام الصغيرة')
  store.comment(id, revision, { key }, 'Is that slot still open?')
  session(store, (db) => {
    insert(db, id, 'proposal', 'discarded', { revision, message: 'A different label', private: 'hidden' })
    insert(db, id, 'proposal', 'draft', { revision, message: 'Unseen' })
    insert(db, 'other', 'proposal', 'kept', { revision, message: 'Other project' })
  })
  store.approve(id, revision, 'direction:room', 'Dates first')
  source.project.directions[0].tokens.ink = '#151515'
  source.project.directions[0].tokens.highlight = '#ad2233'
  delete source.project.directions[0].tokens.selected
  source.files['project.json'] = Buffer.from(JSON.stringify(source.project))
  store.propose(id, revision, source, 'Change ink', 'revised')
  const result = await taste()
  assert.equal(result.selected, 'room')
  assert.equal(result.anchor.tokens.items[0].role, 'ink')
  assert.equal(result.anchor.tokens.items[0].changed, true)
  assert.deepEqual(
    result.anchor.tokens.items.find((token: any) => token.role === 'highlight'),
    {
      role: 'highlight',
      approved: null,
      current: '#ad2233',
      changed: true,
    },
  )
  assert.deepEqual(
    result.anchor.tokens.items.find((token: any) => token.role === 'selected'),
    {
      role: 'selected',
      approved: '#07574d',
      current: null,
      changed: true,
    },
  )
  assert.equal((await taste({ revision })).approvals.items[0].historical, true)
  assert.deepEqual(
    result.feedback.items.map((i: any) => i.intent),
    ['comment', 'avoid', 'keep'],
  )
  assert(result.feedback.items[2].resolved)
  assert.equal(result.approvals.items[0].reason, 'Dates first')
  assert.equal(result.localDrafts.total, 1)
  assert.equal(result.localDrafts.items[0].status, 'discarded')
  assert(!/Unseen|hidden|Other project|invented agent/.test(JSON.stringify(result)))
  const previous = process.env.FORMA_TASTE
  try {
    process.env.FORMA_TASTE = 'off'
    assert.equal((await taste()).enabled, false)
    assert(!('taste' in packet(store, id)))
  } finally {
    if (previous === undefined) delete process.env.FORMA_TASTE
    else process.env.FORMA_TASTE = previous
  }
})
