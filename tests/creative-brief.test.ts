import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { packet } from '../src/conductor.ts'
import { workingBrief } from '../src/language-brief.ts'
import { Store } from '../src/store.ts'
import { readSource } from '../src/validate.ts'

function fixture(t: TestContext, discovery: boolean) {
  const root = mkdtempSync(join(tmpdir(), 'forma-brief-drift-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const store = new Store(root)
  const project = readSource(join(import.meta.dirname, '../examples/service'))
  const { id, name, platforms, product, brief } = project.project
  const initial = discovery
    ? workingBrief({ id, name, task: brief, role: product!.audience, platforms: platforms.join(',') })
    : project
  const { revision } = store.create(initial, 'test')
  const plans = JSON.parse(
    readFileSync(join(import.meta.dirname, '../evaluation/workflow/sera.json'), 'utf8'),
  )
  for (const plan of plans) {
    if (plan.kind === 'journey') plan.preserve = product!.preserve
    store.saveWork(id, revision, plan)
  }
  function publish(message: string) {
    project.files['project.json'] = Buffer.from(JSON.stringify(project.project))
    return store.propose(id, store.summary(id).revision, project, message, message).revision
  }
  return { store, revision, publish, product: product!, view: () => packet(store, id) }
}

test('Discovery enrichment is quiet. A late visual constraint surfaces without rewriting plans or progress.', (t) => {
  const { store, revision, publish, product, view } = fixture(t, true)
  assert.equal(view().phase, 'build')
  const draft = publish('First design')
  assert.equal(view().creativeBriefDrift, undefined)
  product.preserve = [...product.preserve!.reverse(), 'Use the established identity across all options.']
  product.references!.push({ id: 'theme', insight: 'Avoid leaking this preference', kind: 'assumption' })
  publish('Retain identity')
  const saved = store.summary('service')
  const status = view()
  assert.equal(status.phase, 'verify')
  assert.equal(status.creativeBriefDrift?.conceptsRevision, revision)
  assert.deepEqual(status.creativeBriefDrift?.preserveAdded?.items, [product.preserve.at(-1)])
  assert.equal(status.creativeBriefDrift?.preserveRemoved, undefined)
  assert.deepEqual(status.creativeBriefDrift?.visualReferencesChanged?.items, ['theme'])
  assert(!JSON.stringify(status).includes('leaking this preference'))
  assert.equal(packet(store, 'service', draft).creativeBriefDrift, undefined)
  assert.deepEqual(store.summary('service'), saved)
})

test('Existing briefs ignore reordering and ordinary research, and flag visual intent or constraint changes', (t) => {
  const { publish, product, view } = fixture(t, false)
  product.preserve!.reverse()
  product.references!.push({ id: 'capacity', insight: 'Allow larger parties', kind: 'assumption' })
  publish('New evidence')
  assert.equal(view().creativeBriefDrift, undefined)
  const removed = product.preserve!.pop()
  product.thesis = 'New design thesis'
  product.references!.push({ id: 'guide', insight: 'الهوية البصرية', kind: 'assumption' })
  publish('Revised focus')
  const drift = view().creativeBriefDrift
  assert.equal(drift?.thesisChanged, true)
  assert.deepEqual(drift?.preserveRemoved?.items, [removed])
  assert.deepEqual(drift?.visualReferencesChanged?.items, ['guide'])
})

test('Assessment points to the current design review and keeps creative rationale private', (t) => {
  const { store, publish, product, view } = fixture(t, false)
  product.thesis = 'Prefer the second concept'
  const revision = publish('New thesis')
  // Only exercise packet routing. No real review or approval is being recorded.
  const check = store.publishCheck('service', {
    ok: true,
    revision,
    scope: 'all',
    renderer: 'fixture',
    cases: [],
    groups: [],
    affected: [],
    removed: [],
    findings: [],
    rendered: 0,
    cached: 0,
  })
  store.saveWork(
    'service',
    revision,
    {
      kind: 'verification',
      summary: 'Test routing',
      at: check.at,
      ok: true,
      cases: 0,
      audited: 0,
      issues: [],
      counts: { error: 0, warning: 0, review: 0, excepted: 0 },
    },
    check,
  )
  const status = view()
  assert.equal(status.phase, 'assess')
  assert('designReview' in status)
  assert.equal(status.designReview, 'design-review service --revision ' + revision)
  assert.equal(status.creativeBriefDrift?.thesisChanged, true)
  assert(!JSON.stringify(status).includes(product.thesis))
})
