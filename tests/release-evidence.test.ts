import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { PNG } from 'pngjs'
import { base, execute } from '../src/core.ts'
import { queueBrief } from '../src/desktop.ts'
import { chromium } from 'playwright'
import { reportFor, type CheckReport } from '../src/reports.ts'
import { serve } from '../src/server.ts'
import { Store } from '../src/store.ts'
import { readSource } from '../src/validate.ts'

const key = 'room-find/ready'
function isolated(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'forma-regressions-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const store = new Store(join(root, 'library'))
  return { store, root }
}
function fixture(t: TestContext) {
  const { store, root } = isolated(t)
  const source = readSource(join(base, 'examples/service'))
  source.project.verification = { web: ['behavior', 'visual'] }
  source.files['project.json'] = Buffer.from(JSON.stringify(source.project))
  const { id, revision } = store.create(source, 'test')
  const check = (scope: 'all' | 'subset', locale = 'en', ok = true): CheckReport => {
    const findings = ok ? [] : [{ key, code: 'synthetic', message: 'Synthetic failure' }]
    return {
      revision,
      ok,
      scope,
      renderer: 'fixture',
      groups: [],
      findings,
      affected: [],
      removed: [],
      cached: 0,
      rendered: 1,
      cases: [
        {
          key,
          target: { key, theme: 'light', width: 390, height: 780, locale, fontScale: 1 },
          screenshot: locale + '.png',
          status: ok ? 'passed' : 'failed',
          cached: false,
          findings,
        },
      ],
    }
  }
  return { store, root, id, revision, check }
}

test('concurrent processes cannot begin separate projects for one inbox ticket', async (t) => {
  const { store } = isolated(t)
  const ticket = queueBrief(store, {
    role: 'Hosts',
    mode: 'redesign',
    name: 'Bookings',
    task: 'Rebook a table',
    platforms: ['web'],
  })
  const begin = async (id: string) => {
    const { stdout } = await promisify(execFile)(
      process.execPath,
      ['--import', 'tsx', 'src/cli.ts', 'begin', id, '--ticket', ticket.id],
      { cwd: base, env: { ...process.env, FORMA_HOME: store.root } }
    )
    return JSON.parse(stdout)
  }
  const [a, b] = await Promise.all([begin('room-a'), begin('room-b')])
  assert.equal(a.revision, b.revision)
  assert.equal(a.id, b.id)
  assert.deepEqual(await begin('room-c'), a)
  assert.equal(store.list().length, 1)
})

test('required visual evidence must be current and agree with behavior on the same build', async (t) => {
  const { id, store, revision } = fixture(t)
  const cell = () => store.summary(id).coverage.find((item) => item.key === key && item.platform === 'web')!
  const evidence = {
    key,
    platform: 'web',
    build: 'a',
    environment: 'synthetic',
    artifact: 'test',
    status: 'passed',
  } as const
  store.record(id, revision, { ...evidence, kind: 'behavior' })
  assert.equal(cell().status, 'missing')
  store.record(id, revision, { ...evidence, kind: 'visual' })
  assert.equal(cell().status, 'passed')
  store.record(id, revision, { ...evidence, kind: 'visual', status: 'failed' })
  assert.equal(cell().status, 'failed')
  const failed: any = await execute(store, 'coverage', { id, status: 'failed' })
  assert.equal(failed.total, 1)
  assert.equal(failed.items[0].behavior.status, 'passed')
  assert.equal(failed.items[0].visual.status, 'failed')
  store.record(id, revision, { ...evidence, kind: 'behavior', build: 'b' })
  assert.equal(cell().status, 'stale')
  store.record(id, revision, { ...evidence, kind: 'visual', build: 'b' })
  assert.equal(cell().status, 'passed')
  store.record(id, revision, { ...evidence, kind: 'release', build: 'b', status: 'failed' })
  assert.equal(cell().status, 'failed')
})

test('a targeted regression blocks decisions until the exact view passes, preserving every run across backup', async (t) => {
  const { id, store, revision, root, check } = fixture(t)
  const first = store.publishCheck(id, check('all'))
  const failed = store.publishCheck(id, check('subset', 'ar', false))
  assert.equal(failed.reviewBlocked, true)
  assert.equal(reportFor(store, id, revision).ok, false)
  assert.equal(reportFor(store, id, revision).at, first.at)
  assert.equal(reportFor(store, id, revision, first.run).ok, true)
  assert.equal(reportFor(store, id, revision).regressions[0].target.locale, 'ar')
  assert.throws(() => store.approve(id, revision, 'direction:room', 'Fixture'), /failed/)
  assert.equal(store.publishCheck(id, check('subset', 'fr')).reviewBlocked, true)
  assert.equal(store.publishCheck(id, check('all')).reviewBlocked, true)
  assert.equal(store.publishCheck(id, check('subset', 'ar')).reviewBlocked, false)
  assert.equal(reportFor(store, id, revision).runs.length, 5)
  assert.equal(reportFor(store, id, revision).ok, true)
  const copy = new Store(join(root, 'copy'))
  copy.recover(store.backup(id, join(root, 'backup')).path)
  const archived: any = await execute(copy, 'report', { id, revision, run: failed.run })
  assert.equal(archived.ok, false)
  assert.equal(archived.cases.items[0].target.locale, 'ar')
  assert.equal(reportFor(copy, id, revision).runs.length, 5)
  assert.throws(() => reportFor(copy, id, revision, '../../../../hidden'))
})

