import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright'
import { Store } from '../src/store.ts'
import { readSource } from '../src/validate.ts'
import { serve } from '../src/server.ts'
import { readExport } from '../src/studio-export.ts'

test(
  'Google Fonts previews are reversible, persist by direction, and share only on request',
  { timeout: 50000 },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'forma-picker-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const store = new Store(root)
    const source = readSource(join(import.meta.dirname, '../examples/service'))
    const { id, revision } = store.create(source, 'Google Fonts')
    const site = await serve(store, 0)
    t.after(() => site.close())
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
    page.setDefaultTimeout(9000)
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
    const shown = page.locator('.specTable [data-font-status="Google Fonts"] .specGlyph')
    const original = page.locator('.specTable [data-font-status="Project font"] .specGlyph')
    const sample = 'صَباح النُّور 123'
    const outgoing: string[] = []
    await page.route('**/api/google-font?*', async (route) => {
      outgoing.push(route.request().postData() ?? '')
      await route.fulfill({ status: 503, json: { error: 'Font offline' } })
    })
    await page.goto(site.origin + '/?id=' + id)
    await click('System')
    await click('Typography')
    await original.first().waitFor()
    await page.getByLabel('Try text in project fonts').fill(sample)
    await click('Google Fonts')
    const modal = page.getByRole('dialog', { name: 'Google Fonts' })
    await modal.getByLabel('Writing system').selectOption('arabic')
    await modal.getByLabel('Search Google Fonts').fill('cairo')
    await click('Cairo')
    await modal.getByText('Font offline').waitFor()
    assert.equal(await modal.getByRole('button', { name: 'Use font' }).isDisabled(), true)
    assert.equal(outgoing.length, 1)
    assert.equal(JSON.parse(outgoing[0]).family, 'Cairo')
    assert.deepEqual(Object.keys(JSON.parse(outgoing[0])).sort(), ['family', 'italic', 'weights'])
    await click('Use an offline font')
    await click('Noto Kufi Arabic')
    await modal.getByLabel('Google Fonts sample').waitFor()
    await modal.getByLabel('Preview weight').selectOption('600')
    await click('Use font')
    await shown.first().waitFor()
    assert.equal(await shown.first().innerText(), sample)
    assert.equal(await shown.count(), await page.locator('.specTable tbody tr').count())
    assert.ok(await shown.first().evaluate((el) => getComputedStyle(el).fontFamily.includes('google-')))
    assert.equal(store.summary(id).comments.length, 0)
    await click('Project fonts')
    await original.first().waitFor()
    assert.equal(await shown.count(), 0)
    await click('Noto Kufi Arabic')
    const direction = page.getByLabel('System direction')
    const initial = await direction.inputValue()
    const other = source.project.directions.find((d) => d.id !== initial)!
    await direction.selectOption(other.id)
    await page.locator('.specSource[data-measured=true]').waitFor()
    assert.equal(await page.locator('.gfTrial').count(), 0)
    await direction.selectOption(initial)
    await shown.first().waitFor()
    await click('Share with Codex')
    // Progress and completion both announce status. Wait for the saved receipt.
    await page
      .locator('.gfTrial .studioExport [role=status]')
      .filter({ hasText: 'Saved in project comments.' })
      .waitFor()
    const current = store.summary(id)
    assert.equal(current.revision, revision)
    assert.equal(current.comments.length, 1)
    const { family, ticket, checksum } = JSON.parse(current.comments[0].body.split('\n')[1])
    assert.equal(family, 'Noto Kufi Arabic')
    const record = readExport(store, { id, revision, ticket, checksum })
    assert.equal(record.direction, initial)
    assert.ok(record.files['google-font/font.css'])
    assert.ok(record.files['google-font/OFL.txt'])
    assert.equal(JSON.stringify(record.spec).includes(sample), false)
    await click('Clear choice')
    await original.first().waitFor()
    await page.waitForFunction(() => !Array.from(document.fonts).some((f) => f.family.startsWith('google-')))
    await click('Type studio')
    await click('Google Fonts')
    await modal.getByLabel('Google Fonts sample').waitFor()
    await modal.getByRole('button', { name: 'Close' }).click()
    assert.equal(await shown.count(), 0)
    assert.deepEqual(errors, [])
  },
)
