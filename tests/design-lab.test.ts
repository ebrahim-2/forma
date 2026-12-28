import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright'
import { base, runCheck } from '../src/core.ts'
import { Store } from '../src/store.ts'
import { readSource } from '../src/validate.ts'
import { serve } from '../src/server.ts'

test(
  'Design lab compares real screens, exercises recovery, sends feedback and exports a blind review',
  { timeout: 90000 },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'forma-design-lab-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const store = new Store(root)
    const { id, revision } = store.create(readSource(join(base, 'examples/service')), 'test')
    const site = await serve(store, 0)
    t.after(() => site.close())
    const checked = await runCheck(store, id, revision, [])
    assert.ok(checked.ok)
    const browser = await chromium.launch({
      chromiumSandbox: true,
      ...(process.env.FORMA_CHROMIUM
        ? { executablePath: process.env.FORMA_CHROMIUM }
        : existsSync(chromium.executablePath())
          ? {}
          : { channel: 'chrome' }),
    })
    t.after(() => browser.close())
    const page = await browser.newPage({ viewport: { width: 1280, height: 840 } })
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(15000)
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
    await page.goto(site.origin + '/?id=' + id)
    await click('System')
    await click('Design lab')
    await click('Review screens')
    await page.locator('.labInventory').waitFor()
    await page.waitForFunction(() => document.querySelectorAll('.labGallery img').length === 3)
    await click('Grayscale')
    assert.equal(
      await page
        .locator('.labGallery img')
        .first()
        .evaluate((el) => getComputedStyle(el).filter),
      'grayscale(1)',
    )
    await click('Actual size')
    await click('Fit')
    await click('Explore')
    assert.equal(await page.locator('.labPlan article').count(), 3)
    await page.locator('.labPlan article').first().getByRole('button').click()
    await page.getByText('Added to comments', { exact: true }).waitFor()
    assert.ok(
      store.summary(id).comments.some((c) => c.body.includes('Explore as a separate design direction')),
    )
    await click('Recovery')
    await click('Test recovery')
    await page.getByRole('heading', { name: 'Recovery results' }).waitFor({ timeout: 55000 })
    assert.ok((await page.locator('.labReport .labNote').count()) > 0)
    await click('Blind comparison')
    await page.locator('.labBlind textarea').fill('Choose a reservation and confirm its date.')
    await click('Export anonymous reviews')
    const status = page.locator('.labBlind .studioExport [role=status] bdi')
    await status.waitFor()
    const path = await status.innerText()
    assert.ok(existsSync(join(path, 'private.json')))
    assert.ok(existsSync(join(path, 'review-01/participant.html')))
    assert.equal(store.summary(id).revision, revision)
    assert.deepEqual(errors, [])
  },
)
