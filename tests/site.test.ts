import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright'
import { Store } from '../src/store.ts'
import { serve } from '../src/server.ts'
import { execute, base, preflight } from '../src/core.ts'
import { readSource } from '../src/validate.ts'
import axe from 'axe-core'

test(
  'Review site: inspect, pin, resume, revise, compare and export, without granting preview privileges',
  { timeout: 130000 },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'forma-site-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const store = new Store(root)
    const src = readSource(join(base, 'examples/wayfare'))
    const { id, revision } = store.create(src, 'one', await preflight(src))
    const roster = readSource(join(base, 'examples/roster'))
    store.create(roster, 'two')
    const sample: any = await execute(store, 'check', {
      id,
      revision,
      targets: [{ key: 'map-search/ready' }],
    })
    assert.equal(sample.ok, true)
    const app = await serve(store, 0)
    t.after(() => app.close())
    const { origin } = app
    assert.equal((await fetch(origin + '/api/projects')).status, 403)
    assert.equal((await fetch(origin + '/api/home')).status, 403)
    const html = await (await fetch(origin)).text()
    const secret = html.match(/name="forma" content="([a-f0-9]+)"/)?.[1]
    assert.ok(secret)
    const foreign = await fetch(origin + '/api/approve?id=' + id + '&revision=' + revision, {
      method: 'POST',
      body: JSON.stringify({ scope: 'direction:map' }),
      headers: {
        authorization: 'Bearer ' + secret,
        origin: app.previewOrigin,
        'content-type': 'application/json',
      },
    })
    assert.equal(foreign.status, 403)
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
    page.setDefaultTimeout(10000)
    const errors: string[] = []
    page.on('pageerror', (err) => errors.push(err.message))
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await page.addInitScript({ content: axe.source })
    await page.goto(origin + '/?id=wayfare')
    await page.locator('.designCanvas [data-frame]').first().waitFor()
    assert.equal(await button('Canvas').getAttribute('aria-current'), 'page')
    await page.waitForFunction(() =>
      [
        ...document.querySelectorAll<HTMLImageElement>(
          '.designCanvas [data-frame] .canvasImage img[data-canvas-ready]',
        ),
      ].some((image) => image.complete && image.naturalWidth > 0 && image.naturalHeight > 0),
    )
    await button('Compare').click()
    const ready = page.locator('[data-ready]')
    await ready.nth(2).waitFor()
    assert.equal(await ready.count(), 3)
    const accessibility = await page.evaluate(async () => {
      const audit = await (window as any).axe.run(document, {
        iframes: false,
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
      })
      return audit.violations.map((v: any) => [v.id, v.nodes.map((n: any) => n.target)])
    })
    assert.deepEqual(accessibility, [])
    const frame = page.frameLocator('iframe').first()
    const trip = frame.locator('[data-id="open-stay"]')
    // Playwright offsets clicks in transformed iframes by the unscaled child coordinates.
    const clickTrip = async () => {
      await trip.waitFor()
      const outer = await page.locator('iframe').first().boundingBox()
      const [x, y] = await trip.evaluate((el) => {
        const r = el.getBoundingClientRect()
        return [(r.x + r.width / 2) / innerWidth, (r.y + r.height / 2) / innerHeight]
      })
      await page.mouse.click(outer!.x + x * outer!.width, outer!.y + y * outer!.height)
    }
    await trip.waitFor()
    assert.equal(await page.locator('iframe').first().getAttribute('sandbox'), 'allow-scripts')
    assert.equal(
      await trip.evaluate(() => {
        try {
          return window.parent.document.title
        } catch {
          return 'protected'
        }
      }),
      'protected',
    )
    await trip.evaluate(() => parent.postMessage({ type: 'forma:approve', scope: 'direction:map' }, '*'))
    assert.equal(store.summary(id).approvals.length, 0)
    await button('Pin comment').click()
    await frame.locator('html[data-forma-picking]').waitFor()
    await clickTrip()
    await page.getByLabel('Feedback').fill('Make this action easier to spot.')
    await button('Save comment').click()
    await page.getByText('Comment queued for Codex').waitFor()
    const thread = store.summary(id).comments[0]
    assert.equal(thread.anchor.key, 'map-search/ready')
    assert.equal(thread.anchor.element, 'open-stay')
    assert.equal(thread.anchor.reference, sample.cases.items[0].screenshot)
    assert.ok(thread.anchor.x! >= 0 && thread.anchor.x! <= 1)
    await button('Comments').click()
    await page.getByText(thread.body).waitFor()
    await page.getByText('Saved state preview').click()
    await page.locator('.commentImage img').waitFor()
    await page.locator('dialog button.link').click()
    await page.locator('.pinmark').waitFor()
    await button('All directions').click()
    await ready.nth(2).waitFor()
    await button('Choose').first().click()
    await button('Choose direction').click()
    await button('Approve handoff').waitFor()
    const session = new Store(root)
    const summary: any = await execute(session, 'resume', { id })
    assert.equal(summary.comments[0].id, thread.id)
    assert.equal(summary.selected, 'map')
    await button('Expand Map first').click()
    await ready.first().waitFor()
    await trip.press('Enter')
    await page.waitForFunction(
      () =>
        document.querySelector<HTMLSelectElement>('[aria-label="Jump to screen"]')?.value ===
        'map-details/ready',
    )
    await button('Reset prototypes').click()
    await trip.waitFor()
    await button('Switch preview language').click()
    await frame.locator('html[dir=rtl]').waitFor()
    await button('Toggle preview theme').click()
    await frame.locator('html[data-theme=dark]').waitFor()
    await page.getByLabel('Preview text size').selectOption('1.25')
    await page.locator('iframe[src*="fontScale=1.25"]').waitFor()
    await trip.waitFor()
    await button('Pin comment').click()
    await frame.locator('html[data-forma-picking]').waitFor()
    await trip.press('Escape')
    await button('Pin comment').waitFor()
    await button('System').click()
    await page.getByText('Foundations').waitFor()
    await button('Components').click()
    await button('All directions').click()
    await page.locator('[data-component="primary-action"]').click()
    await page.locator('[data-component-usage]').nth(8).waitFor()
    assert.equal(await page.locator('[data-component-usage]').count(), 9)
    await button('More').click()
    await button('Implementation status').click()
    await page.locator('.record').nth(1).click()
    await page.getByText(/no app evidence/).waitFor()
    await button('Close').click()
    await button('Approve handoff').click()
    const next = structuredClone(src.project)
    next.directions[0].tokens.brand = '#493175'
    const draft: any = await execute(session, 'propose', {
      id,
      revision,
      request: 'new',
      message: 'New action color',
      files: { 'project.json': JSON.stringify(next) },
    })
    await execute(session, 'reply', {
      id,
      comment: thread.id,
      revision: draft.revision,
      note: 'Changed action color.',
      resolve: true,
    })
    await execute(session, 'review', { id, revision: draft.revision, note: 'Check the primary action.' })
    await button('Version history').filter({ hasText: 'v2' }).waitFor()
    await page.getByText(/A new version arrived/).waitFor()
    assert.ok(await page.getByRole('dialog').getByRole('button', { name: 'Approve handoff' }).isDisabled())
    assert.equal(store.summary(id).handoffApproved, false)
    await button('Cancel').click()
    await button('Version history').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Compare', exact: true }).click()
    await ready.nth(1).waitFor()
    assert.equal(await ready.count(), 2)
    await button('Close comparison').click()
    await button('Approve handoff').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Approve handoff' }).click()
    await page.getByText('Handoff approved').waitFor()
    const out = join(root, 'delivery')
    await execute(session, 'handoff', { id, revision: draft.revision, out })
    assert.equal(JSON.parse(readFileSync(join(out, 'handoff.json'), 'utf8')).selected, 'map')
    await button('More').click()
    await button('Screen connections').click()
    assert.equal(await page.locator('[data-count]').getAttribute('data-count'), '6')
    await page.getByRole('searchbox').fill('sold-out')
    await page.locator('[data-count="1"]').waitFor()
    await page.locator('.tileBody').click()
    await ready.first().waitFor()
    await page.setViewportSize({ width: 1200, height: 680 })
    await button('All directions').click()
    await ready.nth(2).waitFor()
    const boxes = await page
      .locator('.canvas > .design')
      .evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().toJSON()))
    assert.equal(boxes.length, 3)
    assert(boxes.every((box) => box.x >= 0 && box.right <= 1200 && box.bottom <= 680))
    assert(boxes.every((box, i) => !i || boxes[i - 1].right <= box.x))
    assert.equal(await page.getByRole('button', { name: 'Next preview' }).count(), 0)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth))
    await button('Project Wayfare').click()
    await button('Roster').click()
    await button('Project Roster').waitFor()
    await page.locator('.designCanvas [data-frame]').first().waitFor()
    assert.equal(await button('Canvas').getAttribute('aria-current'), 'page')
    await button('Preview').click()
    await ready.first().waitFor()
    assert.equal(await ready.count(), 1)
    assert.equal(store.summary('roster').selected, null)
    assert.deepEqual(errors, [])
  },
)
