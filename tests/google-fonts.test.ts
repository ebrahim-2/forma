import { test, type TestContext } from 'node:test'
import { mkdtempSync, rmSync, readFileSync, existsSync, readdirSync, symlinkSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { googleFonts } from '../src/google-font-catalog.ts'
import { exportGoogleFont, googleFont } from '../src/google-fonts.ts'
import { missingGlyphs } from '../src/font-samples.ts'
import { Store } from '../src/store.ts'
import { digest } from '../src/store-history.ts'
import { catalog } from '../src/assets-library.ts'
import { searchFonts } from '../src/font-search.ts'

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'forma-google-fonts-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return { root, store: new Store(root), cache: join(root, 'Google Fonts') }
}

test('Google Fonts search is offline and every family has a licensed, pinned file set', () => {
  const { revision, families } = JSON.parse(
    readFileSync(new URL('../fonts/google-index.json', import.meta.url), 'utf8'),
  )
  assert.match(revision, /^[a-f0-9]{40}$/)
  assert.ok(googleFonts.length > 1800)
  assert.equal(Object.keys(families).length, googleFonts.length)
  assert.deepEqual(
    googleFonts
      .filter((f) => f.bundled)
      .map((f) => f.family)
      .sort(),
    ['Noto Kufi Arabic', 'Noto Sans Arabic'],
  )
  for (const row of googleFonts) {
    const [directory, docs, faces] = families[row.family]
    assert.match(directory, /^(ofl|ufl|apache)\/[a-z0-9]+$/)
    assert.ok(docs.some(([file]: string[]) => /^(OFL|LICEN[CS]E|UFL)\.txt$/.test(file)))
    assert.ok(faces.length && row.weights.length)
    for (const [style, weight, file, blob, length] of faces) {
      assert.match(style, /^(normal|italic)$/)
      assert.match(weight, /^\d{1,4}( \d{1,4})?$/)
      assert.match(file, /^[\w.,[\]-]+\.ttf$/)
      assert.match(blob, /^[a-f0-9]{40}$/)
      assert.ok(length > 0 && length <= 24 * 1024 * 1024)
    }
  }
  const arabic = searchFonts({ script: 'arabic', limit: 100 })
  assert.ok(arabic.items.some((f) => f.family === 'Tajawal'))
  assert.ok(arabic.items.some((f) => f.family === 'Cairo'))
  assert.equal(
    searchFonts({ script: 'arabic', query: 'Inter' }).items.some((f) => f.family === 'Inter'),
    false,
  )
  assert.equal(searchFonts({ query: 'inter' }).items[0].family, 'Inter')
})

test('Bundled Google font previews and licensed exports work offline and preserve the real Arabic glyphs', async (t) => {
  const { root, store, cache } = fixture(t)
  t.mock.method(globalThis, 'fetch', () => {
    throw Error('No network')
  })
  for (const [id, family] of [
    ['sans', 'Noto Sans Arabic'],
    ['kufi', 'Noto Kufi Arabic'],
  ]) {
    const spec = { family, weights: [400, 600], italic: true }
    const font = await googleFont(store, spec)
    assert.equal(font.family, family)
    assert.equal(font.license, 'OFL-1.1')
    assert.equal(font.faces.length, 1)
    assert.equal(font.faces[0].weight, '100 900')
    assert.deepEqual(missingGlyphs('مَرْحَباً أهلاً Aa 123 ١٢٣', font.faces[0].ranges), [])
    assert.deepEqual(missingGlyphs('中', font.faces[0].ranges), ['中'])
    const original = readFileSync(new URL('../fonts/' + id + '.ttf', import.meta.url))
    assert.deepEqual(Buffer.from(font.faces[0].bytes, 'base64'), original)
    const out = join(root, id)
    const kit = await exportGoogleFont(store, spec, out)
    assert.equal(kit.faces[0].sha256, digest(original))
    assert.match(readFileSync(kit.css, 'utf8'), /font-weight: 100 900/)
    assert.match(readFileSync(join(kit.directory, 'OFL.txt'), 'utf8'), /SIL OPEN FONT LICENSE/)
    const files = Object.fromEntries(
      readdirSync(kit.directory).map((file) => [
        'google-font/' + file,
        readFileSync(join(kit.directory, file)),
      ]),
    )
    const report = catalog(files, { id: 'example', revision: 'a'.repeat(40) })
    assert.deepEqual(report.issues, [])
    assert.equal(report.items.find((i) => i.kind === 'font')?.status, 'matched')
    assert.equal(report.items.find((i) => i.kind === 'font')?.license, font.license)
    await assert.rejects(exportGoogleFont(store, spec, out), /already exists/)
  }
  assert.equal(existsSync(cache), false)
})

test('Only named families can be loaded. Invalid files and untrusted cache paths are rejected.', async (t) => {
  const { root, store, cache } = fixture(t)
  const requests: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    requests.push(url)
    assert.equal(options.redirect, 'error')
    return new Response(new Uint8Array(4))
  })
  for (const spec of [
    { family: '../Inter' },
    { family: 'Roboto', url: 'https://example.net/' },
    { family: 'Cairo', weights: [0] },
    { family: 'Tajawal', weights: [...Array(13)].fill(400) },
  ])
    await assert.rejects(googleFont(store, spec))
  assert.equal(requests.length, 0)
  const out = join(root, 'invalid')
  await assert.rejects(
    exportGoogleFont(store, { family: 'Tajawal', weights: [400, 600] }, out),
    /did not match/,
  )
  assert.ok(requests.some((url) => url.endsWith('/Tajawal-Regular.ttf')))
  assert.ok(requests.some((url) => url.endsWith('/Tajawal-Bold.ttf')))
  assert.ok(
    requests.every((url) =>
      /^https:\/\/raw\.githubusercontent\.com\/google\/fonts\/[0-9a-f]{40}\/ofl\/tajawal\//.test(url),
    ),
  )
  assert.equal(existsSync(out), false)
  assert.deepEqual(readdirSync(cache), [])
  const isolated = join(root, 'cache-target')
  mkdirSync(isolated)
  rmSync(cache, { recursive: true })
  symlinkSync(isolated, cache, 'dir')
  await assert.rejects(googleFont(store, { family: 'Inter' }), /regular local/)
  assert.deepEqual(readdirSync(isolated), [])
})
