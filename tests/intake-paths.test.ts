import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright'
import { Store } from '../src/store.ts'
import { execute } from '../src/core.ts'
import { inbox } from '../src/desktop.ts'
import { serve } from '../src/server.ts'

test(
  'Desktop intake carries a scoped enhancement and constraints through the CLI discovery packet',
  { timeout: 60000 },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'forma-enhance-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const store = new Store(root)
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
    page.setDefaultTimeout(10000)
    await page.goto(app.origin)
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await button('New project').click()
    await button('App design').click()
    await page.getByLabel('Product name').fill('Bookings')
    const mode = page.getByLabel('What are we designing?')
    await page.getByLabel('Reference or inspiration').waitFor()
    assert.equal(await page.getByLabel('Change only').count(), 0)
    await mode.selectOption('redesign')
    await page.getByLabel('Current experience').fill('Hotel version 4.0')
    await page.getByLabel('What must stay intact?').fill('Guest name\nArrival and stay\nGuest name')
    await mode.selectOption('enhance')
    await page.getByLabel('Change only').fill('Alternative table chooser')
    await page.getByLabel('Who will use it?').fill('Host')
    await page.getByLabel('What should they be able to do?').fill('Compare options quickly')
    await button('Save brief').click()
    assert.match(await page.getByLabel('Codex request').inputValue(), /one scoped change/)
    const [brief] = inbox(store)
    assert.equal(brief.mode, 'enhance')
    assert.equal(brief.baseline, 'Hotel version 4.0')
    assert.equal(brief.focus, 'Alternative table chooser')
    const id = 'booking'
    await execute(store, 'begin', { ticket: brief.id, id })
    const product = store.summary(id).project.product!
    assert.deepEqual(product.preserve, ['Guest name', 'Arrival and stay'])
    assert.equal(product.focus, brief.focus)
    assert.equal(product.baseline, brief.baseline)
    const packet = (await execute(store, 'run', { id })) as Record<string, unknown>
    assert.equal(packet.focus, brief.focus)
    assert.equal(packet.baselineReference, brief.baseline)
    assert.deepEqual(packet.preserve, product.preserve)
  },
)
