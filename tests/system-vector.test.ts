import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { safeVector, SystemVector, vectorMarkup } from '../ui/system-vector.tsx'
import type { ElementSample } from '../ui/system-sample.tsx'
import { launch } from '../src/qa-browser.ts'
import { readIconPack } from '../src/icon-packs.ts'
import { iconSvg } from '../src/icon-catalog.ts'

const path = {
  tag: 'path',
  geometry: { d: 'M2 3l3-2.9h1Z' },
  fill: 'none',
  stroke: 'rgb(255, 255, 255)',
  strokeWidth: 1.75,
  lineCap: 'round',
  lineJoin: 'round',
  opacity: 0.6,
  fillOpacity: 1,
  strokeOpacity: 1,
}
const base = { box: [0, 0, 24, 16], width: 24, height: 16, shapes: [path] }

test('Sanitized static vector keeps geometry, opacity, line caps, transforms and original ink on copy', () => {
  const vector = safeVector({
    ...base,
    shapes: [{ ...path, matrix: [-1, 0, 0, 1, 24, 0], dashes: [2, 4], offset: -1 }],
  })
  assert(vector)
  const el = { vector } as ElementSample
  const node = renderToStaticMarkup(createElement(SystemVector, { el, size: 48 }))
  assert.match(node, /width="48" height="32"/)
  assert.match(node, /stroke="currentColor"/)
  const markup = vectorMarkup(el)
  assert.match(markup, /width="24" height="16" viewBox="0 0 24 16"/)
  assert.match(markup, /stroke="rgb\(255, 255, 255\)"/)
  assert.match(markup, /opacity="0.6"/)
  assert.match(markup, /stroke-linecap="round"/)
  assert.match(markup, /stroke-linejoin="round"/)
  assert.match(markup, /stroke-dasharray="2 4"/)
  assert.match(markup, /stroke-dashoffset="-1"/)
  assert.match(markup, /transform="matrix\(-1 0 0 1 24 0\)"/)
  assert.match(markup, /stroke-width="1.75"/)
  assert.equal(vectorMarkup({} as ElementSample), '')
})

test('Messages cannot inject shapes, paint URLs, attributes, source markup or unbounded geometry', () => {
  const bad = [
    { width: 0 },
    { height: Infinity },
    { height: 5e-324 },
    { box: new Array(4) },
    { box: [0, 0, -1, 12] },
    { box: [0, 0, 20, '" onload="attack()'] },
    { shapes: [] },
    { shapes: Array(97).fill(path) },
  ]
  for (const override of bad) assert.equal(safeVector({ ...base, ...override }), undefined)
  for (const item of [
    { tag: '__proto__' },
    { tag: 'script' },
    { tag: 'use' },
    { tag: 'foreignObject' },
    { geometry: { d: 'M 1 2"/><img src=x>' } },
    { geometry: { d: 'M' + '0'.repeat(33000) } },
    { fill: 'url(#paint)' },
    { stroke: 'url(https://invalid.test)' },
    { opacity: 4 },
    { matrix: [1, 0, 0, 1, NaN, 0] },
    { matrix: [1, 0, 0, 1, 2, 3, 'x'] },
    { dashes: new Array(49), offset: 0 },
  ])
    assert.equal(safeVector({ ...base, shapes: [{ ...path, ...item }] }), undefined)
  const vector = safeVector({
    ...base,
    shapes: [
      {
        ...path,
        onclick: 'bad()',
        style: 'bad',
        href: 'https://invalid.test',
        geometry: { ...path.geometry, onload: 'bad()' },
      },
    ],
  })
  assert(vector)
  assert.doesNotMatch(vectorMarkup({ vector } as ElementSample), /bad|onload|onclick|invalid/)
})

test('Browser probe preserves RTL reflections and bundled local geometry without resolving external links', async (t) => {
  const browser = await launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ offline: true })
  const probe = readFileSync(join(import.meta.dirname, '../src/system-probe.js'), 'utf8')
  const icon = iconSvg({ id: 'mail', icon: 'tabler:brand-mailgun' }, readIconPack('tabler'), {
    color: '#145a88',
  })
  const image = (svg: string) =>
    '<img width="24" height="24" src="data:image/svg+xml,' + encodeURIComponent(svg) + '"/>'
  await page.setContent(`<html data-forma-ready="test" data-forma-key="test"><body><main id="forma-root">
  <svg width="24" height="24" viewBox="0 0 24 24" style="transform:scaleX(-1)"><path d="M0 0L24 12L0 24Z" /></svg>
  ${image(icon)}
  ${image('<svg xmlns="http://www.w3.org/2000/svg"><use href="https://invalid.test/x"/></svg>')}
  </main></body></html>`)
  const icons = await page.evaluate(
    (probe) =>
      new Promise<unknown[]>((resolve) => {
        window.addEventListener('message', ({ data }) => {
          if (data.type === 'forma:system')
            resolve(
              data.elements
                .filter((e: { tag: string }) => e.tag === 'svg' || e.tag === 'img')
                .map((e: { vector: unknown }) => e.vector),
            )
        })
        const script = document.createElement('script')
        script.textContent = probe
        document.body.append(script)
      }),
    probe,
  )
  assert.equal(icons.length, 3)
  const mirror = safeVector(icons[0])
  assert.equal(mirror?.shapes[0].props.transform, 'matrix(-1 0 0 1 24 0)')
  const bundled = safeVector(icons[1])
  assert.equal(bundled?.ink, '#145a88')
  assert(bundled && bundled.shapes.length === 4)
  assert.doesNotMatch(vectorMarkup({ vector: bundled } as ElementSample), /href|defs|use|id=/)
  assert.equal(icons[2], undefined)
})
