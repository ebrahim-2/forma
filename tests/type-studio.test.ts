import assert from 'node:assert/strict'
import { test } from 'node:test'
import { existsSync, cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { exportType } from '../src/font-tools.ts'
import { catalog } from '../src/assets-library.ts'
import { defaultType } from '../src/font-samples.ts'
import { digest } from '../src/store-history.ts'
import { readSource } from '../src/validate.ts'
import { base } from '../src/core.ts'
import { Store } from '../src/store.ts'
import { serve } from '../src/server.ts'
import { readExport } from '../src/studio-export.ts'

function table(data: Buffer, tag: string) {
  for (let pos = 12; pos < 12 + data.readUInt16BE(4) * 16; pos += 16) {
    if (data.toString('ascii', pos, pos + 4) !== tag) continue
    const start = data.readUInt32BE(pos + 8)
    return data.subarray(start, start + data.readUInt32BE(pos + 12))
  }
  throw Error('Missing ' + tag)
}
function fontNames(bytes: Buffer) {
  const names = table(bytes, 'name')
  const start = names.readUInt16BE(4)
  const result = new Map<number, string>()
  for (let p = 6; p < 6 + names.readUInt16BE(2) * 12; p += 12) {
    if (names.readUInt16BE(p) !== 3) continue
    const offset = start + names.readUInt16BE(p + 10)
    const b = Buffer.from(names.subarray(offset, offset + names.readUInt16BE(p + 8)))
    result.set(names.readUInt16BE(p + 6), b.swap16().toString('utf16le'))
  }
  return result
}
async function launch() {
  return chromium.launch({
    chromiumSandbox: true,
    ...(process.env.FORMA_CHROMIUM
      ? { executablePath: process.env.FORMA_CHROMIUM }
      : existsSync(chromium.executablePath())
        ? {}
        : { channel: 'chrome' }),
  })
}

test('Generated variable fonts keep joining and marks, unique role coordinates and complete metadata', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'forma-type-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  for (const face of ['sans', 'kufi']) {
    const master = readFileSync(join(base, 'fonts', face + '.ttf'))
    const recipe = {
      family: 'أفق 2027',
      face,
      title: { weight: 715, width: face === 'sans' ? 88 : 100 },
      sample: 'رحلة قصيرة · Paris ١٢٣',
    }
    const out = join(root, face)
    const result = await exportType(recipe, out)
    const ttf = readFileSync(result.fontPath)
    assert.deepEqual(result.missing, [])
    assert.equal(result.sha256, digest(ttf))
    assert.equal((await exportType(recipe, join(root, face + '-copy'))).sha256, result.sha256)
    let total = 0
    for (let i = 0; i < ttf.length; i += 4) total = (total + ttf.readUInt32BE(i)) >>> 0
    assert.equal(total, 0xb1b0afba)
    for (const tag of [
      'GSUB',
      'GPOS',
      'GDEF',
      'glyf',
      'gvar',
      'cmap',
      'hmtx',
      ...(face === 'sans' ? ['avar'] : []),
    ])
      assert.ok(table(ttf, tag).equals(table(master, tag)), tag)
    const names = fontNames(ttf)
    for (const id of [0, 7, 8, 9, 10, 13, 14]) assert.equal(names.get(id), fontNames(master).get(id))
    assert.equal(names.get(1), recipe.family)
    assert.match(names.get(6)!, /^[A-Za-z0-9]+-Regular$/)
    const fvar = table(ttf, 'fvar')
    assert.equal(fvar.readUInt16BE(12), 4)
    const first = fvar.readUInt16BE(4) + fvar.readUInt16BE(8) * fvar.readUInt16BE(10)
    const title = first + fvar.readUInt16BE(14)
    assert.equal(names.get(fvar.readUInt16BE(title)), 'Title')
    assert.equal(fvar.readInt32BE(title + 4) / 65536, 715)
    if (face === 'sans') assert.equal(fvar.readInt32BE(title + 8) / 65536, 88)
    const draft = join(root, 'draft-' + face)
    cpSync(join(base, 'examples', 'service'), draft, { recursive: true })
    cpSync(result.directory, join(draft, 'type'), { recursive: true })
    const src = readSource(draft)
    const recorded = catalog(src.files, { id: 'demo', revision: 'a'.repeat(40), kind: 'font' })
    assert.deepEqual(recorded.issues, [])
    const item = recorded.items.find((i) => i.path === 'type/brand.ttf')!
    assert.equal(item.status, 'matched')
    assert.equal(item.license, 'SIL Open Font License 1.1')
    assert.ok(recorded.notices.some((n) => n.endsWith('OFL.txt')))
    await assert.rejects(exportType(recipe, out), /already exists/)
  }
})

