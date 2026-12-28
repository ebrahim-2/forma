import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport, getDefaultEnvironment } from '@modelcontextprotocol/sdk/client/stdio.js'
import { chromium } from 'playwright'
import { base, execute, runCheck } from '../src/core.ts'
import { Store } from '../src/store.ts'
import { serve } from '../src/server.ts'
import { sourceFrom } from '../src/validate.ts'
import { shareSelection, cancelSelection, selectionFor } from '../src/shared-selection.ts'
import { nextFocus, receipt } from '../src/bridge-store.ts'
import { applyProposal, previewChange, decide } from '../src/proposals.ts'
import { typedAnswer, turnPreview, codexDraft } from '../src/codex-run.ts'

const id = 'notes',
  key = 'home/ready',
  second = 'home/empty'
const w = randomUUID()
const style = { element: 'create', locale: 'en', theme: 'light', text: 'Write a note' }
const selection = {
  anchor: { key, element: 'create', locale: 'en', theme: 'light' },
  page: 'all',
  keys: [key],
  layout: null,
  window: w,
  intent: 'Update the label',
  preserve: 'Keep layout',
  image: true,
}
function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'forma-codex-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const store = new Store(root)
  const project = {
    id,
    platforms: ['web'],
    name: 'Notes',
    brief: 'Take notes',
    screens: [
      {
        id: 'home',
        direction: 'one',
        flow: 'Notes',
        name: 'Home',
        states: [
          { id: 'ready', name: 'Ready', goal: 'Take a note' },
          { id: 'empty', name: 'Empty', goal: 'Create first note' },
        ],
      },
    ],
    directions: [
      {
        id: 'one',
        name: 'Simple',
        start: key,
        rationale: 'Quick',
        accent: '#4346ad',
        tokens: { ink: '#333333' },
        width: 390,
        height: 780,
      },
    ],
  }
  const { revision } = store.create(
    sourceFrom({
      'project.json': Buffer.from(JSON.stringify(project)),
      'App.tsx': Buffer.from(
        'export default function App(){return <main style={{padding:40}}><h1>Notes</h1><button style={{height:50,width:160}} data-id="create">New note</button><input aria-label="Name" data-id="name" style={{height:44}} defaultValue="Sample"/></main>}',
      ),
    }),
    'source',
  )
  return { store, revision }
}
test('Codex focus events are queued per viewer and require a receipt for a matching target', async (t) => {
  const { store, revision } = fixture(t)
  const one = (await execute(store, 'show', { id, revision, key })) as { nonce: string }
  const two = (await execute(store, 'show', { id, revision, key: second })) as { nonce: string }
  assert.equal(nextFocus(store, w)?.nonce, one.nonce)
  assert.throws(() => receipt(store, id, one.nonce, 'visible', w, 'all', second), /Wrong target/)
  receipt(store, id, one.nonce, 'visible', w, 'all', key)
  assert.equal(nextFocus(store, w)?.nonce, two.nonce)
  receipt(store, id, two.nonce, 'rejected', w)
  assert.equal(nextFocus(store, w), null)
})
test('Shared context is cancellable, rejects stale scopes and cannot grant consent, inject markup or expand targets', async (t) => {
  const { store, revision } = fixture(t)
  assert.throws(() =>
    typedAnswer(
      {
        message: 'test',
        changes: [{ key, element: 'create', backgroundColor: 'url(https://invalid.example)' }],
      },
      'en',
      'light',
    ),
  )
  assert.throws(() =>
    shareSelection(store, id, revision, {
      ...selection,
      anchor: { ...selection.anchor, excerpt: 'private value' },
    }),
  )
  const item = shareSelection(store, id, revision, selection)
  const body = { id, selection: item.selection, message: 'New wording', changes: [{ key, change: style }] }
  await assert.rejects(
    previewChange(store, { ...body, changes: [{ key: second, change: style }] }),
    /Outside/,
  )
  await assert.rejects(
    previewChange(store, { ...body, changes: [{ key, change: { ...style, element: 'other' } }] }),
    /shared element/,
  )
  const outbound = await turnPreview(store, id, item.selection)
  assert.match(outbound.image!, /^iVBOR/)
  assert(!outbound.prompt.includes('Not part of the design'))
  await assert.rejects(codexDraft(store, id, item.selection, '0'.repeat(64)), /request changed/)
  const draft = await previewChange(store, body)
  assert.equal(draft.ok, true)
  await assert.rejects(applyProposal(store, id, draft.proposal), /reviewer/)
  await assert.rejects(decide(store, id, revision, draft.proposal, 'keep', '0'.repeat(64)), /reviewed/)
  cancelSelection(store, id, item.selection)
  await assert.rejects(decide(store, id, revision, draft.proposal, 'keep', draft.checksum), /cancelled/)
  await decide(store, id, revision, draft.proposal, 'discard', draft.checksum)
  const next = shareSelection(store, id, revision, selection)
  store.propose(id, revision, store.source(id), 'Independent revision', 'other')
  assert.throws(() => selectionFor(store, id, next.selection), /Stale/)
  assert.equal(store.summary(id).approvals.length, 0)
})
test(
  'Real canvas → MCP image → interactive private draft → keep → replay → undo, with form preservation',
  { timeout: 95000 },
  async (t) => {
    const { store, revision } = fixture(t)
    assert((await runCheck(store, id, revision, [])).ok)
    const site = await serve(store, 0)
    t.after(() => site.close())
    const browser = await chromium.launch({
      chromiumSandbox: true,
      ...(process.env.FORMA_CHROMIUM
        ? { executablePath: process.env.FORMA_CHROMIUM }
        : existsSync(chromium.executablePath())
          ? {}
          : { channel: 'chrome' }),
    })
    t.after(() => browser.close())
    const page = await browser.newPage({ viewport: { width: 1200, height: 680 } })
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(12000)
    const btn = (name: string) => page.getByRole('button', { name, exact: true })
    await page.goto(site.origin + '/?id=' + id)
    const frame = page.locator('[data-frame="home/ready"]')
    await frame.locator('.frameFace').dblclick()
    const live = frame.frameLocator('iframe')
    await live.locator('input').fill('Not part of the design')
    await btn('More').click()
    await btn('Follow Codex').click()
    const show = (await execute(store, 'show', { id, revision, key })) as { nonce: string }
    await btn('Dismiss').click()
    assert.equal(await live.locator('input').inputValue(), 'Not part of the design')
    await btn('Ask about an element').click()
    // The iframe receives picker mode asynchronously through postMessage.
    await live.locator('html[data-forma-picking]').waitFor()
    await live.locator('button').press('Enter')
    await page.getByLabel('What should change?').fill('Change to Write a note')
    await btn('Use existing chat').click()
    const prompt = await page.getByLabel('Shared selection prompt').inputValue()
    const handle = prompt.match(/[a-f0-9-]{36}/)![0]
    await btn('Back to canvas').click()
    const client = new Client({ name: 'codex-studio', version: '1' })
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: ['--import', 'tsx', 'src/cli.ts', 'mcp'],
        cwd: base,
        env: { ...getDefaultEnvironment(), FORMA_HOME: store.root },
      }),
    )
    t.after(() => client.close())
    const call = async (name: string, a: object) => {
      const r = await client.callTool({ name: 'forma_' + name, arguments: { id, ...a } })
      assert(Array.isArray(r.content) && r.content[0].type === 'text')
      assert(!r.isError, r.content[0].text)
      if (name === 'inspect_selection') assert.equal(r.content[1].type, 'image')
      return JSON.parse(r.content[0].text)
    }
    const context = await call('inspect_selection', { selection: handle })
    assert.equal(context.elements[0].label, 'New note')
    assert(!JSON.stringify(context).includes('Not part of the design'))
    assert.equal((await call('review_status', { nonce: show.nonce })).requests[0].status, 'rejected')
    const draft = await call('preview_change', {
      selection: handle,
      changes: [{ key, change: style }],
      message: 'Make the action specific.',
    })
    const { proposal } = draft
    assert.equal(store.summary(id).revision, revision)
    assert.deepEqual(draft.affected, [key])
    assert(draft.cases[0].pixels > 0)
    const queued = await call('show_proposal', { proposal })
    assert.equal(queued.status, 'queued')
    await btn('Open proposal').click()
    const stage = page.locator('.draftStage')
    await stage.locator('[data-ready]').nth(1).waitFor()
    assert.equal(await stage.frameLocator('iframe').first().locator('button').innerText(), 'New note')
    assert.equal(await stage.frameLocator('iframe').last().locator('button').innerText(), style.text)
    await page.locator('.draftPanel[data-proposal]').waitFor()
    const deadline = Date.now() + 4500
    let state = 'deferred'
    do {
      await new Promise((r) => setTimeout(r, 60))
      state = (await call('review_status', { nonce: queued.nonce })).requests[0].status
    } while (state === 'deferred' && Date.now() < deadline)
    assert.equal(state, 'visible')
    assert.deepEqual((await call('review_status', { nonce: queued.nonce })).requests[0].visible, {
      page: 'all',
      key,
    })
    await btn('Compare language').click()
    await stage.locator('iframe[src*="locale=ar"]').nth(1).waitFor()
    await stage.frameLocator('iframe').last().getByText('New note').waitFor()
    await btn('Compare language').click()
    await btn('Keep change').click()
    await btn('Undo change').waitFor({ timeout: 25000 })
    const latest = store.summary(id)
    assert.equal(latest.history.length, 2)
    assert.equal((await call('apply_proposal', { proposal })).revision, latest.revision)
    await btn('Undo change').click()
    await page.getByRole('dialog').waitFor({ state: 'hidden', timeout: 25000 })
    const result = store.summary(id)
    assert.equal(result.history.length, 3)
    assert.equal(result.approvals.length, 0)
    assert.deepEqual(store.source(id), store.source(id, revision))
    assert.deepEqual(errors, [])
  },
)

