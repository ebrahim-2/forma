import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { mkdtempSync, readFileSync, rmSync, cpSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import opentype from 'opentype.js'
import { assetOperation } from '../src/assets.ts'
import { catalog } from '../src/assets-library.ts'
import { displayFont } from '../src/assets-font.ts'
import { launch, createPage } from '../src/qa-browser.ts'
import { render } from '../src/render.ts'
import { Store } from '../src/store.ts'
import { digest } from '../src/store-history.ts'
import { readSource, exportSource } from '../src/validate.ts'

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'forma-assets-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const source = readSource(resolve(import.meta.dirname, '../examples/service'))
  const store = new Store(join(root, 'library'))
  const { id, revision } = store.create(source, 'asset-test')
  const run = (op: string, options: object) =>
    assetOperation(store, op, { id, revision, ...options }, resolve)
  const out = join(root, 'export')
  function attach() {
    const dir = join(root, 'draft')
    exportSource(source, dir)
    cpSync(join(out, 'kit'), join(dir, 'kit'), { recursive: true })
    return readSource(dir)
  }
  return { root, store, id, revision, source, run, out, attach }
}

test('Display generator emits repeatable CFF outlines, distinct printable ASCII, tabular figures and bounded sidebearings', () => {
  for (const style of ['dot', 'bar', 'tile'] as const) {
    const spec = {
      family: 'Field Display',
      style,
      weight: style === 'dot' ? 50 : 96,
      width: style === 'dot' ? 70 : 130,
      tracking: style === 'dot' ? 180 : 0,
    }
    const bytes = displayFont(spec, 'Studio specimen')
    assert.deepEqual(displayFont(spec, 'Studio specimen'), bytes)
    assert.equal(bytes.toString('ascii', 0, 4), 'OTTO')
    let checksum = 0
    for (let i = 0; i < bytes.length; i += 4) checksum = (checksum + bytes.readUInt32BE(i)) >>> 0
    assert.equal(checksum, 0xb1b0afba)
    const font = opentype.parse(Uint8Array.from(bytes).buffer)
    assert.equal(font.names.fontFamily.en, spec.family)
    assert.equal(font.names.license.en, 'Studio specimen')
    assert.equal(font.glyphs.length, 96)
    assert.equal(font.charToGlyphIndex('ع'), 0)
    assert.equal(font.charToGlyphIndex('é'), 0)
    assert.ok(font.charToGlyph(' ').advanceWidth! > 0)
    const shapes = new Set<string>()
    for (let code = 33; code <= 126; code++) {
      const char = String.fromCharCode(code)
      const glyph = font.charToGlyph(char)
      assert.ok(glyph.index > 0, char)
      const { x1, x2, y1, y2 } = glyph.getBoundingBox()
      assert.ok(x1 > 0 && x1 < x2 && x2 < glyph.advanceWidth!, char)
      assert.ok(y1 >= font.descender && y1 < y2 && y2 <= font.ascender, char)
      const path = glyph.path.toPathData(0)
      assert.ok(!shapes.has(path), 'duplicate shape for ' + char)
      shapes.add(path)
    }
    assert.ok(font.charToGlyph('g').getBoundingBox().y1 < 0)
    assert.ok(font.charToGlyph('a').getBoundingBox().y2 < font.charToGlyph('A').getBoundingBox().y2)
    assert.ok(font.charToGlyph('i').advanceWidth! < font.charToGlyph('m').advanceWidth!)
    assert.equal(new Set([...'0123456789'].map((n) => font.charToGlyph(n).advanceWidth)).size, 1)
  }
})

