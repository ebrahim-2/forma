import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium, webkit } from 'playwright'
import { execute } from '../src/core.ts'
import { serve } from '../src/server.ts'
import { Store } from '../src/store.ts'
import { mediaRequest } from '../src/media-store.ts'
import { templateDoc } from '../src/media-templates.ts'

test(
  'Home routes by type, preserves stars through animation and isolates a failed library',
  { timeout: 60000 },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'forma-home-types-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const store = new Store(root)
    const site = await serve(store, 0)
    t.after(() => site.close())
    await execute(store, 'brief', {
      id: 'camp',
      name: 'Camp',
      platforms: 'web',
      role: 'Hikers',
      task: 'Choose a walk',
      request: 'camp',
    })
    mediaRequest(root, { op: 'save', id: 'camp', base: 0, doc: templateDoc('afterglow', 'camp') })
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
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.setDefaultTimeout(8000)
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const click = (name: string) => button(name).click()
    const search = page.getByRole('textbox', { name: 'Search projects' })
    const cover = (kind: string) =>
      page.locator('.homeProject[data-type="' + kind + '"] .designCover[data-status="ready"]')
    const all = page.locator('button.homeProject')
    await page.route(
      '**/api/media',
      (route) => route.fulfill({ status: 403, json: { error: 'Permission denied' } }),
      { times: 1 },
    )
    await page.goto(site.origin)
    await page.getByText('Access denied', { exact: true }).waitFor()
    await button('Open Camp').waitFor()
    await click('Try again')
    await cover('graphic').waitFor()
    assert.equal(await all.count(), 2)
    await click('Star Afterglow')
    await click('Starred')
    assert.equal(await all.count(), 1)
    await click('Starred')
    await search.fill('app:camp')
    await search.press('Enter')
    await button('Project Camp').waitFor()
    await click('Home')
    await cover('graphic').waitFor()
    await search.fill('media:camp')
    await search.press('Enter')
    await page.locator('.mediaSpace[data-type=graphic]').waitFor()
    assert.equal(await page.locator('.mediaTimeline').count(), 0)
    await click('Canvas settings')
    await click('Animate design')
    await click('Home')
    await cover('motion').waitFor()
    await click('Starred')
    assert.equal(await all.count(), 1)
    await button('Unstar Afterglow').waitFor()
    await click('Open Afterglow')
    await page.locator('.mediaTimeline').waitFor()
    await page.reload()
    await page.locator('.mediaTimeline').waitFor()
    await click('Home')
    await click('New project')
    await click('Graphic')
    await click('Back to project types')
    await click('Motion video')
    await click('Phase Shift')
    await page.getByLabel('Project name').fill('Orbits')
    await page.getByLabel('Canvas size').selectOption('1280x720')
    await click('Create video')
    await page.locator('.mediaTimeline').waitFor()
    await click('Home')
    await click('Motion')
    await button('Open Orbits').waitFor()
    assert.equal(await all.count(), 2)
    assert.match((await all.first().locator('..').textContent())!, /1280 × 720/)
    await click('Graphics')
    await page.getByText('No graphics yet').waitFor()
    await click('New graphic')
    await click('Open studio')
    await click('Create graphic')
    await page.locator('.mediaSpace[data-type=graphic]').waitFor()
    await click('Home')
    await cover('graphic').waitFor()
    await click('Apps')
    await button('Open Camp').waitFor()
    assert.equal(await all.count(), 1)
    await page.goto(site.origin + '/?media=missing')
    await page.getByRole('alert').waitFor()
    await click('Home')
    await button('Open Camp').waitFor()
    assert.deepEqual(errors, [])
  },
)
