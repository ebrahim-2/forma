import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Store } from '../src/store.ts'
import { base, execute, preflight } from '../src/core.ts'
import { readSource } from '../src/validate.ts'
import { patchSource } from '../src/language.ts'
import { readiness, explain } from '../src/intelligence.ts'
import { context, impact, critique, why } from '../src/intelligence-query.ts'

function isolated(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'forma-intent-'))
  t.after(() => rmSync(root, { force: true, recursive: true }))
  return new Store(root)
}
const hotel = () => readSource(join(base, 'examples', 'wayfare'))
const key = 'map-checkout/sold-out'

test('a design brief starts with unanswered questions and no fabricated rationale', async (t) => {
  const store = isolated(t)
  const input = {
    id: 'locker',
    name: 'Locker',
    task: 'Find a parcel',
    role: 'Courier',
    mode: 'enhance',
    platforms: 'ios, android',
    request: 'start',
  }
  const initial = await execute(store, 'brief', input)
  assert.deepEqual(await execute(store, 'brief', input), initial)
  const summary = store.summary(input.id)
  assert.equal(summary.project.product?.mode, 'enhance')
  assert.deepEqual(summary.project.platforms, ['ios', 'android'])
  assert.equal(why(summary, 'brief/ready').rationale, 'unknown')
  assert.equal(readiness(summary.project).ready, false)
  const diagnosis = critique(summary, {}, null)
  assert.equal(diagnosis.reviewReady, false)
  assert.ok(diagnosis.blockers.items.some((f) => f.code === 'preserve'))
  assert.ok(diagnosis.blockers.items.some((f) => f.code === 'unchecked'))
  assert.equal(summary.approvals.length, 0)
})

test('focused queries retain linked evidence, limit detail and preserve platform boundaries', (t) => {
  const store = isolated(t),
    src = hotel()
  const { id, revision } = store.create(src, 'initial')
  store.comment(id, revision, { key, element: 'alt' }, 'Show this price.')
  const summary = store.summary(id)
  assert.equal(readiness(src.project).ready, true)
  assert.equal(why(summary, key).rationale, 'recorded')
  const scope = explain(src.project, key)
  assert.deepEqual(
    scope.decisions.map((d) => d.id),
    ['keep-trip'],
  )
  assert.ok(scope.incoming.some((e) => e.from === 'map-checkout/ready'))
  assert.ok(scope.references.some((r) => r.kind === 'assumption'))
  const result = context(summary, { key, platform: 'ios' }, null)
  assert.deepEqual(result.requirements[0].targets, [key])
  assert.equal(result.open.total, 1)
  assert.deepEqual(result.coverage, [[key, 'ios', 'unknown']])
  assert.ok(JSON.stringify(result).length < JSON.stringify(src.project).length / 2)
  const dependencies = impact(summary, { requirement: 'recover', direction: 'map', limit: 1, offset: 1 })
  assert.equal(dependencies.states.total, 3)
  assert.equal(dependencies.states.items.length, 1)
  assert.equal(dependencies.adjacent.items.length, 1)
  assert.equal(dependencies.appChecks, 9)
  assert.equal(dependencies.verifiedBehavior, 0)
  assert.throws(() => impact(summary, { requirement: 'invented' }), /Unknown requirement/)
  assert.throws(() => context(summary, { component: 'invented' }, null), /Unknown component/)
  const report = {
    scope: 'all',
    at: 'test',
    ok: true,
    cases: src.project.screens.flatMap((s) =>
      s.states.map((st) => ({ key: s.id + '/' + st.id, status: 'passed' })),
    ),
    findings: [],
  }
  assert.equal(critique({ ...summary, comments: [] }, {}, report).reviewReady, true)
  assert.equal(critique(summary, {}, report).reviewReady, false)
  assert.equal(critique({ ...summary, comments: [] }, {}, { ...report, scope: 'subset' }).reviewReady, false)
})