test('Type recipes reject unsupported axes and source names, escape the proof and report real script gaps', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'forma-type-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const out = join(root, 'export')
  for (const spec of [
    { family: 'Noto Example' },
    { family: '../My Font' },
    { family: 'X";color:red' },
    { title: { weight: 1001 } },
    { body: { size: 1 } },
    { face: 'kufi', body: { width: 75 } },
    { label: { width: 62 } },
    { font: 'file:///invalid' },
  ]) {
    await assert.rejects(exportType(spec, out))
    assert.equal(existsSync(out), false)
  }
  const result = await exportType(
    {
      ...defaultType,
      body: { weight: 400 },
      title: { weight: 400 },
      label: { weight: 400 },
      sample: '<script>alert(1)</script> 東京',
    },
    out,
  )
  assert.deepEqual(result.missing, ['東', '京'])
  const preview = readFileSync(result.previewPath, 'utf8')
  assert.ok(preview.includes('&lt;script&gt;') && !preview.includes('<script>'))
  assert.equal(table(readFileSync(result.fontPath), 'fvar').readUInt16BE(12), 1)
})

test(
  'Local variable font proofs render Arabic joins, vowel marks and variable width offline',
  { timeout: 60000 },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'forma-type-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const browser = await launch()
    t.after(() => browser.close())
    const p = await browser.newPage({ offline: true })
    for (const face of ['sans', 'kufi']) {
      const result = await exportType({ family: 'أفق', face }, join(root, face))
      await p.goto(pathToFileURL(result.previewPath).href)
      const measured = await p.evaluate(async () => {
        await document.fonts.ready
        const row = document.querySelector<HTMLElement>('.forma-type-title')!
        const canvas = document.createElement('canvas').getContext('2d')!
        canvas.font = '500 48px ' + getComputedStyle(row).fontFamily
        row.style.width = 'max-content'
        row.textContent = 'Next departure'
        const wide = row.offsetWidth
        row.style.fontVariationSettings = '"wdth" 70'
        return {
          loaded: Array.from(document.fonts).map((f) => f.status),
          joined: canvas.measureText('ببب').width,
          distinct: canvas.measureText('ب\u200cب\u200cب').width,
          marked: canvas.measureText('تَجْرِبَة').width,
          bare: canvas.measureText('تجربة').width,
          wide,
          narrow: row.offsetWidth,
        }
      })
      assert.deepEqual(measured.loaded, ['loaded'])
      assert.ok(measured.joined < measured.distinct)
      assert.ok(Math.abs(measured.bare - measured.marked) < 0.1)
      if (face === 'sans') assert.ok(measured.wide > measured.narrow)
    }
  },
)

test(
  'Type studio loads its selected master on demand and exports a scoped reusable family',
  { timeout: 60000 },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'forma-type-ui-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const store = new Store(root)
    const { id, revision } = store.create(readSource(join(base, 'examples/wayfare')), 'Type studio')
    const site = await serve(store, 0)
    t.after(() => site.close())
    const browser = await launch()
    t.after(() => browser.close())
    const page = await browser.newPage({ viewport: { width: 1240, height: 800 } })
    const errors: string[] = [],
      loads: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (req) => {
      const p = new URL(req.url()).pathname
      if (p.startsWith('/type-')) loads.push(p)
    })
    page.setDefaultTimeout(9500)
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await page.goto(site.origin + '/?id=' + id)
    await button('System').click()
    assert.deepEqual(loads, [])
    await button('Type studio').click()
    await button('Edit Title sample').waitFor()
    assert.deepEqual(loads, ['/type-sans.ttf'])
    await page.getByLabel('Proof text').fill('東京')
    await page.getByText('Fallback needed for', { exact: false }).waitFor()
    await button('Noto Kufi Arabic').click()
    await button('Edit Title sample').waitFor()
    assert.deepEqual(loads, ['/type-sans.ttf', '/type-kufi.ttf'])
    assert.equal(await page.getByLabel('Title width').count(), 0)
    await page.getByLabel('Proof text').fill('الرحلات القادمة')
    await page.getByLabel('Family name').fill('مسار')
    await page.getByLabel('Title weight').press('ArrowRight')
    await button('Dark proof').click()
    await button('Export type').click()
    await button('Share with Codex').click()
    await button('Shared').waitFor()
    const saved = store.summary(id)
    assert.equal(saved.revision, revision)
    assert.equal(saved.comments.length, 1)
    const { ticket, checksum } = JSON.parse(saved.comments[0].body.split('\n')[1])
    const exported = readExport(store, { id, revision, ticket, checksum })
    const tokens = JSON.parse(readFileSync(join(exported.path, 'type', 'tokens.json'), 'utf8'))
    assert.equal(tokens.family, 'مسار')
    assert.equal(tokens.roles.title.weight, 681)
    assert.match(tokens.source, /Kufi/)
    assert.deepEqual(errors, [])
  },
)
