import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium, webkit } from 'playwright'
import { Store } from '../src/store.ts'
import { base, execute, runCheck } from '../src/core.ts'
import { status } from '../src/proposals.ts'
import { showProject, desktopRevision } from '../src/desktop.ts'
import { serve } from '../src/server.ts'
import { readSource } from '../src/validate.ts'

test(
  'Home shows current projects first and opens the right design by name, keyboard or explicit Codex request',
  { timeout: 60000 },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'forma-home-ui-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const store = new Store(root)
    const site = await serve(store, 0)
    t.after(() => site.close())
    const browser =
      process.env.FORMA_CANVAS_ENGINE === 'webkit'
        ? await webkit.launch()
        : await chromium.launch({
            chromiumSandbox: true,
            ...(process.env.FORMA_CHROMIUM
              ? { executablePath: process.env.FORMA_CHROMIUM }
              : existsSync(chromium.executablePath())
                ? {}
                : { channel: 'chrome' }),
          })
    t.after(() => browser.close())
    const page = await browser.newPage({ viewport: { width: 1200, height: 680 } })
    page.setDefaultTimeout(10000)
    const faults: string[] = []
    page.on('pageerror', (e) => faults.push(e.message))
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const cards = page.locator('button[data-project]')
    await page.goto(site.origin)
    await page.getByText('Start your first project').waitFor()
    const type = await page.evaluate(async () => {
      await document.fonts.ready
      const loaded = [...document.fonts].filter((font) => font.status === 'loaded')
      return ['.brand', 'h1', '.projectSearch input'].map((selector) => {
        const style = getComputedStyle(document.querySelector(selector)!)
        const family = style.fontFamily.split(',')[0].replace(/['"]/g, '')
        return loaded.some((font) => font.family.replace(/['"]/g, '') === family) ? family : 'fallback'
      })
    })
    assert.deepEqual(type, ['Outfit Variable', 'Outfit Variable', 'Geist Variable'])
    const sample = store.create(readSource(join(base, 'examples/service')), 'example-service')
    const key = 'room-find/ready'
    await desktopRevision(store, sample.id, sample.revision)
    assert((await runCheck(store, sample.id, sample.revision, [{ key }])).ok)
    for (const [id, name] of [
      ['alpha', 'Alpha'],
      ['zulu', 'Zulu'],
      ['arabic', 'دفتر'],
    ]) {
      await execute(store, 'brief', {
        id,
        name,
        role: 'Reader',
        task: 'Read a story',
        platforms: 'web',
        request: id,
      })
    }
    const refresh = () => page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await refresh()
    await page.locator('[data-project=service] img').waitFor()
    assert.equal(await page.locator('iframe').count(), 0)
    assert.equal(await cards.count(), 4)
    assert.equal(await cards.first().getAttribute('data-project'), 'arabic')
    const arabic = cards.first().locator('.projectLabel bdi')
    assert.equal(await arabic.evaluate((el) => getComputedStyle(el).direction), 'rtl')
    assert.equal(await arabic.evaluate((el) => getComputedStyle(el).letterSpacing), 'normal')
    assert.equal(await cards.last().getAttribute('data-project'), 'service')
    assert.equal(await page.locator('.homeExamples button').count(), 1)
    await page.getByLabel('Sort projects').selectOption('name')
    assert(
      (await cards.allTextContents()).findIndex((x) => x.includes('Alpha')) <
        (await cards.allTextContents()).findIndex((x) => x.includes('Zulu')),
    )
    const search = page.getByRole('textbox', { name: 'Search projects' })
    await page.keyboard.press('Meta+k')
    assert(await search.evaluate((el) => document.activeElement === el))
    await search.fill('unknown entry')
    await page.getByText('No matching projects').waitFor()
    await search.press('Escape')
    assert.equal(await search.inputValue(), '')
    await search.fill('دفتر')
    assert.equal(await cards.count(), 1)
    await search.press('Enter')
    await button('Project دفتر').waitFor()
    await button('Home').click()
    await button('Open Sera').waitFor()
    assert.equal(new URL(page.url()).search, '')
    const pending = showProject(store, sample.id, sample.revision, 'all', key)
    await button('Open view').waitFor()
    assert.equal(await page.locator('iframe').count(), 0)
    await button('Open view').click()
    await page.locator('.canvasWindow[data-key="room-find/ready"]').waitFor()
    await page.waitForFunction(() => !!document.querySelector('.canvasWindow[data-nonce]'))
    for (
      let i = 0;
      i < 50 && status(store, sample.id, { nonce: pending.nonce }).requests[0]?.status !== 'visible';
      i++
    )
      await new Promise((r) => setTimeout(r, 100))
    assert.equal(status(store, sample.id, { nonce: pending.nonce }).requests[0].status, 'visible')
    await button('Home').click()
    await button('Open Sera').click()
    await button('Project Sera').waitFor()
    assert.equal(await button('Screen connections').count(), 0)
    assert.equal(await button('Implementation status').count(), 0)
    assert.equal(await button('Codex activity').count(), 0)
    await button('More').click()
    await button('Codex activity').click()
    await page.getByRole('heading', { name: 'Codex activity' }).waitFor()
    await button('Home').click()
    await button('Open Alpha').waitFor()
    assert.deepEqual(faults, [])
  },
)
