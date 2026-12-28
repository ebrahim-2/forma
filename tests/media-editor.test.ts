import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, webkit } from 'playwright'
import { Store } from '../src/store.ts'
import { serve } from '../src/server.ts'
import { mediaRequest } from '../src/media-store.ts'
import { parseMedia, type MediaDoc } from '../src/media-model.ts'
import { templateDoc } from '../src/media-templates.ts'
import { screenReel } from '../src/media-reel.ts'
import { PNG } from 'pngjs'
import { resizeDoc } from '../ui/MediaInspector.tsx'

test('Static and movie documents reject invalid durations, assets and unbounded input', () => {
  const movie = templateDoc('phase', 'demo')
  const still = templateDoc('afterglow', 'dusk')
  assert.throws(() => parseMedia({ ...movie, duration: 0 }))
  assert.throws(() => parseMedia({ ...movie, width: 1001 }))
  assert.throws(() => parseMedia({ ...still, layers: new Array(257).fill(null) }))
  assert.throws(() =>
    parseMedia({
      ...still,
      layers: [{ kind: 'image', id: 'photo', name: 'Photo', src: 'data:image/png;base64,Zm9v' }],
    }),
  )
  const resized = resizeDoc(still, 600, 750)
  const path = resized.layers.find((x) => x.kind === 'path')!
  assert.equal(path.width, 600)
  assert.equal(path.pathWidth, 1200)
  assert.deepEqual(parseMedia(resized), resized)
})

test(
  'Offline studio edits, timeline, autosave, Codex conflicts, history and export',
  { timeout: 65000 },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'forma-studio-ui-'))
    t.after(() => rmSync(root, { force: true, recursive: true }))
    const app = await serve(new Store(root), 0)
    t.after(() => app.close())
    const browser = await (process.env.FORMA_CANVAS_ENGINE === 'webkit'
      ? webkit.launch()
      : chromium.launch({
          chromiumSandbox: true,
          ...(process.env.FORMA_CHROMIUM
            ? { executablePath: process.env.FORMA_CHROMIUM }
            : existsSync(chromium.executablePath())
              ? {}
              : { channel: 'chrome' }),
        }))
    t.after(() => browser.close())
    const p = await browser.newPage({ viewport: { width: 1200, height: 680 }, reducedMotion: 'reduce' })
    p.setDefaultTimeout(8000)
    const errors: string[] = []
    p.on('pageerror', (e) => errors.push(e.message))
    const files: string[] = []
    await p.route('**/*', (route) => {
      const url = new URL(route.request().url())
      if (url.origin !== app.origin) {
        errors.push(url.origin)
        return route.abort()
      }
      files.push(url.pathname)
      return route.continue()
    })
    const button = (name: string) => p.getByRole('button', { name, exact: true })
    const click = (name: string) => button(name).click()
    const settled = () => p.getByText(/^Saved locally · v/).waitFor()
    await p.goto(app.origin)
    await click('New project')
    await click('Graphic')
    await click('Create graphic')
    await click('Add text')
    const text = p.getByRole('textbox', { name: 'Text', exact: true })
    await text.fill('Summer nights')
    await click('Canvas settings')
    await click('Animate design')
    await click('Headline')
    await click('Add keyframe')
    await p.getByRole('slider', { name: 'Playhead' }).press('End')
    await click('Add keyframe')
    const x = p.getByLabel('X', { exact: true })
    await x.fill('400')
    await x.press('Enter')
    await settled()
    const id = new URL(p.url()).searchParams.get('media')!
    const read = () => mediaRequest(root, { op: 'read', id }) as { doc: MediaDoc; version: number }
    const { doc, version } = read()
    assert.equal(doc.layers[0].text, 'Summer nights')
    assert.equal(doc.layers[0].keyframes.length, 2)
    assert.equal(doc.layers[0].keyframes[1].x, 400)
    await click('Codex')
    const prompt = await p.getByLabel('Prompt for Codex').inputValue()
    assert(prompt.includes(doc.layers[0].id) && prompt.includes(id) && prompt.includes('--base ' + version))
    await click('Close')
    await click('Export')
    const [file] = await Promise.all([p.waitForEvent('download'), click('Save PNG')])
    assert(file.suggestedFilename().endsWith('.png'))
    await click('Close')
    assert(!files.includes('/media-video.js'))
    await p.reload()
    await click('Headline')
    assert.equal(await text.inputValue(), 'Summer nights')
    mediaRequest(root, { op: 'save', id, base: version, doc: { ...doc, title: 'A different window' } })
    await text.fill('My unsaved label')
    await click('Save a copy')
    await p.waitForURL((url) => url.searchParams.get('media') !== id)
    assert.equal(read().doc.title, 'A different window')
    assert.equal(read().doc.layers[0].text, 'Summer nights')
    await click('Headline')
    assert.equal(await text.inputValue(), 'My unsaved label')
    await text.fill('Version two')
    await p.getByText('Saved locally · v2').waitFor()
    await click('Local history')
    await p.locator('.mediaDialog button').filter({ hasText: 'v1' }).click()
    await click('Restore version')
    await p.getByText('Saved locally · v3').waitFor()
    await click('Headline')
    assert.equal(await text.inputValue(), 'My unsaved label')
    assert.deepEqual(errors, [])
  },
)

test('Screen reels produce timed local image and caption layers in the requested order', () => {
  const src = 'data:image/png;base64,' + PNG.sync.write(new PNG({ width: 30, height: 60 })).toString('base64')
  const intro = { src, width: 30, height: 60, caption: 'First' }
  const outro = { ...intro, caption: 'Done' }
  const doc = screenReel('test', 'Example', [intro, outro], 'Evergreen')
  assert.equal(doc.duration, 6)
  assert.deepEqual(
    doc.layers.filter((l) => l.kind === 'image').map((l) => [l.start, l.end, l.src]),
    [
      [0, 3, src],
      [3, 0, src],
    ],
  )
  assert.deepEqual(
    doc.layers.filter((l) => l.id.startsWith('caption')).map((l) => l.text),
    ['First', 'Done'],
  )
  assert.throws(() => screenReel('bad', 'Bad', [intro], 'Iris'))
  assert.throws(() => screenReel('bad', 'Bad', Array(7).fill(intro), 'Iris'))
})
