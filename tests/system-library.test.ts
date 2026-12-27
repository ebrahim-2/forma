import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport, getDefaultEnvironment } from '@modelcontextprotocol/sdk/client/stdio.js'
import { base, execute } from '../src/core.ts'
import { compileFdl, editFdl } from '../src/fdl.ts'
import { designSystem } from '../src/intelligence-query.ts'
import { Store } from '../src/store.ts'
import { readSource, sourceFrom } from '../src/validate.ts'
import type { DesignLibrary, Project } from '../src/types.ts'

const sample = readSource(join(base, 'examples/service'))
const { id } = sample.project
const guide = readFileSync(join(base, 'docs/system-authoring.md'), 'utf8')
const { library } = JSON.parse(guide.split('```json')[1].split('```')[0]) as { library: DesignLibrary }
const source = (library: unknown, project: Project = sample.project) =>
  sourceFrom({
    ...sample.files,
    'project.json': Buffer.from(JSON.stringify({ ...project, library })),
  })
function fixture(t: TestContext) {
  const folder = mkdtempSync(join(tmpdir(), 'forma-system-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const store = new Store(join(folder, 'library'))
  return store
}
async function query(store: Store, options: Record<string, unknown> = {}) {
  return (await execute(store, 'system', { id, ...options })) as ReturnType<typeof designSystem>
}

test('the documented Sera draft is revisioned and historical projects retain inferred coverage', async (t) => {
  const store = fixture(t)
  const original = store.create(source(undefined), 'original')
  const change = store.propose(id, original.revision, source(library), 'Document arrival controls', 'guides')
  assert.deepEqual(store.source(id).project.library, library)
  const previous = await query(store, { revision: original.revision, component: 'arrival', limit: 100 })
  assert.equal(previous.revision, original.revision)
  assert.equal(previous.components.items[0].screenCount, 3)
  assert(previous.gaps.items.some((gap) => gap.id === 'arrival' && gap.missing.includes('summary')))
  const current = await query(store, { component: 'arrival', direction: 'book' })
  assert.equal(current.revision, change.revision)
  assert.equal(current.components.items[0].code, library.components?.arrival.code)
  assert.deepEqual(
    current.components.items[0].variants?.map((v) => v.anchor),
    ['arrival'],
  )
  assert.deepEqual(
    current.states.items.map((s) => s.key),
    ['book-find/ready'],
  )
  assert(current.states.items[0].declaredComponents.includes('arrival'))
  assert(current.rules.items.some((rule) => rule.name === 'Selection'))
  assert(current.decisions.items.some((d) => d.id === 'ledger'))
  assert(!current.gaps.items.some((gap) => gap.id === 'arrival'))
  const pattern = await query(store, { key: 'book-conflict/ready' })
  assert.deepEqual(pattern.patterns.items[0].keys, ['book-conflict/ready'])
  assert.equal(store.summary(id).history.length, 2)
})

test('token aliases expose both literal values and queries paginate each collection independently', async (t) => {
  const store = fixture(t)
  const doc = { description: 'Mark the current choice', group: 'Selection', alias: 'accent' }
  store.create(source({ tokens: { selected: doc } }), 'create')
  const result = await query(store, { token: 'selected', offset: 2, limit: 1 })
  assert.equal(result.tokens.total, 3)
  assert.deepEqual(result.tokens.items, [
    {
      direction: 'match',
      name: 'selected',
      value: '#632e46',
      ...doc,
      aliasValue: '#ffcbaf',
    },
  ])
  assert.equal(result.states.total, 12)
  assert.equal(result.states.items.length, 1)
  for (const args of [{ component: 'unknown' }, { key: 'bad/key' }, { token: 'toString' }, { limit: 101 }])
    await assert.rejects(query(store, args))
  assert.equal((await query(store, { key: 'book-find/ready', direction: 'room' })).states.total, 0)
})

test('guides reject dangling references, duplicate variants and patterns, and circular aliases', () => {
  const example = { name: 'Slider', key: 'room-find/ready', description: 'Change the time' }
  const variant = (changes: object) => ({
    components: { arrival: { summary: 'Arrival', variants: [{ ...example, ...changes }] } },
  })
  const pattern = { name: 'Check a table', guidance: 'Check start and duration.', keys: ['room-find/ready'] }
  const alias = (alias: string) => ({ description: 'Time', alias })
  for (const invalid of [
    { components: { absent: { summary: 'Missing' } } },
    variant({ key: 'room-find/missing' }),
    variant({ key: 'book-done/ready' }),
    variant({ anchor: 'not an id' }),
    { components: { arrival: { summary: 'Arrival', variants: [example, { ...example, name: 'SLIDER' }] } } },
    { patterns: [pattern, pattern] },
    { patterns: [{ ...pattern, keys: ['missing/ready'] }] },
    { patterns: [{ ...pattern, keys: [...pattern.keys, ...pattern.keys] }] },
    { tokens: { absent: alias('ink') } },
    { tokens: { ink: alias('missing') } },
    { tokens: { ink: alias('ink') } },
    { tokens: { ink: alias('accent'), accent: alias('selected'), selected: alias('ink') } },
  ])
    assert.throws(() => source(invalid))
  const draft = structuredClone(sample.project)
  delete draft.directions[1].tokens.accent
  assert.throws(() => source({ tokens: { selected: alias('accent') } }, draft), /in book/)
})

test('authored fields have strict shapes, individual lengths and an aggregate byte limit', () => {
  for (const invalid of [
    { unsupported: true },
    { components: { arrival: { summary: ' ' } } },
    { components: { arrival: { summary: 'A' + ' '.repeat(2000) } } },
    { tokens: { selected: { description: 'x'.repeat(2001) } } },
    { components: { arrival: { summary: 'A', code: 'x'.repeat(16001) } } },
    { components: { arrival: { summary: 'A', anatomy: Array(33).fill('Part') } } },
    { patterns: Array(129).fill({ name: 'Example', guidance: 'Try it', keys: ['room-find/ready'] }) },
  ])
    assert.throws(() => source(invalid))
  const components = Object.fromEntries(
    Array.from({ length: 24 }, (_, i) => ['control-' + i, { summary: 'A', code: '界'.repeat(16000) }]),
  )
  assert.throws(() => source({ components }), /1 MiB/)
})

test('FDL component references resolve against actual use and survive subsequent edits', () => {
  const dir = join(base, 'examples/field-notes')
  const doc = JSON.parse(readFileSync(join(dir, 'design.fdl.json'), 'utf8'))
  const extras = { 'Plate.tsx': readFileSync(join(dir, 'Plate.tsx')) }
  const fields = {
    components: {
      action: {
        summary: 'Save the entry',
        variants: [{ name: 'Save', key: 'journal/write', description: 'Save from the writing view.' }],
      },
    },
    tokens: { ink: { description: 'Primary reading color' } },
  }
  const first = compileFdl({ ...doc, library: fields }, extras)
  const revised = editFdl(JSON.parse(first.files['design.fdl.json'].toString()), [
    { op: 'value', name: 'count', value: '2' },
  ])
  assert.deepEqual(compileFdl(revised, extras).project.library, fields)
  assert.throws(() => compileFdl({ ...doc, library }, extras), /Unknown library component/)
})

test('CLI and MCP retrieve the same revision-pinned guide', async (t) => {
  const store = fixture(t)
  for (const [op, field] of [
    ['schema', 'manifest'],
    ['fdl-schema', 'document'],
  ] as const) {
    const schemas = (await execute(store, op, {})) as Record<string, { properties: Record<string, unknown> }>
    assert(schemas[field].properties.library)
  }
  const { revision } = store.create(source(library), 'guides')
  const env = { ...getDefaultEnvironment(), FORMA_HOME: store.root }
  const args = ['--import', 'tsx', 'src/cli.ts']
  const cli = JSON.parse(
    execFileSync(
      process.execPath,
      [...args, 'system', id, '--revision', revision, '--component', 'arrival'],
      { cwd: base, env, encoding: 'utf8' },
    ),
  )
  assert.equal(cli.components.items[0].variants.length, 2)
  const client = new Client({ name: 'system-test', version: '1' })
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: [...args, 'mcp'], cwd: base, env }),
  )
  try {
    const result = await client.callTool({
      name: 'forma_system',
      arguments: { id, revision, component: 'arrival' },
    })
    assert(!result.isError && Array.isArray(result.content) && result.content[0].type === 'text')
    assert.deepEqual(JSON.parse(result.content[0].text), cli)
  } finally {
    await client.close()
  }
})
