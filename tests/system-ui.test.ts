import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright'
import { Store } from '../src/store.ts'
import { base, runCheck } from '../src/core.ts'
import { readSource, sourceFrom } from '../src/validate.ts'
import { serve } from '../src/server.ts'
import { contrast, cssTokens } from '../ui/system-values.ts'

test('Opaque contrast uses the unrounded threshold and CSS export reports invalid custom properties', () => {
  assert.equal(contrast('#000000', '#FFFFFF'), 21)
  assert.equal(contrast('#112233', '#112233'), 1)
  assert(contrast('#FFFFFF', '#777777') < 4.5)
  assert(contrast('#767676', '#FFFFFF') > 4.5)
  const d = readSource(join(base, 'examples/service')).project.directions[0]
  const css = cssTokens({
    ...d,
    tokens: { 'primary.ink': '#163b34', 'primary-ink': '#ddd', punctuation: 'bad;value' },
  })
  assert.equal(css.omitted, 2)
  assert(css.text.includes('--primary-ink: #163b34;'))
})
test(
  'Inspect the Sera library and return to its exact artboard from a documented variant',
  { timeout: 120000 },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'forma-library-ui-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const store = new Store(root)
    const sample = readSource(join(base, 'examples/service'))
    const { library } = JSON.parse(
      readFileSync(join(base, 'docs/system-authoring.md'), 'utf8').split('```json')[1].split('```')[0],
    )
    const source = sourceFrom({
      ...sample.files,
      'project.json': Buffer.from(JSON.stringify({ ...sample.project, library })),
    })
    const { id, revision } = store.create(source, 'Sera with docs')
    assert((await runCheck(store, id, revision, [])).ok)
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
    const errors: string[] = []
    page.on('pageerror', (err) => errors.push(err.message))
    page.setDefaultTimeout(8000)
    await page.goto(site.origin + '/?id=' + id)
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
    await click('System')
    const measured = page.locator('.specSource[data-measured=true]')
    await measured.waitFor()
    await click('Typography')
    const rows = page.locator('.specTable tbody tr')
    assert((await rows.count()) > 1)
    const live = rows.first().locator('[data-font-status="Project font"] .specGlyph')
    await live.waitFor()
    assert.equal(await rows.locator('img').count(), 0)
    assert.ok(await live.evaluate((el) => getComputedStyle(el).fontFamily.includes('specimen-')))
    await page.getByLabel('Try text in project fonts').fill('Sample 123 • مرحبا')
    assert.equal(await live.innerText(), 'Sample 123 • مرحبا')
    await click('Reset sample')
    assert.match(await rows.first().innerText(), /Fraunces/)
    await click('Switch sample language')
    await measured.filter({ hasText: 'AR' }).waitFor()
    await click('Toggle sample theme')
    await measured.filter({ hasText: 'dark' }).waitFor()
    assert.equal(await page.locator('iframe').count(), 0)
    await click('Color')
    await page.getByLabel('Background color').selectOption('#FFFFFF')
    await page.getByLabel('Text color').selectOption('#000000')
    assert.match(await page.locator('.contrastPair strong').innerText(), /21\.00/)
    await click('Swap colors')
    assert.equal(await page.getByLabel('Text color').inputValue(), '#FFFFFF')
    await click('Tokens')
    await page.getByLabel('Search tokens').fill('selected')
    assert.equal(await rows.count(), 1)
    assert.match(await rows.innerText(), /current table/)
    await click('Export tokens')
    await click('CSS')
    assert.match(await page.locator('.specExport pre').innerText(), /--selected:/)
    await click('Close')
    await click('Spacing & shape')
    assert((await page.locator('.specRuler').count()) > 1)
    await click('Icons & controls')
    assert((await page.locator('.specControl').count()) > 1)
    await click('Patterns')
    assert((await page.locator('.specPattern').count()) > 0)
    await click('Guidelines')
    await page.getByText('Reading order', { exact: true }).waitFor()
    await click('Checks')
    await page.getByText('Documentation coverage').waitFor()
    await click('Components')
    await click('All directions')
    await page.locator('[data-component=arrival]').click()
    await click('Ledger stepper')
    await page.locator('.scPreview[data-measured=true]').waitFor()
    await click('In context')
    await click('Open in Canvas')
    await page.locator('.activeBoard[data-frame="book-find/ready"]').waitFor()
    assert.deepEqual(errors, [])
    assert.equal(store.summary(id).revision, revision)
  },
)
