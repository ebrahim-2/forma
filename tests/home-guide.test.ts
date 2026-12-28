import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium, webkit } from 'playwright'
import { base, execute } from '../src/core.ts'
import { serve } from '../src/server.ts'
import { Store } from '../src/store.ts'
import { readSource } from '../src/validate.ts'

test('Home guides new users, recovers from denied access and remembers local stars', { timeout: 60000 }, async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'forma-guide-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const store = new Store(root)
  const site = await serve(store, 0)
  t.after(() => site.close())
  store.create(readSource(join(base, 'examples/service')), 'example-service')
  const browser = process.env.FORMA_CANVAS_ENGINE === 'webkit'
    ? await webkit.launch()
    : await chromium.launch({
        chromiumSandbox: true,
        ...(process.env.FORMA_CHROMIUM
          ? { executablePath: process.env.FORMA_CHROMIUM }
          : existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' }),
      })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1200, height: 680 }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(6000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const guide = page.getByRole('region', { name: 'Getting started' })
  await page.goto(site.origin)
  await guide.waitFor()
  await button('Try Sera').waitFor()
  assert.equal(await page.locator('iframe').count(), 0)
  await button('Dismiss guide').click()
  await page.reload()
  await button('Open Sera').waitFor()
  assert.equal(await guide.count(), 0)
  await button('Getting started').click()
  await guide.waitFor()
  await page.route('**/api/briefs', (route) => route.fulfill({
    status: 403, json: { error: 'Permission denied' },
  }), { times: 1 })
  await button('Saved briefs').click()
  await page.getByText('Access denied', { exact: true }).waitFor()
  await button('Try again').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Create a brief' }).click()
  await page.getByLabel('Product name').fill('Relay')
  await page.getByLabel('Who will use it?').fill('Space fans')
  await page.getByLabel('What should they be able to do?').fill('Follow a launch')
  await page.route('**/api/intake', (route) => route.fulfill({
    status: 403, json: { error: 'Permission denied' },
  }), { times: 1 })
  await button('Save brief').click()
  await page.getByText('Access denied', { exact: true }).waitFor()
  assert.equal(await page.getByLabel('Product name').inputValue(), 'Relay')
  await button('Save brief').click()
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: {
      async writeText() { throw new DOMException('Denied', 'NotAllowedError') },
    } })
  })
  await button('Copy for Codex').click()
  await page.getByText(/Clipboard access was denied/).waitFor()
  assert(await page.getByLabel('Codex request').evaluate((el) => {
    const request = el as HTMLTextAreaElement
    return document.activeElement === el && request.selectionStart === 0 && request.selectionEnd === request.value.length
  }))
  await button('Close').click()
  const { revision } = await execute(store, 'brief', {
    id: 'moon', name: 'Moon', role: 'Space fans', task: 'Track launches', platforms: 'web', request: 'moon',
  }) as { revision: string }
  await page.reload()
  await button('Star Moon').press('Enter')
  await button('Unstar Moon').waitFor()
  await page.reload()
  await button('Unstar Moon').waitFor()
  await button('Starred').click()
  assert.equal(await button('Open Sera').count(), 0)
  await button('Unstar Moon').click()
  await page.getByText('No starred projects yet').waitFor()
  await button('Show all projects').click()
  await button('Open Sera').waitFor()
  assert.equal(store.summary('moon').revision, revision)
  assert.deepEqual(errors, [])
})
