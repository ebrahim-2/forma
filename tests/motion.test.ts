import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { PNG } from 'pngjs'
import { Store } from '../src/store.ts'
import { motionOperation } from '../src/motion.ts'
import { launch } from '../src/qa-browser.ts'
import { render } from '../src/render.ts'
import { sourceFrom } from '../src/validate.ts'

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'forma-motion-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const store = new Store(join(root, 'store'))
  const build = (out: string, args: Record<string, unknown>) =>
    motionOperation(store, 'motion', { out, ...args }, (path) => resolve(root, path))
  return { root, build, store }
}

test(
  'Rive runtime drives custom polygon art, input, rendered transitions and instant reduced states',
  { timeout: 60000 },
  async (t) => {
    const { build, store } = fixture(t)
    const scene = JSON.parse(readFileSync(new URL('../examples/motion/launch.json', import.meta.url), 'utf8'))
    const report = await build('launch', { scene })
    assert.equal(report.input.name, 'sent')
    assert.ok(report.proof?.reducedMatches)
    assert.ok(report.proof.changedPixels > 5000)
    assert.deepEqual(report.proof.states, ['Idle', 'On', 'Off'])
    assert.equal(report.proof.images.length, 5)
    const idle = PNG.sync.read(readFileSync(join(report.out, 'renders/idle.png')))
    const active = PNG.sync.read(readFileSync(join(report.out, 'renders/active.png')))
    assert.equal(idle.width, scene.width)
    assert.equal(active.height, scene.height)
    const sample = (10 * scene.width + 160) * 4
    assert.equal(idle.data.subarray(sample, sample + 3).toString('hex'), 'ffddac')
    assert.equal(active.data.subarray(sample, sample + 3).toString('hex'), 'a8dad9')
    const other = await build('copy', { scene, proof: 'skip' })
    assert.equal(other.proof, null)
    assert.deepEqual(store.list(), [])
    for (const path of report.assets) {
      const original = readFileSync(join(report.out, path))
      assert.deepEqual(original, readFileSync(join(other.out, path)))
      assert.ok(
        original.equals(readFileSync(new URL('../examples/motion/' + path, import.meta.url))),
        'Refresh example asset ' + path,
      )
    }
  },
)

test(
  'Embeddable switch compiles in Forma, responds to clicks and respects reduced motion',
  { timeout: 60000 },
  async (t) => {
    const { build } = fixture(t)
    const out = await build('switch', { preset: 'switch', color: '#1736ae' })
    assert.ok(out.proof?.reducedMatches)
    const files = Object.fromEntries(out.assets.map((file) => [file, readFileSync(join(out.out, file))]))
    const manifest = {
      id: 'motion-test',
      name: 'Nightfall',
      brief: 'Toggle day and night',
      platforms: ['web'],
      directions: [
        {
          id: 'sky',
          name: 'Sky',
          rationale: 'Change appearance',
          start: 'toggle/day',
          width: 380,
          height: 500,
          accent: '#1736ae',
          tokens: {},
        },
      ],
      screens: [
        {
          id: 'toggle',
          name: 'Toggle',
          direction: 'sky',
          flow: 'Theme',
          states: [{ id: 'day', name: 'Day', goal: 'Choose dark mode' }],
        },
      ],
    }
    const source = sourceFrom({
      ...files,
      'project.json': Buffer.from(JSON.stringify(manifest)),
      'App.tsx': Buffer.from(`
   import {useState} from 'react'
   import Motion from './motion/Motion'
   import asset from './motion/animation.riv'
   export default function Switch(){
    const [night,toggle]=useState(false)
    return <button aria-label="Night" aria-pressed={night} data-url={asset.slice(0,5)} onClick={()=>toggle(!night)}>
      <Motion active={night} />
    </button>
   }`),
    })
    const html = await render(source, { key: 'toggle/day' })
    const browser = await launch()
    t.after(() => browser.close())
    const page = await browser.newPage({ offline: true, reducedMotion: 'reduce' })
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.setContent(html)
    await page.locator('html[data-forma-ready]').waitFor()
    const button = page.getByRole('button', { name: 'Night' })
    assert.equal(await button.getAttribute('data-url'), 'data:')
    const sky = page.locator('svg rect').first()
    const fill = () => sky.evaluate((el) => getComputedStyle(el).fill)
    const day = await fill()
    await button.click()
    assert.equal(await fill(), 'rgb(23, 54, 174)')
    assert.equal(await page.evaluate(() => document.getAnimations().length), 0)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await button.click()
    await page.waitForFunction(() => document.getAnimations().length > 0)
    await page.evaluate(() =>
      Promise.all(document.getAnimations().map((animation) => animation.finished.then(() => true))),
    )
    assert.equal(await fill(), day)
    await button.click()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.waitForFunction(() => document.getAnimations().length === 0)
    assert.equal(await fill(), 'rgb(23, 54, 174)')
    assert.deepEqual(errors, [])
  },
)

test('Reject invalid or ambiguous motion recipes before touching output', async (t) => {
  const { build, root } = fixture(t)
  const base = { name: 'demo', width: 100, height: 100, durationMs: 160 }
  const dot = { name: 'dot', shape: 'ellipse', x: 50, y: 50, width: 40, height: 40, fill: '#123456' }
  await assert.rejects(build('bad', { scene: { ...base, layers: [dot] } }), /Animate at least/)
  const keys = [
    { at: 0.1, x: 55 },
    { at: 0.11, x: 56 },
  ]
  await assert.rejects(build('bad', { scene: { ...base, layers: [{ ...dot, keys }] } }), /separate frames/)
  await assert.rejects(build('bad', { color: 'url(https://invalid.invalid)' }))
  assert.equal(existsSync(join(root, 'bad')), false)
  for (const preset of ['confirm', 'bookmark']) {
    await build(preset, { preset, proof: 'skip' })
    await assert.rejects(build(preset, { preset, proof: 'skip' }), /new output directory/)
  }
})
