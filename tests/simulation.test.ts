import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport, getDefaultEnvironment } from '@modelcontextprotocol/sdk/client/stdio.js'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Store } from '../src/store.ts'
import { readSource } from '../src/validate.ts'
import { simulationOperation } from '../src/simulation.ts'

const key = 'map-search/ready'
function fixture(t: TestContext, code?: string) {
  const root = mkdtempSync(join(tmpdir(), 'forma-simulation-'))
  t.after(() => rmSync(root, { force: true, recursive: true }))
  const store = new Store(root)
  const source = readSource(join(import.meta.dirname, '../examples/wayfare'))
  if (code) source.files['App.tsx'] = Buffer.from(code)
  const { id, revision } = store.create(source, 'simulation')
  const run = (steps: object[], options: object = {}) =>
    simulationOperation(store, 'simulate', { id, revision, spec: { key, ...options, steps } })
  return { run, store, id, revision }
}

test('Wayfare preserves changed dates and late arrival through a sold-out interruption and reprices the alternative', async (t) => {
  const { run, store, id, revision } = fixture(t)
  const original = store.summary(id)
  const report = await run(
    [
      { click: '[data-id=edit-trip]' },
      { fill: '[data-id=end]', value: '2027-06-16' },
      { click: '[data-id=apply-trip]' },
      { click: '[data-id=open-stay]' },
      { capture: 'h1', as: 'hotel', read: 'text' },
      { click: '[data-id=review-stay]' },
      { capture: '.review .line span.sub', as: 'dates', read: 'text' },
      { click: '[data-id=late]' },
      { click: '[data-id=confirm]' },
      { state: 'map-checkout/sold-out' },
      { assert: '[role=alert]', containsRef: 'hotel' },
      { capture: '[data-id=alternative-0] strong', as: 'alternative', read: 'text' },
      { click: '[data-id=alternative-0]' },
      { capture: '.foot b bdi', as: 'rate', read: 'number' },
      { assert: '.foot strong', product: ['rate', 4] },
      { click: '[data-id=review-stay]' },
      { assert: '[data-id=late]', checked: true },
      { click: '[data-id=confirm]' },
      { state: 'map-confirmation/ready' },
      { assert: '.summary strong', textRef: 'alternative' },
      { assert: '.review .line span.sub', textRef: 'dates' },
      { assert: '.review .line b bdi', product: ['rate', 4] },
    ],
    { profiles: ['web', 'rtl'] },
  )
  assert.ok(report.passed, JSON.stringify(report.results))
  assert.deepEqual(
    report.results.map((r) => r.assertions),
    [6, 6],
  )
  assert.equal(report.results[1].target.locale, 'ar')
  assert.equal(report.revision, revision)
  assert.deepEqual(store.summary(id), original)
})

const mock = `
import React, { useState } from 'react'
export default function App() {
  const [name, setName] = useState('guest')
  const [conflict, setConflict] = useState(false)
  return <main dir="rtl">
    <span>حجز</span><strong>٤٬٥٠٠٫٥٠ ريال</strong><em>٢٥ ريال</em>
    <b>4,525.50 ريال</b><small>2 × 15</small>
    {conflict ? <>
      <p>{name}</p>
      <button id="retry" onClick={()=>setConflict(false)}>تعديل</button>
      <button id="forget" onClick={()=>{setName('guest'); setConflict(false)}}>إلغاء</button>
    </> : <>
      <input id="guest" style={{fontSize:'13px'}} value={name} onChange={(e)=>setName(e.target.value)} />
      <button id="next" onClick={()=>setConflict(true)}>احجز</button>
    </>}
  </main>
}
`
const changed = 'فريق تجريبي'
const edit = [
  { fill: '#guest', value: changed },
  { capture: '#guest', as: 'user', read: 'value' },
  { interrupt: 'compact' },
  { interrupt: 'restore' },
  { click: '#next' },
  { assert: 'p', containsRef: 'user' },
]

