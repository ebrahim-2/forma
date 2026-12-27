import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Project, Source } from '../src/types.ts'
import { Store } from '../src/store.ts'
import { auditOperation, runAudit } from '../src/audit.ts'
import { policyFrom } from '../src/audit-system.ts'

function sample(app: string, directions = ['one'], policy?: unknown): Source {
  const project: Project = {
    id: 'demo',
    name: 'Demo',
    brief: 'Choose a route',
    platforms: ['ios', 'android', 'web'],
    directions: directions.map((id) => ({
      id,
      name: id,
      rationale: id,
      start: id + '/ready',
      accent: '#123456',
      width: 390,
      height: 800,
      tokens: { brand: '#123456', radius: '12px' },
    })),
    screens: directions.map((id) => ({
      id,
      name: id,
      direction: id,
      flow: 'Main',
      states: [
        {
          id: 'ready',
          name: 'Select',
          goal: 'Pick an option',
          next: [{ action: 'Select', to: id + '/done' }],
        },
        { id: 'done', name: 'Done', goal: 'Review choice' },
      ],
    })),
  }
  return {
    project,
    files: {
      'project.json': Buffer.from(JSON.stringify(project)),
      'App.tsx': Buffer.from('export default function Demo({direction, state, locale}) { ' + app + ' }'),
      ...(policy ? { 'audit.json': Buffer.from(JSON.stringify(policy)) } : {}),
    },
  }
}

