import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { base, execute, preflight } from '../src/core.ts'
import {
  manageLibrary,
  type LibraryInventory,
  type LibraryPlan,
  type LibraryPreview,
  type LibraryVersions,
} from '../src/design-library.ts'
import { compileFdl, readDocument } from '../src/fdl.ts'
import { Store } from '../src/store.ts'
import { readSource, sourceFrom } from '../src/validate.ts'

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'forma-reusable-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const store = new Store(root)
  const src = readSource(join(base, 'examples/service'))
  const donor = store.create(src, 'donor')
  const init = (id: string) => {
    const draft = readSource(join(base, 'examples/roster'))
    return store.create(
      sourceFrom({
        ...draft.files,
        'project.json': Buffer.from(JSON.stringify({ ...draft.project, id })),
      }),
      'client',
    )
  }
  const preview = async (ref: typeof donor, plan: LibraryPlan) =>
    (await manageLibrary(store, ref.id, ref.revision, { action: 'preview', plan })) as LibraryPreview
  const apply = async (ref: typeof donor, plan: LibraryPlan, checksum: string) =>
    (await manageLibrary(store, ref.id, ref.revision, { action: 'apply', plan, checksum })) as typeof donor
  return { store, src, donor, init, apply, preview }
}

test('Local project versions can be inspected and adopted independently without donor screen data', async (t) => {
  const { store, src, donor, init, preview, apply } = fixture(t)
  const a = init('hotel')
  const b = init('restaurant')
  const source = { project: donor.id, revision: donor.revision }
  const data = (await manageLibrary(store, a.id, a.revision, {
    action: 'inspect',
    source,
  })) as LibraryVersions
  assert.equal(data.directions.length, 3)
  assert.equal(data.history.length, 1)
  const target = store.summary(a.id).project.directions[0].id
  const intent = { ...source, kind: 'adopt' as const, direction: 'book', target, skip: ['Token:ink'] }
  const impact = await preview(a, intent)
  assert.equal(store.summary(a.id).revision, a.revision)
  assert(impact.changed && impact.affected.length)
  assert(impact.items.find((i) => i.name === 'ink')?.skipped)
  assert.equal(impact.modules[0].id, 'arrival')
  assert.equal(impact.modules[0].entries.length, 0)
  await assert.rejects(apply(a, { ...intent, direction: 'room' }, impact.checksum), /preview changed/)
  const first = await apply(a, intent, impact.checksum)
  assert.deepEqual(await apply(a, intent, impact.checksum), first)
  const fork = await apply(b, intent, (await preview(b, intent)).checksum)
  const installed = store.source(a.id)
  assert.equal(installed.project.directions[0].tokens.accent, '#2548ce')
  assert.equal(
    installed.project.directions[0].tokens.ink,
    store.source(a.id, a.revision).project.directions[0].tokens.ink,
  )
  assert.equal(installed.project.library?.pin?.revision, donor.revision)
  assert.deepEqual(installed.project.library?.pin?.overrides, ['Token:ink'])
  assert.equal(installed.project.library?.components?.arrival.variants, undefined)
  assert.equal(
    installed.project.library?.components?.arrival.usage,
    src.project.library?.components?.arrival.usage,
  )
  assert.equal(installed.files['Artwork.tsx'], undefined)
  assert.equal(installed.files['Library-arrival.tsx'].toString(), src.files['Library-arrival.tsx'].toString())
  assert(!JSON.stringify(installed.project.library).includes('book-find/ready'))
  const project = structuredClone(src.project)
  project.directions[1].tokens.accent = '#2648ce'
  const draft = sourceFrom({ ...src.files, 'project.json': Buffer.from(JSON.stringify(project)) })
  const update = store.propose(donor.id, donor.revision, draft, 'Adjust brand', 'second')
  const upgrade = { ...intent, revision: update.revision }
  const next = await preview(first, upgrade)
  assert(next.items.some((i) => i.name === 'accent' && !i.skipped))
  assert.deepEqual(
    next.affected,
    installed.project.screens
      .filter((s) => s.direction === target)
      .flatMap((s) => s.states.map((t) => s.id + '/' + t.id)),
  )
  await apply(first, upgrade, next.checksum)
  assert.equal(store.source(a.id).project.library?.pin?.revision, update.revision)
  assert.equal(store.source(a.id).project.directions[0].tokens.accent, '#2648ce')
  // The other project previews but declines the same upgrade.
  await preview(fork, upgrade)
  assert.equal(store.source(b.id).project.library?.pin?.revision, donor.revision)
  assert.equal(store.source(b.id).project.directions[0].tokens.accent, '#2548ce')
  assert.equal(store.summary(b.id).history.length, 2)
  const pin = (await execute(store, 'system', { id: a.id, component: 'arrival' })) as {
    pin: { revision: string }
    modules: { total: number }
  }
  assert.equal(pin.modules.total, 1)
  assert.equal(pin.pin.revision, update.revision)
})