test('typed edits validate links and origins, preserve source and support existing projects', () => {
  const src = hotel()
  const goal = src.project.screens[0].states[0].goal
  const updated = patchSource(src, [
    { op: 'state', key: 'map-search/ready', set: { goal: 'Compare quickly' } },
    { op: 'unlink', from: 'map-search/ready', action: 'Edit trip' },
    { op: 'link', from: 'map-search/ready', action: 'Edit dates', to: 'map-search/filters' },
    {
      op: 'requirement',
      value: {
        id: 'new-rule',
        statement: 'Explain the price',
        targets: [key],
        acceptance: 'Show the total',
        sources: ['estimate'],
      },
    },
    {
      op: 'reference',
      value: { id: 'estimate', kind: 'assumption', insight: 'Guests expect a trip total.' },
    },
  ])
  assert.equal(src.project.screens[0].states[0].goal, goal)
  assert.equal(updated.project.screens[0].states[0].goal, 'Compare quickly')
  assert.equal(updated.files['App.tsx'], src.files['App.tsx'])
  assert.ok(explain(updated.project, key).references.some((r) => r.id === 'estimate'))
  assert.throws(
    () =>
      patchSource(src, [
        { op: 'decision', value: { id: 'broken', targets: ['missing/step'], choice: 'New', reason: 'Why' } },
      ]),
    /Unknown target/,
  )
  assert.throws(
    () => patchSource(src, [{ op: 'link', from: key, to: 'missing/step', action: 'Try' }]),
    /Broken transition/,
  )
  assert.throws(
    () =>
      patchSource(src, [
        { op: 'reference', value: { id: 'fake', kind: 'observation', insight: 'Unsupported' } },
      ]),
    /Missing source/,
  )
  assert.throws(
    () => patchSource(src, [{ op: 'token', direction: 'map', name: 'ghost', value: 'red' }]),
    /Unknown token/,
  )
  const legacy = readSource(join(base, 'examples', 'roster'))
  delete legacy.project.product
  const enriched = patchSource(legacy, [
    {
      op: 'intent',
      set: {
        mode: 'redesign',
        audience: 'Operations',
        outcome: 'Review a schedule',
        thesis: 'Prioritize shift coverage',
      },
    },
  ])
  assert.equal(enriched.project.product?.mode, 'redesign')
})

test('dry runs are read only, retries are idempotent, criteria changes invalidate just their targets', async (t) => {
  const store = isolated(t),
    src = hotel()
  const { id, revision } = store.create(src, 'base', await preflight(src))
  const evidence = {
    platform: 'web',
    kind: 'behavior',
    build: 'qa-1',
    environment: 'isolated fixture',
    status: 'passed',
    artifact: 'test-results',
  } as const
  store.record(id, revision, [
    { key, ...evidence },
    { key: 'map-search/ready', ...evidence },
  ])
  const requirement = src.project.product!.requirements!.find((r) => r.id === 'recover')!
  const input = {
    id,
    revision,
    message: 'Preserve the exact rate',
    request: 'change',
    edits: [
      {
        op: 'requirement',
        value: { ...requirement, acceptance: 'Confirm the exact quoted rate and trip inputs.' },
      },
    ],
  }
  const preview = await execute(store, 'patch', { ...input, mode: 'preview' })
  assert.ok(preview && 'affected' in preview)
  assert.deepEqual(new Set(preview.affected), new Set(requirement.targets))
  assert.equal(store.summary(id).history.length, 1)
  const changed = await execute(store, 'patch', input)
  assert.deepEqual(await execute(store, 'patch', input), changed)
  const current = store.summary(id)
  assert.equal(current.history.length, 2)
  assert.equal(current.coverage.find((c) => c.key === key && c.platform === 'web')?.status, 'stale')
  assert.equal(
    current.coverage.find((c) => c.key === 'map-search/ready' && c.platform === 'web')?.status,
    'passed',
  )
  assert.equal(why(store.summary(id, revision), key).changes.length, 1)
  await assert.rejects(execute(store, 'patch', { ...input, request: 'late' }), /Stale/)
})
