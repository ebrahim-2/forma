import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Store } from '../src/store.ts'
import { consistencyOperation, runConsistency } from '../src/consistency.ts'
import { runAudit } from '../src/audit.ts'
import type { Project, Source } from '../src/types.ts'

function example(body: string, policy?: unknown): Source {
  const project: Project = {
    id: 'demo',
    name: 'Venue booking',
    brief: 'Reserve a court',
    platforms: ['web'],
    directions: ['list', 'map'].map((id) => ({
      id,
      name: id,
      rationale: id,
      start: id + '/ready',
      accent: '#123456',
      tokens: { brand: '#123456' },
      width: 390,
      height: 800,
    })),
    screens: ['list', 'court', 'confirm', 'map'].map((id) => ({
      id,
      name: id,
      flow: 'Reserve',
      direction: id === 'map' ? 'map' : 'list',
      states: [{ id: 'ready', name: 'Select', goal: 'Choose a court' }],
    })),
  }
  return {
    project,
    files: {
      'project.json': Buffer.from(JSON.stringify(project)),
      'App.tsx': Buffer.from('export default function App({screen, theme, locale}) { ' + body + ' }'),
      ...(policy ? { 'audit.json': Buffer.from(JSON.stringify(policy)) } : {}),
    },
  }
}

function save(t: TestContext, source: Source) {
  const root = mkdtempSync(join(tmpdir(), 'forma-consistency-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const store = new Store(root)
  const { id, revision } = store.create(source, 'seed')
  return { store, id, revision }
}

const form = `
  const changed = screen === 'court'
  return <main>
    <h1 data-role="title" data-id="heading" style={{ fontFamily:changed?'Georgia':'Arial', letterSpacing:changed?2:1, lineHeight:changed?2:1.3 }}>Venue</h1>
    <button data-component="book" data-variant="primary" data-id="reserve" tabIndex={changed?-1:0}
      style={{ padding:changed?'10px 14px':'8px 12px', borderRadius:changed?8:12, backgroundColor:changed?'#123455':'#123456', cursor:changed?'default':'pointer', pointerEvents:changed?'none':'auto' }}>Book</button>
    <p data-id="summary" style={{fontSize:changed?14:16}}>Total</p>
  </main>`
const list = [{ key: 'list/ready' }, { key: 'court/ready' }, { key: 'confirm/ready' }]

test('rendered roles and components expose precise style and interaction drift, with paginated findings', async (t) => {
  const { store, id, revision } = save(t, example(form))
  const report = await consistencyOperation(store, 'consistency', { id, targets: list, limit: 2 })
  assert.equal(report.complete, true)
  assert.equal(report.compared, 9)
  assert.equal(report.total, 3)
  assert.equal(report.findings.length, 2)
  assert.deepEqual(report.summary, { error: 0, warning: 2, review: 1 })
  const heading = report.findings.find((f) => f.identity?.kind === 'role')!
  assert.equal(heading.selector, '[data-id="heading"]')
  assert.equal(heading.target.key, 'court/ready')
  assert.equal(heading.reference?.target.key, 'list/ready')
  assert.equal(heading.reference?.revision, revision)
  assert.deepEqual(heading.changes?.map((c) => c.property).sort(), [
    'fontFamily',
    'letterSpacing',
    'lineHeight',
  ])
  const button = report.findings.find((f) => f.identity?.key === 'book')!
  assert.equal(button.identity?.variant, 'primary')
  const changes = new Map(button.changes?.map((c) => [c.property, c]))
  for (const key of [
    'tabStop',
    'cursor',
    'pointerEvents',
    'targetHeight',
    'backgroundColor',
    'paddingBlockEnd',
  ] as const)
    assert.ok(changes.has(key), key)
  assert.deepEqual(changes.get('borderRadius'), { property: 'borderRadius', expected: '12px', actual: '8px' })
  const next = await runConsistency(store, { id, targets: list, offset: 2 })
  assert.equal(next.findings[0].identity?.kind, 'id')
  assert.equal(next.findings[0].severity, 'review')
  assert.equal(store.summary(id).revision, revision)
})

test('a selected approval catches system-wide drift, respects explicit baselines and expires on reopening', async (t) => {
  const { store, id, revision } = save(t, example(form.replace("screen === 'court'", 'false')))
  store.approve(id, revision, 'direction:list', 'The list is the chosen direction')
  const next = store.propose(
    id,
    revision,
    example(form.replace("screen === 'court'", "screen !== 'list'")),
    'Adjust the shared buttons',
    'update',
  )
  const result = await runConsistency(store, { id })
  assert.equal(result.scope, 'selected')
  assert.equal(result.requested, 3)
  assert.equal(result.baselineSource, 'approval')
  assert.equal(result.baseline, revision)
  assert.equal(result.againstBaseline, 9)
  assert.equal(result.findings.length, 6)
  assert.ok(
    result.findings.every((f) => f.code === 'baseline-drift' && f.reference?.target.key === f.target.key),
  )
  const reopened = store.propose(
    id,
    next.revision,
    example(form.replace("screen === 'court'", 'true')),
    'Explore another direction',
    'reopen',
    undefined,
    true,
  )
  const reset = await runConsistency(store, { id })
  assert.equal(reset.baseline, null)
  assert.equal(reset.scope, 'all')
  const explicit = await runConsistency(store, {
    id,
    revision: reopened.revision,
    baseline: revision,
    targets: [list[0]],
  })
  assert.equal(explicit.baselineSource, 'explicit')
  assert.equal(explicit.againstBaseline, 3)
  assert.equal(explicit.findings.length, 3)
  assert.ok(explicit.findings.every((f) => f.reference?.revision === revision))
})

test('separates variants, environments, directions and interactive states, without inferring generic control families', async (t) => {
  const { store, id } = save(
    t,
    example(`
    const other = screen !== 'list'
    const env = screen === 'map' || locale === 'ar' || theme === 'dark'
    return <main>
      <button data-component="book" style={{fontSize:env?10:16}}>Book</button>
      <button data-component="book" data-variant={other?'small':'large'} style={{fontSize:other?10:16}}>Details</button>
      <button data-component="hold" disabled={other} style={{fontSize:other?10:16}}>Hold</button>
      <button data-role="star" aria-pressed={other} style={{fontSize:other?10:16}}>Favorite</button>
      <button data-role="details" aria-expanded={other} style={{fontSize:other?10:16}}>More</button>
      <button className="button" style={{fontSize:other?10:16}}>Other</button>
    </main>`),
  )
  const result = await runConsistency(store, {
    id,
    targets: [...list, { key: 'map/ready' }, { ...list[0], theme: 'dark' }, { ...list[0], locale: 'ar' }],
  })
  assert.equal(result.measured, 30)
  assert.ok(result.findings.every((f) => f.code === 'no-peer'))
  assert.equal(result.total, 3)
  assert.equal(result.complete, false)
})

test('target windows use the starting view as a reference and give explicit evidence of missing scans', async (t) => {
  const { store, id } = save(
    t,
    example(
      `
    if (screen === 'map') throw Error('Map failed')
    if (screen === 'confirm') return <button>Unnamed</button>
    ` + form,
    ),
  )
  const page = await runConsistency(store, { id, targetOffset: 1, targetLimit: 1 })
  assert.equal(page.complete, false)
  assert.equal(page.nextTargetOffset, 2)
  assert.equal(page.targetTotal, 4)
  assert.equal(page.anchors, 1)
  assert.equal(page.compared, 3)
  assert.equal(page.total, 3)
  const last = await runConsistency(store, { id, targetOffset: 2, targetLimit: 2 })
  assert.equal(last.nextTargetOffset, null)
  assert.equal(last.ok, false)
  assert.equal(last.rendered, 1)
  assert.deepEqual(
    last.findings.map((f) => f.code),
    ['render-error', 'unmeasured-target'],
  )
  await assert.rejects(runConsistency(store, { id, targetLimit: 61 }))
  await assert.rejects(runConsistency(store, { id, targetOffset: 4 }), /targetOffset/)
  await assert.rejects(consistencyOperation(store, 'consistency', { id, js: 'alert(1)' }))
  await assert.rejects(consistencyOperation(store, 'other', { id }), /Unknown/)
})

test('shares exact token failures and exceptions with audit and only infers missing variants after a full scan', async (t) => {
  const policy = {
    version: 1,
    components: [
      {
        direction: 'list',
        component: 'book',
        requiredVariants: ['primary', 'pending'],
        bindings: [{ variant: 'primary', property: 'backgroundColor', token: 'brand' }],
      },
    ],
  }
  const { store, id, revision } = save(t, example(form, policy))
  const audit = await runAudit(store, { id, targets: [list[1]] })
  const fingerprint = audit.findings.find((f) => f.code === 'token-mismatch')!.fingerprint
  const all = await runConsistency(store, { id })
  assert.equal(all.ok, false)
  assert.equal(all.summary.error, 2)
  assert.equal(all.findings.find((f) => f.code === 'token-mismatch')?.fingerprint, fingerprint)
  store.propose(
    id,
    revision,
    example(form, {
      ...policy,
      exceptions: [{ fingerprint, reason: 'A deliberately different brand tint.' }],
    }),
    'Document tint',
    'policy',
  )
  const subset = await runConsistency(store, { id, targets: list })
  assert.equal(subset.excepted, 1)
  assert.equal(subset.ok, true)
  assert.ok(!subset.findings.some((f) => f.code === 'missing-variant'))
})

test('shared audit measurements scope inferred IDs by role while detecting lost interaction semantics', async (t) => {
  const body = `
    return <main>
      <h1 data-role="heading">Booking</h1>
      {screen === 'court' ? <section data-id="series" style={{padding:20}}><span>Series</span></section> : <button data-id="series">Series</button>}
      {screen === 'court' ? <span data-component="manage">Manage</span> : <button data-component="manage">Manage</button>}
    </main>`
  const { store, id, revision } = save(t, example(body))
  const regular = await runAudit(store, { id, targets: list })
  const combined = await runAudit(store, { id, targets: list }, { peers: true })
  assert.deepEqual(combined.findings, regular.findings)
  assert.equal(combined.consistency?.total, 1)
  assert.equal(combined.consistency?.findings[0].identity?.key, 'manage')
  assert.ok(combined.consistency?.findings[0].changes?.some((c) => c.property === 'role'))
  const standalone = await runConsistency(store, { id, targets: list })
  assert.deepEqual(combined.consistency?.findings, standalone.findings)
  const changed = body
    .replace('<button data-id="series">Series</button>', '<span data-id="series">Series</span>')
    .replace('data-role="heading"', '')
  store.propose(id, revision, example(changed), 'Change series trigger', 'series')
  const comparison = await runConsistency(store, { id, baseline: revision, targets: [list[0]] })
  assert.equal(comparison.total, 2)
  assert.equal(comparison.complete, false)
  const missing = comparison.findings.find((f) => f.code === 'missing-part')
  assert.equal(missing?.identity?.key, 'heading')
  assert.equal(missing?.reference?.target.key, 'list/ready')
  const series = comparison.findings.find((f) => f.identity?.key === 'series')
  assert.ok(series?.changes?.some((c) => c.property === 'role' && c.expected === 'button'))
})

test('a newly added screen can reuse a prior start view in the requested locale and theme', async (t) => {
  const old = example(form)
  old.project.screens = old.project.screens.filter((s) => s.id !== 'court')
  old.files['project.json'] = Buffer.from(JSON.stringify(old.project))
  const { store, id, revision } = save(t, old)
  store.propose(id, revision, example(form), 'Introduce court details', 'add-court')
  const targets = [{ key: 'court/ready', locale: 'ar', theme: 'dark' as const }]
  const result = await runConsistency(store, { id, baseline: revision, targets })
  assert.equal(result.complete, true)
  assert.equal(result.baselineRendered, 1)
  assert.equal(result.againstBaseline, 3)
  for (const finding of result.findings) {
    assert.equal(finding.reference?.target.key, 'list/ready')
    assert.equal(finding.reference?.target.locale, 'ar')
    assert.equal(finding.reference?.target.theme, 'dark')
  }
})

function withFaces(body: string) {
  const source = example(body)
  source.files['App.tsx'] = Buffer.concat([Buffer.from("import './type.css'\n"), source.files['App.tsx']])
  source.files['type.woff2'] = readFileSync(new URL('../examples/service/manrope.woff2', import.meta.url))
  source.files['type.css'] = Buffer.from(`
    @font-face {font-family: "Match UI"; src: url('./type.woff2'); font-weight: normal}
    @font-face {font-family: "Match UI"; src: url('./type.woff2'); font-weight: bold}
    @font-face {font-family: Regular; src: url('./type.woff2'); font-weight: 400}
    @font-face {font-family: Flex; src: url('./type.woff2'); font-weight: 400 800}
    main {font-family: "Match UI", sans-serif}
    .ordinary {font-family: Regular; font-weight: 500; font-synthesis: none; -webkit-text-stroke-width: .25px}
  `)
  return source
}

test('loaded weight descriptors expose inherited emphasis, static gaps and synthesis without guessing system fonts', async (t) => {
  const { store, id } = save(
    t,
    withFaces(`
    return <main data-id="view">
      <p>Regular</p>
      <p data-id="name" style={{fontWeight:700}}>Bold <strong>Venue</strong></p>
      <p data-id="timer" style={{fontWeight:700}}>Time <b>Today</b></p>
      <span className="ordinary">Slot</span><span className="ordinary">Price</span>
      <p style={{fontFamily:'Flex',fontWeight:550}}>Variable</p>
      <p style={{fontFamily:'system-ui',fontWeight:900}}>System</p>
      <p style={{fontFamily:'Arial, Regular',fontWeight:800}}>Native first</p>
      <span hidden className="ordinary">Hidden</span>
    </main>
  `),
  )
  const targets = [list[0]]
  const report = await runConsistency(store, { id, targets })
  assert.equal(report.ok, true)
  assert.deepEqual(report.typography, { checked: 8, unsupported: 4, limited: false })
  const gaps = report.findings.filter((f) => f.code === 'font-weight-fallback')
  assert.equal(gaps.length, 3)
  assert.ok(gaps.every((f) => f.severity === 'review'))
  const emphasis = gaps.find((f) => f.font?.tag === 'strong')!
  assert.match(emphasis.selector!, /data-id="name".*strong/)
  assert.equal(emphasis.font?.requested, 900)
  assert.equal(emphasis.font?.family, 'Match UI')
  assert.deepEqual(emphasis.font?.ranges, [
    [400, 400],
    [700, 700],
  ])
  assert.match(emphasis.repair, /emphasis/)
  const regular = gaps.find((f) => f.font?.family === 'Regular')!
  assert.equal(regular.font?.requested, 500)
  assert.equal(regular.font?.instances, 2)
  assert.equal(regular.font?.synthesis, 'none')
  assert.equal(regular.font?.stroke, '0.25px')
  assert.deepEqual(regular.font?.ranges, [[400, 400]])
  const combined = await runAudit(store, { id, targets }, { peers: true })
  assert.deepEqual(combined.consistency?.typography, report.typography)
  assert.deepEqual(
    combined.consistency?.findings.filter((f) => f.code === 'font-weight-fallback'),
    gaps,
  )
})

test('named text exposes stroke and synthesis drift even when the family supports both weights', async (t) => {
  const { store, id } = save(
    t,
    withFaces(`
    return <p data-role="caption" style={{
      fontFamily:'Flex', fontWeight:600, fontSynthesis:screen === 'list'?'none':'weight',
      WebkitTextStrokeWidth:screen === 'list'?0:'.5px'
    }}>Reserve</p>
  `),
  )
  const report = await runConsistency(store, { id, targets: list.slice(0, 2) })
  assert.deepEqual(report.typography, { checked: 2, unsupported: 0, limited: false })
  assert.deepEqual(
    report.findings[0].changes?.map((c) => c.property),
    ['fontSynthesisWeight', 'textStrokeWidth'],
  )
})

test('font review caps distinct samples per view without blocking the design', async (t) => {
  const { store, id } = save(
    t,
    withFaces(`
    return <main data-id="example">{Array.from({length:30}, (_,i) =>
      <span key={i} style={{fontWeight:500 + i}}>Label</span>
    )}</main>
  `),
  )
  const report = await runConsistency(store, { id, targets: [list[0]] })
  assert.equal(report.ok, true)
  assert.deepEqual(report.typography, { checked: 30, unsupported: 30, limited: true })
  assert.equal(report.findings.filter((f) => f.code === 'font-weight-fallback').length, 24)
})