test('client review previews only chosen pixels and downloads a script-free standalone file', async (t) => {
  const { id, store, revision, root, check } = fixture(t)
  const full = check('all')
  full.cases.push(...check('subset', 'ar').cases)
  const { directory } = store.publishCheck(id, full)
  const pixels = new PNG({ width: 4, height: 2 })
  for (const locale of ['ar', 'en']) {
    pixels.data.fill(locale === 'ar' ? 255 : 130)
    writeFileSync(join(directory, locale + '.png'), PNG.sync.write(pixels))
  }
  store.comment(id, revision, { key }, 'Internal fixture note')
  const evidence = { key, platform: 'web', build: 'fixture', environment: 'synthetic', artifact: 'test' }
  store.record(id, revision, [
    { ...evidence, kind: 'behavior', status: 'passed' },
    { ...evidence, kind: 'visual', status: 'failed' },
  ])
  const studio = await serve(store, 0)
  t.after(() => studio.close())
  const browser = await chromium.launch({
    chromiumSandbox: true,
    ...(process.env.FORMA_CHROMIUM
      ? { executablePath: process.env.FORMA_CHROMIUM }
      : existsSync(chromium.executablePath())
      ? {}
      : { channel: 'chrome' }),
  })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1200, height: 680 }, acceptDownloads: true })
  page.setDefaultTimeout(5000)
  const button = (name: string | RegExp) => page.getByRole('button', { name })
  await page.goto(studio.origin)
  await page.getByRole('button', { name: 'Review', exact: true }).click()
  await page.getByRole('button', { name: 'Coverage', exact: true }).click()
  await page.getByLabel('All results').selectOption('failed')
  const failed = page.locator('button.appEvidence')
  assert.equal(await failed.count(), 1)
  assert.equal(await failed.locator('span').nth(2).innerText(), 'Failed')
  assert.equal(await failed.locator('span').nth(3).innerText(), 'Verified')
  assert.equal(await failed.locator('span').nth(4).innerText(), 'Failed')
  await page.getByRole('button', { name: 'Checks', exact: true }).click()
  await button('Client review').click()
  await page.getByRole('dialog').getByRole('checkbox').nth(1).check()
  await button('Preview selection (1)').click()
  const image = page.getByRole('dialog').getByRole('img')
  await image.waitFor()
  assert.equal(await image.count(), 1)
  const url = await image.getAttribute('src')
  const waiting = page.waitForEvent('download')
  await button('Save HTML').click()
  const out = join(root, 'review.html')
  await (await waiting).saveAs(out)
  const html = readFileSync(out, 'utf8')
  assert.ok(url && html.includes(url))
  assert.doesNotMatch(html, /Internal fixture note|service|\.png|room-find|<script|https?:|<iframe/i)
  assert.ok(!html.includes(revision))
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(out).href)
  assert.equal(await page.getByRole('img').count(), 1)
  assert.equal(await page.locator('img').evaluate((img) => (img as HTMLImageElement).naturalWidth), 4)
})

test('a packaged 2.1 report is archived without breaking the original invitation timestamp', (t) => {
  const { id, store, revision, check } = fixture(t)
  const path = join(store.root, 'reports', id, revision)
  mkdirSync(path, { recursive: true })
  const at = '2026-01-01T00:00:00.000Z'
  writeFileSync(join(path, 'report.json'), JSON.stringify({ ...check('all'), at }))
  const supplemental = store.publishCheck(id, check('subset', 'ar'))
  const review = reportFor(store, id, revision)
  assert.equal(review.at, at)
  assert.equal(review.runs.length, 2)
  assert.equal(review.runs[0].run, supplemental.run)
  assert.equal(reportFor(store, id, revision, review.run).at, at)
  assert.equal(review.supplemental[0].target.locale, 'ar')
})

test('developer handoff includes guides and examples scoped to the approved direction', (t) => {
  const { id, store, revision, root } = fixture(t)
  store.approve(id, revision, 'direction:room', 'Synthetic fixture')
  store.approve(id, revision, 'handoff', 'Synthetic fixture')
  const output = join(root, 'developer')
  store.handoff(id, revision, output)
  const { library } = JSON.parse(readFileSync(join(output, 'handoff.json'), 'utf8'))
  assert.ok(Object.keys(library.components).length)
  assert.ok(Object.keys(library.bindings).length)
  for (const guide of Object.values<any>(library.components)) {
    for (const variant of guide.variants ?? []) assert.match(variant.key, /^room-/)
  }
  for (const pattern of library.patterns ?? []) {
    for (const key of pattern.keys) assert.match(key, /^room-/)
  }
})
