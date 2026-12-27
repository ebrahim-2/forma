import { test, type TestContext } from 'node:test'
import * as assert from 'node:assert/strict'
import {
  mkdtempSync,
  rmSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  existsSync,
  symlinkSync,
  readdirSync,
} from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFile, execFileSync } from 'node:child_process'
import { promisify } from 'node:util'
import { Store, type EvidenceInput } from '../src/store.ts'
import { sourceFrom } from '../src/validate.ts'
import type { Project } from '../src/types.ts'

const image = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)
function sample(id = 'inn', edit?: (p: Project) => void) {
  const p: Project = {
    id,
    name: 'Hotel ' + id,
    brief: 'Find somewhere to stay',
    platforms: ['web', 'android', 'ios'],
    directions: ['map', 'list'].map((tag) => ({
      id: tag,
      name: tag,
      accent: '#111',
      rationale: 'Try ' + tag,
      start: tag + '/search',
      width: 375,
      height: 720,
      tokens: { gap: '8px' },
    })),
    screens: ['map', 'list'].map((tag) => ({
      id: tag,
      name: 'Search',
      flow: 'Book',
      direction: tag,
      states: [
        { id: 'search', name: 'Search', goal: 'Find options' },
        { id: 'empty', name: 'No results', goal: 'Try again' },
      ],
      requiredStates: ['search', 'empty', 'loading'],
    })),
  }
  edit?.(p)
  return sourceFrom({
    'project.json': Buffer.from(JSON.stringify(p)),
    'App.tsx': Buffer.from('export default () => <button>Find</button>'),
    'assets/my sample.png': image,
    'empty.css': Buffer.alloc(0),
  })
}
function fixture(t: TestContext) {
  const tmp = mkdtempSync(join(tmpdir(), 'forma-store-'))
  t.after(() => rmSync(tmp, { recursive: true, force: true }))
  const store = new Store(join(tmp, 'one'))
  const { id, revision } = store.create(sample(), 'initial')
  return { tmp, store, id, revision }
}
const key = 'map/search'
const row: EvidenceInput = {
  key,
  kind: 'behavior',
  platform: 'web',
  status: 'passed',
  artifact: 'search-123',
  build: '100',
  environment: 'Chromium',
}

test('Git snapshots and SQLite metadata survive restarts and reject stale changes', (t) => {
  const { store, id, revision } = fixture(t)
  const second = new Store(store.root)
  assert.equal(store.create(sample(), 'initial').revision, revision)
  assert.throws(() => store.create(sample(), 'different'), /exists/)
  assert.throws(
    () =>
      store.create(
        sample(id, (p) => (p.name = 'Changed')),
        'initial',
      ),
    /Request ID/,
  )
  const changed = sample(id, (p) => (p.directions[0].tokens.gap = '15px'))
  const title = 'Increase gap\n\ncommit refs/heads/other\n$(exit 1)'
  const next = second.propose(id, revision, changed, title, 'edit')
  assert.notEqual(next.revision, revision)
  assert.equal(store.propose(id, revision, changed, title, 'edit').revision, next.revision)
  assert.throws(() => store.propose(id, revision, changed, 'new', 'edit'), /Request ID/)
  assert.throws(() => store.propose(id, revision, sample(), 'new', 'competing'), /Stale/)
  assert.throws(() => store.propose(id, next.revision, sample('other'), 'wrong', 'new'), /mismatch/)
  assert.deepEqual(store.source(id).files, changed.files)
  assert.deepEqual(store.source(id, revision).files, sample().files)
  const restored = store.restore(id, next.revision, revision, 'restore')
  assert.equal(store.restore(id, next.revision, revision, 'restore').revision, restored.revision)
  assert.notEqual(restored.revision, revision)
  assert.deepEqual(store.source(id).files, sample().files)
  assert.deepEqual(
    second.summary(id).history.map((r) => r.revision),
    [restored.revision, next.revision, revision],
  )
  const git = (...args: string[]) =>
    execFileSync('git', args, {
      cwd: join(store.root, 'projects', id, 'history.git'),
      encoding: 'utf8',
    }).trim()
  assert.equal(git('rev-parse', 'main'), restored.revision)
  assert.equal(git('branch', '--list', 'other'), '')
  assert.equal(git('rev-list', '--count', 'main'), '3')
})

