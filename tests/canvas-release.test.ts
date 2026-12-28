import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium, webkit, type Page } from 'playwright'
import { createSample } from '../src/samples.ts'
import { serve } from '../src/server.ts'
import { Store } from '../src/store.ts'
import { showProject } from '../src/desktop.ts'
import { status } from '../src/proposals.ts'
import { queryCanvas } from '../src/canvas-query.ts'
import { geometry } from '../src/canvas-geometry.ts'
import { workspacePages } from '../src/review-pages.ts'
import { fixture } from '../scripts/scale.ts'

const engine = process.env.FORMA_CANVAS_ENGINE === 'webkit' ? 'webkit' : 'chromium'
function create(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'forma-boards-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return new Store(root)
}
async function open(t: TestContext, store: Store, id: string) {
  const site = await serve(store, 0)
  t.after(() => site.close())
  const browser =
    engine === 'webkit'
      ? await webkit.launch()
      : await chromium.launch({
          chromiumSandbox: true,
          ...(process.env.FORMA_CHROMIUM
            ? { executablePath: process.env.FORMA_CHROMIUM }
            : existsSync(chromium.executablePath())
              ? {}
              : { channel: 'chrome' }),
        })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1200, height: 680 } })
  page.setDefaultTimeout(7000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  t.after(() => assert.deepEqual(errors, []))
  await page.goto(site.origin + '/?id=' + id)
  await page.locator('.canvasWindow').waitFor()
  return page
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function capture(page: Page, name: string) {
  const dir = process.env.FORMA_CANVAS_RESULTS
  if (!dir) return
  mkdirSync(dir, { recursive: true })
  await page.screenshot({ path: join(dir, engine + '-' + name + '.png') })
}

test('Canvas geometry matches the paginated agent query and preserves explicit overrides', (t) => {
  const store = create(t)
  const { id, revision } = store.create(fixture(), 'Large canvas')
  const before = store.summary(id)
  const expected = geometry(before.project, workspacePages(before.project)[0])
  const frames = expected.frames
  assert.equal(frames.length, 300)
  assert.equal(expected.sections.length, 10)
  const c = frames[4]
  store.layout(id, revision, {
    base: null,
    pages: [],
    positions: [0, 1].map((i) => ({ page: 'all', key: frames[i].key, x: c.x, y: c.y })),
  })
  const summary = store.summary(id)
  const { frames: after } = geometry(summary.project, workspacePages(summary.project, summary.layout)[0])
  assert.deepEqual(after[0].overlaps, [after[1].key])
  assert.deepEqual(after[1].overlaps, [after[0].key])
  assert.notEqual(after[4].y, c.y)
  assert.deepEqual(after[5], frames[5])
  for (let offset = 0; offset < 300; offset += 24) {
    const result = queryCanvas(summary, { page: 'all', offset })
    assert.equal(result.layout, summary.layout?.id)
    for (const item of result.items) {
      assert('x' in item)
      const rendered = after.find((f) => f.key === item.key)
      assert.equal(rendered?.x, item.x)
      assert.equal(rendered?.y, item.y)
      assert.equal(item.placement, rendered!.number <= 2 ? 'override' : 'automatic')
    }
  }
})

test(
  'Page operations target the visible row, undo locally and reject stale membership edits',
  { timeout: 60000 },
  async (t) => {
    const store = create(t)
    const { id, revision } = await createSample(store, 'service')
    const rows = Array.from({ length: 100 }, (_, i) => ({
      id: 'review:' + randomUUID(),
      name: 'Iteration ' + (i + 1),
      keys: ['room-review/ready'],
    }))
    store.layout(id, revision, { base: null, pages: rows, positions: [] })
    const page = await open(t, store, id)
    const name = page.getByPlaceholder('e.g. Booking review')
    for (const [width, height, n] of [
      [1200, 680, 20],
      [1440, 900, 100],
    ]) {
      await page.setViewportSize({ width, height })
      const row = button(page, 'Page Iteration ' + n)
      await row.click()
      await page.locator('.currentPage .pageSelect[aria-label="Page Iteration ' + n + '"]').waitFor()
      await row.hover()
      const box = await row.boundingBox()
      assert(box)
      await page.mouse.click(box.x + box.width - 15, box.y + box.height / 2)
      const menu = page.locator('.pageMenu')
      await menu.waitFor()
      const pos = await menu.boundingBox()
      assert(pos && pos.y >= 0 && pos.y + pos.height <= height && pos.x + pos.width <= width)
      assert.equal(
        await menu.evaluate((el) =>
          el.closest('.pageRow')?.querySelector('button')?.getAttribute('aria-label'),
        ),
        'Page Iteration ' + n,
      )
      await capture(page, 'menu-' + n)
      await button(page, 'Duplicate page').click()
      assert.equal(await name.inputValue(), 'Iteration ' + n + ' copy')
      await button(page, 'Cancel').click()
    }
    await button(page, 'Page options for Iteration 100').press('Enter')
    await button(page, 'Edit page').first().press('Enter')
    await name.fill('Selected by keyboard')
    await button(page, 'Save changes').click()
    await button(page, 'Page Selected by keyboard').waitFor()
    await button(page, 'Undo layout').click()
    await button(page, 'Page Iteration 100').waitFor()
    await page.keyboard.press('Control+Shift+z')
    await button(page, 'Page Selected by keyboard').waitFor()
    await button(page, 'Edit page').click()
    await name.fill('Stale rename')
    const base = store.summary(id).layout!
    const pages = [...base.pages]
    pages[99] = { ...pages[99], keys: [...pages[99].keys, 'room-find/ready'] }
    const other = store.layout(id, revision, { base: base.id, pages, positions: [] })
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await page.locator('.pageForm [role=alert]').waitFor()
    assert(await button(page, 'Save changes').isDisabled())
    await name.press('Enter')
    await button(page, 'Cancel').click()
    assert(await button(page, 'Undo layout').isDisabled())
    assert.deepEqual(store.summary(id).layout, other)
  },
)

test(
  'Fit page keeps identities, Explore preserves live input and stale camera bookmarks recover',
  { timeout: 60000 },
  async (t) => {
    const store = create(t)
    const { id, revision } = await createSample(store, 'service')
    const page = await open(t, store, id)
    await button(page, 'Fit page').click()
    await page.locator('.compactTitle').first().waitFor()
    assert.equal(await page.locator('.compactTitle').count(), 12)
    assert.equal(await page.locator('.sectionTitle').count(), 3)
    await capture(page, 'small')
    const target = page.locator('[data-frame="room-review/ready"] .frameFace')
    await button(page, 'Page Floor plan').click()
    await target.dblclick()
    const live = page.locator('.playingBoard iframe')
    const field = live.contentFrame().locator('[data-id=guest]')
    await button(page, 'More').click()
    assert.equal(await button(page, 'Follow Codex').getAttribute('aria-pressed'), 'false')
    await button(page, 'Follow Codex').click()
    await field.fill('Isolated test input')
    await button(page, 'More').click()
    assert.equal(await button(page, 'Follow Codex').getAttribute('aria-pressed'), 'true')
    await page.keyboard.press('Escape')
    await button(page, 'Follow Codex').waitFor({ state: 'hidden' })
    assert.equal(await field.inputValue(), 'Isolated test input')
    const show = showProject(store, id, revision, 'direction:room', 'room-review/ready')
    const visible = page.waitForResponse((response) => {
      const request = response.request()
      return request.url().includes('/api/receipt') && request.postDataJSON()?.status === 'visible'
    })
    await button(page, 'Open view').waitFor()
    assert.equal(await field.inputValue(), 'Isolated test input')
    await button(page, 'Open view').click()
    assert.equal((await visible).status(), 200)
    const receipt = status(store, id, { nonce: show.nonce }).requests[0]
    assert.equal(receipt.status, 'visible')
    assert.equal(receipt.visible.key, 'room-review/ready')
    assert.equal(await field.inputValue(), 'Isolated test input')
    await button(page, 'Explore current screen').click()
    await page.locator('.framePanel').waitFor()
    assert.equal(await field.inputValue(), 'Isolated test input')
    await capture(page, 'live')
    await page.keyboard.press('Escape')
    await page.locator('.framePanel').waitFor({ state: 'detached' })
    assert.equal(await field.inputValue(), 'Isolated test input')
    await button(page, 'Comment').click()
    await button(page, 'Comment').click()
    assert.equal(await field.inputValue(), 'Isolated test input')
    await button(page, 'Ask about an element').click()
    await page.locator('.playingBoard .device.picking').waitFor()
    await live.contentFrame().locator('html[data-forma-picking]').waitFor()
    // Chromium automation can ignore the transformed iframe when hit testing.
    // Click the field at its visual center using the actual player scale.
    const box = await live.boundingBox()
    assert(box)
    const point = await field.evaluate(el => {
      const rect = el.getBoundingClientRect()
      return { x: (rect.left + rect.width / 2) / innerWidth, y: (rect.top + rect.height / 2) / innerHeight }
    })
    await page.mouse.click(box.x + box.width * point.x, box.y + box.height * point.y)
    await page.getByRole('dialog', { name: 'Ask Codex' }).waitFor()
    const text = await page.locator('.agentSheet').innerText()
    assert.match(text, /guest/)
    assert(!text.includes('Isolated test input'))
    await button(page, 'Close').click()
    assert.equal(await field.inputValue(), 'Isolated test input')
    await button(page, 'Stop preview').click()
    await button(page, 'Page Time ledger').click()
    await page.evaluate(
      (id) =>
        localStorage.setItem(
          'forma.camera.v1.' + id + ':direction:room',
          JSON.stringify({ x: 100000, y: 100000, zoom: 1 }),
        ),
      id,
    )
    const request = showProject(store, id, revision, 'direction:room')
    await page.locator('.canvasWindow[data-nonce="' + request.nonce + '"]').waitFor()
    await target.waitFor()
    await target.click()
    await page.locator('.framePanel').waitFor()
    await page.locator('[data-frame="room-find/ready"] .frameFace').click({ modifiers: ['Shift'] })
    await page.getByText('2 selected', { exact: true }).waitFor()
    assert.equal(await page.locator('.activeBoard').count(), 2)
    await button(page, 'Ask Codex').click()
    await page.getByText(/2 states in scope/).waitFor()
    await button(page, 'Close').click()
    await button(page, 'Create page').click()
    assert.equal(await page.locator('.pagePicker input:checked').count(), 2)
    await button(page, 'Cancel').click()
    await page.keyboard.press('Control+k')
    const find = page.getByLabel('Search project')
    await find.fill('book-find')
    await find.press('Enter')
    await page.locator('.canvasWindow[data-page="direction:book"][data-key="book-find/ready"]').waitFor()
  },
)

test(
  '300-state canvas limits mounted controls, groups journeys and supports long keyboard jumps',
  { timeout: 60000 },
  async (t) => {
    const store = create(t)
    const { id } = store.create(fixture(), 'Large canvas')
    const page = await open(t, store, id)
    assert((await page.locator('.treeEntry').count()) < 30)
    await button(page, 'Fit page').click()
    await page.locator('.flowLandmark').first().waitFor()
    assert.equal(await page.locator('.flowLandmark').count(), 10)
    assert.equal(await page.locator('.artboard').count(), 0)
    assert((await page.locator('.canvasStage button').count()) < 30)
    await capture(page, 'large')
    await page.locator('.flowLandmark button').last().click()
    await page.locator('[data-frame="team-100/unavailable"]').waitFor()
    await page.locator('.treeEntry').first().press('End')
    await page.locator('.treeEntry[title$="team-100/unavailable"]:focus').press('Enter')
    await page.locator('.framePanel').waitFor()
    await capture(page, 'jump')
    await button(page, 'New page').click()
    assert((await page.locator('.pagePicker label').count()) < 30)
    await page.getByLabel('Filter artboards').fill('team-100')
    assert.equal(await page.locator('.pagePicker label').count(), 3)
    assert.match(await page.locator('.pagePicker label').nth(1).innerText(), /Team 100 · Empty/)
  },
)
