import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { PNG } from 'pngjs'
import { Store } from '../src/store.ts'
import { base, execute } from '../src/core.ts'
import { readSource, sourceFrom } from '../src/validate.ts'
import { reportDir } from '../src/reports.ts'
import { studioExport, readExport } from '../src/studio-export.ts'
import { productReview } from '../src/product-review.ts'
function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'forma-product-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const store = new Store(root)
  const source = readSource(join(base, 'examples/service'))
  const { id, revision } = store.create(source, 'review')
  const keys = source.project.directions.map((d) => d.start)
  function render(rev: string, light = 200) {
    const dir = reportDir(store, id, rev)
    mkdirSync(dir, { recursive: true })
    const cases = keys.map((key, i) => {
      const image = new PNG({ width: 200, height: 200 })
      image.data.fill(255)
      for (let y = 20; y < 100; y++)
        for (let x = 24; x < 160; x++) {
          const k = (x + y * 200) * 4
          image.data[k] = 20
          image.data[k + 1] = i === 1 ? light : 15
          image.data[k + 2] = rev === revision ? 20 : 50
        }
      const screenshot = i + '.png'
      writeFileSync(join(dir, screenshot), PNG.sync.write(image))
      return {
        key,
        target: { key, width: 200, height: 200, fontScale: 1, locale: i === 2 ? 'ar' : 'en', theme: 'light' },
        status: 'passed',
        screenshot,
      }
    })
    function save(supplemental: unknown[] = [], regressions: unknown[] = []) {
      writeFileSync(
        join(dir, 'report.json'),
        JSON.stringify({
          revision: rev,
          at: new Date().toISOString(),
          scope: 'all',
          ok: !regressions.length,
          cases,
          regressions,
          supplemental,
        }),
      )
    }
    save()
    return { save, cases }
  }
  return { store, id, revision, source, root, keys, render }
}
test('Product review distinguishes recolouring, locale mismatches, and a spot regression followed by a repair', async (t) => {
  const { id, revision, store, keys, source, render } = fixture(t)
  const review = () => productReview(store, id, revision)
  assert.equal(review().status, 'missing')
  assert.equal(review().exploration.approaches.length, 3)
  assert.ok(review().shots.every((s) => !s.hash))
  const { save, cases } = render(revision)
  assert.equal(review().pairs[0].edges, 100)
  assert.equal(review().pairs[0].samePixels, false)
  assert.equal(review().pairs[1].edges, null)
  save([], [{ ...cases[0], status: 'failed', findings: [{ code: 'lost', message: 'Selection lost' }] }])
  assert.equal(review().shots[0].status, 'failed')
  const candidate = sourceFrom({
    ...source.files,
    'project.json': Buffer.from(JSON.stringify({ ...source.project, name: 'New edition' })),
  })
  const next = store.propose(id, revision, candidate, 'Repair', 'repair')
  render(next.revision)
  const result = productReview(store, id, next.revision, { key: keys[0], baseline: revision })
  assert.deepEqual(result.shots[0].delta?.cleared, ['lost · Selection lost'])
  assert.equal(result.shots[0].delta?.changed, 27.2)
  assert.deepEqual(await execute(store, 'product-review', { id, key: keys[0], baseline: revision }), result)
  assert.equal(store.list().length, 1)
  assert.throws(() => productReview(store, id, revision, { key: 'other/missing' }))
})
test('Studio export verifies all files, revision and checksum. Unknown tickets create no new folders.', async (t) => {
  const { id, revision, store, source, root } = fixture(t)
  const direction = source.project.directions[0].id
  const ticket = 'd52fba0a-3d30-4516-9308-6bd3beefbeeb'
  assert.throws(() => readExport(store, { id: 'missing', ticket }))
  assert.equal(existsSync(join(root, 'Studio exports')), false)
  const exported = await studioExport(store, id, revision, {
    direction,
    tool: 'brand',
    spec: { name: 'سما', color: '#313883' },
  })
  const query = { id, revision, ticket: exported.ticket, checksum: exported.checksum }
  const record = readExport(store, query)
  assert.ok(Object.keys(record.files).length >= 50)
  assert.equal(record.tool, 'brand')
  assert.deepEqual(await execute(store, 'studio-asset', query), record)
  assert.throws(() => readExport(store, { ...query, revision: 'a'.repeat(40) }), /revision/)
  assert.throws(() => readExport(store, { ...query, checksum: 'b'.repeat(64) }), /changed/)
  writeFileSync(join(exported.path, 'untested.txt'), 'new')
  assert.throws(() => readExport(store, query), /changed/)
  assert.equal(store.summary(id).revision, revision)
})
