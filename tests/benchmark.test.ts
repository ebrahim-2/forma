import { test, type TestContext } from 'node:test'
import * as assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { initStudy, scoreStudy } from '../scripts/benchmark.ts'

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'))
const write = (path: string, value: unknown) => writeFileSync(path, JSON.stringify(value))
function setup(t: TestContext) {
  const tmp = mkdtempSync(join(tmpdir(), 'forma-evaluation-'))
  t.after(() => rmSync(tmp, { recursive: true, force: true }))
  const dir = join(tmp, 'fixture')
  initStudy(dir)
  return {
    dir,
    runsFile: join(dir, 'private', 'runs.json'),
    protocolFile: join(dir, 'private', 'protocol.json'),
    participants: readdirSync(join(dir, 'review')).map((name) => join(dir, 'review', name)),
  }
}

// Generated only in a throwaway directory. These rows test the mathematics,
// including deliberate failure paths. They are never performance evidence.
function scoredFixture(t: TestContext) {
  const fixture = setup(t)
  const { participants, runsFile } = fixture
  const runs = read(runsFile)
  runs.forEach((r: any) =>
    Object.assign(r, {
      model: 'fixture',
      version: 'fake',
      seconds: 100,
      feedbackRounds: 1,
      assetSet: 'sample',
      deliverable: 'fictional visit',
      changeApplied: true,
      regressions: 0,
      inconsistencies: 0,
      reviewSeconds: 50,
      criticalBlockers: [],
      failures: [],
    }),
  )
  write(runsFile, runs)
  for (const path of participants) {
    const sheet = read(path)
    for (const s of sheet.sessions) {
      s.reason = 'Test fixture only'
      for (const trial of s.trials) {
        const run = runs.find((r: any) => r.brief === s.brief && r.label === trial.label)
        const rank =
          run.tool === 'codex'
            ? 3
            : run.tool === 'claude-code'
              ? 2
              : ['folio', 'choir'].includes(s.brief)
                ? 2
                : 1
        Object.assign(trial, {
          completedUnaided: true,
          recovered: true,
          lostInputs: 0,
          successfulSeconds: 90,
          rank,
          blockers: [],
        })
      }
    }
    write(path, sheet)
  }
  return fixture
}

test('participant packets hide tools and balance condition order and variants', (t) => {
  const { dir, participants, runsFile } = setup(t)
  assert.equal(scoreStudy(dir).status, 'unavailable')
  assert.equal(scoreStudy(dir).decision, 'not assessed')
  assert.throws(() => initStudy(dir), /new study/)
  const runs = read(runsFile)
  assert.equal(runs.length, 18)
  const packets = participants.map((path) => {
    const sheet = read(path)
    assert.doesNotMatch(JSON.stringify(sheet), /claude-code|codex|forma/i)
    return sheet
  })
  for (const run of runs) {
    const cases = packets.map((p) => p.sessions.find((s: any) => s.brief === run.brief).trials)
    const orders = cases.map((trials) => trials.findIndex((t: any) => t.label === run.label))
    assert.deepEqual(orders.sort(), [0, 0, 1, 1, 2, 2])
    const variants = cases.map((trials) => trials.find((t: any) => t.label === run.label).variant)
    assert.equal(new Set(variants).size, 3)
    assert.ok(variants.every((v) => variants.filter((item) => item === v).length === 2))
  }
})

test('comparison remains internal without facilitator attestations, preserves ties and reports paired outcomes', (t) => {
  const { dir, protocolFile, runsFile } = scoredFixture(t)
  const internal = scoreStudy(dir)
  assert.equal(internal.status, 'internal')
  assert.equal(internal.decision, 'not assessed')
  assert.equal(internal.preferredBriefs, 4)
  assert.equal(internal.byBrief.find((v) => v.id === 'folio')?.vsClaude.ties, 6)
  assert.equal(internal.overall.forma.completed, 36)
  assert.equal(internal.overall.forma.costUSD, null)
  assert.equal(internal.overall.forma.medianSuccessfulSeconds, 90)
  write(protocolFile, {
    ...read(protocolFile),
    blind: true,
    comparable: true,
    representative: true,
    recruitment: 'test switch',
  })
  assert.equal(scoreStudy(dir).decision, 'met')
  const runs = read(runsFile)
  runs.find((r: any) => r.tool === 'forma').criticalBlockers.push('Synthetic failure')
  write(runsFile, runs)
  assert.equal(scoreStudy(dir).decision, 'missed')
  runs[1].seconds = 1900
  write(runsFile, runs)
  assert.equal(scoreStudy(dir).status, 'internal')
})

test('ties cannot win, incomplete comparisons cannot pass, assignments are checked', (t) => {
  const { dir, participants, protocolFile } = scoredFixture(t)
  write(protocolFile, {
    ...read(protocolFile),
    blind: true,
    comparable: true,
    representative: true,
    recruitment: 'test switch',
  })
  for (const path of participants.slice(0, 3)) {
    const sheet = read(path)
    sheet.sessions.find((s: any) => s.brief === 'berth').trials.forEach((trial: any) => (trial.rank = 1))
    write(path, sheet)
  }
  const tied = scoreStudy(dir)
  assert.equal(tied.preferredBriefs, 3)
  assert.equal(tied.decision, 'missed')
  const sheet = read(participants[0])
  sheet.sessions[0].reason = null
  write(participants[0], sheet)
  assert.equal(scoreStudy(dir).status, 'internal')
  sheet.sessions.reverse()
  write(participants[0], sheet)
  assert.throws(() => scoreStudy(dir), /assignment/)
})
