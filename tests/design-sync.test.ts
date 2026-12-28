import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test, type TestContext } from 'node:test'
import { catalog, json } from '../src/assets-library.ts'
import { designSyncOperation } from '../src/design-sync.ts'
import { compileFdl, readDocument } from '../src/fdl.ts'
import { workspace } from '../src/mcp.ts'
import { Store } from '../src/store.ts'
import { digest, prepare } from '../src/store-history.ts'
import { readSource, sourceFrom } from '../src/validate.ts'

function context(t: TestContext, fdl = false) {
  const parent = mkdtempSync(join(tmpdir(), 'forma-sync-design-'))
  t.after(() => rmSync(parent, { recursive: true, force: true }))
  const store = new Store(join(parent, 'db'))
  const from = join(parent, 'production')
  mkdirSync(from)
  const source = (name: string) => readFileSync(join(import.meta.dirname, '../examples/field-notes', name))
  const original = fdl
    ? compileFdl(JSON.parse(source('design.fdl.json').toString()), { 'Plate.tsx': source('Plate.tsx') })
    : readSource(join(import.meta.dirname, '../examples/service'))
  const { id, revision } = store.create(original, 'design-sync')
  const request = { id, revision, from, direction: original.project.directions[0].id, platform: 'web' }
  function run(spec: unknown, changes: Record<string, unknown> = {}) {
    return designSyncOperation(store, 'design-sync', { ...request, spec, ...changes }, resolve)
  }
  function write(file: string, contents: Buffer | string) {
    writeFileSync(join(from, file), contents)
    return { file, sha256: digest(contents) }
  }
  return { parent, request, store, run, write, original }
}
const css = { file: 'theme.css', name: '--focus', target: 'focus' }
const ink = { file: 'tokens.json', name: 'theme.ink', target: 'ink' }

test('Static discovery resolves CSS and JSON aliases, reports ambiguity and stages exact changes', async (t) => {
  const { run, write, parent, request, store, original } = context(t)
  const sheet = write(
    'theme.css',
    ':root { --blue:#049; --focus:var(--blue); --loop:var(--loop); --multi:2rem; }\nbody { --multi:1rem; }',
  )
  write(
    'tokens.json',
    JSON.stringify({ theme: { black: { $value: '#0b0b0b' }, ink: { value: '{theme.black}' } } }),
  )
  write('credentials.tsx', 'export const HiddenPage = () => <p>Absent</p>')
  write('Card.tsx', 'throw Error("production code ran"); export const Card=()=><p>Card</p>')
  const preview = await run(undefined, { limit: 1 })
  assert.equal(preview.declarations.length, 1)
  assert.ok(preview.total > 1)
  assert.deepEqual(preview.changes, [])
  const spec = {
    tokens: [
      css,
      ink,
      { ...css, name: '--loop', target: 'loop' },
      { ...css, name: '--multi', target: 'spacing' },
    ],
  }
  const result = await run(spec, { out: join(parent, 'review') })
  assert.deepEqual(
    result.changes.map((c) => c.status),
    ['new', 'local-override', 'unresolved', 'unresolved'],
  )
  assert.equal(result.changes[0].after, '#049')
  assert.equal(result.changes[1].after, '#0b0b0b')
  assert.equal(result.changedFiles.length, 2)
  const draft = readSource(result.draft!)
  assert.equal(prepare(draft, request.id), result.checksum)
  assert.equal(draft.project.directions[0].tokens.focus, '#049')
  assert.equal(draft.project.directions[0].tokens.ink, original.project.directions[0].tokens.ink)
  assert.equal(draft.project.directions[1].tokens.focus, undefined)
  assert.equal(draft.files['Card.tsx'], undefined)
  assert.equal(draft.files['theme.css'], undefined)
  assert.equal(JSON.stringify(result).includes('HiddenPage'), false)
  assert.equal(JSON.parse(readFileSync(result.reportPath!, 'utf8')).changes[0].sha256, sheet.sha256)
  assert.equal(store.summary(request.id).revision, request.revision)
  assert.equal(digest(readFileSync(join(request.from, sheet.file))), sheet.sha256)
  assert.deepEqual((await run(spec)).checksum, result.checksum)
})

test('Merge pins survive proposed drafts, preserve local changes and report both sides of conflicts', async (t) => {
  const { run, write, parent, request, store } = context(t)
  const spec = { tokens: [css] }
  write(css.file, 'body{--focus:#049}')
  const first = await run(spec, { out: join(parent, 'one') })
  const staged = readSource(first.draft!)
  const clean = store.propose(request.id, request.revision, staged, 'Import focus', 'sync-1')
  const aligned = await run(spec, { revision: clean.revision })
  assert.equal(aligned.changes[0].status, 'aligned')
  assert.deepEqual(aligned.changedFiles, [])
  staged.project.directions[0].tokens.focus = '#DDD'
  const edited = sourceFrom({ ...staged.files, 'project.json': json(staged.project) })
  const { revision } = store.propose(request.id, clean.revision, edited, 'Change focus', 'sync-2')
  const local = await run(spec, { revision })
  assert.equal(local.changes[0].status, 'local-override')
  write(css.file, 'body{--focus:#555}')
  const candidate = await run(spec, { revision: clean.revision })
  assert.equal(candidate.changes[0].status, 'incoming')
  assert.equal(candidate.changes[0].action, 'apply')
  const conflict = await run(spec, { revision })
  assert.equal(conflict.changes[0].status, 'conflict')
  assert.equal(conflict.changes[0].before, '#DDD')
  assert.equal(conflict.changes[0].after, '#555')
  assert.equal(conflict.changes[0].base?.valueHash, digest('#049'))
  assert.deepEqual(conflict.changedFiles, [])
  const chosen = await run({ tokens: [{ ...css, replace: true }] }, { revision, out: join(parent, 'accept') })
  assert.equal(chosen.changes[0].status, 'conflict')
  assert.equal(readSource(chosen.draft!).project.directions[0].tokens.focus, '#555')
  write(css.file, 'body{}')
  assert.equal((await run(spec, { revision })).changes[0].status, 'unresolved')
  assert.equal(store.summary(request.id).revision, revision)
})

