import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright'
import { Store } from '../src/store.ts'
import { base } from '../src/core.ts'
import { readSource } from '../src/validate.ts'
import { serve } from '../src/server.ts'

test(
  'Desktop library preserves local overrides and previews changes before import',
  { timeout: 120000 },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'forma-library-ui-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const store = new Store(root)
    const donor = store.create(readSource(join(base, 'examples/service')), 'donor')
    const target = store.create(readSource(join(base, 'examples/roster')), 'recipient')
    const app = await serve(store, 0)
    t.after(() => app.close())
    const browser = await chromium.launch({
      chromiumSandbox: true,
      ...(process.env.FORMA_CHROMIUM
        ? { executablePath: process.env.FORMA_CHROMIUM }
        : existsSync(chromium.executablePath())
          ? {}
          : { channel: 'chrome' }),
    })
    t.after(() => browser.close())
    const page = await browser.newPage({ viewport: { width: 1200, height: 680 } })
    page.setDefaultTimeout(12000)
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await page.goto(app.origin + '/?id=' + target.id)
    await button('System').click()
    await button('Libraries').click()
    await page.getByLabel('Source direction').selectOption('book')
    await button('Preview impact').click()
    await button('Adopt version').waitFor()
    assert.equal(store.summary(target.id).revision, target.revision)
    await button('Keep current').click()
    assert.equal(store.summary(target.id).revision, target.revision)
    await button('Preview impact').click()
    await page.getByRole('checkbox', { name: /^ink/ }).uncheck()
    await button('Recheck impact').click()
    await button('Adopt version').click()
    await page.locator('.libPin').waitFor()
    assert.equal(store.summary(target.id).project.library?.pin?.revision, donor.revision)
    assert.deepEqual(store.summary(target.id).project.library?.pin?.overrides, ['Token:ink'])
    await button('Assets').click()
    await page.getByText('ArrivalStepper · Library-arrival.tsx', { exact: true }).waitFor()
    await page.goto(app.origin + '/?id=' + donor.id)
    await button('System').click()
    await button('Components').click()
    await page.locator('[data-component="arrival"]').click()
    await button('Replace module').click()
    await page.getByLabel('React source').setInputFiles({
      name: 'new.tsx',
      mimeType: 'text/plain',
      buffer: Buffer.from('export function ArrivalStepper() { return <button>Confirm arrival</button> }'),
    })
    await page.getByLabel('License', { exact: true }).fill('Apache-2.0')
    await page.getByLabel('Origin', { exact: true }).fill('Example host app')
    await button('Preview import').click()
    await page.getByText('12 states need rechecking', { exact: true }).waitFor()
    await button('Import module').click()
    await page
      .getByText(/Example host app · Apache-2.0/)
      .first()
      .waitFor()
    assert.equal(store.summary(donor.id).project.library?.bindings?.arrival.source, 'Example host app')
    assert.deepEqual(errors, [])
  },
)
