import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { PNG } from 'pngjs'
import { webkit } from 'playwright'
import { launch } from '../src/qa-browser.ts'
import { mediaLayer, parseMedia } from '../src/media-model.ts'
import { sampleLayer, visibleAt } from '../src/media-render.ts'
import { mediaPage, renderMedia } from '../src/media-headless.ts'

test('Layer channels interpolate independently, hold values and respect clip boundaries', () => {
  const layer = mediaLayer({
    id: 'block',
    name: 'Block',
    kind: 'rect',
    x: 10,
    start: 1,
    end: 6,
    keyframes: [
      { time: 1, x: 0, opacity: 0 },
      { time: 2, rotation: 90 },
      { time: 3, x: 80, easing: 'ease-in' },
      { time: 5, scale: 2, opacity: 1 },
    ],
  })
  assert.equal(visibleAt(layer, 0.9), false)
  assert.equal(visibleAt(layer, 1), true)
  assert.equal(visibleAt(layer, 6), false)
  assert.equal(visibleAt({ ...layer, hidden: true }, 2), false)
  assert.deepEqual(sampleLayer(layer, 2), { x: 10, y: 0, rotation: 90, opacity: 0.25, scale: 1.25 })
  assert.deepEqual(sampleLayer(layer, 5.5), { x: 80, y: 0, rotation: 90, opacity: 1, scale: 2 })
  assert.equal(sampleLayer(layer, 1).x, 0)
})

const still = parseMedia({
  id: 'poster',
  format: 'forma.media/1',
  title: 'Poster',
  width: 320,
  height: 180,
  duration: 0,
  layers: [],
})
test('The CLI fails before launching a browser on invalid format, time, movie or image', async () => {
  await assert.rejects(renderMedia(still, 'other' as 'png', 0), /Choose png/)
  await assert.rejects(renderMedia(still, 'svg', NaN), /timeline/)
  await assert.rejects(renderMedia(still, 'video', 0), /duration/)
  const image = mediaLayer({
    id: 'asset',
    kind: 'image',
    name: 'Asset',
    src: 'https://example.org/image.png',
  })
  await assert.rejects(renderMedia({ ...still, layers: [image] }, 'png', 0), /embedded/)
})

