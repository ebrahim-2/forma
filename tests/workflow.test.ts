import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { base, execute, reportFor } from '../src/core.ts'
import { Store } from '../src/store.ts'
import { packet } from '../src/conductor.ts'
import { readSource } from '../src/validate.ts'
import { workOperation } from '../src/conductor.ts'

const id = 'service',
  dir = join(base, 'examples', id)
const reports = JSON.parse(readFileSync(join(base, 'evaluation/workflow/sera.json'), 'utf8'))
const source = readSource(dir)
async function start(t: TestContext) {
  const temp = mkdtempSync(join(tmpdir(), 'forma-run-'))
  t.after(() => rmSync(temp, { recursive: true, force: true }))
  const store = new Store(join(temp, 'library'))
  const p = source.project
  await execute(store, 'brief', {
    id,
    name: p.name,
    role: p.product!.audience,
    task: p.brief,
    platforms: p.platforms.join(','),
  })
  return { store, temp, revision: store.summary(id).revision }
}
test('Codex resumes parallel discovery, rejects skipped steps, handles a focus change and idle watch', async (t) => {
  const { store, revision } = await start(t)
  const initial = packet(store, id)
  assert.equal(initial.phase, 'discovery')
  const send = (report: unknown) => execute(store, 'contribute', { id, revision, report })
  await assert.rejects(send(reports[2]), /Complete research/)
  await assert.rejects(send({ kind: 'verification', ok: true }))
  const idle = await workOperation(store, 'watch', { id, seconds: 0, cursor: initial.cursor })
  assert('changed' in idle && !idle.changed)
  const watching = workOperation(store, 'watch', { id, seconds: 3, cursor: initial.cursor })
  await send(reports[1])
  const update = await watching
  assert('changed' in update && update.changed)
  await send(reports[1])
  assert.equal(store.summary(id).work.length, 1)
  const resume = packet(new Store(store.root), id)
  assert('parallel' in resume && resume.parallel?.length === 1)
  await send(reports[0])
  assert.equal(packet(store, id).phase, 'concepts')
  await assert.rejects(send({ ...reports[2], alternatives: reports[2].alternatives.slice(0, 1) }), /three/)
  await send(reports[2])
  const building = packet(store, id)
  assert.equal(building.phase, 'build')
  const updated = await execute(store, 'propose', { id, revision, from: dir, message: 'Three journeys' })
  assert.ok(updated)
  assert.equal(packet(store, id).phase, 'verify')
  await assert.rejects(send(reports[0]), /Stale/)
  await assert.rejects(execute(store, 'run', { id, revision, mode: 'advance' }), /current/)
  assert.equal(packet(store, id, revision).phase, 'history')
})

