import assert from 'node:assert/strict'
import { test } from 'node:test'
import { workingBrief } from '../src/language-brief.ts'
import { referencePatterns } from '../src/patterns.ts'
import { workScope } from '../src/pipeline.ts'
import type { Summary } from '../src/store-types.ts'
import { contribution, type WorkEntry } from '../src/work-journal.ts'

const { project } = workingBrief({ id: 'booking', name: 'Booking', task: 'Replace a slot', role: 'Host' })
const pattern = {
  id: 'retain-name', stage: 'recovery',
  adapt: 'Keep the guest name when a slot disappears.',
  verify: 'Choose another slot and check the guest name on the receipt.',
}
const row = {
  product: 'A', source: 'https://a.example/slots', kind: 'reference',
  finding: 'The form retains a name.', tradeoff: 'An old name could survive a new booking.',
}
function report(sources: unknown[], id = 'latest', opportunities = ['Check what survives a conflict.']): WorkEntry {
  return {
    id, revision: 'earlier', at: '', choice: null, scope: workScope(project),
    data: contribution.parse({ kind: 'research', summary: 'Compare recovery.', sources, opportunities }),
  }
}
function summarize(...work: WorkEntry[]) {
  const s: Summary = {
    project, work, revision: 'current', latest: 'current', history: [], comments: [], reviews: [],
    approvals: [], evidence: [], coverage: [], handoffApproved: false, selected: null,
  }
  return referencePatterns(s)
}

test('Only an exact behavior and stage pair recurs. Assumptions keep their own proposed checks.', () => {
  const result = summarize(report([
    { ...row, pattern },
    { ...row, product: 'B', source: 'Recording B', kind: 'observation', pattern },
    { ...row, product: 'C', source: 'Guess', kind: 'assumption', pattern: { ...pattern, verify: 'Ask participants.' } },
    { ...row, pattern: { ...pattern, stage: 'entry' } },
    { ...row, kind: 'assumption', pattern: { ...pattern, id: 'offer-slot' } },
  ]))
  assert.deepEqual(result.patterns.map((p) => [p.id, p.stage, p.support]), [
    ['retain-name', 'entry', 'single-source'],
    ['retain-name', 'recovery', 'recurring'],
    ['offer-slot', 'recovery', 'assumption'],
  ])
  const group = result.patterns[1]
  assert.equal(group.sourceCount, 2)
  assert.equal(group.productCount, 2)
  assert.deepEqual(group.evidence[0], { ...row, row: 1, adapt: pattern.adapt, verify: pattern.verify })
  assert.deepEqual(group.assumptions.map((n) => n.verify), ['Ask participants.'])
  assert.match(result.gaps.join(' '), /decision, commit, outcome/)
})

test('Duplicate locators and renamed PNGs cannot establish recurrence', () => {
  for (const [first, second] of [
    [row.source, row.source + '/?utm_source=a#fragment'],
    ['Trial A', 'trial  a'],
    ['Local PNG a SHA-256 ' + 'a'.repeat(64), 'Local PNG b SHA-256 ' + 'a'.repeat(64)],
  ]) {
    const result = summarize(report([
      { ...row, source: first, pattern }, { ...row, product: 'B', source: second, pattern },
      { ...row, kind: 'assumption', source: 'Idea', pattern },
    ]))
    assert.equal(result.patterns[0].support, 'single-source')
    assert.equal(result.patterns[0].evidence.length, 2)
  }
})

test('The newest matching report replaces older research. Untagged findings remain useful.', () => {
  const unrelated = { ...report([{ ...row, pattern }]), scope: workScope({ ...project, brief: 'Changed' }) }
  const result = summarize(unrelated, report([row]), report([{ ...row, pattern }], 'old'))
  assert.deepEqual(result.research, { id: 'latest', revision: 'earlier' })
  assert.deepEqual(result.patterns, [])
  assert.deepEqual(result.ungrouped, [{ ...row, row: 1 }])
  assert.equal(result.opportunities.length, 1)
  assert.match(result.gaps.join(' '), /ungrouped/)
  assert.equal(summarize(unrelated).research, null)
  assert.match(summarize().gaps.join(' '), /Collect authorized examples/)
})

test('Pattern fields validate together. Excerpts are bounded and keep journal row numbers.', () => {
  for (const invalid of [{ ...pattern, id: '../' }, { ...pattern, stage: 'unknown' }, { ...pattern, verify: '' }])
    assert.throws(() => report([{ ...row, pattern: invalid }]))
  const long = '🌱'.repeat(600)
  const source = {
    product: long, source: long, kind: 'reference', finding: long, tradeoff: long,
    pattern: { ...pattern, adapt: long, verify: long },
  }
  const result = summarize(report(Array(12).fill(source), 'latest', Array(16).fill(long)))
  const last = result.patterns[0].evidence.at(-1)!
  assert.equal(last.row, 12)
  assert.equal(last.finding, '🌱'.repeat(139) + '…')
  assert.equal(result.opportunities.length, 4)
  assert.equal(result.journal, 'journal booking --revision current --kind research')
})
