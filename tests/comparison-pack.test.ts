import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import { crc32 } from 'node:zlib'
import { PNG } from 'pngjs'
import { Store } from '../src/store.ts'
import { readSource } from '../src/validate.ts'
import { reportDir } from '../src/reports.ts'
import { projectPack, comparisonOperation } from '../src/comparison-pack.ts'
import { launch } from '../src/qa-browser.ts'

const task = 'احجز طاولة <script>spoiler()</script>'
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'))
function png(fill: number) {
  const image = new PNG({ width: 250, height: 200 })
  image.data.fill(fill)
  return PNG.sync.write(image)
}
function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'forma-comparison-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const store = new Store(root)
  const source = readSource(join(import.meta.dirname, '../examples/service'))
  const { id, revision } = store.create(source, 'create')
  const out = join(root, 'pack')
  const dir = reportDir(store, id, revision)
  mkdirSync(dir, { recursive: true })
  const keys = source.project.directions.map((d) => d.start)
  const cases = keys.map((key, i) => {
    const screenshot = 'capture-' + i + '.png'
    writeFileSync(join(dir, screenshot), png(80 + i))
    return {
      key,
      target: { key, width: 250, height: 200, locale: 'en', fontScale: 1, theme: 'light' as const },
      screenshot,
      findings: [],
      cached: false,
      status: 'passed' as const,
    }
  })
  const check = () =>
    store.publishCheck(id, {
      revision,
      cases,
      scope: 'all',
      renderer: 'fixture',
      findings: [],
      groups: [],
      ok: true,
      rendered: cases.length,
      cached: 0,
      affected: [],
      removed: [],
    })
  const results = (responses: string[], pack = join(out, 'private.json')) =>
    comparisonOperation(store, 'blind-results', { pack, responses }, (p) => p) as {
      received: number
      ties: number
      candidates: {
        preferences: number
        firstPosition: number
        meanClarity: number
        firstActions: string[]
      }[]
    }
  return { id, revision, store, dir, root, out, cases, keys, check, results }
}

test('balanced randomized order, private mapping and exact response validation', (t) => {
  const { id, revision, store, root, out, keys, check, results } = fixture(t)
  check()
  const before = store.summary(id)
  const pack = projectPack(store, id, revision, { task, participants: 6 }, out)
  assert.equal(pack.participants.length, 6)
  const { study, fingerprint } = read(pack.pack)
  const options = ['A', 'B', 'C']
  const files = pack.participants.map((file, i) => {
    const html = readFileSync(file, 'utf8')
    const { ticket, order } = study.pages[i]
    assert(html.includes(ticket) && html.includes(fingerprint))
    assert(!keys.some((k) => html.includes(k)))
    assert(!html.includes('capture-') && !html.includes(revision))
    assert(!html.includes('<script>spoiler()'))
    assert.equal(html.match(/data:image\/png;base64,/g)?.length, 3)
    const path = join(root, 'answer-' + i + '.json')
    writeFileSync(
      path,
      JSON.stringify({
        version: 1,
        ticket,
        fingerprint,
        preference: i === 0 ? 'tie' : options[order.indexOf(1)],
        reason: 'I found the price',
        answers: options.map((label, index) => ({
          label,
          firstAction: 'View menu',
          clarity: order[index] + 1,
        })),
      }),
    )
    return path
  })
  const report = results(files)
  assert.equal(report.ties, 1)
  assert.equal(report.received, 6)
  assert.deepEqual(
    report.candidates.map((c) => c.firstPosition),
    [2, 2, 2],
  )
  assert.deepEqual(
    report.candidates.map((c) => c.preferences),
    [0, 5, 0],
  )
  assert.deepEqual(
    report.candidates.map((c) => c.meanClarity),
    [1, 2, 3],
  )
  for (let position = 0; position < 3; position++)
    assert.equal(new Set(study.pages.slice(0, 3).map((p: any) => p.order[position])).size, 3)
  assert.throws(() => results([files[0], files[0]]), /Duplicate/)
  const response = read(files[0])
  for (const patch of [
    { ticket: study.pages[2].ticket, fingerprint: '0'.repeat(64) },
    { answers: response.answers.slice(0, 1) },
    { answers: response.answers.slice().reverse() },
    { preference: 'F' },
    { reason: '   ' },
    { unknown: 'payload' },
  ]) {
    writeFileSync(files[0], JSON.stringify({ ...response, ...patch }))
    assert.throws(() => results([files[0]]))
  }
  study.pages[0].order.reverse()
  writeFileSync(pack.pack, JSON.stringify({ study, fingerprint }))
  assert.throws(() => results([files[1]]), /mapping changed/)
  assert.deepEqual(store.summary(id), before)
})

