import assert from 'node:assert/strict'
import { test } from 'node:test'
import { studioFixture } from './studio-fixture.ts'

test(
  'Quick actions supports keyboard search, recovery and direct workspace commands',
  { timeout: 50000 },
  async (t) => {
    const { page, click, project, verify } = await studioFixture(t)
    const modal = page.getByRole('dialog', { name: 'Quick actions' })
    const field = modal.getByRole('combobox', { name: 'Search actions' })
    const options = modal.getByRole('option')
    const selected = modal.getByRole('option', { selected: true })
    const focused = () => field.evaluate((el) => el === document.activeElement)
    const open = async () => {
      await page.keyboard.press('Meta+Shift+p')
      await field.waitFor()
      assert.ok(await focused())
    }
    const run = async (query: string) => {
      await open()
      await page.keyboard.type(query)
      assert.equal(await options.count(), 1)
      await page.keyboard.press('Enter')
      await modal.waitFor({ state: 'hidden' })
    }
    await page.goto(project)
    await page.getByRole('button', { name: 'More', exact: true }).waitFor()
    await open()
    await page.keyboard.type('no such command')
    await modal.getByRole('status').waitFor()
    assert.equal(await options.count(), 0)
    assert.equal(await field.getAttribute('aria-activedescendant'), null)
    await page.keyboard.press('Enter')
    assert.ok(await modal.isVisible())
    await click('Clear search')
    assert.ok(await focused())
    assert.equal(await field.inputValue(), '')
    assert.ok((await options.count()) > 1)
    const first = await selected.getAttribute('id')
    await page.keyboard.press('ArrowDown')
    assert.notEqual(await selected.getAttribute('id'), first)
    assert.equal(await field.getAttribute('aria-activedescendant'), await selected.getAttribute('id'))
    await page.keyboard.press('ArrowUp')
    assert.equal(await selected.getAttribute('id'), first)
    await page.keyboard.press('Escape')
    await modal.waitFor({ state: 'hidden' })
    await page.locator('.designCanvas').waitFor()

    await run('GOOGLE fonts')
    await page.getByRole('heading', { name: 'Typography', exact: true }).waitFor()
    await run('studio icon')
    await page.getByRole('heading', { name: 'Icon studio', exact: true }).waitFor()
    await run('light appearance')
    await page.locator('html[data-appearance=light]').waitFor()
    await run('dark appearance')
    await page.locator('html[data-appearance=dark]').waitFor()
    await click('More')
    assert.equal(await page.getByRole('radio', { name: 'Dark', exact: true }).isChecked(), true)
    await page.keyboard.press('Escape')
    await run('canvas')
    await page.locator('.designCanvas').waitFor()
    await run('version history')
    await page.getByRole('dialog', { name: /version history/i }).waitFor()
    await page.keyboard.press('Control+Shift+p')
    assert.equal(await modal.count(), 0)
    await page.keyboard.press('Escape')
    await click('Quick actions')
    await modal.getByRole('option', { name: /^home/i }).click()
    await page.getByLabel('Search projects').waitFor()
    verify()
  },
)