test('Swift, Android XML, Compose, Dart and FDL use the same reviewed workflow', async (t) => {
  const { run, write, parent } = context(t, true)
  for (const [platform, file, code, name, expected] of [
    [
      'ios',
      'Theme.swift',
      'let brand = UIColor(red: 0, green: 1, blue: 0.5, alpha: 0.7)',
      'brand',
      '#00ff80b3',
    ],
    ['macos', 'Desk.swift', 'let brand = NSColor(red: 0, green: 1, blue: 1)', 'brand', '#00ffffff'],
    ['android', 'colors.xml', '<color name="brand">#aaffee44</color>', 'brand', '#ffee44aa'],
    ['android', 'Text.kt', 'val heading = 24.sp', 'heading', '1.5rem'],
    ['android', 'Space.kt', 'val gap = 12.dp', 'gap', '12px'],
    ['flutter', 'theme.dart', 'const Color primary = Color(0xff115599);', 'primary', '#115599ff'],
  ]) {
    write(file, code)
    const result = await run(
      { tokens: [{ file, name, target: 'ui-test' }] },
      { platform, out: join(parent, file + '-draft') },
    )
    assert.equal(result.changes[0].after, expected, file)
    const draft = readSource(result.draft!)
    assert.equal(readDocument(draft).directions[0].tokens['ui-test'], expected)
    assert.ok(draft.files['fdl-out/plate.css'].toString().includes('--fdl-ui-test:' + expected))
  }
})

test('Only licensed and pinned files enter the manifest. React exports are checked without executing them', async (t) => {
  const { run, write, parent, request, store } = context(t)
  const notice = write('LICENSE.txt', 'Example license text')
  const license = { license: 'Example license', source: 'Brand studio 3.0', notice }
  const font = readFileSync(join(import.meta.dirname, '../fonts/kufi.ttf'))
  const asset = { ...write('Display.ttf', font), ...license, target: 'display' }
  const binding = {
    ...write('Card.tsx', 'throw Error("must not execute"); export const Card=()=><article/>'),
    ...license,
    component: 'card',
    symbol: 'Card',
  }
  const result = await run({ assets: [asset], bindings: [binding] }, { out: join(parent, 'design') })
  const draft = readSource(result.draft!)
  assert.equal(draft.project.library?.bindings?.card.sha256, binding.sha256)
  assert.equal(digest(draft.files['Library-card.tsx']), binding.sha256)
  assert.match(draft.files['design-sync/NOTICE-card.txt'].toString(), /Example license text/)
  const entry = catalog(draft.files, { id: request.id, revision: request.revision, kind: 'font' }).items.find(
    (item) => item.path === 'design-sync/room/display/display.ttf',
  )!
  assert.equal(entry.status, 'matched')
  assert.equal(entry.license, asset.license)
  const saved = store.propose(request.id, request.revision, draft, 'Apply assets', 'sync-3')
  const again = await run({ assets: [asset], bindings: [binding] }, { revision: saved.revision })
  assert.deepEqual(again.changedFiles, [])
  assert.deepEqual(
    again.changes.map((c) => c.status),
    ['aligned', 'aligned'],
  )
  const out = join(parent, 'invalid')
  await assert.rejects(run({ assets: [{ ...asset, license: '' }] }, { out }))
  await assert.rejects(run({ bindings: [{ ...binding, symbol: 'Missing' }] }, { out }), /export/i)
  await assert.rejects(run({ assets: [{ ...asset, sha256: '0'.repeat(64) }] }, { out }), /hash changed/)
  await assert.rejects(
    run({ assets: [{ ...asset, ...write('bad.ttf', 'wrong bytes') }] }, { out }),
    /matching/,
  )
  assert.equal(existsSync(out), false)
})

test('Design sync refuses untrusted paths, stale hashes, collisions and non-fresh destinations', async (t) => {
  const { run, parent, store, request, write } = context(t)
  write(css.file, ':root{--focus:#123}')
  const spec = { tokens: [css] }
  await assert.rejects(run(spec, { out: join(request.from, 'review') }), /outside/)
  await assert.rejects(run(spec, { out: request.from }), /new output/)
  await assert.rejects(run(spec, { out: join(store.root, 'projects', 'review') }), /outside/)
  await assert.rejects(run({ tokens: [css, css] }), /Duplicate/)
  await assert.rejects(run({ tokens: [{ ...css, target: 'constructor' }] }), /Reserved/)
  await assert.rejects(run({ tokens: [{ ...css, sha256: 'a'.repeat(64) }] }), /hash changed/)
  const asset = {
    target: 'display',
    license: 'OFL-1.1',
    source: 'Type studio',
    sha256: 'a'.repeat(64),
    file: '../outside.ttf',
  }
  await assert.rejects(run({ assets: [asset] }), /Invalid file/)
  symlinkSync(parent, join(request.from, 'link'))
  await assert.rejects(run({ assets: [{ ...asset, file: 'link/sample.ttf' }] }), /regular/)
  const access = workspace(store)
  await assert.rejects(designSyncOperation(store, 'design-sync', request, access), /workspace/)
  assert.equal(store.summary(request.id).revision, request.revision)
})