test('desktop takes only checked same-view captures and rejects external file access', (t) => {
  const { store, id, revision, keys, cases, check, dir, out } = fixture(t)
  const run = (extra = {}) => projectPack(store, id, revision, { task, ...extra }, out)
  assert.throws(() => run(), /full check/)
  check()
  assert.throws(() => run({ external: [{ name: 'x', path: 'untrusted.png' }] }))
  assert.throws(() => run({ keys: [keys[0], keys[0]] }), /one state per direction/)
  assert.throws(() => run({ participants: 37 }))
  store.publishCheck(id, {
    revision,
    cases: [{ ...cases[0], status: 'failed' }],
    scope: 'subset',
    renderer: 'fixture',
    findings: [],
    groups: [],
    ok: false,
    rendered: 1,
    cached: 0,
    affected: [],
    removed: [],
  })
  assert.throws(() => run(), /spot check/)
  check()
  cases[0].target.locale = 'ar'
  check()
  assert.throws(() => run(), /same viewport/)
  cases[0].target.locale = 'en'
  check()
  writeFileSync(join(dir, cases[1].screenshot), png(80))
  assert.throws(() => run(), /identical pixels/)
  writeFileSync(join(dir, cases[1].screenshot), Buffer.from('broken'))
  assert.throws(() => run(), /damaged/)
})

test('external candidate goes through path checks, matches dimensions and strips PNG metadata', (t) => {
  const { store, id, revision, keys, check, root, out } = fixture(t)
  check()
  const access: string[] = []
  const run = (file: string) =>
    comparisonOperation(
      store,
      'blind-pack',
      {
        id,
        revision,
        spec: { task, keys: keys.slice(0, 1), external: [{ name: 'Other', path: file }] },
        out: 'pack',
      },
      (p) => {
        access.push(p)
        return join(root, p)
      },
    )
  const path = join(root, 'other.png')
  const invalid = png(90)
  invalid.writeUInt32BE(50000, 16)
  writeFileSync(path, invalid)
  assert.throws(() => run('other.png'), /External PNG/)
  const original = png(90)
  const metadata = Buffer.from('tEXtComment\0hidden-marker')
  const header = Buffer.alloc(4),
    crc = Buffer.alloc(4)
  header.writeUInt32BE(metadata.length - 4)
  crc.writeUInt32BE(crc32(metadata))
  writeFileSync(path, Buffer.concat([original.subarray(0, 33), header, metadata, crc, original.subarray(33)]))
  symlinkSync(path, join(root, 'link.png'))
  assert.throws(() => run('link.png'), /External PNG/)
  run('other.png')
  assert.deepEqual(access, ['pack', 'other.png', 'pack', 'link.png', 'pack', 'other.png'])
  const html = readFileSync(join(out, 'review-01/participant.html'), 'utf8')
  assert.doesNotMatch(html, /other\.png|Other/)
  const images = Array.from(html.matchAll(/data:image\/png;base64,([^"]+)/g), (m) =>
    Buffer.from(m[1], 'base64'),
  )
  assert.equal(images.length, 2)
  assert(images.some((image) => PNG.sync.read(image).data[0] === 90))
  assert(images.every((image) => !image.includes('hidden-marker')))
})

test(
  'offline participant page loads without network, requires feedback and exports a usable response',
  { timeout: 30000 },
  async (t) => {
    const { store, id, revision, keys, check, out, root, results } = fixture(t)
    check()
    const exported = projectPack(store, id, revision, { task, keys: keys.slice(0, 2), participants: 1 }, out)
    const browser = await launch()
    try {
      const page = await browser.newPage({
        offline: true,
        acceptDownloads: true,
        viewport: { width: 1280, height: 860 },
      })
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('request', (req) => {
        if (req.url().startsWith('http')) errors.push(req.url())
      })
      page.setDefaultTimeout(4000)
      await page.goto(pathToFileURL(exported.participants[0]).href)
      assert.equal(await page.locator('h1').innerText(), task)
      assert.equal(await page.locator('img:visible').count(), 1)
      await page.locator('#next').click()
      assert.match(await page.locator('#progress').innerText(), /Option A/)
      for (const label of ['A', 'B']) {
        await page.locator('textarea:visible').fill('Check the available times')
        await page.locator('input[name=rating' + label + '][value="5"]').check()
        await page.locator('#next').click()
      }
      assert.equal(await page.locator('img:visible').count(), 2)
      await page.locator('input[value=tie]').check()
      await page.locator('#why').fill('Both lists are readable')
      const downloaded = page.waitForEvent('download')
      await page.locator('#next').click()
      const file = join(root, 'response.json')
      await (await downloaded).saveAs(file)
      const report = results([file])
      assert.equal(report.ties, 1)
      assert.equal(report.candidates[0].meanClarity, 5)
      assert.deepEqual(report.candidates[1].firstActions, ['Check the available times'])
      assert.deepEqual(errors, [])
    } finally {
      await browser.close()
    }
  },
)
