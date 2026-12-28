import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test, type TestContext } from 'node:test'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport, getDefaultEnvironment } from '@modelcontextprotocol/sdk/client/stdio.js'
import { assetOperation } from '../src/assets.ts'
import { catalog } from '../src/assets-library.ts'
import { creditedSvg, families, iconSvg } from '../src/icon-catalog.ts'
import { iconCredit, iconPackDocument, readIconPack } from '../src/icon-packs.ts'
import { createPage, launch } from '../src/qa-browser.ts'
import { render } from '../src/render.ts'
import { Store } from '../src/store.ts'
import { digest } from '../src/store-history.ts'
import { readSource } from '../src/validate.ts'

const cwd = resolve(import.meta.dirname, '..')
const calendar = { id: 'reserve', icon: 'hugeicons:calendar-01' }
const pitch = {
  id: 'pitch',
  path: 'M 2 5 H 22 V 19 H 2 Z M 12 5 V 19',
  detail: 'M 2 10 H 5 V 14 H 2 M 22 10 H 19 V 14 H 22',
  source: 'Custom pitch <script>ignore()</script>',
}
const spec = {
  icons: [calendar, { id: 'date', icon: 'lucide:calendar' }, { id: 'move', icon: 'tabler:calendar' }, pitch],
  color: '#134eb5',
  stroke: 1.75,
  size: 32,
}

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'forma-icons-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const home = join(root, 'store')
  const store = new Store(home)
  const out = join(root, 'dest')
  const run = (args: object) => assetOperation(store, 'icons', args, resolve)
  return { run, root, out, store, home }
}

test('Search interleaves ranked local packs, supports Arabic and paginates without a project', async (t) => {
  const { run, store } = fixture(t)
  async function list(filters: object) {
    const page = await run(filters)
    assert.ok('families' in page)
    return page
  }
  const a = await list({ query: 'calendar', limit: 3 })
  const b = await list({ query: 'calendar', limit: 3, offset: a.nextOffset })
  const both = await list({ query: 'calendar', limit: 6 })
  assert.deepEqual(
    a.icons.map((i) => i.family),
    families,
  )
  assert.deepEqual([...a.icons, ...b.icons], both.icons)
  assert.equal(a.nextOffset, 3)
  assert.equal(
    a.total,
    a.families.reduce((sum, f) => sum + f.total, 0),
  )
  assert.equal((await list({ family: 'hugeicons', query: 'تقويم' })).icons[0].icon, calendar.icon)
  assert.equal((await list({ query: 'calendar', offset: a.total })).nextOffset, null)
  assert.deepEqual((await list({ query: 'no-such-shape-in-any-family' })).icons, [])
  assert.equal((await list({})).families.length, families.length)
  assert.deepEqual(store.list(), [])
})

test('Clipboard SVGs carry escaped credit and outline weight applies to implicit strokes', () => {
  for (const family of families) {
    const pack = JSON.parse(iconPackDocument(family))
    assert.ok(pack.notice.includes(iconCredit(family).notice))
  }
  const svg = iconSvg({ id: 'datev', icon: 'hugeicons:datev' }, readIconPack('hugeicons'), { stroke: 1.5 })
  assert.match(svg, /stroke-width="1.5"/)
  const copied = creditedSvg(svg, 'A & B</metadata><script>oops</script> $&')
  assert.match(copied, /<metadata>A &amp; B&lt;\/metadata&gt;&lt;script&gt;/)
  assert.doesNotMatch(copied, /<script/)
})

