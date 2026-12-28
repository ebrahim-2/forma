import { checkProjects } from './site-projects-check.mjs'
import { chromium, webkit } from 'playwright'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { extname, join } from 'node:path'
import { createServer } from 'node:http'
import assert from 'node:assert/strict'
const base = join(import.meta.dirname, '..')
const site = join(base, 'site')
const { version } = JSON.parse(readFileSync(join(base, 'package.json'), 'utf8'))
const release = 'https://github.com/ebrahim-2/forma/releases/'
const assets = release + 'download/v' + version + '/'
const mac = assets + 'Forma-' + version + '-macOS-arm64-notarized.zip'
const releaseLinks = [
  mac,
  release + 'tag/v' + version,
  assets + 'SHA256SUMS',
  assets + 'Forma-tour.html',
  assets + 'Forma-' + version + '-source.zip',
]

// Both public entry points must point to one release, including secondary downloads.
for (const file of ['README.md', 'site/index.html']) {
  const content = readFileSync(join(base, file), 'utf8')
  const links = [...content.matchAll(/https:\/\/github\.com\/ebrahim-2\/forma\/releases\/[^")\s]+/g)]
  assert.deepEqual(new Set(links.map(([link]) => link)), new Set(releaseLinks), file + ' release links')
}
const types = {
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
}

async function checkTheme(pg, colorScheme) {
  const theme = pg.locator('#theme')
  const opposite = colorScheme === 'dark' ? 'light' : 'dark'
  assert(await theme.isVisible())
  assert.equal(await pg.locator('html').getAttribute('data-theme'), colorScheme)
  for (const expected of [opposite, colorScheme]) {
    assert.equal(await theme.getAttribute('aria-label'), 'Switch to ' + expected + ' mode')
    await theme.press('Enter')
    assert.equal(await pg.locator('html').getAttribute('data-theme'), expected)
    assert.equal(await pg.evaluate(() => getComputedStyle(document.documentElement).colorScheme), expected)
  }
}

async function checkReview(pg, checkAccessibility) {
  const valley = pg.locator('#demo fieldset').first()
  const dates = pg.locator('#demo output')
  const revision = pg.locator('#revision')
  const keep = pg.locator('#keep')
  assert(await keep.isHidden())
  await valley.locator('input[value="17"]').check()
  assert.deepEqual(await dates.allInnerTexts(), ['Full', 'Open'])
  await pg.getByRole('button', { name: 'Preview change' }).click()
  const durations = pg.locator('.duration:visible')
  assert.deepEqual(
    (await durations.allInnerTexts()).map((s) => s.trim()),
    ['2 hours', '90 min'],
  )
  await checkAccessibility('mobile revised')
  await pg.getByRole('button', { name: 'Show original' }).click()
  assert(await pg.locator('.duration').first().isHidden())
  assert(await keep.isHidden())
  await revision.press('Enter')
  await pg.getByRole('button', { name: 'Keep change' }).press('Space')
  assert(await keep.isHidden())
  assert(await pg.getByRole('button', { name: 'Undo change' }).isVisible())
  assert(await revision.evaluate((el) => el === document.activeElement))
  assert.match(await pg.locator('#demo-status').innerText(), /kept/i)
  assert.equal(await durations.count(), 2)
  assert.deepEqual(await dates.allInnerTexts(), ['Full', 'Open'])
  await pg.keyboard.press('Enter')
  assert.equal(await durations.count(), 0)
  assert.deepEqual(await dates.allInnerTexts(), ['Full', 'Open'])
  await valley.locator('input:checked').press('ArrowRight')
  assert.deepEqual(await dates.allInnerTexts(), ['Open', 'Open'])
}

async function checkTour(pg) {
  const tour = pg.getByRole('link', { name: 'Take the tour' })
  const play = pg.locator('#play-tour')
  await tour.click()
  await pg.waitForURL(url + '#tour')
  assert(await play.isVisible())
  assert.equal(await play.getAttribute('aria-pressed'), 'false')
  const views = pg.locator('.views a')
  const screenshot = pg.locator('.screenshot')
  const image = screenshot.locator('img')
  const active = pg.locator('.views a[aria-current="true"]')
  async function checkView(file) {
    assert.equal(await active.getAttribute('href'), file)
    assert(await active.evaluate((el) => el === document.activeElement))
    assert.equal(
      await pg.locator('#tour-status').textContent(),
      await active.getAttribute('data-description'),
    )
    assert.equal(await screenshot.evaluate((el) => el.href), url + file)
    assert.equal(await image.evaluate((img) => img.src), url + file)
    const width = await image.evaluate(async (img) => {
      await img.decode()
      return img.naturalWidth
    })
    assert.equal(width, file.endsWith('.webp') ? 3008 : 1440)
  }
  assert.equal(await views.count(), 4)
  await views.first().focus()
  for (const file of ['notes.webp', 'system.png', 'relay.png', 'board.webp']) {
    await pg.keyboard.press('ArrowRight')
    await checkView(file)
  }
  await pg.keyboard.press('ArrowLeft')
  await checkView('relay.png')
  await views.first().press('Enter')
  await checkView('board.webp')
  await pg.emulateMedia({ reducedMotion: 'no-preference' })
  await tour.click()
  assert.equal(await play.getAttribute('aria-pressed'), 'true')
  await pg.clock.fastForward(5000)
  assert.equal(await active.getAttribute('href'), 'notes.webp')
  await play.press('Enter')
  assert.equal(await play.getAttribute('aria-pressed'), 'false')
  await pg.clock.fastForward(5000)
  assert.equal(await active.getAttribute('href'), 'notes.webp')
  // Hold a real transition mid-frame so this also checks preference changes on slow runners.
  const animations = await views.first().evaluate((link) => {
    link.click()
    const effects = document.querySelector('.screenshot img').getAnimations()
    for (const effect of effects) effect.pause()
    return effects.length
  })
  assert.equal(animations, 1)
  await pg.emulateMedia({ reducedMotion: 'reduce' })
  await pg.waitForFunction(() => !document.querySelector('.screenshot img').getAnimations().length, null, {
    timeout: 2000,
    polling: 25,
  })
}

async function checkQueries(pg) {
  const tabs = pg.locator('.query-tabs')
  for (const [name, question, label] of [
    ['pages', /sold-out screen/, 'Artboard'],
    ['context', /switch dates/, 'Requirement'],
    ['impact', /action color/, 'Potential impact'],
    ['why', /offer Sunday/, 'Decision'],
  ]) {
    await tabs.getByRole('button', { name, exact: true }).press('Enter')
    assert.equal(await tabs.locator('[aria-pressed=true]').textContent(), name)
    assert.match(await pg.locator('#query-question').textContent(), question)
    assert((await pg.locator('#query-input').textContent()).startsWith('forma ' + name + ' meridian '))
    assert.equal(await pg.locator('#query-output dt').first().textContent(), label)
    assert.equal(await pg.locator('#query-output dd').count(), 3)
  }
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
        await pg.clock.install()
        await pg.goto(url)
        await pg.evaluate(() => document.fonts.ready)
        await pg.addScriptTag({ path: join(base, 'node_modules/axe-core/axe.min.js') })
        await check('baseline')
        await checkTheme(pg, colorScheme)
        for (const width of [1440, 1200, 1091, 1000, 901, 900, 768, 741, 740, 541, 540, 430, 390, 375, 320]) {
          await pg.setViewportSize({ width, height: 900 })
          const { overflow, boxes } = await pg.evaluate(() => ({
            overflow: document.documentElement.scrollWidth - innerWidth,
            boxes: Array.from(
              document.querySelectorAll(
                '.screen,.plan,.terminal,.review,.brand,.hero,.views,.console,.query-tabs,.tour-controls',
              ),
            )
              .filter((e) => e.offsetWidth + 2 < e.scrollWidth)
              .map((e) => e.className),
          }))
          if (overflow > 0 || boxes.length) errors.push({ width, overflow, boxes })
        }
        await pg.setViewportSize({ width: 375, height: 820 })
        const toggle = pg.locator('#toggle')
        await toggle.press('Enter')
        assert.equal(await toggle.getAttribute('aria-expanded'), 'true')
        assert(await pg.locator('#menu').isVisible())
        await pg.keyboard.press('Escape')
        assert(await pg.locator('#menu').isHidden())
        assert(await toggle.evaluate((el) => el === document.activeElement))
        await checkReview(pg, check)
        await checkProjects(pg, check)
        await pg.locator('#app .study-actions button').click()
        assert.equal(
          await pg.evaluate(() => window.__copied),
          '$forma ' + (await pg.locator('#app blockquote').textContent()),
        )
        await checkQueries(pg)
        await pg.setViewportSize({ width: 1280, height: 800 })
        await checkTour(pg)
        await pg.getByRole('link', { name: 'Get Forma for Mac' }).click()
        assert(pg.url().endsWith('#install'))
        assert.equal(await pg.getByRole('link', { name: 'Download for Mac' }).getAttribute('href'), mac)
        assert((await pg.locator('#install').innerText()).includes('Forma ' + version))
        assert.equal(await pg.locator('pre code').textContent(), './Connect\\ Forma.command')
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
        assert(await disabled.locator('#theme').isHidden())
        assert(await disabled.locator('.kinds').isHidden())
        assert(await disabled.locator('#app').isVisible())
        assert(await disabled.locator('#video').isHidden())
        assert(await disabled.locator('#play-tour').isHidden())
        assert(await disabled.locator('.query-tabs').isHidden())
        assert.match(await disabled.locator('#query-question').textContent(), /offer Sunday/)
        assert(await disabled.locator('#query-output').isVisible())
        assert(await disabled.locator('#demo input').first().isDisabled())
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
