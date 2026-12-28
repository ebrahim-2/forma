import { checkProjects } from './site-projects-check.mjs'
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
const gallery = ['board.webp', 'notes.webp', 'system.png', 'relay.png']
const meridian = ['guide', 'map', 'sun'].flatMap((direction) =>
  ['', '-full', '-ready', '-pass'].map((step) => direction + step + '.png'),
)
const families = ['Fraunces', 'Geist Variable', 'Outfit Variable']
const bundle = readFileSync(process.argv[2], 'utf8')
const fonts = families.map((family) => family.split(' ')[0].toLowerCase())
for (const name of [...gallery, ...meridian, 'yosemite.webp', 'night.webp', ...fonts.map((font) => font + '.woff2')]) {
  const bytes = readFileSync(join(site, name)).toString('base64')
  assert.equal(bundle.split(bytes).length, 2, `Expected one embedded copy of ${name}`)
}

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
    const loaded = await page.evaluate(async () => {
      await document.fonts.ready
      return [...document.fonts]
        .filter((face) => face.status === 'loaded')
        .map((face) => face.family.replaceAll('"', ''))
        .sort()
    })
    assert.deepEqual(loaded, families)
    await page.locator('#theme').click()
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark')
    await page.locator('#theme').click()
    await page.locator('#demo fieldset').first().locator('[value="17"]').check()
    assert.deepEqual(await page.locator('#demo output').allInnerTexts(), ['Full', 'Open'])
    await page.getByRole('button', { name: 'Preview change' }).click()
    assert(await page.locator('.duration').first().isVisible())
    await page.getByRole('button', { name: 'Show original' }).click()
    assert(await page.locator('.duration').first().isHidden())
    await page.getByRole('link', { name: 'Take the tour' }).click()
    assert(page.url().endsWith('#tour'))
    const views = await page.locator('.views a').all()
    assert.equal(views.length, gallery.length)
    for (const [i, view] of views.entries()) {
      await view.focus()
      await page.keyboard.press('Enter')
      const target = await view.getAttribute('href')
      assert.match(target, /^blob:/)
      assert.equal(await page.locator('.screenshot').getAttribute('href'), target)
      const mime = await page.locator('.screenshot img').evaluate(async (img) => {
        await img.decode()
        return (await fetch(img.src)).headers.get('content-type')
      })
      assert.equal(mime, gallery[i].endsWith('.webp') ? 'image/webp' : 'image/png')
      assert.equal(await page.locator('.screenshot img').getAttribute('src'), target)
    }
    await checkProjects(page)
    const results = new Set()
    const questions = new Set()
    for (const name of ['pages', 'context', 'impact', 'why']) {
      await page
        .locator('.query-tabs button')
        .filter({ hasText: new RegExp(name, 'i') })
        .click()
      const question = (await page.locator('#query-question').innerText()).trim()
      assert(question.endsWith('?'), 'Expected question for ' + name)
      questions.add(question)
      const text = (await page.locator('#query-output').innerText()).trim()
      assert(text, 'Expected output for ' + name)
      results.add(text)
    }
    assert.equal(questions.size, 4)
    assert.equal(results.size, 4)
    assert(await page.evaluate(() => [...document.images].every((img) => img.naturalWidth > 0)))
    await page.getByText('Font licenses', { exact: true }).click()
    const licenses = await page.locator('details.wrap p').textContent()
    for (const font of fonts) {
      assert(licenses.includes(readFileSync(join(site, font + '-OFL.txt'), 'utf8')))
    }
    await page.locator('.screenshot').click()
    await page.waitForURL(/^blob:/)
    await page
      .locator('img')
      .first()
      .evaluate((img) => img.decode())
    assert.deepEqual(errors, [])
    const plain = await browser.newPage({ offline: true, javaScriptEnabled: false })
    await plain.goto(url)
    await plain.locator('.screenshot').click()
    assert(plain.url().endsWith('#offline-board'))
    await plain.locator('#offline-close').click()
    assert(plain.url().endsWith('#tour'))
    assert.deepEqual(
      await plain.locator('.views a[download]').evaluateAll((links) => links.map((a) => a.download)),
      gallery.slice(1),
    )
    await plain.close()
    console.log(engine.name(), 'offline tour passed')
  } finally {
    await browser.close()
  }
}
