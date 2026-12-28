import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test, type TestContext } from 'node:test'
import { promisify } from 'node:util'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { getDefaultEnvironment, StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { execute } from '../src/core.ts'
import { mediaOps } from '../src/media-commands.ts'
import { templateDoc } from '../src/media-templates.ts'
import { Store } from '../src/store.ts'
import { readSource } from '../src/validate.ts'

const cwd = resolve(import.meta.dirname, '..')
const args = ['--import', 'tsx', 'src/cli.ts']
const id = 'motion-poster'
const changes = [{ id: 'phase', set: { text: 'Orbit', fill: '#b46341' } }]

function store(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), 'forma-media-ops-'))
  t.after(() => rmSync(home, { force: true, recursive: true }))
  return new Store(home)
}

test('Media commands edit layers atomically, protect stale drafts and keep old revisions usable', async (t) => {
  const home = store(t)
  const source = templateDoc('phase', id)
  const run = (op: keyof typeof mediaOps, input: unknown) => execute(home, op, input)
  await assert.rejects(run('media-create', { id }), /template/)
  await assert.rejects(run('media-create', { id, template: 'blank', document: source }), /standalone/)
  await run('media-create', { id, document: source })
  assert.equal(home.list().length, 0)
  await assert.rejects(run('media-create', { id, template: 'print' }), /conflict/)
  const edit = (patch: unknown) => run('media-edit', { id, base: 1, changes: patch })
  for (const invalid of [
    [...changes, { id: 'missing', set: { text: 'Hello' } }],
    [...changes, ...changes],
    [{ id: 'phase', set: { id: 'replace' } }],
    [{ id: 'phase', set: { size: -20 } }],
    [{ id: 'phase', set: { keyframes: [{ time: 10, x: 1 }] } }],
    [{ id: 'dot', set: { text: 'Hello' } }],
    [{ id: 'phase', set: { unexpected: true } }],
  ])
    await assert.rejects(edit(invalid))
  await edit(changes)
  await assert.rejects(edit(changes), /conflict/)
  await assert.rejects(run('media-save', { id, base: 1, document: source }), /conflict/)
  const first = await run('media-read', { id, version: 1, detail: 'full' })
  assert.deepEqual(first.doc, source)
  const compact = await run('media-read', { id })
  assert.equal(compact.version, 2)
  const title = compact.doc.layers.find((layer: { id: string }) => layer.id === 'phase')
  assert.equal(title.text, 'Orbit')
  assert(title.keyframeCount > 0)
  assert(!('src' in title))
  assert(!('keyframes' in title))
  await assert.rejects(run('media-save', { id, base: 2, document: compact.doc }))
  const current = await run('media-read', { id, detail: 'full' })
  const expected = structuredClone(source)
  Object.assign(
    expected.layers.find((layer) => layer.id === 'phase')!,
    changes[0].set,
  )
  assert.deepEqual(current.doc, expected)
  await run('media-save', { id, base: 2, document: { ...expected, title: 'New version' } })
  assert.deepEqual(
    (await run('media-history', { id })).map((row: { version: number }) => row.version),
    [3, 2, 1],
  )
  await assert.rejects(run('media-export', { id, format: 'video', seconds: 1 }), /still exports/)
  await assert.rejects(run('media-export', { id, format: 'png', seconds: 7 }), /timeline/)
})

test('Editable exports contain one snapshot, remain importable offline and never overwrite local edits', async (t) => {
  const original = store(t),
    guest = store(t)
  await execute(original, 'media-create', { id, template: 'phase' })
  await execute(original, 'media-edit', { id, base: 1, changes })
  const file = await execute(original, 'media-export', { id, version: 1, format: 'share' })
  assert.equal(file.extension, 'forma.json')
  const text = readFileSync(file.path, 'utf8')
  assert.equal(file.bytes, Buffer.byteLength(text))
  assert.deepEqual(JSON.parse(text).doc, templateDoc('phase', id))
  const from = file.path
  const copy = await execute(guest, 'media-import', { from })
  assert.equal(copy.version, 1)
  await assert.rejects(execute(guest, 'media-import', { from }), /conflict/)
  await execute(guest, 'media-edit', { id, base: 1, changes })
  const revised = await execute(guest, 'media-export', { id, format: 'share' })
  const returned = JSON.parse(readFileSync(revised.path, 'utf8'))
  assert.equal(returned.origin.version, 1)
  assert.equal(returned.version, 2)
  assert.equal(returned.doc.layers.find((layer: { id: string }) => layer.id === 'phase').text, 'Orbit')
  const bad = join(guest.root, 'bad.json')
  writeFileSync(bad, '{"format":"not a share"}')
  await assert.rejects(execute(guest, 'media-import', { from: bad }), /editable/)
})

