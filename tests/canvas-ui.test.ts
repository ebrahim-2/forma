import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execute, runCheck } from '../src/core.ts'
import { chromium } from 'playwright'
import { createSample } from '../src/samples.ts'
import { serve } from '../src/server.ts'
import { Store } from '../src/store.ts'

test(
  'Desktop canvas opens complete screens, plays a prototype, and shares pages, placements and comments with Codex',
  { timeout: 120000 },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'forma-canvas-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const store = new Store(root)
    const { id, revision } = await createSample(store, 'service')
    const qa = await runCheck(store, id, revision, [])
    assert(qa.ok && qa.cases.length === 12)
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
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    page.setDefaultTimeout(12000)
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const frame = (key: string) => page.locator('[data-frame="' + key + '"]')
    const selected = (key: string) => page.locator('.treeEntry[aria-current="true"][title$="' + key + '"]')
    const current = (name: string) =>
      page.locator('.pageSelect[aria-current="page"][aria-label="Page ' + name + '"]')
    const key = 'room-find/ready'
    const first = frame(key)
    const face = first.locator('.frameFace')
    const art = first.locator('img[data-canvas-ready]')
    const saved = () =>
      page.waitForResponse(
        (r) => new URL(r.url()).pathname === '/api/layout' && r.request().method() === 'POST',
      )
    await page.goto(app.origin + '/?id=' + id)
    await page.locator('.designCanvas').waitFor()
    await current('All screens').waitFor()
    await art.waitFor()
    await page.waitForFunction(
      () =>
        document.querySelector<HTMLImageElement>('[data-frame="room-find/ready"] img')?.naturalHeight === 780,
    )
    assert.equal(await art.evaluate((img) => getComputedStyle(img).objectFit), 'contain')
    assert.equal(await page.locator('iframe').count(), 0)

    // Fitting the whole page brings the other directions into the viewport.
    const initial = await face.boundingBox()
    assert(initial)
    await button('Fit page').click()
    await page.waitForFunction(
      (width) =>
        (document.querySelector('.frameFace')?.getBoundingClientRect().width ?? Infinity) < width * 0.75,
      initial.width,
    )
    await frame('match-done/ready').locator('img[data-canvas-ready]').waitFor()
    assert.equal(await page.locator('.designCanvas [data-frame]').count(), 12)
    await button('Minimap').click()
    const minimap = page.getByRole('img', { name: 'Canvas overview' })
    await minimap.waitFor()
    assert.equal(await minimap.locator('rect').count(), 13) // twelve frames and the viewport
    await button('Minimap').click()
    await minimap.waitFor({ state: 'detached' })

    // The same measured state is interactive in place, then returns to its saved design.
    await button('Page Floor plan').click()
    await current('Floor plan').waitFor()
    assert.equal(await page.locator('.treeEntry').count(), 4)
    await face.click()
    await selected(key).waitFor()
    await face.dblclick()
    const live = page.locator('.canvasImage[data-preview=live]')
    await live.locator('[data-ready]').waitFor()
    assert.equal(await page.locator('iframe').count(), 1)
    assert.equal(await live.locator('iframe').getAttribute('sandbox'), 'allow-scripts')
    const prototype = live.frameLocator('iframe')
    await prototype.locator('[data-id=review]').press('Enter')
    await prototype.locator('[data-id=guest]').waitFor()
    await button('Stop preview').click()
    await art.waitFor()
    assert.equal(await page.locator('iframe').count(), 0)

    // Pins need the true artboard coordinates, independent of the canvas transform.
    await button('Comment').click()
    await face.click({ trial: true })
    const anchor = await face.boundingBox()
    assert(anchor)
    await page.mouse.click(anchor.x + anchor.width * 0.35, anchor.y + anchor.height * 0.61)
    await page.getByLabel('Feedback').fill('Clarify when this table becomes available.')
    await button('Save comment').click()
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    const pin = store.summary(id).comments[0]
    assert.equal(pin.revision, revision)
    assert.equal(pin.anchor.key, key)
    assert.equal(pin.anchor.reference, qa.cases.find((c) => c.key === key)?.screenshot)
    assert(Math.abs(pin.anchor.x! - 0.35) < 0.025 && Math.abs(pin.anchor.y! - 0.61) < 0.025)

    // Search by a stable key, then use a filtered selection for a review page.
    await page.keyboard.press('Control+f')
    const search = page.getByRole('textbox', { name: 'Search artboards' })
    assert(await search.evaluate((node) => node === document.activeElement))
    await search.fill('room-conflict')
    assert.equal(await page.locator('.treeEntry').count(), 1)
    await search.press('Enter')
    await selected('room-conflict/ready').waitFor()
    await search.press('Escape')
    const pageName = 'Booking review'
    await button('New page').click()
    const dialog = page.getByRole('dialog')
    await dialog.getByPlaceholder('e.g. Booking review').fill(pageName)
    await dialog.getByLabel('Filter artboards').fill('room-')
    await button('Select all').click()
    const options = dialog.getByRole('checkbox')
    assert.equal(await options.count(), 4)
    await options.last().uncheck()
    const [create] = await Promise.all([saved(), button('Create page').click()])
    assert.equal(create.status(), 200, await create.text())
    await current(pageName).waitFor()
    const review = store.summary(id).layout!.pages[0]
    assert.equal(review.name, pageName)
    assert.deepEqual([...review.keys].sort(), [key, 'room-conflict/ready', 'room-review/ready'].sort())
    assert.equal(await page.locator('.treeEntry').count(), 3)
    await art.waitFor()

    // A label drag persists only this page's placement and preserves the source revision.
    const label = first.locator('.frameLabel')
    const before = await label.boundingBox()
    assert(before)
    const start = { x: before.x + before.width / 3, y: before.y + before.height / 2 }
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move(start.x + 32, start.y + 40, { steps: 8 })
    const [move] = await Promise.all([saved(), page.mouse.up()])
    assert.equal(move.status(), 200, await move.text())
    const reopened = new Store(root)
    const snapshot = reopened.summary(id)
    assert.equal(snapshot.revision, revision)
    assert.equal(snapshot.approvals.length, 0)
    const position = snapshot.layout!.positions.find((p) => p.key === key)
    assert(position && position.page === review.id && position.y > 0)
    const listing = (await execute(reopened, 'pages', { id, page: review.id, key })) as {
      items: { x: number; y: number; openComments: number }[]
    }
    assert.equal(listing.items[0].x, position.x)
    assert.equal(listing.items[0].y, position.y)
    assert.equal(listing.items[0].openComments, 1)
    await page.reload()
    await button('Page ' + pageName).click()
    await current(pageName).waitFor()
    await art.waitFor()
    assert.equal(await page.locator('.treeEntry').count(), 3)
    await button('Page Time ledger').click()
    await current('Time ledger').waitFor()
    await frame('book-find/ready').locator('img[data-canvas-ready]').waitFor()

    // Send a real revision-scoped focus command through the authoring interface.
    await execute(reopened, 'show', { id, revision, page: review.id, key })
    await button('Open view').click()
    await current(pageName).waitFor()
    await selected(key).waitFor()
    await page.locator('.framePanel code').filter({ hasText: key }).waitFor()

    // A review page is an arrangement, so removing it must leave the design
    // and the original pin in the project.
    await button('Page ' + pageName).hover()
    await button('Page options for ' + pageName).click()
    await button('Delete page').click()
    const [remove] = await Promise.all([
      saved(),
      dialog.getByRole('button', { name: 'Delete page', exact: true }).click(),
    ])
    assert.equal(remove.status(), 200, await remove.text())
    await current('All screens').waitFor()
    const final = reopened.summary(id)
    assert.equal(final.layout!.pages.length, 0)
    assert.equal(final.layout!.positions.length, 0)
    assert.equal(final.revision, revision)
    assert.equal(final.comments[0].id, pin.id)
    assert.deepEqual(errors, [])
  },
)