test(
  'An agent can verify, critique and present, only the reviewer unlocks expansion and handoff',
  { timeout: 120000 },
  async (t) => {
    const { store, temp, revision: first } = await start(t)
    for (const report of reports) await execute(store, 'contribute', { id, revision: first, report })
    await execute(store, 'propose', {
      id,
      revision: first,
      from: dir,
      message: 'Compare three working journeys',
    })
    const { revision } = store.summary(id)
    const send = (report: unknown) => execute(store, 'contribute', { id, revision, report })
    const advance = () => execute(store, 'run', { id, revision, mode: 'advance' })
    const assessment = {
      kind: 'assessment',
      summary: 'Compare location with turnover visibility.',
      method: 'self',
      reviewer: 'Test reviewer',
      inspected: ['room-find/ready', 'book-find/ready', 'match-find/ready'],
      decision: 'present',
      findings: [],
      tradeoff: 'The ledger highlights time. The plan highlights distance.',
    }
    assert.throws(() => store.approve(id, revision, 'direction:book', 'Early'), /invitation/)
    assert.throws(() => store.requestReview(id, revision, 'Early'), /advance/)
    await assert.rejects(send(assessment), /complete checks/)
    await advance()
    const verified = packet(store, id)
    assert.equal(verified.phase, 'assess', JSON.stringify(verified).slice(0, 1200))
    assert('inspect' in verified && verified.inspect?.length === 12)
    await assert.rejects(send({ ...assessment, inspected: ['room-find/ready'] }), /every candidate/)
    await send(assessment)
    assert.equal(packet(store, id).phase, 'present')
    await advance()
    await advance()
    const pause = packet(store, id)
    assert.equal(pause.phase, 'direction')
    assert.equal(store.summary(id).reviews.length, 1)
    assert.equal(store.summary(id).selected, null)
    const prior = await execute(store, 'snapshot', { id, key: 'book-find/ready' })
    const spot = (await execute(store, 'check', {
      id,
      targets: [{ key: 'room-find/ready', locale: 'ar' }],
    })) as any
    assert.equal(spot.ok, true)
    assert.equal(spot.cases.total, 1)
    assert.equal(((await execute(store, 'report', { id })) as any).cases.total, 12)
    assert.deepEqual(await execute(store, 'snapshot', { id, key: 'book-find/ready' }), prior)
    const scoped = (await execute(store, 'snapshot', { id, key: 'room-find/ready', run: spot.run })) as any
    assert.equal(scoped.target.locale, 'ar')
    assert.ok(readFileSync(scoped.path).length > 1000)
    assert.equal(packet(store, id).phase, 'direction')
    // A synthetic targeted regression exercises the invitation gate without
    // changing the sample's source or claiming the browser actually failed.
    const saved = reportFor(store, id, revision, spot.run)
    const failure = { key: 'room-find/ready', code: 'test', message: 'Synthetic regression' }
    store.publishCheck(id, {
      ...saved,
      ok: false,
      findings: [failure],
      cases: [{ ...saved.cases[0], status: 'failed', findings: [failure] }],
    })
    assert.equal(packet(store, id).phase, 'repair')
    assert.throws(() => store.approve(id, revision, 'direction:book', 'Blocked'), /invitation|failed/)
    store.publishCheck(id, saved)
    assert.equal(packet(store, id).phase, 'direction')
    const comment = store.comment(id, revision, { key: 'book-find/ready' }, 'Where is the reset?')
    assert.equal(packet(store, id).phase, 'feedback')
    store.reply(id, comment.id, revision, 'It is hatched immediately after the visit.', true)
    store.approve(id, revision, 'direction:book', 'Simulated reviewer in test store')
    assert.equal(packet(store, id).phase, 'expand')
    assert.throws(() => store.approve(id, revision, 'handoff', 'Too early'), /invitation/)
    const keys = source.project.screens.filter((d) => d.direction === 'book').map((d) => d.id + '/ready')
    const expansion = {
      kind: 'expansion',
      direction: 'book',
      summary: 'Conflict and recovery checked',
      checked: keys,
      remaining: [],
    }
    await assert.rejects(send({ ...expansion, checked: keys.slice(1) }), /every state/)
    await send(expansion)
    assert.equal(packet(store, id).phase, 'assess')
    await send({ ...assessment, inspected: keys })
    assert.throws(() => store.approve(id, revision, 'handoff', 'Still early'), /invitation/)
    await advance()
    assert.equal(packet(store, id).phase, 'handoff')
    assert.throws(() => store.handoff(id, revision, join(temp, 'early')), /approval/)
    store.approve(id, revision, 'handoff', 'Unit test only')
    assert.equal(packet(store, id).phase, 'approved')
    const out = join(temp, 'handoff')
    store.handoff(id, revision, out)
    assert.equal(JSON.parse(readFileSync(join(out, 'handoff.json'), 'utf8')).work.length, 7)
    const copy = new Store(join(temp, 'copy'))
    copy.recover(store.backup(id, join(temp, 'backup')).path)
    assert.deepEqual(packet(copy, id), packet(store, id))
  },
)

test(
  'saved task assertions block an otherwise passing preview until the data is corrected',
  { timeout: 120000 },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'forma-trial-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const store = new Store(root)
    const draft = readSource(dir)
    const task = {
      key: 'room-find/ready',
      steps: [{ assert: '[data-id=floor]', contains: 'A room that does not exist' }],
    }
    draft.files['simulation.json'] = Buffer.from(JSON.stringify([task]))
    const first = store.create(draft, 'trial')
    const advance = (revision: string) =>
      execute(store, 'run', { id, revision, mode: 'advance' }) as Promise<any>
    const failed = await advance(first.revision)
    assert.equal(failed.phase, 'repair')
    assert.equal(failed.checks.simulations.passed, false)
    assert.equal(failed.checks.simulations.checks.length, 1)
    assert.match(failed.checks.issues[0].code, /^simulation-/)
    assert.equal(reportFor(store, id, first.revision).ok, true)
    assert.equal(store.summary(id).reviews.length, 0)
    task.steps[0].contains = '1'
    draft.files['simulation.json'] = Buffer.from(JSON.stringify([task]))
    const next = store.propose(id, first.revision, draft, 'Verify actual room', 'updated')
    const verified = await advance(next.revision)
    assert.equal(verified.phase, 'assess', JSON.stringify(verified.checks.simulations))
    assert.equal(verified.checks.simulations.passed, true)
    assert.equal(verified.checks.simulations.checks[0].assertions, 1)
    assert(verified.checks.consistency.measured > 0)
    assert(!verified.taste)
    assert.match(verified.artDirector.export, /art-review/)
  },
)
