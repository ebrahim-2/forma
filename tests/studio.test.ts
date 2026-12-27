import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright'
import axe from 'axe-core'
import { Store } from '../src/store.ts'
import { serve } from '../src/server.ts'
import { base } from '../src/core.ts'
import { readSource } from '../src/validate.ts'
import { fixture } from '../scripts/scale.ts'
import { arrange, intersects } from '../ui/board-layout.ts'
import { sharedTasks } from '../ui/comparison.ts'

const all = { query: '', direction: '', flow: '' }
const wayfare = () => readSource(join(base, 'examples/wayfare'))

test('Screen connections preserve state identities, inbound and outbound connections across filters', () => {
  const { project: p } = wayfare()
  const layout = arrange(p, all)
  assert.equal(layout.lanes.length, 3)
  assert.equal(layout.items.length, 19)
  assert.equal(layout.index.size, layout.items.length)
  assert.equal(
    layout.links.length,
    p.screens.flatMap((s) => s.states).reduce((n, s) => n + (s.next?.length ?? 0), 0),
  )
  for (const edge of layout.links) {
    assert.ok(layout.incoming.get(edge.to.key)?.includes(edge))
    assert.ok(layout.outgoing.get(edge.from.key)?.includes(edge))
    assert.doesNotMatch(edge.route, /NaN|undefined/)
  }
  assert.equal(arrange(p, { ...all, query: 'Sold-out' }).items.length, 3)
  assert.equal(arrange(p, { query: 'sold-out', direction: 'map', flow: 'Book a stay' }).items.length, 1)
  const tasks = sharedTasks(p, p.directions)
  assert.ok(!tasks.some((t) => t.id === 'search/compare'))
  const compare = tasks.find((t) => t.id === 'checkout/sold-out')
  assert.deepEqual(Object.values(compare!.routes).sort(), [
    'guided-checkout/sold-out',
    'map-checkout/sold-out',
    'shortlist-checkout/sold-out',
  ])
})

test('Scale fixture wraps 300 states with bounded viewport work', () => {
  const board = arrange(fixture().project, all)
  assert.equal(board.index.size, 300)
  assert.equal(board.links.length, 500)
  assert.equal(board.lanes.length, 20)
  assert.equal(
    board.items.filter((i) => intersects(i, { x: -70, y: -70, width: 1580, height: 866 })).length,
    10,
  )
  assert.ok(board.links.some((edge) => edge.reverse))
})

test(
  'Studio compares tasks, inspects product evidence and follows filtered map links',
  { timeout: 60000 },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'forma-studio-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const store = new Store(root)
    store.create(wayfare(), 'sample')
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
    page.setDefaultTimeout(15000)
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await page.addInitScript({ content: axe.source })
    const auditStudio = async () => {
      const violations = await page.evaluate(async () => {
        const browserAxe = (window as unknown as { axe: typeof axe }).axe
        const audit = await browserAxe.run(document, {
          iframes: false,
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
        })
        return audit.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])
      })
      assert.deepEqual(violations, [])
    }
    await page.goto(app.origin)
    await button('Open Wayfare').waitFor()
    assert.equal(await page.locator('.designCanvas,iframe').count(), 0)
    await auditStudio()
    await button('Open Wayfare').click()
    // Unchecked projects still show actual artboards through limited live previews.
    await page
      .locator('.designCanvas [data-frame] .canvasImage[data-preview="static"] [data-ready]')
      .first()
      .waitFor()
    assert.equal(await button('Canvas').getAttribute('aria-current'), 'page')
    assert.equal(await page.locator('.designCanvas .pageSelect').count(), 4)
    assert.ok((await page.locator('.designCanvas iframe').count()) <= 4)
    await auditStudio()
    await button('Compare').click()
    const ready = page.locator('[data-ready]')
    await ready.nth(2).waitFor()
    await button('Blind comparison').click()
    assert.deepEqual(await page.locator('.designHead h2').allTextContents(), [
      'Option A',
      'Option B',
      'Option C',
    ])
    assert.equal(await page.locator('.recommend,.selectDir').count(), 0)
    await page.getByLabel('Compare the same task').selectOption('checkout/sold-out')
    await ready.nth(2).waitFor()
    const keys = await page
      .locator('iframe')
      .evaluateAll((frames) =>
        frames.map((frame) => new URL((frame as HTMLIFrameElement).src).searchParams.get('key')),
      )
    assert.equal(keys.filter((k) => k?.endsWith('checkout/sold-out')).length, 3)
    await auditStudio()
    await button('Blind comparison').click()
    await page.locator('.recommend').waitFor()
    await button('More').click()
    await button('Project brief').click()
    await auditStudio()
    await page.locator('.specLine summary').first().click()
    await page.locator('.specLine[open] .scopeLinks button').first().click()
    await ready.waitFor()
    await button('Why this state?').click()
    await page.getByRole('dialog').waitFor()
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    assert.equal(await page.locator('iframe').count(), 1)
    await button('More').click()
    await button('Screen connections').click()
    await page.locator('.wire').first().waitFor({ state: 'attached' })
    assert.equal(await page.locator('iframe').count(), 0)
    await auditStudio()
    await button('Larger previews').click()
    await button('120%').waitFor()
    const board = page.getByRole('region', { name: 'Screen board' })
    const pos = (await board.boundingBox())!
    await page.mouse.move(pos.x + 20, pos.y + 400)
    await page.mouse.down()
    await page.mouse.move(pos.x + 20, pos.y + 100, { steps: 6 })
    await page.mouse.up()
    assert.ok(await board.evaluate((el) => el.scrollTop > 200))
    await button('Fit width').click()
    await page.getByRole('searchbox').fill('sold-out')
    await page.locator('[data-count="3"]').waitFor()
    await page.locator('.tile .paths').first().click()
    await page.locator('dialog .listLink').first().click()
    await ready.waitFor()
    assert.ok(!(await page.getByLabel('Jump to screen').inputValue()).endsWith('sold-out'))
    await button('Compare').click()
    for (const width of [1200, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: width === 1200 ? 680 : 900 })
      await page.waitForFunction(() => document.documentElement.scrollWidth === innerWidth)
      const nav = await page.locator('.top nav').boundingBox()
      assert(nav && nav.height < 60)
      assert.deepEqual(await page.locator('.top nav button:visible').allInnerTexts(), [
        'Canvas',
        'Compare',
        'System',
      ])
      assert.equal(await page.locator('.top nav svg:visible').count(), 3)
      assert(
        await page
          .locator('.top')
          .evaluate((el) =>
            Array.from(el.children).every(
              (e, i, n) => !i || n[i - 1].getBoundingClientRect().right <= e.getBoundingClientRect().left,
            ),
          ),
      )
    }
    // A constrained browser still shows a desktop workspace, with scrolling.
    await page.setViewportSize({ width: 960, height: 620 })
    assert.equal(await page.locator('.studio').evaluate((el) => el.getBoundingClientRect().width), 1200)
    assert.deepEqual(errors, [])
  },
)
