import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport, getDefaultEnvironment } from '@modelcontextprotocol/sdk/client/stdio.js'
import type { Project } from '../src/types.ts'
import { Store } from '../src/store.ts'

const run = promisify(execFile)
const cwd = join(import.meta.dirname, '..')
const cliArgs = ['--import', 'tsx', 'src/cli.ts']
const id = 'bookshop'
const key = 'books/ready'
const project: Project = {
  id,
  name: 'Bookshop',
  brief: 'Choose a book to borrow.',
  platforms: ['web', 'ios'],
  directions: [
    {
      id: 'shelf',
      name: 'Bookshelf',
      accent: '#354766',
      rationale: 'Sort by author',
      start: key,
      tokens: { ink: '#1c2030' },
      width: 360,
      height: 640,
    },
  ],
  screens: [
    {
      id: 'books',
      name: 'Books',
      flow: 'Borrow',
      direction: 'shelf',
      states: [
        {
          id: 'ready',
          name: 'Browse',
          goal: 'Find a title',
          next: [{ action: 'Read', to: 'books/detail' }],
          steps: [{ click: '[data-id="title"]' }, { expect: 'h1', value: 'Middlemarch' }],
        },
        { id: 'detail', name: 'Title', goal: 'Read details' },
      ],
    },
  ],
}
const initial = {
  'project.json': JSON.stringify(project),
  'App.tsx': `import './style.css'
    export default function App({state,go}) {
      return <main>{state==='ready'?
        <button data-id="title" onClick={()=>go('books','detail')}>Middlemarch</button>:
        <h1>Middlemarch</h1>}</main>
    }`,
  'style.css': 'body{background:#fff} button {font-size:20px}',
}
const patch = { 'style.css': 'body{background:#fff} button {font-size:32px}' }
const loadJSON = (file: string) => JSON.parse(readFileSync(file, 'utf8'))

function tempProject(t: TestContext) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'forma-operations-')))
  const home = join(dir, 'store'),
    workspace = join(dir, 'workspace')
  mkdirSync(workspace)
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const env = {
    ...getDefaultEnvironment(),
    FORMA_HOME: home,
    FORMA_WORKSPACE: workspace,
    ...(process.env.FORMA_CHROMIUM ? { FORMA_CHROMIUM: process.env.FORMA_CHROMIUM } : {}),
  }
  const cli = async (...args: string[]) => {
    const { stdout } = await run(process.execPath, [...cliArgs, ...args], { cwd, env, timeout: 60_000 })
    return JSON.parse(stdout)
  }
  return { dir, home, workspace, cli, env }
}

async function connect(env: Record<string, string>) {
  const client = new Client({ name: 'operations-test', version: '1' })
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [...cliArgs, 'mcp'],
    cwd,
    env,
    stderr: 'pipe',
  })
  const errors: string[] = []
  transport.stderr?.on('data', (data) => errors.push(data.toString()))
  try {
    await client.connect(transport)
  } catch (error) {
    await transport.close()
    throw Error('MCP failed to start: ' + errors.join(''), { cause: error })
  }
  async function call(tool: string, args: Record<string, unknown> = {}) {
    const result = await client.callTool({ name: 'forma_' + tool, arguments: args })
    assert(Array.isArray(result.content), 'Missing MCP content for ' + tool)
    const item = result.content[0]
    assert.equal(item?.type, 'text')
    if (result.isError) throw Error(item.text)
    return JSON.parse(item.text)
  }
  return { client, call }
}

test('CLI accepts file arguments, validates drafts and retries writes without duplicating revisions', async (t) => {
  const { dir, cli } = tempProject(t)
  assert.deepEqual(await cli('list'), [])
  const seedFile = join(dir, 'source files.json')
  writeFileSync(seedFile, JSON.stringify(initial))
  const create = ['create', '--files', '@' + seedFile, '--request', 'cli-create']
  const original = await cli(...create)
  assert.equal(original.id, id)
  assert.deepEqual(await cli(...create), original)
  const revision = original.revision
  const write = ['propose', id, '--revision', revision, '--message', 'Increase the book title size']
  await assert.rejects(cli(...write, '--files', JSON.stringify({ 'App.tsx': null })), /Missing entry/)
  await assert.rejects(
    cli(...write, '--files', JSON.stringify({ 'App.tsx': 'export default <' })),
    /Expected|Unexpected|error/i,
  )
  await assert.rejects(
    cli(...write, '--files', JSON.stringify({ '../invalid.ts': 'invalid' })),
    /Invalid source path/,
  )
  await assert.rejects(cli(...write, '--files', '{}', '--from', dir), /Provide one/)
  assert.deepEqual(await cli('list'), [original])
  const propose = [...write, '--files', JSON.stringify(patch), '--request', 'cli-propose']
  const edited = await cli(...propose)
  assert.notEqual(edited.revision, revision)
  assert.deepEqual(await cli(...propose), edited)
  await assert.rejects(cli(...write, '--files', JSON.stringify(patch), '--request', 'race'), /Stale/)
  assert.equal(await cli('read', id, '--file', 'style.css'), patch['style.css'])
  assert.equal(await cli('read', id, '--file', 'style.css', '--revision', revision), initial['style.css'])
  const restore = ['restore', id, '--revision', edited.revision, '--to', revision, '--request', 'cli-restore']
  const restored = await cli(...restore)
  assert.notEqual(restored.revision, revision)
  assert.deepEqual(await cli(...restore), restored)
  const history = await cli('history', id, '--limit', '1', '--offset', '1')
  assert.equal(history.total, 3)
  assert.equal(history.items[0].revision, edited.revision)
  assert.equal(await cli('read', id, '--file', 'style.css'), initial['style.css'])
  await assert.rejects(cli('approve', id, '--revision', restored.revision), /Unknown operation/)
})

