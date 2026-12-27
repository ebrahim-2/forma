import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execute } from '../src/core.ts'
import { chromium } from 'playwright'
import { Store } from '../src/store.ts'

// The test build has no dependency on the design preview or its React code.
const root = join(import.meta.dirname, '..')
const artifact = 'evaluation/web-evidence/stay.html'
const html = readFileSync(join(root, artifact))
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
const key = 'map-checkout/sold-out'
const build = 'web-test-' + sha(html)
const viewport = { width: 390, height: 780 }

async function observe(image: string) {
  const server = createServer((req, res) => {
    if (req.url !== '/stay') return res.writeHead(404).end()
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(html)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const address = server.address()
    assert(address && typeof address === 'object')
    const executablePath = process.env.FORMA_CHROMIUM
    const browser = await chromium.launch({
      ...(executablePath
        ? { executablePath }
        : existsSync(chromium.executablePath())
          ? {}
          : { channel: 'chrome' }),
      chromiumSandbox: true,
      args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
    })
    try {
      const page = await browser.newPage({ viewport, locale: 'en-US', timezoneId: 'UTC' })
      page.setDefaultTimeout(5000)
      const response = await page.goto('http://127.0.0.1:' + address.port + '/stay')
      assert.equal(response?.status(), 200)
      assert.deepEqual(await response!.body(), html)
      await page.getByLabel('Check-in').fill('2027-06-20')
      await page.getByLabel('Check-out').fill('2027-06-23')
      await page.getByLabel('Request late arrival').check()
      await page.getByRole('button', { name: 'Check availability' }).click()
      const checkTrip = async (heading: string) => {
        await page.getByRole('heading', { name: heading, exact: true }).waitFor()
        await page.getByText('2027-06-20 to 2027-06-23', { exact: true }).waitFor()
        await page.getByText('Late arrival requested', { exact: true }).waitFor()
      }
      await checkTrip('Thalassa House just sold out')
      const png = await page.screenshot({ path: image })
      await page.getByRole('button', { name: 'Choose Kastro Suites' }).click()
      await checkTrip('Review Kastro Suites')
      return { png, environment: 'Chromium ' + browser.version() + ' · 390×780 · en-US · UTC' }
    } finally {
      await browser.close()
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

const tmp = mkdtempSync(join(tmpdir(), 'forma-web-evidence-'))
try {
  const store = new Store(join(tmp, 'records'))
  await execute(store, 'create', { from: join(root, 'examples/wayfare') })
  const id = 'wayfare'
  const { revision, project } = store.summary(id)
  const target = { key, platform: 'web', build, artifact }
  const coverage = (rev?: string) =>
    Object.fromEntries(
      store
        .summary(id, rev)
        .coverage.filter((c) => c.key === key)
        .map((c) => [c.platform, c]),
    )
  await execute(store, 'record', { id, revision, rows: [{ ...target, kind: 'link', status: 'linked' }] })
  assert.equal(coverage().web.status, 'linked')

  const image = join(tmp, 'sold-out.png')
  const { png, environment } = await observe(image)
  await execute(store, 'record', {
    id,
    revision,
    rows: [
      {
        ...target,
        kind: 'behavior',
        status: 'passed',
        image,
        environment,
        note: 'Test build only. New dates and late arrival survived the sellout and the switch to Kastro Suites.',
      },
    ],
  })
  const current = coverage()
  assert.equal(current.web.status, 'passed')
  assert.equal(current.web.visual, undefined)
  assert.equal(current.web.release, undefined)
  assert.equal(current.ios.status, 'unknown')
  assert.equal(current.android.status, 'unknown')
  const screenshot = 'sha256:' + sha(png)
  assert.equal(current.web.behavior?.artifact, screenshot)
  assert.deepEqual(store.asset(id, screenshot), png)

  // Change one design requirement. The app has not been retested against it.
  const state = project.screens.find((s) => s.id === 'map-checkout')!.states.find((s) => s.id === 'sold-out')!
  state.goal += ' Show the price difference for the full stay.'
  await execute(store, 'propose', {
    id,
    revision,
    files: { 'project.json': JSON.stringify(project, null, 2) },
    message: 'Require a total price comparison in sold-out recovery',
  })
  const changed = coverage()
  assert.equal(changed.web.status, 'stale')
  assert.equal(changed.web.behavior?.stale, true)
  assert.equal(changed.ios.status, 'unknown')
  assert.equal(changed.android.status, 'unknown')
  assert.equal(coverage(revision).web.status, 'passed')
  assert.deepEqual(store.asset(id, screenshot), png)
  console.log(
    JSON.stringify(
      {
        key,
        build,
        environment,
        screenshot,
        bytes: png.length,
        web: ['linked', current.web.status, changed.web.status],
        ios: changed.ios.status,
        android: changed.android.status,
        visual: 'untested',
        release: 'untested',
        disposable: true,
      },
      null,
      2,
    ),
  )
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
