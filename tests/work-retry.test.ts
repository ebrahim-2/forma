import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { progress, validateContribution } from '../src/pipeline.ts'
import { Store } from '../src/store.ts'
import { readSource } from '../src/validate.ts'
import { contribution, type Inspection } from '../src/work-journal.ts'

const id = 'service'
const example = join(import.meta.dirname, '../examples', id)
const assessment = contribution.parse({
  kind: 'assessment',
  summary: 'Each view exposes the turnover interval.',
  method: 'self',
  reviewer: 'Test reviewer',
  inspected: ['room-find/ready', 'book-find/ready', 'match-find/ready'],
  decision: 'present',
  findings: [],
  tradeoff: 'The ledger emphasizes time and the plan emphasizes distance.',
})

function setup(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'forma-retry-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const store = new Store(root)
  const { revision } = store.create(readSource(example), 'fixture')
  // Isolate event ordering and retry semantics from browser speed. Each
  // simulated pass has its own timestamp, just like separate QA runs.
  function verify(at: string) {
    const report = { ok: true, scope: 'all', at }
    const inspection: Inspection = {
      kind: 'verification',
      summary: 'Fixture pass',
      at,
      ok: true,
      cases: 12,
      audited: 21,
      issues: [],
      counts: { error: 0, warning: 0, review: 0, excepted: 0 },
    }
    store.saveWork(id, revision, inspection, report)
    return report
  }
  return { store, revision, verify }
}

test('an identical critique retries once per verification and needs a new invitation after a recheck', (t) => {
  const { store, revision, verify } = setup(t)
  const first = verify('2027-01-01T00:00:00Z')
  const initial = store.saveWork(id, revision, assessment, first)
  assert.equal(store.saveWork(id, revision, assessment, first).id, initial.id)
  store.presentWork(id, revision, initial.id, 'Review the three approaches.', first)
  assert.equal(progress(store.summary(id), first).phase, 'direction')

  const subset = { ...first, scope: 'subset', at: '2027-01-01T00:01:00Z' }
  assert.equal(progress(store.summary(id), subset).phase, 'verify')
  assert.throws(() => store.saveWork(id, revision, assessment, subset), /complete checks/)
  const second = verify('2027-01-01T00:02:00Z')
  const pending = progress(store.summary(id), second)
  assert.equal(pending.phase, 'assess')
  assert.equal(pending.assessmentId, undefined)
  const fresh = store.saveWork(id, revision, assessment, second)
  assert.notEqual(fresh.id, initial.id)
  assert.equal(store.saveWork(id, revision, assessment, second).id, fresh.id)
  assert.equal(progress(store.summary(id), second).phase, 'present')
  store.presentWork(id, revision, fresh.id, 'Review after the second check.', second)
  assert.equal(progress(store.summary(id), second).phase, 'direction')
  assert.equal(store.summary(id).reviews.length, 2)
})

test('a previous revise decision is historical after another full verification', (t) => {
  const { store, revision, verify } = setup(t)
  const first = verify('2027-01-01T00:00:00Z')
  const amend = contribution.parse({
    ...assessment,
    decision: 'revise',
    findings: [
      { key: 'room-find/ready', evidence: 'The reset interval is hard to see.', action: 'Label it.' },
    ],
  })
  store.saveWork(id, revision, amend, first)
  assert.equal(progress(store.summary(id), first).phase, 'repair')
  const second = verify('2027-01-01T00:01:00Z')
  const pending = progress(store.summary(id), second)
  assert.equal(pending.phase, 'assess')
  assert.equal(pending.critique, undefined)
  store.saveWork(id, revision, assessment, second)
  assert.equal(progress(store.summary(id), second).phase, 'present')
  assert.equal(store.summary(id).work.filter((entry) => entry.data.kind === 'assessment').length, 2)
})

test('expansion covers more than 5,000 states and still detects a missing state or unknown key', (t) => {
  const { store } = setup(t)
  const summary = store.summary(id)
  summary.selected = 'book'
  const selected = summary.project.screens.filter((s) => s.direction === summary.selected)
  for (let i = 0; i < 5001; i++) {
    selected[0].states.push({ id: 'record-' + i, name: 'Record ' + i, goal: 'View a record.' })
  }
  const checked = selected.flatMap((screen) => screen.states.map((state) => screen.id + '/' + state.id))
  const input = { kind: 'expansion', summary: 'Review the full ledger.', direction: 'book', remaining: [] }
  const submit = (keys: string[]) =>
    validateContribution(summary, contribution.parse({ ...input, checked: keys }))
  assert.equal(progress(summary).phase, 'expand')
  assert.doesNotThrow(() => submit(checked))
  assert.throws(() => submit(checked.slice(0, -1).concat(checked[0])), /every state/)
  assert.throws(() => submit(checked.concat('missing/state')), /Unknown state/)
})
