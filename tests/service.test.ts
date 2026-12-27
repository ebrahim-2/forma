import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createPage, launch, runtimeErrors } from '../src/qa-browser.ts'
import { compile, documentFor } from '../src/render.ts'
import { readSource } from '../src/validate.ts'
import { tables, available, resetMinutes, maxStart } from '../examples/service/service.ts'

test('Sera leaves a reset before each booking, with alternatives for every offered time', () => {
  const windowTable = tables.find((row) => row.number === 4)!
  assert.equal(resetMinutes, 15)
  assert(available(windowTable, 15, 45))
  assert(!available(windowTable, 15, 60))
  for (let arrival = 0; arrival <= maxStart; arrival += 15)
    for (const duration of [45, 60]) {
      for (const lost of tables) {
        const options = tables.filter((row) => available(row, arrival, duration, lost.number))
        assert(options.length > 0, `No recovery for ${arrival} + ${duration} after losing ${lost.number}`)
        for (const selected of options) {
          assert.notEqual(selected.number, lost.number)
          for (const [from, to] of selected.booked) assert(arrival >= to || arrival + duration + 15 <= from)
        }
      }
    }
})

test('Each Sera concept preserves the guest, interval and preferred visit length after a real interaction conflict', async (t) => {
  const source = readSource(fileURLToPath(new URL('../examples/service', import.meta.url)))
  const bundle = await compile(source)
  const browser = await launch()
  t.after(() => browser.close())
  for (const direction of source.project.directions) {
    const worker = await createPage(browser)
    try {
      const page = await worker.load(
        documentFor(source, { key: direction.start }, bundle),
        direction.width,
        direction.height,
        'light',
      )
      const get = (id: string) => page.locator('[data-id="' + id + '"]')
      const room = direction.id === 'room'
      const match = direction.id === 'match'
      assert.equal(await get('review').textContent(), 'Review Table 4')
      if (room) await get('time').press('ArrowRight')
      else await get('later').click()
      assert.equal(await get('review').textContent(), 'Review Table 4')
      await get('duration').selectOption('60')
      assert.notEqual(await get('review').textContent(), 'Review Table 4')
      if (match) {
        await get('area-booth').click()
        assert.equal(await get('review').textContent(), 'Review Table 8')
        await get('area-garden').click()
      } else {
        await get('table-4').click()
        await page.getByRole('status').getByText(/20:15/).waitFor()
        await get('table-3').click()
      }
      assert.equal(await get('review').textContent(), 'Review Table 3')
      await get('review').click()
      await get('guest').fill('مريم ناصر')
      const checkDetails = async () => {
        assert.equal(await get('interval').textContent(), '19:15 – 20:15')
        assert.equal(await get('stay').textContent(), '60 min')
      }
      await checkDetails()
      await get('confirm').click()
      await get('conflict').waitFor()
      await checkDetails()
      assert.equal(await get('name').textContent(), 'مريم ناصر')
      await get('alternative-0').click()
      assert.equal(await get('guest').inputValue(), 'مريم ناصر')
      await get('back').click()
      await get('review').waitFor()
      if (!match) assert.equal(await get('table-3').getAttribute('data-available'), 'false')
      await get('review').click()
      assert.notEqual(await get('confirm').textContent(), 'Reserve Table 3')
      await get('confirm').click()
      await get('done').waitFor()
      await checkDetails()
      assert.equal(await get('name').textContent(), 'مريم ناصر')
      await get('restart').click()
      assert.equal(await get('review').textContent(), 'Review Table 4')
      assert.deepEqual(await runtimeErrors(page, worker.errors), [])
    } finally {
      await worker.close()
    }
  }
})
