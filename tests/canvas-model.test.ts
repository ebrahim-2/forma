import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, existsSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport, getDefaultEnvironment } from '@modelcontextprotocol/sdk/client/stdio.js'
import { designPages } from '../src/canvas-pages.ts'
import { base, execute } from '../src/core.ts'
import { focusRequest } from '../src/desktop.ts'
import { Store } from '../src/store.ts'
import { sourceFrom } from '../src/validate.ts'
import type { Project } from '../src/types.ts'

const id = 'post'
const project: Project = {
  id,
  name: 'Post',
  brief: 'Follow a parcel to the collection desk.',
  platforms: ['web'],
  directions: ['list', 'map'].map((id) => ({
    id,
    name: id === 'list' ? 'Parcel list' : 'Map',
    width: 390,
    height: 844,
    start: id + '/ready',
    accent: '#cc7722',
    rationale: 'Make delivery easy to follow.',
    tokens: { ink: '#010101' },
  })),
  screens: [
    {
      id: 'list',
      name: 'Inbox',
      direction: 'list',
      flow: 'Collect',
      states: [
        { id: 'ready', name: 'Ready', goal: 'Find a parcel' },
        { id: 'delayed', name: 'Delayed parcel', goal: 'Find a new delivery time' },
      ],
    },
    {
      id: 'map',
      name: 'Depot map',
      direction: 'map',
      flow: 'Collect',
      states: [{ id: 'ready', name: 'Ready', goal: 'Locate the closest desk' }],
    },
  ],
}
const compare = {
  id: 'compare',
  name: 'Collection',
  description: 'Select how to find a parcel.',
  frames: [{ key: 'map/ready', name: 'At the depot', x: -220, y: 40 }, { key: 'list/ready' }],
}
const app = 'export default function App({screen,state}) {return <main>{screen} {state}</main>}'
const source = (pages: unknown) =>
  sourceFrom({
    'project.json': Buffer.from(JSON.stringify({ ...project, pages })),
    'App.tsx': Buffer.from(app),
  })