test('stdio MCP and CLI share revisions, require human approval and preserve handoff evidence across recovery', async (t) => {
  const { dir, home, workspace, env, cli } = tempProject(t)
  const { call, client } = await connect(env)
  try {
    const names = (await client.listTools()).tools.map((tool) => tool.name)
    for (const name of [
      'list',
      'schema',
      'run',
      'contribute',
      'show',
      'watch',
      'journal',
      'references',
      'fdl',
      'fdl-edit',
      'fdl-schema',
      'brand-kit',
      'assets',
      'motion',
      'audit',
      'inventory',
      'sync-app',
      'app-baseline',
      'resume',
      'inspect',
      'feedback',
      'history',
      'coverage',
      'read',
      'create',
      'propose',
      'restore',
      'checkout',
      'review',
      'reply',
      'check',
      'report',
      'record',
      'handoff',
      'backup',
      'recover',
    ]) {
      assert(names.includes('forma_' + name), name)
    }
    assert(!names.some((name) => /approve|grant|select.direction/.test(name)))
    assert.deepEqual(await call('list'), [])
    assert((await call('schema')).manifest.properties.screens)
    const create = { files: initial, request: 'mcp-create' }
    const original = await call('create', create)
    assert.deepEqual(await call('create', create), original)
    assert.deepEqual(await cli('list'), [original])
    const rev = { id, revision: original.revision }
    await assert.rejects(call('approve', { ...rev, scope: 'handoff' }), /unknown|not found|available/i)
    assert.deepEqual(await call('report', rev), { checked: false })
    assert.equal((await call('inspect', { id, key })).state.id, 'ready')
    assert.equal((await call('inspect', { id, flow: 'Borrow' })).total, 1)
    assert.equal((await call('resume', { id })).coverage.web.unknown, 2)
    assert.equal(await call('read', { id, file: 'App.tsx' }), initial['App.tsx'])
    assert.deepEqual((await call('read', { id })).sort(), Object.keys(initial).sort())
    await call('checkout', { id, out: 'draft' })
    assert.deepEqual(loadJSON(join(workspace, 'draft', 'project.json')), project)
    await assert.rejects(call('checkout', { id, out: '../elsewhere' }), /workspace/)
    await assert.rejects(call('create', { from: dir }), /workspace/)
    await assert.rejects(call('read', { id, file: '../style.css' }), /source/)
    symlinkSync(join(workspace, 'draft'), join(workspace, 'alias'))
    await assert.rejects(call('propose', { ...rev, from: 'alias', message: 'Bad folder' }), /symlink/i)
    await assert.rejects(call('check', { ...rev, targets: [{ key: 'books/absent' }] }), /Unknown screen/)
    await assert.rejects(
      call('propose', { ...rev, files: { 'App.tsx': null }, message: 'Bad draft' }),
      /Missing entry/,
    )
    const human = new Store(home) // Simulate the reviewer independently of both agent transports.
    const thread = human.comment(id, rev.revision, { key, element: 'title' }, 'Make this easier to read')
    assert.equal((await call('resume', { id })).comments[0].id, thread.id)
    const proposal = { ...rev, files: patch, message: 'Increase book title size', request: 'mcp-edit' }
    const edit = await call('propose', proposal)
    assert.deepEqual(await call('propose', proposal), edit)
    await assert.rejects(call('propose', { ...proposal, message: 'Different edit' }), /Request ID/)
    await assert.rejects(call('propose', { ...proposal, request: 'race' }), /Stale/)
    await assert.rejects(call('review', { ...rev, note: 'Late' }), /Stale/)
    assert.equal((await call('history', { id })).total, 2)
    const current = { id, revision: edit.revision }
    assert.equal((await call('feedback', { id })).items[0].stale, true)
    await call('reply', { ...current, comment: thread.id, note: 'Larger text', resolve: true })
    const check = await call('check', { ...current, baseline: rev.revision, targets: [{ key }] })
    assert.equal(check.ok, true, JSON.stringify(check.findings))
    assert.equal(check.cases.total, 1)
    assert(check.cases.items[0].pixels > 0)
    const report = await cli('report', id, '--revision', current.revision)
    const image = report.cases.items[0].screenshot
    assert(existsSync(join(report.directory, image)))
    const inspected = await call('inspect', { ...current, key })
    assert.equal(inspected.preview.cases[0].screenshot, image)
    const media = await client.callTool({ name: 'forma_snapshot', arguments: { ...current, key } })
    assert.ok(Array.isArray(media.content))
    assert.equal(media.content[1].type, 'image')
    assert.equal(media.content[1].data, readFileSync(join(report.directory, image)).toString('base64'))
    await assert.rejects(call('snapshot', { ...current, key: 'books/detail' }), /No matching image/)
    assert.equal(
      (await call('coverage', { id, status: 'unknown' })).total,
      4,
      'preview checks cannot verify an app',
    )
    const proof = {
      key,
      platform: 'web',
      kind: 'behavior',
      status: 'passed',
      build: 'test-42',
      environment: 'synthetic fixture',
      artifact: 'sample-test',
    }
    await assert.rejects(
      call('record', { ...current, rows: [proof, { ...proof, platform: 'unknown' }] }),
      /platform/,
    )
    assert.equal((await call('coverage', { id, status: 'unknown' })).total, 4)
    await call('record', { ...current, rows: [proof] })
    assert.equal((await call('coverage', { id, key, status: 'passed' })).total, 1)
    const note = 'Review the title size'
    await call('review', { ...current, note })
    const resumed = await cli('resume', id)
    assert.equal(resumed.pending, 0)
    assert.equal(resumed.latestReview.note, note)
    assert.equal(resumed.handoffApproved, false)
    await assert.rejects(call('handoff', { ...current, out: 'delivery' }), /human approval/)
    human.approve(id, current.revision, 'direction:shelf', 'Use the shelf')
    await assert.rejects(call('handoff', { ...current, out: 'delivery' }), /human approval/)
    human.approve(id, current.revision, 'handoff', 'Ready for implementation')
    const delivery = await call('handoff', { ...current, out: 'delivery' })
    assert.equal(delivery.selected, 'shelf')
    const manifest = loadJSON(join(workspace, 'delivery', 'handoff.json'))
    assert.equal(manifest.approved.revision, current.revision)
    assert.equal(manifest.comments[0].resolved, true)
    assert.equal(manifest.evidence[0].artifact, proof.artifact)
    assert(existsSync(join(workspace, 'delivery', 'references', image)))
    await call('backup', { id, out: 'backup' })
    await assert.rejects(call('recover', { from: 'backup' }), /exists/)
    const recovered = await connect({ ...env, FORMA_HOME: join(dir, 'clean') })
    try {
      assert.deepEqual(await recovered.call('recover', { from: 'backup' }), edit)
      assert.deepEqual(await recovered.call('resume', { id }), await call('resume', { id }))
      const restore = { ...current, to: rev.revision, request: 'mcp-restore' }
      const restored = await recovered.call('restore', restore)
      assert.deepEqual(await recovered.call('restore', restore), restored)
      assert.equal((await recovered.call('resume', { id })).handoffApproved, false)
      assert.equal((await recovered.call('coverage', { id, key, status: 'stale' })).total, 1)
      assert.equal((await call('resume', { id })).revision, current.revision)
      const fresh = await call('propose', {
        ...current,
        reopen: true,
        files: initial,
        message: 'Reconsider the navigation',
        request: 'new-concept',
      })
      assert.equal((await call('resume', { id })).selected, null)
      assert.throws(() => human.approve(id, fresh.revision, 'handoff', ''), /Select a direction/)
      human.approve(id, fresh.revision, 'direction:shelf', 'Keep this layout')
      assert.equal((await call('resume', { id })).selected, 'shelf')
    } finally {
      await recovered.client.close()
    }
  } finally {
    await client.close()
  }
})

