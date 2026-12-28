import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { artStyles, subjects, drawSubject, renderArt } from '../src/illustration.ts'
import { artSpec, exportArt } from '../src/illustration-kit.ts'
import { creative } from '../src/creative.ts'
import { catalog } from '../src/assets-library.ts'
import { launch } from '../src/qa-browser.ts'

test(
  'Eight subjects round-trip as editable layers with three styles in both themes',
  { timeout: 30000 },
  async (t) => {
    const svg: string[] = []
    for (const subject of subjects)
      for (const style of artStyles)
        for (const theme of ['light', 'dark'] as const) {
          const options = { subject, style, primary: '#156787', accent: '#fd8b26' }
          const value = renderArt(options, theme)
          const custom = { ...options, subject: 'custom', layers: drawSubject(subject), source: 'Original' }
          assert.equal(renderArt(custom, theme), value)
          svg.push(value)
        }
    assert.equal(new Set(svg).size, 48)
    const browser = await launch()
    t.after(() => browser.close())
    const page = await browser.newPage({ offline: true })
    const errors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    await page.setContent(svg.join(''))
    const bounds = await page.locator('svg').evaluateAll((elements) =>
      elements.map((node) => {
        const { x, y, width, height } = (node as SVGSVGElement).getBBox()
        return { x, y, width, height }
      }),
    )
    assert.equal(bounds.length, 48)
    assert.ok(
      bounds.every(
        (b) =>
          b.x >= 0 &&
          b.y >= 0 &&
          b.width > 180 &&
          b.height > 150 &&
          b.x + b.width <= 360 &&
          b.y + b.height <= 244,
      ),
    )
    assert.deepEqual(errors, [])
  },
)

test('Illustration kit emits a reusable verified manifest and keeps custom data out of markup', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'illustration-export-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const out = join(dir, 'pack')
  const custom = {
    subject: 'custom',
    source: 'Studio',
    description: '<script>test</script>',
    background: 'solid',
    layers: [
      { path: 'M42 170 Q180 5 318 170 L42 170 Z', stroke: 'none', fill: 'primary' },
      { path: 'M42 171 H315', stroke: '#ce34ef' },
    ],
  }
  const result = exportArt(custom, out)
  const files = Object.fromEntries(
    readdirSync(result.directory).map((file) => [file, readFileSync(join(result.directory, file))]),
  )
  const index = catalog(files, { id: 'sample', revision: 'f'.repeat(40), kind: 'illustration' })
  assert.equal(index.total, 2)
  assert.deepEqual(index.issues, [])
  assert.deepEqual(
    index.items.map((item) => item.theme),
    ['dark', 'light'],
  )
  for (const item of index.items) {
    assert.equal(item.status, 'matched')
    assert.equal(item.source, 'Studio')
    assert.equal(item.license, null)
    assert.equal(item.subject, custom.description)
    const markup = files[item.path].toString()
    assert.doesNotMatch(markup, /<script>/)
    assert.match(markup, /stroke="#ce34ef"/)
    assert.match(markup, /<rect/)
  }
  assert.doesNotMatch(readFileSync(result.previewPath, 'utf8'), /<script>/)
  assert.deepEqual(JSON.parse(readFileSync(join(out, 'recipe.json'), 'utf8')), artSpec.parse(custom))
  assert.throws(() => exportArt(custom, out), /exists/)
  assert.throws(() => exportArt({ ...custom, source: undefined }, join(dir, 'invalid')), /origin/)
  assert.ok(!existsSync(join(dir, 'invalid')))
})

test('Reject malformed geometry and arbitrary text outside metadata before drawing', () => {
  for (const path of [
    '',
    'M1 4',
    'M3 2 L30 245',
    'M2 4 L361 2',
    'M2 4C2 3',
    'L2 4',
    'M1 1L2 3" onload="alert(1)',
    'M1 2 Z L10 12',
    'M1 2 L1.3.4 2',
  ])
    assert.throws(() => renderArt({ subject: 'custom', source: 'Original', layers: [{ path }] }))
  assert.throws(() => renderArt({ subject: 'custom' }))
  assert.throws(() => renderArt({ subject: 'finance', primary: 'url(https://example.test)' }))
  assert.throws(() =>
    renderArt({ subject: 'health', layers: [{ path: 'M2 4 L9 20', fill: 'url(#x)' }], source: 'Original' }),
  )
  assert.throws(() => renderArt({ subject: 'travel', external: 'test' }))
})

test('Creative generator picks a requested subject and preserves explicit landscape seeds', () => {
  const art = (variant: string) => creative({ kind: 'illustration', variant })
  assert.notDeepEqual(art('football'), art('coast'))
  assert.throws(() => art('spreadsheet'), /custom layers/)
  const soccer = art('soccer'),
    football = art('football')
  assert.ok(soccer.kind === 'illustration' && football.kind === 'illustration')
  assert.equal(soccer.svg, football.svg)
  assert.deepEqual(art('coast-stay'), art('stay'))
})