test(
  'Offline exports preserve vectors, local fonts and images, and encode decodable motion',
  { timeout: 45000 },
  async (t) => {
    const browser = process.env.FORMA_CANVAS_ENGINE === 'webkit' ? await webkit.launch() : await launch()
    t.after(() => browser.close())
    const page = await mediaPage(browser)
    await page.route('blob:https://media.forma.invalid/**', (route) => route.continue())
    const remote: string[] = []
    page.on('request', (req) => {
      if (/^https?:/.test(req.url())) remote.push(req.url())
    })
    const pixels = new PNG({ width: 2, height: 2 })
    pixels.data.fill(255)
    const src = 'data:image/png;base64,' + PNG.sync.write(pixels).toString('base64')
    const doc = parseMedia({
      ...still,
      duration: 1,
      fps: 24,
      background: '#000000',
      layers: [
        {
          id: 'box',
          name: 'Square',
          kind: 'rect',
          x: 0,
          y: 55,
          width: 80,
          height: 70,
          fill: '#ff0000',
          keyframes: [{ time: 1, x: 240 }],
        },
        { id: 'photo', name: 'Picture', kind: 'image', src, width: 40, height: 40, radius: 6 },
        {
          id: 'shape',
          name: 'Vector',
          kind: 'path',
          path: 'M0 0H10V10H0Z',
          fill: '#40ff20',
          x: 260,
          width: 60,
          height: 40,
          pathWidth: 10,
          pathHeight: 10,
          strokeWidth: 2,
        },
        {
          id: 'title',
          name: 'Title',
          kind: 'text',
          x: 0,
          y: 132,
          width: 320,
          height: 45,
          size: 14,
          fill: '#ffffff',
          text: 'Title <script> & "quotes"\nمرحبا',
        },
        { id: 'secret', name: 'Hidden', kind: 'text', text: 'Private text', hidden: true },
      ],
    })
    const graphics = await page.evaluate(async (doc) => {
      const r = window.FormaRenderer
      const images = await r.prepareMedia(doc)
      const svg = r.exportSVG(doc, 0.5)
      const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml')
      const png = await r.exportPNG(doc, 0.5, images)
      const image = await createImageBitmap(png)
      const ctx = document.createElement('canvas').getContext('2d')!
      ctx.canvas.width = image.width
      ctx.canvas.height = image.height
      ctx.drawImage(image, 0, 0)
      const rectangle = Array.from(ctx.getImageData(160, 90, 1, 1).data)
      const picture = Array.from(ctx.getImageData(20, 20, 1, 1).data)
      const vector = Array.from(ctx.getImageData(297, 20, 1, 1).data)
      image.close()
      return {
        valid: !parsed.querySelector('parsererror, script') && !svg.includes('Private text'),
        embedded: svg.includes('data:font/woff2;base64,') && svg.includes('data:image/png;base64,'),
        text: Array.from(parsed.querySelectorAll('text')).map((node) => node.textContent),
        rectangle,
        picture,
        vector,
        resized: parsed.querySelector('path')?.getAttribute('transform'),
        size: [ctx.canvas.width, ctx.canvas.height],
      }
    }, doc)
    assert.deepEqual(graphics, {
      valid: true,
      embedded: true,
      text: ['Title <script> & "quotes"', 'مرحبا'],
      rectangle: [255, 0, 0, 255],
      picture: [255, 255, 255, 255],
      vector: [64, 255, 32, 255],
      resized: 'scale(6 4)',
      size: [320, 180],
    })

    const movie = await page.evaluate(async (doc) => {
      const r = window.FormaRenderer
      const images = await r.prepareMedia(doc)
      const abort = new AbortController()
      const cancelled = await r
        .exportVideo(doc, images, {
          signal: abort.signal,
          onProgress() {
            abort.abort()
          },
        })
        .then(
          () => 'completed',
          (err) => err.name,
        )
      const progress: number[] = []
      const blob = await r.exportVideo(doc, images, {
        onProgress(fraction) {
          progress.push(fraction)
        },
      })
      const video = document.createElement('video')
      video.muted = true
      video.preload = 'auto'
      const url = URL.createObjectURL(blob)
      try {
        await new Promise<void>((resolve, reject) => {
          video.onerror = () => reject(Error('Undecodable movie'))
          video.onloadeddata = () => resolve()
          video.src = url
        })
        const ctx = document.createElement('canvas').getContext('2d')!
        const samples: number[] = []
        for (const time of [0.08, 0.92]) {
          await new Promise<void>((resolve, reject) => {
            video.onerror = () => reject(Error('Could not seek'))
            video.onseeked = () => resolve()
            video.currentTime = time
          })
          ctx.drawImage(video, 0, 0)
          samples.push(ctx.getImageData(40, 90, 1, 1).data[0], ctx.getImageData(260, 90, 1, 1).data[0])
        }
        return {
          cancelled,
          progress,
          type: blob.type,
          size: [video.videoWidth, video.videoHeight],
          duration: video.duration,
          samples,
        }
      } finally {
        URL.revokeObjectURL(url)
      }
    }, doc)
    assert.equal(movie.cancelled, 'AbortError')
    assert.match(movie.type, /^video\/(mp4|webm)$/)
    assert.deepEqual(movie.size, [320, 180])
    assert(Math.abs(movie.duration - 1) < 0.05)
    assert.equal(movie.progress.at(-1), 1)
    assert(movie.progress.every((fraction, i) => !i || fraction >= movie.progress[i - 1]))
    assert.deepEqual(
      movie.samples.map((red) => red > 180),
      [true, false, false, true],
    )
    assert.deepEqual(remote, [])
  },
)