test('Brand proof renders all 62 SVGs and the font offline and the kit compiles in an actual Forma frame', async (t) => {
  const { run, store, id, revision, out, attach } = fixture(t)
  const result = await run('brand-kit', { out, direction: 'room' })
  assert.ok('preview' in result)
  assert.equal(result.total, 65)
  assert.equal(result.font.family, 'Sera Display')
  assert.equal(result.missingLicense, 65)
  for (const theme of Object.values(result.contrast))
    for (const ratio of Object.values(theme)) assert.ok(ratio >= 4.5)
  assert.equal(store.summary(id).revision, revision)
  const browser = await launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ offline: true, viewport: { width: 1280, height: 800 } })
  await page.goto(pathToFileURL(result.preview).href)
  const status = await page.evaluate(async () => {
    await document.fonts.ready
    const images = [...document.images]
    await Promise.all(images.map((i) => i.decode()))
    return {
      images: images.length,
      fonts: [...document.fonts].map((f) => f.status),
      broken: images.filter((i) => i.naturalWidth < 24).length,
    }
  })
  assert.deepEqual(status, { images: 62, fonts: ['loaded'], broken: 0 })
  await page.setViewportSize({ width: 320, height: 640 })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  const src = attach()
  src.files['App.tsx'] = Buffer.from(`import './kit/brand.css'
 import cloche from './kit/dark/illustrations/service.svg'
 export default function Label(){return <div style={{font:'48px var(--forma-font)',color:'var(--forma-accent)'}}>Seats 08<img width="300" src={cloche} alt="Ready" /></div>}`)
  const worker = await createPage(browser)
  try {
    const markup = await render(src, { key: 'room-find/ready', theme: 'dark' })
    const preview = await worker.load(markup, 390, 780, 'dark')
    const frame = await preview.evaluate(() => ({
      image: document.images[0].naturalWidth,
      fonts: [...document.fonts].map((f) => f.status),
      color: getComputedStyle(document.documentElement).getPropertyValue('--forma-accent').trim(),
    }))
    assert.equal(frame.image, 320)
    assert.deepEqual(frame.fonts, ['loaded'])
    assert.equal(frame.color, JSON.parse(src.files['kit/tokens.json'].toString()).dark.tokens.accent)
  } finally {
    await worker.close()
  }
})

test('Portable catalog keeps custom attribution separate and exports all originals for a filtered, paginated lookup', async (t) => {
  const { root, out, run, attach, id, revision, store } = fixture(t)
  const custom = {
    id: 'receipt',
    path: 'M 5 3 H 19 V 20 L 12 17 L 5 20 Z',
    source: 'Studio sketches / 08',
    license: 'Client use only',
  }
  const spec = {
    name: '<script>example</script>',
    license: 'House assets',
    mark: 'orbit',
    icons: ['check', 'bag'],
    corners: 'square',
    stroke: 2.5,
    ink: 'accent',
    custom: [custom],
    illustrations: ['growth'],
    font: { style: 'tile', family: 'Four' },
  }
  const generated = await run('brand-kit', { out, spec })
  assert.ok('preview' in generated)
  assert.equal(generated.direction, 'book')
  assert.equal(generated.missingLicense, 0)
  assert.equal(generated.total, 13)
  assert.doesNotMatch(readFileSync(generated.preview, 'utf8'), /<script>/)
  const src = attach()
  src.files['studio-NOTICE.md'] = Buffer.from('Original artwork')
  const original = src.files['kit/light/icons/receipt.svg']
  assert.match(original.toString(), /stroke-width="2.5" stroke-linecap="square"/)
  const next = store.propose(id, revision, src, 'Use identity', 'kit-test')
  const dest = join(root, 'catalog')
  const data = await run('assets', { revision: next.revision, out: dest, kind: 'icon', offset: 0, limit: 1 })
  assert.ok('items' in data)
  assert.equal(data.items.length, 1)
  assert.equal(data.total, 6)
  assert.equal(data.nextOffset, 1)
  assert.deepEqual(data.issues, [])
  assert.equal(data.items[0].license, spec.license)
  assert.equal(data.items[0].generatedFrom?.revision, revision)
  const index = JSON.parse(readFileSync(join(dest, 'index.json'), 'utf8'))
  assert.equal(index.items.length, 6)
  assert.equal(
    index.items.find((i: { path: string }) => i.path === 'kit/light/icons/receipt.svg').license,
    custom.license,
  )
  assert.deepEqual(readFileSync(join(dest, 'originals/kit/light/icons/receipt.svg')), original)
  assert.ok(existsSync(join(dest, 'originals/studio-NOTICE.md')))
  assert.ok(existsSync(join(dest, 'originals/kit/forma-assets.json')))
  assert.ok(!existsSync(join(dest, 'originals/kit/display.otf')))
  const previous = await run('assets', { kind: 'icon' })
  assert.equal(previous.total, 0)
  src.files['kit/light/icons/receipt.svg'] = Buffer.concat([original, Buffer.from(' ')])
  const changed = catalog(src.files, { id, revision: next.revision })
  const row = changed.items.find((i) => i.path === 'kit/light/icons/receipt.svg')
  assert.equal(row?.status, 'changed')
  assert.equal(row?.license, null)
  assert.equal(row?.source, null)
  assert.match(changed.issues[0], /changed/)
})

