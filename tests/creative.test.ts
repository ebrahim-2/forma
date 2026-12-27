import { test } from 'node:test'
import assert from 'node:assert/strict'
import { creative, contrast } from '../src/creative.ts'
import { launch } from '../src/qa-browser.ts'

test('semantic text and action colors keep readable contrast across dark, light and saturated brands', () => {
  assert.equal(contrast('#000000', '#ffffff'), 21)
  for (const theme of ['dark', 'light'] as const) {
    for (let i = 0; i < 125; i++) {
      const color =
        '#' +
        [1, 5, 25]
          .map((d) =>
            Math.round((Math.floor(i / d) % 5) * 63.75)
              .toString(16)
              .padStart(2, '0'),
          )
          .join('')
      const palette = creative({ kind: 'palette', color, theme })
      assert.ok('ratios' in palette && palette.ratios)
      for (const n of Object.values(palette.ratios)) assert.ok(n >= 4.5)
    }
  }
})

test('generators are repeatable and reject unsafe colors, arbitrary tags and unknown icons', () => {
  const brand = { kind: 'illustration', color: '#116456', variant: 'stay' } as const
  assert.deepEqual(creative(brand), creative(brand))
  assert.notDeepEqual(creative(brand), creative({ ...brand, variant: 'coast' }))
  assert.throws(() => creative({ ...brand, color: 'url(https://example.com)' }))
  assert.throws(() => creative({ ...brand, variant: '<script>' }))
  assert.throws(() => creative({ kind: 'icon', variant: 'missing' }))
  const type = creative({ kind: 'type', variant: 'compact' })
  assert.ok('tokens' in type && type.tokens)
  assert.ok('body' in type.tokens)
  assert.equal(type.tokens.body, '1rem')
})

test('native browser geometry verifies SVG outputs and reduced motion disables entrance effects', async (t) => {
  const browser = await launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ offline: true, reducedMotion: 'reduce' })
  const names = ['compass', 'route', 'table', 'bell', 'stay', 'seedling', 'hourglass', 'sun']
  const assets = [
    ...names.map((variant) => creative({ kind: 'icon', variant })),
    creative({ kind: 'illustration' }),
  ]
  const movement = creative({ kind: 'motion', variant: 'expressive' })
  assert.ok('css' in movement && movement.css)
  const markup = assets
    .map((a) => {
      assert.ok('svg' in a && a.svg)
      return a.svg
    })
    .join('')
  const errors: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  await page.setContent('<style>' + movement.css + '</style><div class="forma-enter">' + markup + '</div>')
  const geometry = await page.locator('svg').evaluateAll((nodes) =>
    nodes.map((node) => {
      const { width, height } = (node as SVGSVGElement).getBBox()
      return { width, height }
    }),
  )
  assert.equal(geometry.length, 9)
  assert.ok(geometry.every((n) => n.width >= 16 && n.height >= 12))
  assert.deepEqual(errors, [])
  const animation = () =>
    page.locator('.forma-enter').evaluate((node) => getComputedStyle(node).animationName)
  assert.equal(await animation(), 'none')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  assert.equal(await animation(), 'forma-enter')
})
