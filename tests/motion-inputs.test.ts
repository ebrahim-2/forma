import { previewComponent } from '../src/motion-react.ts'
import { sourceFrom } from '../src/validate.ts'
import { render } from '../src/render.ts'
import { launch } from '../src/qa-browser.ts'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { motionPresets, presetScene } from '../src/motion-presets.ts'
import { exportMotion } from '../src/motion.ts'

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sceneSchema, validateScene, type Layer, type Scene } from '../src/motion-scene.ts'
import { rive } from '../src/motion-rive.ts'
import { proveMotion } from '../src/motion-proof.ts'

const signals = (count: number): Scene => ({
  name: 'Channels',
  input: 'إشارة 1',
  width: 144,
  height: 64,
  durationMs: 280,
  layers: Array.from({ length: count }, (_, index): Layer => ({
    shape: 'rect',
    radius: 4,
    name: 'step-' + index,
    x: index * 28 + 15,
    y: 15,
    ...(index === 0 ? {} : { input: 'إشارة ' + (index + 1) }),
    width: 24,
    height: 24,
    fill: '#ff5555',
    keys: [{ at: 1, fill: '#113377', y: 49 }],
  })),
})

test(
  'Four independent inputs switch individual layers and reset in both Rive files',
  { timeout: 30000 },
  async () => {
    const scene = validateScene(sceneSchema.parse(signals(4)))
    const proof = await proveMotion(scene, rive(scene), rive(scene, true))
    assert.equal(proof.report.inputChanges.length, 4)
    assert.equal(proof.report.verifiedCombinations, 16)
    assert.ok(proof.report.inputChanges.every((r) => r.changedPixels > 900 && r.changedPixels < 1200))
    assert.equal(
      proof.report.changedPixels,
      proof.report.inputChanges.reduce((sum, r) => sum + r.changedPixels, 0),
    )
  },
)

test('Reject disconnected controls and excessive inputs', () => {
  assert.throws(() => validateScene(signals(5)), /four independent/)
  assert.throws(
    () => validateScene({ ...signals(2), input: 'unused', layers: signals(2).layers.slice(1) }),
    /Animate at least/,
  )
})

test('Milestones keeps exact endpoints across durations while sampling the timeline', async () => {
  const prove = (durationMs: number) => {
    const scene = { ...presetScene('steps'), durationMs }
    return proveMotion(scene, rive(scene), rive(scene, true))
  }
  const fast = await prove(100)
  const regular = await prove(400)
  assert.equal(fast.report.verifiedCombinations, 8)
  assert.deepEqual(fast.report.inputChanges, regular.report.inputChanges)
  assert.deepEqual(fast.images['active.png'], regular.images['active.png'])
  assert.deepEqual(fast.images['idle.png'], regular.images['idle.png'])
})

test('A single pixel differing by one channel level still fails the reduced motion proof', async () => {
  const scene = signals(2)
  scene.layers[0] = {
    name: 'pixel', shape: 'rect', x: 5.5, y: 5.5, width: 1, height: 1, fill: '#ff5555',
    keys: [{ at: 1, fill: '#113377' }],
  }
  const altered = structuredClone(scene)
  altered.layers[0].keys![0].fill = '#113378'
  await assert.rejects(proveMotion(scene, rive(scene), rive(altered, true)), /Reduced state differs for input/)
})

test(
  'Every preset exports a checked motion pack with a safe preview and a real binary',
  { timeout: 90000 },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'motion-packs-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    for (const preset of motionPresets) {
      const scene = presetScene(preset, '#271ff0')
      scene.name = '<script>alert("scene")</script>'
      const report = await exportMotion({ scene }, join(root, preset))
      assert.ok(report.proof?.reducedMatches)
      assert.ok(report.proof?.changedPixels)
      const preview = readFileSync(report.previewPath, 'utf8')
      assert.doesNotMatch(preview, /<script/)
      assert.match(preview, /&lt;script/)
      assert.equal(report.inputs.length, report.proof.inputChanges.length)
      const normal = readFileSync(join(report.out, 'motion/animation.riv'))
      const reduced = readFileSync(join(report.out, 'motion/reduced.riv'))
      assert.equal(normal.subarray(0, 4).toString(), 'RIVE')
      assert.ok(normal.length > reduced.length)
    }
  },
)

test(
  'Multi-input React companion respects independent states and OS reduced motion',
  { timeout: 30000 },
  async (t) => {
    const scene = signals(2)
    const source = sourceFrom({
      'project.json': readFileSync(new URL('../examples/motion/project.json', import.meta.url)),
      'Motion.tsx': Buffer.from(previewComponent(scene)),
      'App.tsx': Buffer.from(`import {useState} from 'react'
import Motion from './Motion'
export default function Demo(){
 const [one,toggle]=useState(false), [two,press]=useState(false)
 return <><button onClick={()=>toggle(!one)}>One</button><button onClick={()=>press(!two)}>Two</button>
 <Motion label="Steps" values={[one,two]}/></>
}`),
    })
    const browser = await launch()
    t.after(() => browser.close())
    const page = await browser.newPage({ offline: true, reducedMotion: 'reduce' })
    const html = await render(source, { key: 'postcard/draft' })
    await page.setContent(html)
    await page.locator('html[data-forma-ready]').waitFor()
    const fills = () =>
      page
        .getByLabel('Steps')
        .locator('rect')
        .evaluateAll((rects) => rects.map((rect) => getComputedStyle(rect).fill))
    const off = 'rgb(255, 85, 85)',
      on = 'rgb(17, 51, 119)'
    assert.deepEqual(await fills(), [off, off])
    await page.getByRole('button', { name: 'Two' }).click()
    assert.deepEqual(await fills(), [off, on])
    assert.equal(await page.evaluate(() => document.getAnimations().length), 0)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.getByRole('button', { name: 'One' }).click()
    await page.waitForFunction(() => document.getAnimations().length === 2)
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.then(() => true))))
    assert.deepEqual(await fills(), [on, on])
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.waitForFunction(() => document.getAnimations().length === 0)
    await page.getByRole('button', { name: 'Two' }).click()
    assert.deepEqual(await fills(), [on, off])
  },
)
