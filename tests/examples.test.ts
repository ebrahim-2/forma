import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createPage, launch, runtimeErrors } from '../src/qa-browser.ts'
import { compile, documentFor } from '../src/render.ts'
import { readSource } from '../src/validate.ts'

const source = (project: string) =>
  readSource(fileURLToPath(new URL('../examples/' + project, import.meta.url)))

test('Wayfare offers the same trip in three working directions and recovers without losing inputs', async (t) => {
  const example = source('wayfare')
  const bundle = await compile(example)
  const browser = await launch()
  t.after(() => browser.close())
  assert.deepEqual(
    example.project.directions.map((d) => d.id),
    ['map', 'shortlist', 'guided'],
  )
  for (const d of example.project.directions) {
    const worker = await createPage(browser)
    try {
      const doc = documentFor(example, { key: d.start }, bundle)
      const page = await worker.load(doc, d.width, d.height, 'light')
      const get = (id: string) => page.locator('[data-id="' + id + '"]')
      assert.equal(await page.locator('main').evaluate((el) => el.scrollWidth <= el.clientWidth), true)
      await get('edit-trip').click()
      await get('start').fill('2027-07-10')
      assert(await get('apply-trip').isDisabled(), 'invalid range should not be applied')
      await get('end').fill('2027-07-14')
      await get('budget').press('Home')
      await get('apply-trip').click()
      await page.getByRole('heading', { name: 'No stays in budget' }).waitFor()
      await get('edit-trip').click()
      assert.equal(await get('budget').inputValue(), '100')
      assert.equal(await get('start').inputValue(), '2027-07-10')
      await get('budget').press('End')
      await get('apply-trip').click()
      // Choose Kastro by place, comparison or preference respectively.
      if (d.id === 'shortlist') {
        await get('compare').click()
        await get('compare-1').click()
      } else {
        await get(d.id === 'map' ? 'pin-1' : 'preference-1').click()
        await get('open-stay').click()
      }
      await get('review-stay').waitFor()
      assert.equal(await page.locator('h1').textContent(), 'Kastro Suites')
      assert.match(await page.innerText('main'), /€540 total/)
      await get('review-stay').click()
      await get('late').check()
      await get('confirm').click()
      await get('alternative-0').waitFor()
      assert.match(await page.innerText('main'), /€300/)
      await get('alternative-0').click()
      await get('review-stay').click()
      await get('late').waitFor()
      assert(await get('late').isChecked())
      assert.match(await page.innerText('main'), /10 July 2027/)
      assert.match(await page.innerText('main'), /14 July 2027/)
      await get('confirm').click()
      await get('sample-confirmation').waitFor()
      assert.match(await page.innerText('main'), /Late arrival requested/)
      assert.match(await page.innerText('main'), /€696 total/)
      await get('restart').click()
      await get('open-stay').waitFor()
      assert.match(await page.innerText('main'), /€200/)
      assert.deepEqual(await runtimeErrors(page, worker.errors), [])
    } finally {
      await worker.close()
    }
  }
})

test('Roster protects leave, supports keyboard-only changes and preserves each week separately', async (t) => {
  const example = source('roster')
  const bundle = await compile(example)
  const browser = await launch()
  t.after(() => browser.close())
  const worker = await createPage(browser)
  const d = example.project.directions[0]
  const page = await worker.load(documentFor(example, { key: d.start }, bundle), d.width, d.height, 'light')
  const get = (id: string) => page.locator('[data-id="' + id + '"]')
  const shift = (i: number, j: number) => get('shift-' + i + '-' + j)
  const value = (i: number, j: number) => shift(i, j).getAttribute('data-shift')
  assert.equal(await value(0, 1), '1')
  await shift(0, 1).focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('3')
  await page.waitForSelector('[data-id="shift-0-2"][data-shift="3"]')
  assert.equal(await value(0, 2), '3')
  assert.match(await page.innerText('.totals'), /268 hours/)
  await page.keyboard.press('Control+z')
  await page.waitForSelector('[data-id="shift-0-2"][data-shift="0"]')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowRight')
  assert(await shift(2, 3).evaluate((el) => el === document.activeElement))
  await page.keyboard.press('1')
  assert.equal(await value(2, 3), '4')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Enter')
  await get('dialog').waitFor()
  await page.keyboard.press('Escape')
  await get('dialog').waitFor({ state: 'detached' })
  assert(await shift(2, 2).evaluate((el) => el === document.activeElement))
  await page.keyboard.press('3')
  await get('next').click()
  await get('current').click()
  assert.equal(await value(2, 2), '3')
  await get('review').click()
  await get('publish').click()
  await get('receipt').waitFor()
  await get('return').click()
  await get('dialog').waitFor({ state: 'detached' })
  assert(await get('undo').isDisabled())
  assert.deepEqual(await runtimeErrors(page, worker.errors), [])
})
