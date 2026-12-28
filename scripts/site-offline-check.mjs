import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium, webkit } from 'playwright'

if (!process.argv[2]) throw Error('Usage: node scripts/site-offline-check.mjs ../Forma-tour.html')
const url = pathToFileURL(process.argv[2]).href
const site = join(import.meta.dirname, '..', 'site')
const source = readFileSync(join(site, 'index.html'), 'utf8')
const externalLinks = [...source.matchAll(/<a [^>]*href="(https:\/\/[^"]+)"/g)].map((m) => m[1])

for (const engine of [chromium, webkit]) {
  const opts = {}
  if (engine === chromium) {
    opts.chromiumSandbox = true
    if (process.env.FORMA_CHROMIUM) opts.executablePath = process.env.FORMA_CHROMIUM
    else if (!existsSync(chromium.executablePath())) opts.channel = 'chrome'
  }
  const browser = await engine.launch(opts)
  try {
    const context = await browser.newContext({ offline: true, reducedMotion: 'reduce' })
    const errors = []
    context.on('request', (request) => {
      const src = request.url()
      if (src !== url && !/^(blob|data):/.test(src)) errors.push(src.slice(0, 150))
    })
    const page = await context.newPage()
    page.on('pageerror', (error) => errors.push(error.message))
    page.setDefaultTimeout(8000)
    await page.goto(url)
    const links = await page.locator('a[href^="https:"]').evaluateAll((nodes) => nodes.map((n) => n.href))
    assert.deepEqual(links, externalLinks)
    assert.equal(await page.evaluate(async () => {
      await document.fonts.ready
      return [...document.fonts].filter((face) => face.status === 'loaded').length
    }), 2)
    await page.locator('fieldset').first().locator('[value="17"]').check()
    assert.deepEqual(await page.locator('output').allInnerTexts(), ['Full', 'Open'])
    await page.getByRole('button', { name: 'Preview change' }).click()
    assert(await page.locator('.duration').first().isVisible())
    await page.getByRole('button', { name: 'Show original' }).click()
    assert(await page.locator('.duration').first().isHidden())
    await page.getByRole('link', { name: 'Explore the app' }).click()
    assert(page.url().endsWith('#tour'))
    const views = await page.locator('.views a').all()
    assert(views.length >= 4)
    for (const view of views) {
      await view.focus()
      await page.keyboard.press('Enter')
      const target = await view.getAttribute('href')
      assert.match(target, /^blob:/)
      assert.equal(await page.locator('.screenshot').getAttribute('href'), target)
      await page.locator('.screenshot img').evaluate((img) => img.decode())
      assert.equal(await page.locator('.screenshot img').getAttribute('src'), target)
    }
    assert(await page.evaluate(() => [...document.images].every((img) => img.naturalWidth > 0)))
    await page.getByText('Font licenses', { exact: true }).click()
    const licenses = await page.locator('details.wrap p').textContent()
    for (const font of ['dm', 'fraunces']) {
      assert(licenses.includes(readFileSync(join(site, font + '-OFL.txt'), 'utf8')))
    }
    await page.locator('.screenshot').click()
    await page.waitForURL(/^blob:/)
    await page.locator('img').first().evaluate((img) => img.decode())
    assert.deepEqual(errors, [])
    console.log(engine.name(), 'offline tour passed')
  } finally {
    await browser.close()
  }
}