test('concurrent project writes produce a single winning revision', async (t) => {
  const { store, id, revision } = fixture(t)
  const invoke = promisify(execFile)
  const script = `
    import { Store } from './src/store.ts'
    const [path, id, rev, key] = process.argv.slice(1)
    const db = new Store(path)
    const s = db.source(id,rev)
    s.files['empty.css'] = Buffer.from(key)
    try {console.log(db.propose(id,rev,s,key,key).revision)} catch(e) {console.log(e.message)}
  `
  const outcomes = await Promise.all(
    ['one', 'two', 'three'].map(async (key) => {
      const { stdout } = await invoke(
        process.execPath,
        ['--input-type=module', '-e', script, store.root, id, revision, key],
        {
          cwd: join(import.meta.dirname, '..'),
        },
      )
      return stdout.trim()
    }),
  )
  assert.equal(outcomes.filter((item) => item === store.summary(id).revision).length, 1)
  assert.equal(outcomes.filter((item) => item.startsWith('Stale')).length, 2)
  assert.equal(store.summary(id).history.length, 2)
})

test('project boundaries protect feedback and uploads, including identical screen IDs', (t) => {
  const { store, id, revision } = fixture(t)
  const other = store.create(sample('theater'), 'initial')
  const anchor = {
    key,
    element: 'searchIcon',
    x: 0.1,
    y: 0.5,
    locale: 'ar',
    width: 375,
    height: 720,
    excerpt: 'بحث',
  }
  const c = store.comment(id, revision, anchor, 'Keep my dates')
  assert.throws(() => store.comment(id, revision, { ...anchor, x: 2 }, 'X'))
  assert.throws(() => store.comment(id, revision, { key: '404/missing' }, 'X'), /Unknown/)
  assert.throws(() => store.reply('theater', c.id, other.revision, 'no', true), /Unknown/)
  assert.throws(() => store.source('theater', revision), /Unknown/)
  assert.throws(() => store.source('../inn', revision), /Invalid/)
  assert.throws(() => store.source(id, 'main^'), /Invalid/)
  const next = store.propose(
    id,
    revision,
    sample(id, (p) => (p.screens[0].name = 'Find hotels')),
    'rename',
    'rename',
  )
  store.reply(id, c.id, next.revision, 'Fixed in this revision', true)
  assert.throws(() => store.reply(id, c.id, revision, 'wrong', true), /Stale/)
  let thread = store.summary(id).comments[0]
  assert.deepEqual(thread.anchor, anchor)
  assert.equal(thread.revision, revision)
  assert.equal(thread.replies[0].revision, next.revision)
  assert.equal(thread.resolved, true)
  assert.equal(thread.stale, true)
  store.reply(id, c.id, next.revision, 'Please review once more', false)
  thread = store.summary(id).comments[0]
  assert.equal(thread.resolved, false)
  assert.equal(thread.replies.length, 2)
  const [photo] = store.record(id, next.revision, { ...row, kind: 'visual', asset: image })
  assert.match(photo.artifact, /^sha256:/)
  assert.deepEqual(store.asset(id, photo.artifact), image)
  assert.deepEqual(store.asset(id, photo.artifact.slice(7)), image)
  assert.throws(() => store.record(id, next.revision, { ...row, kind: 'visual', asset: Buffer.from('bad') }))
  assert.throws(() => store.asset(other.id, photo.artifact), /Unknown asset/)
  assert.equal(store.summary(other.id).comments.length, 0)
  assert.equal(store.summary(other.id).evidence.length, 0)
  assert.deepEqual(
    store.list().map((p) => p.id),
    [id, other.id],
  )
})

test('approval stays attached to exact revision and scope, handoff preserves samples and evidence', (t) => {
  const { store, tmp, id, revision } = fixture(t)
  const out = join(tmp, 'handoff')
  assert.throws(() => store.approve(id, revision, 'handoff', ''), /Select/)
  assert.throws(() => store.approve(id, revision, 'direction:other', ''), /scope/)
  store.requestReview(id, revision, 'Check it')
  store.approve(id, revision, 'direction:map', 'Use map')
  assert.throws(() => store.handoff(id, revision, out), /human approval/)
  store.approve(id, revision, 'handoff', 'Ready')
  assert.equal(store.summary(id).handoffApproved, true)
  store.approve(id, revision, 'direction:list', 'Prefer list')
  assert.equal(store.summary(id).handoffApproved, false)
  const next = store.propose(
    id,
    revision,
    sample(id, (p) => (p.name = 'New app')),
    'New name',
    'update',
  )
  assert.equal(store.summary(id).selected, 'list')
  assert.equal(store.summary(id).handoffApproved, false)
  assert.throws(() => store.approve(id, revision, 'handoff', ''), /Stale/)
  assert.throws(() => store.requestReview(id, revision, 'Late'), /Stale/)
  store.approve(id, next.revision, 'handoff', 'Ready')
  const [proof] = store.record(id, next.revision, {
    ...row,
    key: 'list/search',
    kind: 'visual',
    asset: image,
  })
  const folder = join(store.root, 'reports', id, next.revision)
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, 'report.json'), '{}')
  writeFileSync(join(folder, 'search.png'), image)
  const exported = store.handoff(id, next.revision, out)
  assert.equal(exported.selected, 'list')
  const manifest = JSON.parse(readFileSync(join(out, 'handoff.json'), 'utf8'))
  assert.deepEqual(
    manifest.screens.map((s: any) => s.id),
    ['list'],
  )
  assert.equal(manifest.approved.revision, next.revision)
  assert.deepEqual(readFileSync(join(out, manifest.assets[proof.artifact])), image)
  assert.deepEqual(readFileSync(join(out, 'references', 'search.png')), image)
  assert.deepEqual(readFileSync(join(out, 'source', 'project.json')), store.source(id).files['project.json'])
  assert.throws(() => store.handoff(id, next.revision, out), /exists/)
})

