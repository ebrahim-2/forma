import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { PNG } from 'pngjs'
import { Store } from '../src/store.ts'
import { readSource } from '../src/validate.ts'
import { syncOperation } from '../src/sync.ts'
import { scanRepository } from '../src/sync-inventory.ts'
import { launch } from '../src/qa-browser.ts'

const key = 'room-conflict/ready'
const root = resolve(import.meta.dirname, '..')
function files(t: TestContext) {
  const folder = mkdtempSync(join(tmpdir(), 'forma-sync-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const write = (name: string, content: unknown) => {
    const path = join(folder, name)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(
      path,
      typeof content === 'string' || Buffer.isBuffer(content) ? content : JSON.stringify(content),
    )
    return path
  }
  return { folder, write, from: join(folder, 'app') }
}
function fixture(t: TestContext) {
  const { folder, write, from } = files(t)
  const store = new Store(join(folder, 'home'))
  const { id, revision } = store.create(readSource(join(root, 'examples/service')), 'sync-test')
  const platform = 'web',
    build = 'local-1'
  const file = 'Conflict.tsx'
  const code = "import { Button } from './Button'\nexport function ConflictScreen(){return <Button/>}"
  write('app/' + file, code)
  write('app/Button.tsx', 'export const Button=()=> <button>Try again</button>')
  const binding = { key, file, symbol: 'ConflictScreen', tests: ['retry'] }
  const mapping = write('mapping.json', { version: 1, bindings: [binding] })
  const defaults = { id, revision, platform, from, build, mode: 'apply' }
  const input = { version: 1, source: 'app', build, revision, platform, environment: 'Chromium' }
  const run = async (args: object = {}) =>
    (await syncOperation(store, 'sync-app', { ...defaults, ...args }, resolve)) as any
  const status = () => store.summary(id).coverage.find((c) => c.key === key && c.platform === platform)!
  const saved = async (mode = 'baseline', s = store) =>
    (await syncOperation(s, 'app-baseline', { id, platform, mode }, resolve)) as any
  return { folder, from, write, store, id, revision, mapping, run, input, status, saved, binding, code }
}

test('static imports cover Next, SwiftUI, Android, Flutter, routes, shared symbols and tokens', (t) => {
  const { from, write, folder } = files(t)
  write('app/src/app/cart/page.tsx', "export function CartPage(){return <Link href='/pay'>Buy</Link>}")
  write('app/src/pages/pay.tsx', 'export function PayPage(){return <Card/>}')
  write('app/src/Card.tsx', 'export const Card=()=> <button>Card</button>')
  write('app/theme.css', ':root {--brand: #f0a; --secret: url(http://private)}')
  write('app/system.tokens.json', { space: { large: { $type: 'dimension', $value: '16px' } } })
  write(
    'app/preinstall.js',
    "require('node:fs').writeFileSync(" + JSON.stringify(join(folder, 'unsafe')) + ",'should not run')",
  )
  write('app/__tests__/skip.tsx', 'const TestScreen = null')
  write('app/local.secret.js', 'const SecretPage = null')
  write('app/.hidden/index.js', 'const HiddenScreen=null')
  symlinkSync(folder, join(from, 'escape'))
  const scan = scanRepository(from, 'web')
  assert.equal(scan.skippedLinks, 1)
  assert.equal(scan.files.length, 6)
  assert.equal(existsSync(join(folder, 'unsafe')), false)
  assert.deepEqual(
    scan.files.flatMap((f) => f.routes),
    ['/cart', '/pay'],
  )
  assert.deepEqual(
    scan.files.flatMap((f) => f.navigatesTo),
    ['/pay'],
  )
  assert.deepEqual(scan.files.find((f) => f.file.endsWith('pay.tsx'))!.dependencies, ['src/Card.tsx'])
  assert.deepEqual(
    scan.files
      .flatMap((f) => f.tokens)
      .map((t) => t.value)
      .sort(),
    ['#f0a', '16px'],
  )
  write(
    'app/Shop.swift',
    'struct StoreView: View {\nlet primary = Color(hex: "#aabbcc")\nNavigationLink(destination: PayView())\n}',
  )
  write(
    'app/Shop.kt',
    '@Composable fun CartScreen() { composable("pay") { Button() }; nav.navigate("home") }',
  )
  write('app/res/values/colors.xml', '<resources><color name="brand">#123456</color></resources>')
  write(
    'app/app.dart',
    "class PayScreen extends StatelessWidget { final brand=Color(0xFF123456); }\nGoRoute(path: '/cart'); context.go('/pay');",
  )
  const unit = (platform: 'ios' | 'android' | 'flutter', path: string) =>
    scanRepository(from, platform).files.find((f) => f.file === path)!
  assert.deepEqual(unit('ios', 'Shop.swift').screens, ['StoreView'])
  assert.deepEqual(unit('ios', 'Shop.swift').navigatesTo, ['PayView'])
  assert.equal(unit('ios', 'Shop.swift').tokens[0].value, '#aabbcc')
  assert.deepEqual(unit('android', 'Shop.kt').routes, ['pay'])
  assert.deepEqual(unit('android', 'Shop.kt').navigatesTo, ['home'])
  assert.equal(unit('android', 'res/values/colors.xml').tokens[0].value, '#123456')
  assert.deepEqual(unit('flutter', 'app.dart').screens, ['PayScreen'])
  assert.deepEqual(unit('flutter', 'app.dart').routes, ['/cart'])
  assert.deepEqual(unit('flutter', 'app.dart').navigatesTo, ['/pay'])
})

test('suggestions stay tentative, annotations link, explicit bindings override, baseline survives backup', async (t) => {
  const { run, folder, write, saved, status, store, id, mapping, code } = fixture(t)
  const preview = await run({ mode: 'preview' })
  assert.equal(preview.mappings.find((m: any) => m.key === key).confidence, 'likely')
  assert.equal(status().status, 'unknown')
  await assert.rejects(saved(), /No saved/)
  write('app/Conflict.tsx', '// forma: ' + key + '\n' + code)
  const out = join(folder, 'first.json')
  const first = await run({ out })
  assert.equal(status().status, 'linked')
  assert.equal(first.mappings.find((m: any) => m.key === key).confidence, 'annotated')
  assert.equal(JSON.parse(readFileSync(out, 'utf8')).digest, first.digest)
  assert.equal((await run()).actions.length, 0)
  await run({ mapping })
  assert.equal((await saved('latest')).mappings.find((m: any) => m.key === key).confidence, 'explicit')
  const backup = join(folder, 'backup')
  store.backup(id, backup)
  const recovered = new Store(join(folder, 'new'))
  recovered.recover(backup)
  assert.equal((await saved('baseline', recovered)).digest, first.digest)
  assert.equal(
    (await saved('baseline', recovered)).mappings.find((m: any) => m.key === key).confidence,
    'annotated',
  )
})

test('fresh report → changed imported component → stale → missing → restored → failure → verified again', async (t) => {
  const { run, write, input, mapping, store, id, status, folder, saved, code } = fixture(t)
  const report = (result: string, build = input.build) => {
    write('run/report.xml', '<testsuite><testcase name="retry">' + result + '</testcase></testsuite>')
    return write('run/results.json', { ...input, build, report: { format: 'junit', file: 'report.xml' } })
  }
  const results = report('')
  const first = await run({ mapping, results })
  assert.equal(status().status, 'passed')
  const count = store.summary(id).evidence.length
  assert.equal((await run({ results })).actions.length, 0)
  assert.equal(store.summary(id).evidence.length, count)
  write('app/Button.tsx', 'export const Button=()=> <button>Retry</button>')
  const drift = await run()
  assert.deepEqual(drift.sinceLast.changed, ['Button.tsx'])
  assert.deepEqual(drift.sinceBaseline.affected, [key])
  assert.equal(status().status, 'stale')
  await assert.rejects(run({ results }), /Source changed/)
  rmSync(join(folder, 'app/Conflict.tsx'))
  await run()
  assert.equal(status().status, 'missing')
  write('app/Conflict.tsx', code)
  await run()
  assert.equal(status().status, 'stale')
  const build = 'local-2'
  await run({ build, results: report('<failure>Expected a button</failure>', build) })
  assert.equal(status().status, 'failed')
  await run({ build, results: report('', build) })
  assert.equal(status().status, 'passed')
  assert.equal((await saved()).digest, first.digest)
  assert.notEqual((await saved('latest')).digest, first.digest)
  assert.equal(
    store.summary(id).coverage.find((c) => c.platform === 'ios' && c.key === key)!.status,
    'unknown',
  )
  assert.equal(store.summary(id).handoffApproved, false)
})

test('a real Chromium run supplies independent app behavior and pixels, drift never changes behavior', async (t) => {
  const { run, write, input, mapping, store, id, status, revision } = fixture(t)
  const target = { key, width: 390, height: 780, locale: 'en', theme: 'light', fontScale: 1 }
  const browser = await launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ offline: true, viewport: { width: 390, height: 780 } })
  const html = '<button onclick="this.textContent=\'Another table\'">Retry</button>'
  write('app/button.html', html)
  await page.setContent(html)
  await page.getByRole('button', { name: 'Retry' }).click()
  assert.equal(await page.getByRole('button').textContent(), 'Another table')
  const png = await page.screenshot()
  write('run/actual.png', png)
  write('run/playwright.json', {
    suites: [
      {
        specs: [
          {
            title: 'retry',
            ok: true,
            tests: [{ status: 'expected', expectedStatus: 'passed', results: [{ status: 'passed' }] }],
          },
        ],
      },
    ],
  })
  const results = write('run/results.json', {
    ...input,
    report: { format: 'playwright', file: 'playwright.json' },
    screenshots: [{ ...target, file: 'actual.png' }],
  })
  await run({ mapping, results })
  assert.equal(status().status, 'passed')
  assert.equal(status().visual?.status, 'stale')
  const dir = 'home/reports/' + id + '/' + revision + '/'
  write(dir + 'report.json', {
    revision,
    cases: [{ key, target, screenshot: 'preview.png', status: 'passed' }],
  })
  write(dir + 'preview.png', png)
  assert.equal((await run({ results })).visuals[0].pixels, 0)
  assert.equal(status().visual?.status, 'passed')
  assert.deepEqual(store.asset(id, status().visual!.artifact), png)
  const other = PNG.sync.read(png)
  other.data[0] ^= 255
  write('run/actual.png', PNG.sync.write(other))
  assert.equal((await run({ results })).visuals[0].pixels, 1)
  assert.equal(status().visual?.status, 'failed')
  assert.equal(status().behavior?.status, 'passed')
  assert.equal(status().status, 'failed')
})

