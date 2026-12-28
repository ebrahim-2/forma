import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { chromium, webkit } from 'playwright'
import { History, Mic, ChevronLeft, type LucideIcon } from 'lucide-react'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { serve } from '../src/server.ts'
import { Store } from '../src/store.ts'
import { readSource } from '../src/validate.ts'

const fixture = `
  import { History, Mic, ChevronLeft } from 'lucide-react'
  import badge from './badge.svg'
  export default function App({theme}) {
    return <main style={{padding:16, background:'#202837'}}>
      <button data-id="history" aria-label="History"
        style={{color:theme === 'dark' ? '#00ffcc' : '#ffffff',background:'transparent'}}>
        <History />
      </button>
      <button data-id="voice" aria-label="Voice"><Mic /></button>
      <ChevronLeft size={18} />
      <svg aria-label="Signal" viewBox="0 0 40 32" width="40" height="32">
        <g transform="translate(3 2)" fill="#2166ab">
          <rect width="28" height="24" rx="3" />
          <circle cx="14" cy="12" r="7" fill="#ff9911" />
        </g>
      </svg>
      <img alt="Badge" src={badge} width="22" height="22" />
      <svg width="24" height="24" viewBox="0 0 24 24">
        <foreignObject width="24" height="24"><div data-untrusted="yes">Unexpected</div></foreignObject>
      </svg>
    </main>
  }
`

// Check against this installation's actual geometry without pinning a Lucide release.
function iconPaths(icon: LucideIcon) {
  return Array.from(renderToStaticMarkup(createElement(icon)).matchAll(/<path d="([^"]+)"/g), (m) => m[1])
}

test(
  'System renders live project icons without any screenshot and copies standalone SVG',
  { timeout: 60000 },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'forma-vector-ui-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const store = new Store(root)
    const source = readSource(join(import.meta.dirname, '../examples/service'))
    source.files['App.tsx'] = Buffer.from(fixture)
    source.files['badge.svg'] = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 22 22"><polygon points="0,20 11,2 22,20" fill="#028470"/></svg>',
    )
    // Intentionally do not run a screen check or create any PNGs.
    const { id, revision } = store.create(source, 'Vectors')
    const site = await serve(store, 0)
    t.after(() => site.close())
    const browser =
      process.env.FORMA_WEBKIT === '1'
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
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(12000)
    await page.goto(site.origin + '/?id=' + id)
    // Capture the copied value inside this disposable page, leaving the system clipboard intact.
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          async writeText(text: string) {
            document.documentElement.dataset.copied = text
          },
        },
      })
    })
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
    await click('System')
    const measured = page.locator('.specSource[data-measured=true]')
    await measured.waitFor()
    const vector = 'svg[data-system-vector]'
    const overview = page.locator('.specControlOverview')
    assert.equal(await overview.locator('img').count(), 0)
    assert.equal(await overview.locator(vector).count(), 5)
    await click('Icons & controls')
    const icons = page.locator('.specIcons')
    const shapes = icons.locator(vector)
    const controls = page.locator('.specControl')
    assert.equal(await shapes.count(), 5)
    assert.equal(await controls.locator(vector).count(), 2)
    assert.equal(
      await page.locator('.specIcons img,.specControl img,[data-untrusted],.specIcons foreignObject').count(),
      0,
    )
    const paths = await shapes.evaluateAll((nodes) =>
      nodes.map((node) => Array.from(node.querySelectorAll('path'), (p) => p.getAttribute('d'))),
    )
    for (const icon of [History, Mic, ChevronLeft]) {
      const d = iconPaths(icon)
      assert.ok(d.length && paths.some((row) => JSON.stringify(row) === JSON.stringify(d)))
    }
    assert.deepEqual(
      await controls
        .locator(vector)
        .first()
        .locator('path')
        .evaluateAll((nodes) => nodes.map((p) => p.getAttribute('d'))),
      iconPaths(History),
    )
    const signal = icons.locator('svg[viewBox="0 0 40 32"]')
    assert.equal(
      await signal.locator('rect').evaluate((el) => getComputedStyle(el).fill),
      'rgb(33, 102, 171)',
    )
    assert.equal(
      await signal.locator('circle').evaluate((el) => getComputedStyle(el).fill),
      'rgb(255, 153, 17)',
    )
    const imported = icons.locator('svg[viewBox="0 0 22 22"] polygon')
    assert.equal(await imported.getAttribute('points'), '0,20 11,2 22,20')
    const size = page.getByRole('combobox', { name: /Preview size/i })
    const history = icons.getByRole('button', { name: 'Locate History', exact: true })
    assert.equal(await history.locator(vector).getAttribute('width'), '24')
    await size.selectOption('64')
    assert.equal(await history.locator(vector).evaluate((el) => el.getBoundingClientRect().width), 64)
    assert.equal(await history.locator(vector).getAttribute('viewBox'), '0 0 24 24')
    const firstStroke = () =>
      shapes
        .first()
        .locator('path')
        .first()
        .evaluate((el) => getComputedStyle(el).stroke)
    assert.notEqual(await firstStroke(), 'rgb(255, 255, 255)')
    await icons
      .getByRole('button', { name: /Copy SVG/i })
      .first()
      .click()
    const copy = await page.evaluate(() => {
      const value = document.documentElement.dataset.copied ?? ''
      const svg = new DOMParser().parseFromString(value, 'image/svg+xml').documentElement
      return {
        namespace: svg.namespaceURI,
        width: svg.getAttribute('width'),
        stroke: svg.querySelector('path')?.getAttribute('stroke'),
        viewBox: svg.getAttribute('viewBox'),
        paths: Array.from(svg.querySelectorAll('path'), (p) => p.getAttribute('d')),
        safe: !svg.querySelector('script,image,foreignObject,style,use,[onload],[href]'),
      }
    })
    assert.deepEqual(copy, {
      namespace: 'http://www.w3.org/2000/svg',
      width: '24',
      stroke: 'rgb(255, 255, 255)',
      viewBox: '0 0 24 24',
      paths: iconPaths(History),
      safe: true,
    })
    await click('Original colors')
    assert.equal(await firstStroke(), 'rgb(255, 255, 255)')
    await click('Toggle sample theme')
    await measured.filter({ hasText: 'dark' }).waitFor()
    assert.equal(await firstStroke(), 'rgb(0, 255, 204)')
    assert.equal(await page.locator('iframe').count(), 0)
    await history.click()
    const start = source.project.directions[0].start
    assert.equal(await page.getByLabel('Jump to screen').inputValue(), start)
    assert.equal(store.summary(id).revision, revision)
    assert.deepEqual(errors, [])
  },
)