test('Codex can share planning work across CLI and MCP and focus the exact revision', async (t) => {
  const { env, cli, home, workspace } = tempProject(t)
  const { call, client } = await connect(env)
  try {
    const id = 'table'
    const { revision } = await call('brief', {
      id,
      name: 'Table',
      role: 'Host',
      task: 'Manage a walk-in party',
      platforms: 'web',
    })
    const ref = { id, revision }
    const work = await call('run', ref)
    assert.equal(work.phase, 'discovery')
    const reports = loadJSON(join(cwd, 'evaluation/workflow/sera.json'))
    await call('contribute', { ...ref, report: reports[0] })
    assert.equal((await cli('journal', id)).total, 1)
    assert.equal((await call('watch', { id, cursor: work.cursor, seconds: 0 })).parallel[0].role, 'journey')
    await call('contribute', { ...ref, report: reports[1] })
    assert.equal((await cli('run', id)).phase, 'concepts')
    const focus = await call('show', ref)
    assert.equal(loadJSON(join(home, 'focus.json')).nonce, focus.nonce)
    await assert.rejects(call('show', { id, revision: 'a'.repeat(40) }), /Stale/)
    await call('motion', { preset: 'bookmark', out: 'star', proof: 'skip' })
    assert(existsSync(join(workspace, 'star')))
    mkdirSync(join(workspace, 'app'))
    writeFileSync(join(workspace, 'app', 'index.html'), '<button>Find</button>')
    await call('sync-app', { ...ref, platform: 'web', from: 'app', build: 'dev', mode: 'preview' })
    assert.equal(new Store(home).summary(id).evidence.length, 0)
  } finally {
    await client.close()
  }
})
