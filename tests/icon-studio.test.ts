import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright'
import { Store } from '../src/store.ts'
import { base } from '../src/core.ts'
import { readSource } from '../src/validate.ts'
import { serve } from '../src/server.ts'
import { assetOperation } from '../src/assets.ts'

test(
  'Icon studio loads families on demand and shares a usable set only on request',
  { timeout: 60000 },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'forma-icons-ui-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const store = new Store(root)
    const { id, revision } = store.create(readSource(join(base, 'examples/wayfare')), 'picker')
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
    const page = await browser.newPage({ viewport: { width: 1260, height: 800 } })
    page.setDefaultTimeout(8000)
    const errors: string[] = []
    const packs: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (request) => {
      const url = new URL(request.url())
      if (url.pathname.startsWith('/icons-')) packs.push(url.pathname)
    })
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const search = page.getByLabel('Search icons')
    const role = page.getByLabel('Icon role')
    const go = async () => {
      await page.goto(site.origin + '/?id=' + id)
      await button('System').click()
      assert.deepEqual(packs, [])
      await button('Icon studio').click()
      await button('home-01').waitFor()
    }
    await go()
    assert.deepEqual(packs, ['/icons-hugeicons.json'])
    await search.fill('ملعب')
    await button('football-pitch').click()
    await role.fill('venue')
    await button('Add to set').click()
    await search.fill('calendar')
    for (const name of ['Lucide', 'Tabler']) {
      await button(name).click()
      await button('calendar').click()
      await role.fill('booking-' + name.toLowerCase())
      await button('Add to set').click()
    }
    assert.equal(packs.length, 3)
    await button('Remove booking-lucide').click()
    await button('Custom').click()
    const grid = button('Draw on the 24 by 24 grid')
    for (const key of ['Enter', 'ArrowRight', 'Enter', 'ArrowDown', 'Enter']) await grid.press(key)
    await button('Undo').click()
    assert.match(await page.getByLabel('Path data').inputValue(), /^M\d+ \d+ L\d+ \d+$/)
    await page.getByLabel('Path data').fill('M2 5H22V19H2Z M12 5V19')
    await role.fill('court')
    await page.getByLabel('Icon stroke').selectOption('1.5')
    await button('Add to set').click()
    assert.equal(store.summary(id).comments.length, 0)
    const direction = page.getByLabel('System direction')
    const initial = await direction.inputValue()
    const other = store.summary(id).project.directions.find((d) => d.id !== initial)!
    await direction.selectOption(other.id)
    assert.equal(await button('Edit court').count(), 0)
    await direction.selectOption(initial)
    await button('Edit court').waitFor()
    packs.length = 0
    await go()
    await button('Edit venue').waitFor()
    await button('Share with Codex').click()
    await button('Shared').waitFor()
    const latest = store.summary(id)
    assert.equal(latest.revision, revision)
    assert.equal(latest.comments.length, 1)
    const [header, recipe] = latest.comments[0].body.split('\n')
    assert.equal(header, 'Forma icons · ' + initial)
    const result = await assetOperation(store, 'icons', { spec: JSON.parse(recipe) }, (name) => name)
    assert.ok('icons' in result && 'notices' in result && !('previewPath' in result))
    assert.deepEqual(
      result.icons.map((v) => v.id),
      ['venue', 'booking-tabler', 'court'],
    )
    assert.match(result.icons[2].svg, /stroke-width="1.5"/)
    assert.deepEqual(errors, [])
  },
)