function save(source: Source, t: { after: (fn: () => void) => void }) {
  const root = mkdtempSync(join(tmpdir(), 'forma-audit-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const store = new Store(root)
  const { revision, id } = store.create(source, 'seed')
  return { store, id, revision }
}

test('color swaps keep layout similarity while a different task surface changes it', async (t) => {
  const { store, id, revision } = save(
    sample(
      `
    if(direction === 'map') return <main><canvas width="330" height="440"/><form><label>Find<input/></label><button>Go</button></form></main>
    return <main style={{color:direction === 'one'?'#123456':'purple'}}>
      <h1 style={{font:'inherit'}}>Lorem ipsum</h1>
      <p>A</p><p>B</p><p>C</p>
      {[1,2,3,4].map((i) => <article key={i} style={{background:'#fff',borderRadius:12,height:70}}>
        <button style={{height:40,width:120,borderRadius:24,background:'#123457',color:'white'}}>Choice {i}</button>
      </article>)}
    </main>
  `,
      ['one', 'two', 'map'],
    ),
    t,
  )
  const r = await runAudit(store, { id, revision })
  assert.equal(r.version, 1)
  assert.equal(r.scope, 'all')
  assert.equal(r.rendered, 15)
  assert.equal(r.requested, r.rendered)
  assert.equal(r.comparisons.length, 3)
  assert.equal(r.comparisons[0].layout, 1)
  assert.equal(r.comparisons[0].routes, 1)
  assert.deepEqual(
    r.comparisons.map((c) => c.similar),
    [true, false, false],
  )
  for (const code of [
    'similar-directions',
    'flat-hierarchy',
    'generic-copy',
    'panel-repetition',
    'pill-repetition',
    'near-token',
    'competing-actions',
  ]) {
    assert.ok(
      r.findings.some((f) => f.code === code && f.severity === 'review' && f.repair.length > 0),
      code,
    )
  }
  assert.ok(r.recurring.some((f) => f.code === 'generic-copy' && f.states === 4))
  assert.equal(store.summary(id).revision, revision)
})

test('touch guidelines distinguish separated targets, close peers, disabled and inline targets', async (t) => {
  const { store, id } = save(
    sample(`
    return <main dir="ltr" style={{width:360}}>
      <style>{'button{padding:0;border:0;width:16px;height:16px} nav{display:flex;gap:2px}'}</style>
      <nav><button data-id="a">a</button><button data-id="b">b</button></nav>
      <p style={{marginTop:50}}><button data-id="c">c</button>
        <button data-id="disabled" disabled>d</button>
        <button data-id="hidden" hidden>e</button></p>
      <button style={{width:46,height:46}} data-id="near">+</button>
      <label style={{display:'block',width:50,height:50}}><input data-id="check" type="checkbox"/></label>
      <p>Some <a href="#terms" data-id="inline">terms</a> apply</p>
    </main>
  `),
    t,
  )
  const r = await runAudit(store, { id })
  const base = r.findings.filter(
    (f) =>
      f.key === 'one/ready' && f.target.width === 390 && f.target.locale === 'en' && f.target.fontScale === 1,
  )
  const platforms = (key: string) =>
    base
      .filter((f) => f.selector === '[data-id="' + key + '"]' && f.code === 'touch-target')
      .map((f) => f.platform)
      .sort()
  assert.deepEqual(platforms('a'), ['android', 'ios', 'web'])
  assert.deepEqual(platforms('b'), ['android', 'ios', 'web'])
  assert.deepEqual(platforms('c'), ['android', 'ios'])
  assert.deepEqual(platforms('near'), ['android'])
  assert.deepEqual(platforms('check'), [])
  assert.deepEqual(platforms('disabled'), [])
  assert.deepEqual(platforms('hidden'), [])
  assert.ok(!platforms('inline').includes('web'))
  assert.ok(r.findings.some((f) => f.code === 'overflow' && f.target.width === 320))
  assert.ok(r.findings.some((f) => f.code === 'rtl-direction' && f.target.locale === 'ar'))
  assert.equal(r.ok, true)
})

const rules = [
  {
    direction: 'one',
    component: 'save',
    requiredVariants: ['primary', 'busy'],
    bindings: [{ variant: 'primary', property: 'backgroundColor', token: 'brand' }],
  },
]
const app = `return <main>
  <button data-id="action" data-component="save" data-variant="primary" style={{height:52,width:100,backgroundColor:state==='ready'?'#123456':'#333333'}}>Save</button>
  <button hidden data-component="save" data-variant="busy">Saving</button>
</main>`

test('audits observe variants in the rendered UI, enforce bindings and limit exceptions to exact measurements', async (t) => {
  const original = sample(app, ['one'], { version: 1, components: rules })
  const { store, id, revision } = save(original, t)
  const r = await runAudit(store, { id })
  assert.equal(r.ok, false)
  assert.equal(r.summary.error, 2)
  assert.ok(r.findings.some((f) => f.code === 'component-drift' && f.selector === '[data-id="action"]'))
  assert.ok(r.findings.some((f) => f.code === 'missing-variant' && f.evidence.includes('save/busy')))
  assert.deepEqual(r.components[0].variants, ['primary'])
  const finding = r.findings.find((f) => f.code === 'token-mismatch')!
  assert.equal(finding.key, 'one/done')
  const policy = {
    version: 1,
    components: rules,
    exceptions: [{ fingerprint: finding.fingerprint, reason: 'Intentional separate confirmation color.' }],
  }
  const revised = sample(app, ['one'], policy)
  const update = store.propose(id, revision, revised, 'Record exception', 'override')
  const next = await runAudit(store, { id })
  assert.equal(next.summary.error, 1)
  assert.equal(next.summary.excepted, 1)
  assert.equal(next.exceptions[0].status, 'applied')
  assert.equal(next.exceptions[0].issue?.fingerprint, finding.fingerprint)
  const changed = sample(app.replace('#333333', '#222222'), ['one'], policy)
  store.propose(id, update.revision, changed, 'New color', 'adjust')
  const result = await runAudit(store, { id })
  assert.equal(result.summary.error, 2)
  assert.equal(result.exceptions[0].status, 'unmatched')
  const part = await auditOperation(
    store,
    'audit',
    { id, revision, targets: [{ key: 'one/done' }], limit: 1 },
    () => {
      throw Error('No external reads')
    },
  )
  assert.equal(part.revision, revision)
  assert.equal(part.scope, 'subset')
  assert.equal(part.source.requiredVariantCoverage, false)
  assert.equal(part.total, 1)
  assert.equal(part.findings[0].code, 'token-mismatch')
})

test('invalid policies and unsupported property bindings cannot silently pass', () => {
  const source = (policy: unknown) => policyFrom(sample(app, ['one'], policy))
  assert.throws(() => source({ version: 1, exceptions: [{ fingerprint: '*', reason: 'Ignore' }] }))
  assert.throws(
    () => source({ version: 1, components: [{ ...rules[0], direction: 'missing' }] }),
    /Unknown audit direction/,
  )
  assert.throws(
    () =>
      source({
        version: 1,
        components: [{ ...rules[0], bindings: [{ variant: 'primary', property: 'color', token: 'radius' }] }],
      }),
    /unsupported token/,
  )
  assert.throws(() => source({ version: 1, components: rules, script: 'ignored' }))
})

test('failed preview cannot be treated as a clean or complete component sample', async (t) => {
  const { store, id } = save(
    sample("throw Error('Broken component')", ['one'], { version: 1, components: rules }),
    t,
  )
  const result = await runAudit(store, { id, targets: [{ key: 'one/ready' }] })
  assert.equal(result.ok, false)
  assert.equal(result.rendered, 0)
  assert.equal(result.findings[0].code, 'render-error')
  assert.equal(result.source.requiredVariantCoverage, false)
})