test('foreign inputs, traversal, linked artifacts, duplicates and invalid reports leave no records', async (t) => {
  const { run, write, input, mapping, status, saved, binding, folder } = fixture(t)
  const check = { name: 'retry', status: 'passed', artifact: 'run/42' }
  const bad = (o: object) =>
    run({ mapping, results: write('results.json', { ...input, tests: [check], ...o }) })
  await assert.rejects(bad({ source: 'preview' }))
  await assert.rejects(bad({ build: 'wrong' }), /mismatch/)
  await assert.rejects(bad({ revision: 'f'.repeat(40) }), /mismatch/)
  await assert.rejects(bad({ sourceDigest: '0'.repeat(64) }), /digest/)
  await assert.rejects(bad({ tests: [check, check] }), /Duplicate/)
  await assert.rejects(bad({ tests: [{ ...check, name: 'wrong' }] }), /No test names/)
  await assert.rejects(
    bad({ tests: [], report: { format: 'junit', file: '../outside.xml' } }),
    /Invalid file/,
  )
  symlinkSync(folder, join(folder, 'linked'))
  await assert.rejects(
    bad({ tests: [], report: { format: 'junit', file: 'linked/anything.xml' } }),
    /regular/,
  )
  write('broken.xml', '<testsuite><testcase name="retry"><failure>')
  await assert.rejects(bad({ tests: [], report: { format: 'junit', file: 'broken.xml' } }), /Invalid/)
  await assert.rejects(
    run({ mapping: write('twice.json', { version: 1, bindings: [binding, binding] }) }),
    /Duplicate/,
  )
  await assert.rejects(run({ mapping, out: join(folder, 'app/report.json') }), /outside/)
  assert.equal(status().status, 'unknown')
  await assert.rejects(saved(), /No saved/)
})