test('A bound React replacement passes isolated import validation, updates real dependencies and refuses stale or unsafe changes', async (t) => {
  const { store, donor, src, preview, apply } = fixture(t)
  const code = src.files['Library-arrival.tsx']
    .toString()
    .replace('15 minutes earlier', 'Move fifteen minutes earlier')
  const intent = {
    kind: 'bind' as const,
    component: 'arrival',
    symbol: 'ArrivalStepper',
    code,
    source: 'Host app 2',
    license: 'Apache-2.0',
  }
  const before = (await manageLibrary(store, donor.id, donor.revision, {
    action: 'inspect',
  })) as LibraryInventory
  assert.equal(before.assets.filter((a) => a.status === 'matched' && a.screens.length).length, 4)
  assert.equal(before.modules[0].declared.length, 3)
  assert.deepEqual(before.modules[0].entries, ['App.tsx'])
  for (const bad of [
    { symbol: 'WrongName' },
    { component: '../outside' },
    { license: '' },
    { code: 'import "/etc/passwd";' + code },
    { code: 'import "./App";' + code },
    { code: 'export default "wrong"' },
    { code: 'a'.repeat(262145) },
  ])
    await assert.rejects(preview(donor, { ...intent, ...bad }))
  const result = await preview(donor, intent)
  assert.equal(result.affected.length, 12)
  const updated = await apply(donor, intent, result.checksum)
  const other = { ...intent, source: 'Host app 3' }
  const pending = await preview(donor, other)
  await assert.rejects(apply(donor, other, pending.checksum), /stale|changed/i)
  assert.equal(store.summary(donor.id).latest, updated.revision)
  const file = store.source(donor.id)
  assert.throws(
    () => sourceFrom({ ...file.files, 'Library-arrival.tsx': Buffer.from('changed') }),
    /changed React/,
  )
  assert(file.files['Library-arrival.tsx'].toString().includes('Move fifteen minutes'))
  await preflight(file)
})

test('FDL recompile carries imported modules and guides and preserves local slot code', async (t) => {
  const { store, donor, preview, apply } = fixture(t)
  const folder = join(base, 'examples/field-notes')
  const fixtureSource = compileFdl(JSON.parse(readFileSync(join(folder, 'design.fdl.json'), 'utf8')), {
    'Plate.tsx': readFileSync(join(folder, 'Plate.tsx')),
  })
  const recipient = store.create(fixtureSource, 'client')
  const intent = {
    kind: 'adopt' as const,
    project: donor.id,
    revision: donor.revision,
    direction: 'room',
    target: fixtureSource.project.directions[0].id,
  }
  const change = await preview(recipient, intent)
  await apply(recipient, intent, change.checksum)
  const next = store.source(recipient.id)
  assert.equal(readDocument(next).library?.pin?.project, donor.id)
  assert(next.files['Plate.tsx'].equals(fixtureSource.files['Plate.tsx']))
  assert(next.files['Library-arrival.tsx'])
})

test('MCP and CLI see the same import plan and saved module revision', async (t) => {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js')
  const { StdioClientTransport, getDefaultEnvironment } =
    await import('@modelcontextprotocol/sdk/client/stdio.js')
  const { execFileSync } = await import('node:child_process')
  const { store, donor } = fixture(t)
  const env = { ...getDefaultEnvironment(), FORMA_HOME: store.root }
  const client = new Client({ name: 'library-smoke', version: '1' })
  const args = ['--import', 'tsx', 'src/cli.ts']
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: [...args, 'mcp'], env, cwd: base }),
  )
  t.after(() => client.close())
  const plan = {
    kind: 'bind',
    component: 'message',
    symbol: 'Message',
    source: 'Sample component',
    license: 'Apache-2.0',
    code: 'export function Message() { return <p>Welcome</p> }',
  }
  const spec = { action: 'preview', plan }
  const call = async (request: unknown) => {
    const result = await client.callTool({
      name: 'forma_library',
      arguments: { id: donor.id, revision: donor.revision, spec: request },
    })
    assert(Array.isArray(result.content) && result.content[0].type === 'text')
    assert(!result.isError, result.content[0].text)
    return JSON.parse(result.content[0].text)
  }
  const preview = await call(spec)
  const cli = execFileSync(
    process.execPath,
    [...args, 'library', donor.id, '--revision', donor.revision, '--spec', JSON.stringify(spec)],
    { cwd: base, env, encoding: 'utf8' },
  )
  assert.deepEqual(JSON.parse(cli), preview)
  const saved = await call({ ...spec, action: 'apply', checksum: preview.checksum })
  assert.equal(store.summary(donor.id).revision, saved.revision)
  assert.equal(store.source(donor.id).files['Library-message.tsx'].toString(), plan.code)
})

test('Every media file in the React examples has matching credits and checksums', async () => {
  const { catalog } = await import('../src/assets-library.ts')
  for (const example of ['roster', 'wayfare', 'service', 'motion']) {
    const source = readSource(join(base, 'examples', example))
    const inventory = catalog(source.files, { id: source.project.id, revision: 'a'.repeat(40) })
    assert(inventory.items.length > 0)
    assert.deepEqual(inventory.issues, [])
    assert(inventory.items.every((a) => a.status === 'matched' && a.source && a.license))
  }
})