test('A follow-up style change retains existing text across the serialized approval boundary', async (t) => {
  const { store, revision } = fixture(t)
  const first = shareSelection(store, id, revision, selection)
  const one = await previewChange(store, {
    id,
    selection: first.selection,
    message: 'Clarify label',
    changes: [{ key, change: style }],
  })
  await decide(store, id, revision, one.proposal, 'keep', one.checksum)
  const current = store.summary(id).revision
  const second = shareSelection(store, id, current, selection)
  const change = typedAnswer(
    { message: 'Add space', changes: [{ key, element: 'create', text: null, paddingInline: 12 }] },
    'en',
    'light',
  )
  const two = await previewChange(store, { id, selection: second.selection, ...change })
  await decide(store, id, current, two.proposal, 'keep', two.checksum)
  const actual = store.source(id).project.screens[0].states[0].refinements![0]
  assert.equal(actual.text, style.text)
  assert.equal(actual.style?.paddingInline, 12)
  const broad = shareSelection(store, id, store.summary(id).revision, { ...selection, anchor: { key } })
  await assert.rejects(
    previewChange(store, {
      id,
      selection: broad.selection,
      message: 'Unrelated file',
      edits: [{ op: 'state', key, set: { goal: 'New goal' } }],
      files: { 'Extra.tsx': 'export default 42' },
    }),
    /Unrelated file/,
  )
})
