import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Page } from 'playwright'
import { contrast } from '../ui/system-values.ts'
import { studioFixture } from './studio-fixture.ts'

async function checkContrast(page: Page) {
  const pairs = [
    ['ink', 'surface'],
    ['subtle', 'surface-raised'],
    ['soft', 'canvas'],
    ['blue', 'tint'],
    ['on-accent', 'accent-bg'],
    ['on-accent', 'accent-hover'],
    ['success', 'success-bg'],
    ['warning', 'warning-bg'],
    ['danger', 'surface'],
  ]
  const values = await page.evaluate((names) => {
    const style = getComputedStyle(document.documentElement)
    const ctx = document.createElement('canvas').getContext('2d')!
    return Object.fromEntries(
      names.map((name) => {
        const value = style.getPropertyValue('--' + name)
        if (!value) throw Error('Missing token ' + name)
        ctx.fillStyle = value.trim()
        return [name, ctx.fillStyle]
      }),
    )
  }, pairs.flat())
  for (const [ink, paper] of pairs) {
    const ratio = contrast(values[ink], values[paper])
    assert.ok(ratio >= 4.5, ink + ' on ' + paper + ' contrast was ' + ratio)
  }
}

test(
  'Forma appearance follows the OS or a local choice without resetting live designs',
  { timeout: 50000 },
  async (t) => {
    const { context, page, click, origin, project, verify } = await studioFixture(t)
    const picker = page.getByRole('combobox', { name: 'Forma appearance' })
    const mode = (theme: string) => page.locator('html[data-appearance=' + theme + ']').waitFor()
    const background = () => page.locator('html').evaluate((el) => getComputedStyle(el).backgroundColor)

    await page.goto(origin)
    await mode('dark')
    await checkContrast(page)
    const dark = await background()
    assert.equal(await picker.inputValue(), 'system')
    await page.emulateMedia({ colorScheme: 'light' })
    await mode('light')
    assert.notEqual(await background(), dark)
    await checkContrast(page)
    await picker.selectOption('dark')
    await page.reload()
    await mode('dark')
    assert.equal(await picker.inputValue(), 'dark')
    assert.equal(await background(), dark)
    assert.equal(
      await page
        .locator('button')
        .first()
        .evaluate((el) => getComputedStyle(el).transitionDuration),
      '0s',
    )

    await page.goto(project)
    await click('Compare')
    const frame = page.locator('.design .device iframe').first()
    await page.locator('.design .device[data-ready]').nth(2).waitFor()
    const preview = await frame.elementHandle()
    const doc = await preview.contentFrame()
    assert.ok(doc)
    await doc.waitForLoadState()
    const scheme = () => doc.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches)
    const before = await scheme()
    const url = await frame.getAttribute('src')
    await click('More')
    const radio = (name: string) => page.getByRole('radio', { name, exact: true })
    assert.equal(await radio('Dark').isChecked(), true)
    await radio('Dark').press('ArrowLeft')
    await mode('light')
    assert.equal(await radio('Light').isChecked(), true)
    assert.equal(await scheme(), before)
    assert.equal(await frame.evaluate((el, original) => el === original, preview), true)
    assert.equal(await frame.getAttribute('src'), url)
    await page.keyboard.press('Escape')
    await click('Home')
    assert.equal(await picker.inputValue(), 'light')

    const peer = await context.newPage()
    await peer.goto(origin)
    assert.equal(await peer.getByLabel('Forma appearance').inputValue(), 'light')
    await peer.getByLabel('Forma appearance').selectOption('system')
    await page.waitForFunction(
      () =>
        document.querySelector<HTMLSelectElement>('select[aria-label="Forma appearance"]')?.value ===
        'system',
    )
    await page.emulateMedia({ colorScheme: 'dark' })
    await mode('dark')
    // Private webviews may allow reading preferences while refusing new writes.
    await page.evaluate(() => {
      const write = Storage.prototype.setItem
      Storage.prototype.setItem = function (key, value) {
        if (key === 'forma.appearance') throw new DOMException('Access denied', 'SecurityError')
        write.call(this, key, value)
      }
    })
    await picker.selectOption('light')
    await mode('light')
    await page.getByRole('status').filter({ hasText: 'Appearance will reset' }).waitFor()
    await click('Dismiss')
    assert.equal(await picker.inputValue(), 'light')
    await page.reload()
    await mode('dark')
    assert.equal(await picker.inputValue(), 'system')
    verify()
  },
)