test('Unknown originals, invalid manifests and conflicting records never silently acquire a license', () => {
  const file = Buffer.from('fixture')
  const item = { kind: 'font', path: 'type.ttf', sha256: digest(file), source: 'Artist', license: 'declared' }
  const records = {
    version: 1,
    items: [item, item, { ...item, path: '../type.ttf' }, { ...item, path: 'missing.ttf' }],
  }
  const data = catalog(
    {
      'type.ttf': file,
      'art/image.png': file,
      'art/bounce.riv': file,
      'forma-assets.json': Buffer.from(JSON.stringify(records)),
      'art/forma-assets.json': Buffer.from('{'),
    },
    { id: 'test', revision: '1'.repeat(40) },
  )
  assert.equal(data.total, 3)
  assert.equal(data.issues.length, 4)
  assert.ok(data.items.every((row) => row.license === null))
  assert.equal(data.items.find((row) => row.path.endsWith('.riv'))?.kind, 'motion')
})

test('Unsafe paths, invalid strokes, malformed custom graphics and accidental overwrites fail closed', async (t) => {
  const { store, id, revision, run, out } = fixture(t)
  const icon = (path: string) => ({ custom: [{ id: 'kite', source: 'user', path }] })
  for (const spec of [
    icon('M 1 1"><script>'),
    icon('M 5 5 L 18'),
    icon('M 3 3 L 28 3'),
    icon('M 3 3'),
    { font: { family: 'a";}' } },
    { icons: ['home', 'home'] },
    { stroke: 4 },
  ]) {
    await assert.rejects(run('brand-kit', { out, spec }))
  }
  await assert.rejects(run('brand-kit', { out, direction: 'missing' }))
  await assert.rejects(
    assetOperation(store, 'brand-kit', { id, revision, out }, () => {
      throw Error('Denied')
    }),
    /Denied/,
  )
  assert.ok(!existsSync(out))
  await run('brand-kit', { out })
  await assert.rejects(run('brand-kit', { out }), /already exists/)
  await assert.rejects(run('assets', { out }), /already exists/)
})

test('Sera font provenance matches every embedded original and the accompanying OFL notices', (t) => {
  const { id, revision, source } = fixture(t)
  const data = catalog(source.files, { id, revision, kind: 'font' })
  assert.equal(data.items.length, 3)
  assert.deepEqual(data.issues, [])
  for (const row of data.items) {
    assert.equal(row.status, 'matched')
    assert.equal(row.source, 'https://fonts.google.com/specimen/' + row.subject)
    const notice = row.path.replace('.woff2', '-OFL.txt')
    assert.ok(data.notices.includes(notice))
    assert.ok(row.license?.includes(notice))
    assert.match(source.files[notice].toString(), /SIL OPEN FONT LICENSE Version 1.1/i)
  }
})

test('Custom glyph rows drive real outlines and blank overrides are refused', () => {
  const spec = { family: 'Grid', style: 'tile' as const, weight: 75, width: 100, tracking: 32 }
  const overrides = { source: 'My monogram', glyphs: { A: ['..#..', '..#..', '..#..'] } }
  const parse = (bytes: Buffer) => opentype.parse(Uint8Array.from(bytes).buffer).charToGlyph('A')
  const old = parse(displayFont(spec))
  const custom = parse(displayFont({ ...spec, overrides }))
  assert.ok(custom.advanceWidth! < old.advanceWidth!)
  assert.equal(custom.getBoundingBox().y1, 400)
  assert.throws(
    () => displayFont({ ...spec, overrides: { ...overrides, glyphs: { A: ['.....'] } } }),
    /Blank/,
  )
})