test('mobile profiles report sizing warnings while testing recovery, Arabic numbers and price relationships', async (t) => {
  const { run } = fixture(t, mock)
  const report = await run(
    [
      ...edit,
      { click: '#retry' },
      { assert: '#guest', valueRef: 'user' },
      { capture: 'strong', as: 'price', read: 'number' },
      { capture: 'em', as: 'fee', read: 'number' },
      { assert: 'strong', number: 4500.5 },
      { assert: 'strong', excludes: '٢٥' },
      { assert: 'strong', numberRef: 'price' },
      { assert: 'b', sum: ['fee', 'price'] },
    ],
    { profiles: ['ios', 'android'], locale: 'ar' },
  )
  assert.ok(report.passed, JSON.stringify(report.results))
  assert.deepEqual(
    report.results.map(({ target }) => target.width),
    [390, 360],
  )
  assert.ok(report.results.every((r) => r.findings.some((f) => f.code === 'touch-target')))
  assert.ok(report.results[0].findings.some((f) => f.code === 'input-size'))
  assert.ok(!JSON.stringify(report).includes(changed))
})

test('returning to the right screen with the wrong data fails without exposing field values', async (t) => {
  const { run } = fixture(t, mock)
  const report = await run([...edit, { click: '#forget' }, { assert: '#guest', valueRef: 'user' }])
  const [result] = report.results
  assert.equal(report.passed, false)
  assert.equal(result.completed, 7)
  assert.equal(result.failedAction, 'assert.valueRef')
  assert.equal(result.findings[0].code, 'assertion')
  assert.equal(result.findings[0].step, 8)
  assert.ok(!JSON.stringify(report).includes(changed))
})

test('ambiguous amounts and a left-to-right Arabic layout both fail independently', async (t) => {
  const { run } = fixture(t, mock.replace('dir="rtl"', 'dir="ltr"'))
  const report = await run([{ assert: 'small', number: 2 }], { profiles: ['rtl'] })
  assert.equal(report.passed, false)
  assert.deepEqual(
    report.results[0].findings.map((f) => f.code),
    ['rtl-direction', 'ambiguous-number'],
  )
})

test('invalid tasks are rejected before browser work', async (t) => {
  const { run } = fixture(t)
  await assert.rejects(run([{ click: '#start' }]), /acceptance/)
  await assert.rejects(run([{ assert: 'b', numberRef: 'missing' }]), /earlier/)
  await assert.rejects(
    run([
      { capture: 'b', as: 'x', read: 'text' },
      { assert: 'b', sum: ['x', 1] },
    ]),
    /earlier/,
  )
  await assert.rejects(run([{ assert: 'b', number: 1, text: '1' }]))
  await assert.rejects(run([{ assert: 'b >> nth=0', number: 1 }]))
  await assert.rejects(run([{ script: 'window.close()' }]))
  await assert.rejects(run([{ assert: 'b', text: 'ok' }], { profiles: ['web', 'web'] }), /once/)
})

test('an ignored edit cannot pass by comparing a default value with itself', async (t) => {
  const { run } = fixture(t, mock.replace('setName(e.target.value)', 'setName("guest")'))
  const report = await run(edit)
  assert.equal(report.passed, false)
  assert.equal(report.results[0].findings[0].code, 'rejected-input')
  assert.equal(report.results[0].completed, 0)
})

test('CLI and MCP exercise the same pinned task in a temporary library', async (t) => {
  const { store, id, revision } = fixture(t, mock)
  const cwd = join(import.meta.dirname, '..')
  const env = {
    ...getDefaultEnvironment(),
    FORMA_HOME: store.root,
    FORMA_WORKSPACE: join(store.root, 'workspace'),
    ...(process.env.FORMA_CHROMIUM ? { FORMA_CHROMIUM: process.env.FORMA_CHROMIUM } : {}),
    ...(process.env.PLAYWRIGHT_BROWSERS_PATH
      ? { PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH }
      : {}),
  }
  const args = ['--import', 'tsx', 'src/cli.ts']
  const spec = {
    key,
    steps: [{ press: 'Tab' }, { assert: '#guest', focused: true }, { assert: '#guest', value: 'guest' }],
  }
  const cli = await promisify(execFile)(
    process.execPath,
    [...args, 'simulate', id, '--revision', revision, '--spec', JSON.stringify(spec)],
    { cwd, env, timeout: 60000 },
  )
  const report = JSON.parse(cli.stdout)
  assert.equal(report.passed, true)
  const client = new Client({ name: 'simulation-test', version: '1' })
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: [...args, 'mcp'], cwd, env }),
  )
  try {
    const result = await client.callTool({ name: 'forma_simulate', arguments: { id, revision, spec } })
    assert.ok(!result.isError && Array.isArray(result.content) && result.content[0].type === 'text')
    assert.deepEqual(JSON.parse(result.content[0].text), report)
  } finally {
    await client.close()
  }
})