function storeFixture(t: TestContext) {
  const folder = mkdtempSync(join(tmpdir(), 'forma-canvas-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const store = new Store(join(folder, 'library'))
  return { store, folder }
}
async function create(t: TestContext) {
  const fixture = storeFixture(t)
  const ref = (await execute(fixture.store, 'create', {
    files: { 'project.json': JSON.stringify(project), 'App.tsx': app },
  })) as { id: string; revision: string }
  return { ...fixture, revision: ref.revision }
}

test('legacy projects acquire deterministic pages and names without any source changes', () => {
  const original = structuredClone(project)
  const pages = designPages(project)
  assert.deepEqual(
    pages.map((p) => p.id),
    ['all', 'direction:list', 'direction:map'],
  )
  assert.deepEqual(
    pages[0].frames.map((f) => f.name),
    ['Inbox', 'Delayed parcel', 'Depot map'],
  )
  assert.deepEqual(project, original)
  const authored = designPages(source([compare]).project)
  assert.deepEqual(
    authored.map((p) => p.id),
    ['all', 'compare', 'direction:list', 'direction:map'],
  )
  assert.deepEqual(authored[1].frames, [compare.frames[0], { key: 'list/ready', name: 'Inbox' }])
  assert.equal(authored[0].frames[2].name, 'Depot map')
  assert.equal(authored[0].frames[2].x, undefined)
})

test('page ids, state references, per-page uniqueness and bounded coordinate pairs are enforced', () => {
  for (const pages of [
    [{ ...compare, id: 'all' }],
    [{ ...compare, id: 'review:mine' }],
    [compare, compare],
    [{ ...compare, frames: [] }],
    [{ ...compare, frames: [{ key: 'list/unknown' }] }],
    [{ ...compare, frames: [{ key: 'list/ready' }, { key: 'list/ready' }] }],
    [{ ...compare, frames: [{ key: 'map/ready', x: 40 }] }],
    [{ ...compare, frames: [{ key: 'map/ready', x: 0, y: -1000001 }] }],
    [{ ...compare, frames: [{ key: 'map/ready', name: '   ' }] }],
  ])
    assert.throws(() => source(pages))
  assert.doesNotThrow(() => source([compare, { ...compare, id: 'refine' }]))
})

test('page edits are previewable, revision-pinned, retriable, and preserve the prior state', async (t) => {
  const { store, revision } = await create(t)
  const edit = { id, revision, pages: [compare], message: 'Compare pickup strategies', request: 'edit-pages' }
  const dry = (await execute(store, 'set-pages', { ...edit, mode: 'preview' })) as { affected: string[] }
  assert.deepEqual(dry.affected, [])
  assert.equal(store.summary(id).revision, revision)
  const next = (await execute(store, 'set-pages', edit)) as { revision: string }
  assert.notEqual(next.revision, revision)
  assert.deepEqual(await execute(store, 'set-pages', edit), next)
  const changed = store.summary(id)
  assert.deepEqual(changed.project.pages, [compare])
  assert.deepEqual(changed.history[0].changed, [])
  assert.equal(store.summary(id, revision).project.pages, undefined)
  assert(existsSync(join(store.root, 'previews', id, next.revision, 'map.html')))
  await assert.rejects(execute(store, 'set-pages', { ...edit, request: 'late' }), /Stale/)
  const original = (await execute(store, 'pages', { id, revision })) as { total: number }
  assert.equal(original.total, 3)
  const first = (await execute(store, 'pages', { id, offset: 1, limit: 1 })) as {
    total: number
    items: { id: string }[]
  }
  assert.equal(first.total, 4)
  assert.deepEqual(
    first.items.map((p) => p.id),
    ['compare'],
  )
  await execute(store, 'set-pages', { ...edit, revision: next.revision, pages: [], request: 'remove' })
  assert.deepEqual(store.summary(id).project.pages, [])
})

test('show respects page membership, reviewer overrides, and stale requests without recording choices', async (t) => {
  const { store, revision, folder } = await create(t)
  const ref = (await execute(store, 'set-pages', {
    id,
    revision,
    pages: [compare],
    message: 'Explore options',
  })) as { id: string; revision: string }
  const focus = { id, revision: ref.revision },
    key = 'list/ready'
  const page = 'review:10111111-2222-4333-8444-555555555555'
  store.layout(id, focus.revision, {
    base: null,
    pages: [{ id: page, name: 'To discuss', keys: [key, 'map/ready'] }],
    positions: [
      { page, key, x: 600, y: -30 },
      { page: 'compare', key: 'map/ready', x: 18, y: 19 },
    ],
  })
  store.comment(id, focus.revision, { key }, 'Explain pickup time')
  const detail = (await execute(store, 'pages', { id, page, limit: 1 })) as {
    total: number
    items: { x: number; openComments: number; width: number }[]
  }
  assert.equal(detail.total, 2)
  assert.equal(detail.items[0].x, 600)
  assert.equal(detail.items[0].width, 390)
  assert.equal(detail.items[0].openComments, 1)
  const reverse = (await execute(store, 'pages', { id, key })) as { items: { id: string }[] }
  assert.deepEqual(
    reverse.items.map((p) => p.id),
    ['all', 'compare', 'direction:list', page],
  )
  const adjusted = (await execute(store, 'pages', { id, page: 'compare' })) as { items: { x: number }[] }
  assert.equal(adjusted.items[0].x, 18)
  await execute(store, 'show', { ...focus, key })
  assert.equal(focusRequest(store).page, 'all')
  const event = await execute(store, 'show', { ...focus, page, key })
  assert.deepEqual(focusRequest(store), event)
  for (const args of [
    { id, revision },
    { ...focus, page: 'missing' },
    { ...focus, page, key: 'list/delayed' },
    { ...focus, key: 'unknown/key' },
  ]) {
    await assert.rejects(execute(store, 'show', args))
    assert.deepEqual(focusRequest(store), event)
  }
  assert.deepEqual(store.summary(id).approvals, [])
  store.approve(id, focus.revision, 'direction:list', 'Simulated reviewer in isolated store')
  store.approve(id, focus.revision, 'handoff', 'Simulated reviewer in isolated store')
  const out = join(folder, 'export')
  store.handoff(id, focus.revision, out)
  const handoff = JSON.parse(readFileSync(join(out, 'handoff.json'), 'utf8'))
  assert.deepEqual(
    handoff.pages.map((p: { id: string }) => p.id),
    ['all', 'compare', 'direction:list', page],
  )
  assert(
    handoff.pages.every((p: { frames: { key: string }[] }) =>
      p.frames.every((f) => f.key.startsWith('list/')),
    ),
  )
  assert.equal(handoff.pages.at(-1).frames[0].x, 600)
})

test('FDL pages survive later edits, while manual divergence blocks a destructive rewrite', async (t) => {
  const { store } = storeFixture(t)
  const { id, revision } = (await execute(store, 'fdl', { from: join(base, 'examples/field-notes') })) as {
    id: string
    revision: string
  }
  const pages = [{ id: 'result', name: 'After save', frames: [{ key: 'journal/saved' }] }]
  const changed = (await execute(store, 'set-pages', {
    id,
    revision,
    pages,
    message: 'Review the result',
  })) as { revision: string }
  await execute(store, 'fdl-edit', {
    id,
    revision: changed.revision,
    edits: [{ op: 'value', name: 'count', value: '2' }],
    message: 'Start at two',
  })
  const saved = store.source(id)
  assert.deepEqual(saved.project.pages, pages)
  assert.deepEqual(JSON.parse(saved.files['design.fdl.json'].toString()).pages, pages)
  assert.deepEqual(
    designPages(saved.project).map((p) => p.id),
    ['all', 'result'],
  )
  const divergent = (await execute(store, 'propose', {
    id,
    revision: store.summary(id).revision,
    files: { 'project.json': JSON.stringify({ ...saved.project, name: 'External change' }) },
    message: 'Direct manifest change',
  })) as { revision: string }
  await assert.rejects(
    execute(store, 'set-pages', { id, revision: divergent.revision, pages: [], message: 'Clear' }),
    /diverges/,
  )
})

test('the CLI and MCP share the canvas and validate focus requests', async (t) => {
  const { store, folder, revision } = await create(t)
  const file = join(folder, 'pages.json')
  writeFileSync(file, JSON.stringify([compare]))
  const env = { ...getDefaultEnvironment(), FORMA_HOME: store.root }
  const run = (...args: string[]) =>
    JSON.parse(
      execFileSync(process.execPath, ['--import', 'tsx', 'src/cli.ts', ...args], {
        cwd: base,
        env,
        encoding: 'utf8',
      }),
    )
  const updated = run(
    'set-pages',
    id,
    '--revision',
    revision,
    '--pages',
    '@' + file,
    '--message',
    'Define options',
  )
  const client = new Client({ name: 'canvas-test', version: '1' })
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ['--import', 'tsx', 'src/cli.ts', 'mcp'],
      cwd: base,
      env,
    }),
  )
  try {
    const names = (await client.listTools()).tools.map((t) => t.name)
    assert(names.includes('forma_pages') && names.includes('forma_set-pages'))
    const result = await client.callTool({ name: 'forma_pages', arguments: { id, page: 'compare' } })
    assert(Array.isArray(result.content) && result.content[0].type === 'text')
    assert.equal(JSON.parse(result.content[0].text).items[0].name, 'At the depot')
    const focus = await client.callTool({
      name: 'forma_show',
      arguments: { id, revision: updated.revision, page: 'compare', key: 'map/ready' },
    })
    assert(!focus.isError)
    assert.equal(focusRequest(store).key, 'map/ready')
  } finally {
    await client.close()
  }
})