test('implementation status is independent by platform, kind, build, design revision and tested state', (t) => {
  const { store, id, revision } = fixture(t)
  const cell = (platform: string, name = key) =>
    store.summary(id).coverage.find((c) => c.platform === platform && c.key === name)!
  assert.equal(cell('android').status, 'unknown')
  assert.equal(cell('web', 'map/loading').status, 'unknown')
  assert.throws(() => store.record(id, revision, [row, { ...row, platform: 'watch' }]), /platform/)
  assert.equal(store.summary(id).evidence.length, 0)
  assert.throws(() => store.record(id, revision, { ...row, status: 'excluded' }), /reason/)
  assert.throws(() => store.record(id, revision, { ...row, environment: undefined }), /environment/)
  assert.throws(() => store.record(id, revision, { ...row, kind: 'link' }), /link/)
  assert.throws(
    () => store.record(id, revision, { ...row, artifact: 'https://example.org/?credential=example' }),
    /artifact/,
  )
  store.record(id, revision, [
    { ...row, platform: 'android', kind: 'link', status: 'linked', artifact: 'src/main.kt' },
    { ...row, key: 'map/empty', status: 'missing' },
    { ...row, key: 'list/search', status: 'excluded', note: 'Not included in desktop deployment' },
    { ...row, platform: 'ios', kind: 'release' },
    row,
    { ...row, kind: 'visual', status: 'failed' },
  ])
  assert.equal(cell('web').visual?.status, 'failed')
  assert.equal(cell('web').behavior?.status, 'passed')
  assert.equal(cell('web').status, 'failed')
  assert.equal(cell('web', 'list/search').status, 'excluded')
  assert.equal(cell('web', 'map/empty').status, 'missing')
  assert.equal(cell('android').status, 'linked')
  assert.equal(cell('ios').status, 'unknown')
  assert.equal(cell('ios').release?.status, 'passed')
  store.record(id, revision, { ...row, build: '101', kind: 'visual' })
  assert.equal(cell('web').status, 'stale')
  assert.equal(cell('web').visual?.status, 'passed')
  store.record(id, revision, { ...row, build: '101', status: 'failed' })
  store.record(id, revision, { ...row, at: '2001-01-01T00:00:00Z' })
  assert.equal(cell('web').status, 'failed')
  const next = store.propose(
    id,
    revision,
    sample(id, (p) => (p.directions[0].tokens.gap = '20px')),
    'spacing',
    'edit',
  )
  assert.equal(cell('web').status, 'stale')
  assert.equal(cell('web').behavior?.status, 'failed')
  assert.equal(cell('web').visual?.stale, true)
  assert.equal(cell('web', 'list/search').status, 'excluded')
  assert.throws(() => store.record(id, revision, row), /Stale/)
  store.record(id, next.revision, { ...row, build: '102' })
  assert.equal(cell('web').status, 'passed')
  assert.equal(cell('web').visual?.stale, true)
  assert.equal(cell('ios').release?.stale, true)
})

test('backup and recovery preserve both independent projects, assets, history, feedback and reports', (t) => {
  const { store, tmp } = fixture(t)
  store.create(sample('theater'), 'initial')
  const restored = new Store(join(tmp, 'restored'))
  for (const { id, revision } of store.list()) {
    const c = store.comment(id, revision, { key }, 'Feedback for ' + id)
    store.approve(id, revision, 'direction:map', 'Looks good')
    store.record(id, revision, { ...row, kind: 'visual', asset: image })
    const next = store.propose(
      id,
      revision,
      sample(id, (p) => (p.brief += '!')),
      'scope',
      'u',
    )
    store.reply(id, c.id, next.revision, 'Checked', true)
    const path = join(tmp, 'backup-' + id)
    const report = join(store.root, 'reports', id, revision)
    mkdirSync(report, { recursive: true })
    writeFileSync(join(report, 'example.png'), image)
    writeFileSync(join(report, 'report.json'), '{}')
    writeFileSync(join(report, 'private.txt'), 'NOT INCLUDED')
    store.backup(id, path)
    assert.deepEqual(restored.recover(path), next)
    assert.deepEqual(restored.summary(id), store.summary(id))
    assert.deepEqual(restored.source(id, revision), store.source(id, revision))
    assert.deepEqual(restored.source(id), store.source(id))
    assert.deepEqual(readFileSync(join(restored.root, 'reports', id, revision, 'example.png')), image)
    assert.equal(existsSync(join(restored.root, 'reports', id, revision, 'private.txt')), false)
    assert.throws(() => restored.recover(path), /exists/)
    assert.equal(restored.create(sample(id), 'initial').revision, revision)
    restored.backup(id, join(tmp, 'again-' + id))
    restored.restore(id, next.revision, revision, 'restore-backup')
  }
})