test('CLI and MCP edit the same library and MCP confines incoming files to its workspace', async (t) => {
  const local = store(t)
  const env = {
    ...getDefaultEnvironment(),
    FORMA_HOME: local.root,
    FORMA_WORKSPACE: join(local.root, 'workspace'),
  }
  const cli = async (...flags: string[]) => {
    const { stdout } = await promisify(execFile)(process.execPath, [...args, ...flags], { cwd, env })
    return JSON.parse(stdout)
  }
  const file = join(local.root, 'initial.json')
  writeFileSync(file, JSON.stringify(templateDoc('phase', id)))
  await cli('media-create', id, '--document', '@' + file)
  const client = new Client({ name: 'media-test', version: '1' })
  t.after(() => client.close())
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: [...args, 'mcp'], cwd, env }),
  )
  const tools = await client.listTools()
  for (const op of Object.keys(mediaOps)) assert(tools.tools.some((tool) => tool.name === 'forma_' + op))
  const denied = await client.callTool({ name: 'forma_media-import', arguments: { from: '../initial.json' } })
  assert.equal(denied.isError, true)
  assert.match(JSON.stringify(denied.content), /workspace/)
  const saved = await client.callTool({ name: 'forma_media-edit', arguments: { id, base: 1, changes } })
  assert(!saved.isError, JSON.stringify(saved.content))
  assert.equal((await cli('media-list'))[0].version, 2)
  const previous = await cli('media-read', id, '--version', '1', '--detail', 'full')
  assert.deepEqual(previous.doc, templateDoc('phase', id))
  const next = await cli('media-edit', id, '--base', '2', '--changes', JSON.stringify(changes))
  assert.equal(next.version, 3)
  const result = await client.callTool({ name: 'forma_projects', arguments: { type: 'motion', query: id } })
  assert(!result.isError)
  const [item] = result.content as { text: string }[]
  const catalog = await cli('projects', '--type', 'motion', '--query', id)
  assert.deepEqual(JSON.parse(item.text), catalog)
  assert.equal(catalog.items[0].key, 'media:' + id)
  assert.equal(catalog.items[0].version, 3)
})

test('Project catalog disambiguates IDs, paginates and keeps media identity when a timeline changes', async (t) => {
  const local = store(t)
  const find = (input = {}) => execute(local, 'projects', input)
  assert.deepEqual(await find(), { offset: 0, total: 0, items: [] })
  // App and media IDs live in separate stores and may legitimately collide.
  const app = local.create(readSource(join(cwd, 'examples/wayfare')), 'example-wayfare')
  await execute(local, 'media-create', { id, template: 'phase' })
  await execute(local, 'media-create', { id: app.id, template: 'afterglow', title: 'Travel poster' })
  const all = await find()
  assert.equal(all.total, 3)
  const times = all.items.map(({ updated }: { updated: string }) => Date.parse(updated))
  assert(times[0] >= times[1] && times[1] >= times[2])
  const graphic = (await find({ query: 'media:wayfare' })).items[0]
  assert.equal(graphic.key, 'media:wayfare')
  assert.equal(graphic.type, 'graphic')
  assert.equal(graphic.duration, 0)
  assert.equal(graphic.width, 1200)
  assert.equal(graphic.height, 1500)
  assert.equal(graphic.version, 1)
  assert.equal(graphic.name, 'Travel poster')
  assert(!/layers|data:image|covers|brief"|notes"/.test(JSON.stringify(all)))
  const apps = await find({ query: 'app:wayfare' })
  assert.equal(apps.total, 1)
  assert.equal(apps.items[0].revision, app.revision)
  assert.equal(apps.items[0].type, 'app')
  assert.equal(apps.items[0].example, true)
  assert.deepEqual((await find({ query: ' POSTER ', type: 'graphic' })).items, [graphic])
  assert.equal((await find({ query: 'WAYFARE' })).total, 2)
  const movies = await find({ type: 'motion' })
  assert.equal(movies.total, 1)
  assert.equal(movies.items[0].duration, 6)
  assert.equal(movies.items[0].key, 'media:' + id)
  const page = await find({ offset: 1, limit: 1 })
  assert.deepEqual(page, { offset: 1, total: 3, items: [all.items[1]] })
  await assert.rejects(find({ type: 'video' }))
  await assert.rejects(find({ limit: 101 }))
  await execute(local, 'media-save', { id, base: 1, document: templateDoc('print', id) })
  const updated = await find({ query: movies.items[0].key })
  assert.equal(updated.items[0].type, 'graphic')
  assert.equal(updated.items[0].version, 2)
})