test('portable CLI detects real local app edits and rechecks them in offline Chromium', async (t) => {
  const { run, write, input, store, id, status, from } = fixture(t)
  const file = 'button.html'
  const mapping = write('bindings.json', { version: 1, bindings: [{ key, file, tests: ['retry'] }] })
  const browser = await launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ offline: true })
  const html = (label: string) => '<button onclick="this.textContent=\'' + label + '\'">Retry</button>'
  const path = write('app/' + file, html('Table 7'))
  const job = (mode: string, ...extra: string[]) => {
    const r = spawnSync(
      process.execPath,
      ['evaluation/sync/monitor.mjs', mode, id, 'web', from, mapping, ...extra],
      { cwd: root, encoding: 'utf8', env: { ...process.env, FORMA_HOME: store.root } },
    )
    assert.ok(r.stdout, r.stderr)
    return { status: r.status, report: JSON.parse(r.stdout) }
  }
  const check = async (build: string) => {
    const sourceDigest = (await run({ mode: 'preview', mapping })).digest
    await page.setContent(readFileSync(path, 'utf8'))
    await page.getByRole('button').click()
    const observed = await page.getByRole('button').textContent()
    const status = observed === 'Table 7' ? 'passed' : 'failed'
    write('browser.txt', observed)
    const results = write('evidence.json', {
      ...input,
      sourceDigest,
      build,
      tests: [{ name: 'retry', status, artifact: 'browser.txt' }],
    })
    return job('ci', build, results)
  }
  assert.equal((await check('one')).status, 0)
  assert.equal(status().status, 'passed')
  write('app/' + file, html('Sold out'))
  assert.deepEqual(job('once').report.changes.changed, [file])
  assert.equal(status().status, 'stale')
  assert.equal((await check('two')).status, 1)
  assert.equal(status().status, 'failed')
  write('app/' + file, html('Table 7'))
  assert.equal((await check('three')).status, 0)
  assert.equal(status().status, 'passed')
})

test('standalone HTML checkout exposes its screen, route and controls without execution', () => {
  const scan = scanRepository(join(root, 'evaluation/web-evidence'), 'web')
  const checkout = scan.files.find((f) => f.file === 'stay.html')!
  assert.deepEqual(checkout.routes, ['/stay'])
  assert.ok(checkout.screens.includes('stay'))
  assert.ok(checkout.components.includes('form') && checkout.components.includes('button'))
})