test('invalid input or damaged backup cannot partially publish a revision', (t) => {
  const { store, id, tmp, revision } = fixture(t)
  const unsafe = sample()
  unsafe.files['../illegal.tsx'] = Buffer.alloc(0)
  assert.throws(() => store.propose(id, revision, unsafe, 'escape', 'bad'), /path/)
  unsafe.files = sample().files
  unsafe.files['App.tsx/extra.css'] = Buffer.alloc(0)
  assert.throws(() => store.propose(id, revision, unsafe, 'nested', 'bad'), /same path/)
  unsafe.files = sample().files
  unsafe.files['project.json'] = Buffer.from('{}')
  assert.throws(() => store.propose(id, revision, unsafe, 'tamper', 'bad'), /match/)
  assert.equal(store.summary(id).revision, revision)
  const path = join(tmp, 'protected')
  const restored = new Store(join(tmp, 'restored'))
  store.backup(id, path)
  writeFileSync(join(path, 'records.sqlite'), 'bad')
  assert.throws(() => restored.recover(path), /checksum/)
  assert.deepEqual(restored.list(), [])
  assert.deepEqual(readdirSync(join(restored.root, 'projects')), [])
  const report = join(store.root, 'reports', id, revision)
  mkdirSync(report, { recursive: true })
  symlinkSync(join(path, 'records.sqlite'), join(report, 'image.png'))
  assert.throws(() => store.backup(id, join(tmp, 'invalid')), /regular/)
  assert.equal(existsSync(join(tmp, 'invalid')), false)
})

test('imported web and synthetic native reports remain distinct after a targeted component edit', async (t) => {
  const { store, tmp } = fixture(t)
  const { execute } = await import('../src/core.ts')
  const { signatures } = await import('../src/qa-graph.ts')
  const { compile } = await import('../src/render.ts')
  const src = sample('trails')
  src.project.screens[0].entry = 'Map.tsx'
  src.files['project.json'] = Buffer.from(JSON.stringify(src.project))
  src.files['Map.tsx'] = Buffer.from('export default function MapView() {return <div>Map</div>}')
  const sig = signatures(src, await compile(src))
  const { id, revision } = store.create(src, 'init', sig)
  writeFileSync(join(tmp, 'fixture.png'), image)
  // Synthetic fixture imports exercise the contract without claiming app verification.
  await execute(store, 'record', {
    id,
    revision,
    rows: [
      { ...row, kind: 'link', status: 'linked', artifact: 'src/app/map/page.tsx' },
      { ...row, environment: 'synthetic browser runner', artifact: 'browser-test-175' },
      { ...row, key: 'list/search', environment: 'synthetic browser runner' },
      {
        ...row,
        kind: 'visual',
        platform: 'android',
        environment: 'synthetic Android screenshot',
        image: join(tmp, 'fixture.png'),
      },
      {
        ...row,
        platform: 'android',
        kind: 'behavior',
        status: 'failed',
        artifact: 'synthetic-device-test-4',
        environment: 'synthetic Android test',
      },
      { ...row, platform: 'ios', kind: 'link', status: 'linked', artifact: 'Views/SearchView.swift' },
    ],
  })
  const before = store.summary(id)
  assert.deepEqual(
    before.coverage.filter((c) => c.key === key).map((c) => c.status),
    ['passed', 'failed', 'linked'],
  )
  const img = before.coverage.find((c) => c.key === key && c.platform === 'android')!.visual!.artifact
  assert.deepEqual(store.asset(id, img.slice(7)), image)
  src.files['Map.tsx'] = Buffer.from('export default function MapView() {return <div>Find a trail</div>}')
  const changed = signatures(src, await compile(src))
  store.propose(id, revision, src, 'New map button', 'proposal', changed)
  const now = store.summary(id)
  assert.deepEqual(now.history[0].changed.sort(), ['map/empty', 'map/search'])
  assert.equal(now.coverage.find((c) => c.key === 'list/search' && c.platform === 'web')?.status, 'passed')
  assert.equal(now.coverage.find((c) => c.key === key && c.platform === 'web')?.status, 'stale')
})