test('Inline icons and the portable folder agree, preserve credit and work in an offline project', async (t) => {
  const { run, root, out } = fixture(t)
  const inline = await run({ spec })
  assert.ok('notices' in inline && 'icons' in inline && !('previewPath' in inline))
  assert.ok(!existsSync(out))
  assert.equal(inline.total, 4)
  assert.equal(inline.missingLicense, 1)
  const result = await run({ spec, out })
  assert.ok('previewPath' in result)
  assert.deepEqual(JSON.parse(readFileSync(join(result.directory, 'recipe.json'), 'utf8')), spec)
  const manifest = JSON.parse(readFileSync(result.manifest, 'utf8'))
  assert.equal(manifest.items.length, 4)
  for (const entry of inline.icons) {
    const svg: string = readFileSync(join(result.directory, entry.path), 'utf8')
    assert.equal(entry.svg, svg)
    assert.equal(entry.sha256, digest(svg))
    assert.match(svg, /width="32" height="32"/)
    assert.match(svg, /#134eb5/)
    assert.match(svg, /stroke-width="1.75"/)
    assert.doesNotMatch(svg, /<script|currentColor/)
  }
  for (const family of families) {
    const credit = iconCredit(family)
    const name = 'NOTICE-' + family + '.txt'
    assert.equal(readFileSync(join(result.directory, name), 'utf8'), credit.notice)
    assert.equal(inline.notices.find((n) => n.path === name)?.text, credit.notice)
    assert.equal(result.icons.find((i) => i.subject?.startsWith(family + ':'))?.license, credit.license)
  }
  assert.doesNotMatch(readFileSync(result.previewPath, 'utf8'), /<script>/)
  const draft = join(root, 'draft')
  cpSync(join(cwd, 'examples/service'), draft, { recursive: true })
  cpSync(result.directory, join(draft, 'icons'), { recursive: true })
  const src = readSource(draft)
  const data = catalog(src.files, { id: 'service', revision: '1'.repeat(40), kind: 'icon' })
  assert.equal(data.total, 4)
  assert.deepEqual(data.issues, [])
  assert.ok(data.items.every((i) => i.status === 'matched'))
  assert.equal(data.items.find((i) => i.subject === 'pitch')?.source, pitch.source)
  assert.ok(data.notices.includes('icons/NOTICE-lucide.txt'))
  const browser = await launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ offline: true })
  await page.goto(pathToFileURL(result.previewPath).href)
  assert.equal(
    await page.evaluate(async () => {
      const images = [...document.images]
      await Promise.all(images.map((img) => img.decode()))
      return images.filter((img) => img.naturalWidth === 32).length
    }),
    8,
  )
  src.files['App.tsx'] = Buffer.from(`import icon from './icons/pitch.svg'
    export default function Mark() {return <img src={icon} alt="Custom pitch" />}`)
  const worker = await createPage(browser)
  try {
    const preview = await worker.load(await render(src, { key: 'room-find/ready' }), 390, 780, 'light')
    assert.equal(await preview.evaluate(() => document.images[0].naturalWidth), 32)
  } finally {
    await worker.close()
  }
})

test('Rejects mixed modes, unsafe names, wrong families, invalid drawing data and overwrites', async (t) => {
  const { run, out } = fixture(t)
  for (const args of [
    { out },
    { spec, family: 'lucide' },
    { spec, query: '' },
    { spec, offset: 0 },
    { spec, limit: 1 },
    { limit: 0 },
    { offset: -1 },
    { family: 'remote' },
    { query: 'a'.repeat(121) },
    { spec, out: '  ' },
  ])
    await assert.rejects(run(args))
  const one = (icon: object) => ({ icons: [icon] })
  for (const invalid of [
    { icons: [] },
    { icons: [calendar, calendar] },
    { icons: Array(65).fill(calendar) },
    { ...spec, unsafe: true },
    { ...spec, stroke: 4 },
    { ...spec, size: 11 },
    { ...spec, size: 16.5 },
    { ...spec, color: 'url(https://invalid)' },
    one({ ...calendar, source: 'mismatch' }),
    one({ ...calendar, icon: 'lucide:calendar-01' }),
    one({ ...calendar, icon: 'third-party:calendar' }),
    one({ ...calendar, icon: 'lucide:constructor' }),
    one({ ...calendar, id: '../escape' }),
    one({ ...calendar, id: 'con' }),
    one({ ...pitch, path: '<svg onload="test()"/>' }),
    one({ ...pitch, detail: 'M 1 2 H 26' }),
    one({ ...pitch, source: '' }),
  ])
    await assert.rejects(run({ spec: invalid, out }))
  assert.throws(() => iconSvg(calendar, readIconPack('lucide')), /Unknown icon/)
  assert.ok(!existsSync(out))
  await run({ spec, out })
  const file = join(out, 'icons', 'pitch.svg')
  const saved = readFileSync(file)
  await assert.rejects(run({ spec: { ...spec, color: '#abcdef' }, out }), /already exists/)
  assert.deepEqual(readFileSync(file), saved)
})

test('CLI recipes and workspace-restricted MCP exports use the same renderer', async (t) => {
  const { root, home } = fixture(t)
  const env = { ...getDefaultEnvironment(), FORMA_HOME: home, FORMA_WORKSPACE: join(root, 'work') }
  const recipe = join(root, 'chosen.json')
  writeFileSync(recipe, JSON.stringify(spec))
  const args = ['--import', 'tsx', 'src/cli.ts']
  const { stdout } = await promisify(execFile)(process.execPath, [...args, 'icons', '--spec', '@' + recipe], {
    cwd,
    env,
    timeout: 30000,
  })
  const expected = JSON.parse(stdout)
  const client = new Client({ name: 'icon-export-test', version: '1' })
  const transport = new StdioClientTransport({ command: process.execPath, args: [...args, 'mcp'], cwd, env })
  t.after(() => client.close())
  await client.connect(transport)
  const name = 'forma_icons'
  const blocked = await client.callTool({ name, arguments: { spec, out: '../escape' } })
  assert.equal(blocked.isError, true)
  assert.ok(!existsSync(join(root, 'escape')))
  const written = await client.callTool({ name, arguments: { spec, out: 'set' } })
  assert.ok(!written.isError)
  for (const { path, svg } of expected.icons) {
    assert.equal(readFileSync(join(env.FORMA_WORKSPACE, 'set', 'icons', path), 'utf8'), svg)
  }
})
