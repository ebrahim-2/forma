import { chromium, webkit } from 'playwright'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { extname, join } from 'node:path'
import { createServer } from 'node:http'
import assert from 'node:assert/strict'
const base = join(import.meta.dirname, '..')
const site = join(base, 'site')
const { version } = JSON.parse(readFileSync(join(base, 'package.json'), 'utf8'))
const types = {
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
}
const host = createServer((req, res) => {
  const name = req.url.replace(/^\/forma\//, '') || 'index.html'
  if (!readdirSync(site).includes(name)) {
    res.writeHead(404)
    res.end()
    return
  }
  res.writeHead(200, { 'content-type': types[extname(name)] || 'text/plain' })
  res.end(readFileSync(join(site, name)))
})
await new Promise((r) => host.listen(0, '127.0.0.1', r))
const url = 'http://127.0.0.1:' + host.address().port + '/forma/'
try {
  for (const colorScheme of ['light', 'dark'])
    for (const engine of [chromium, webkit]) {
      const opts =
        engine === chromium
          ? {
              chromiumSandbox: true,
              ...(process.env.FORMA_CHROMIUM
                ? { executablePath: process.env.FORMA_CHROMIUM }
                : existsSync(chromium.executablePath())
                  ? {}
                  : { channel: 'chrome' }),
            }
          : {}
      const browser = await engine.launch(opts)
      try {
        const pg = await browser.newPage({
          colorScheme,
          viewport: { width: 1440, height: 900 },
          reducedMotion: 'reduce',
        })
        pg.setDefaultTimeout(10000)
        const errors = []
        pg.on('request', (req) => {
          if (!req.url().startsWith(url)) errors.push('external ' + req.url())
        })
        pg.on('pageerror', (e) => errors.push(e.message))
        pg.on('response', (res) => {
          if (res.status() >= 400) errors.push(res.status() + ' ' + res.url())
        })
        await pg.addInitScript(() => {
          Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: {
              writeText: async (t) => {
                window.__copied = t
              },
            },
          })
        })
        const check = async (name) => {
          const result = await pg.evaluate(async () => {
            const run = await axe.run()
            return run.violations.map((v) => [
              v.id,
              v.nodes.map((n) => ({ target: n.target, issue: n.failureSummary })),
            ])
          })
          console.log(engine.name(), colorScheme, name, 'axe', JSON.stringify(result))
          if (result.length) errors.push('axe failures')
        }
        await pg.goto(url)
        await pg.evaluate(() => document.fonts.ready)
        await pg.addScriptTag({ path: join(base, 'node_modules/axe-core/axe.min.js') })
        await check('baseline')
        for (const width of [1440, 1200, 1000, 901, 768, 561, 560, 430, 390, 375, 320]) {
          await pg.setViewportSize({ width, height: 900 })
          const { overflow, boxes } = await pg.evaluate(() => ({
            overflow: document.documentElement.scrollWidth - innerWidth,
            boxes: Array.from(document.querySelectorAll('.screen,.plan,.terminal,.review,.brand,.hero'))
              .filter((e) => e.offsetWidth + 2 < e.scrollWidth)
              .map((e) => e.className),
          }))
          if (overflow > 0 || boxes.length) errors.push({ width, overflow, boxes })
        }
        await pg.setViewportSize({ width: 375, height: 820 })
        const valley = pg.locator('fieldset').first()
        await valley.locator('input[value="17"]').check()
        assert.equal(await valley.locator('output').innerText(), 'Full')
        assert.equal(await pg.locator('output').last().innerText(), 'Open')
        await pg.getByRole('button', { name: 'Preview change' }).click()
        assert.deepEqual(await pg.locator('.duration').allInnerTexts(), ['2 hours', '90 min'])
        await check('mobile revised')
        await pg.getByRole('button', { name: 'Show original' }).click()
        assert(await pg.locator('.duration').first().isHidden())
        assert.equal(await valley.locator('output').innerText(), 'Full')
        await pg.setViewportSize({ width: 1280, height: 800 })
        await valley.locator('input:checked').focus()
        await pg.keyboard.press('ArrowRight')
        assert.equal(await valley.locator('output').innerText(), 'Open')
        await pg.getByRole('link', { name: 'Explore the app' }).click()
        assert(pg.url().endsWith('#tour'))
        for (const name of ['compare', 'system', 'relay', 'canvas']) {
          await pg.locator('.views a[href="' + name + '.png"]').focus()
          await pg.keyboard.press('Enter')
          await pg.waitForFunction(
            (name) =>
              document.querySelector('.screenshot img').src.endsWith(name + '.png') &&
              document.querySelector('.screenshot img').naturalWidth === 1440,
            name,
          )
          assert.equal(await pg.locator('.screenshot').getAttribute('href'), url + name + '.png')
          assert.equal(await pg.locator('[aria-current]').count(), 1)
        }
        await pg.getByRole('link', { name: 'Get Forma for Mac' }).click()
        assert(pg.url().endsWith('#install'))
        assert.equal(
          await pg.getByRole('link', { name: 'Download Mac preview' }).getAttribute('href'),
          'https://github.com/ebrahim-2/forma/releases/download/v' +
            version +
            '/Forma-' +
            version +
            '-macOS-arm64-local-adhoc.zip',
        )
        await pg.getByRole('button', { name: 'Copy setup commands' }).click()
        assert.equal(await pg.evaluate(() => window.__copied), await pg.locator('pre code').textContent())
        await pg.evaluate(() => {
          navigator.clipboard.writeText = () => Promise.reject(new Error('not allowed'))
        })
        await pg.getByRole('button', { name: 'Copy setup commands' }).click()
        assert.match(await pg.locator('.clipboard').innerText(), /Copy the selected/)
        assert.equal(
          await pg.evaluate(() => window.getSelection().toString()),
          await pg.locator('pre code').textContent(),
        )
        for (const summary of (await pg.locator('details summary').all()).slice(1)) await summary.click()
        await check('all requirements')
        const disabled = await browser.newPage({ javaScriptEnabled: false, colorScheme })
        await disabled.goto(url)
        assert(await disabled.locator('#revision').isHidden())
        assert(await disabled.locator('input').first().isDisabled())
        assert(await disabled.locator('.views a').first().isVisible())
        assert(await disabled.locator('pre').isVisible())
        await disabled.close()
        assert.deepEqual(errors, [])
        console.log(engine.name(), colorScheme, 'passed')
      } finally {
        await browser.close()
      }
    }
} finally {
  host.close()
}
