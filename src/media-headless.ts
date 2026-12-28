import { join } from 'node:path'
import { build } from 'esbuild'
import type { Browser } from 'playwright'
import { parseMedia, type MediaDoc } from './media-model.ts'
import { launch } from './qa-browser.ts'

type Renderer = typeof import('./media-render.ts') & typeof import('./media-video.ts')
declare global {
  interface Window {
    FormaRenderer: Renderer
  }
}

// The intercepted HTTPS origin enables WebCodecs without a listener, local
// files or a network connection. No document content is evaluated as markup.
export async function mediaPage(browser: Browser) {
  const origin = 'https://media.forma.invalid/'
  const { outputFiles } = await build({
    stdin: {
      resolveDir: join(import.meta.dirname, '..'),
      contents: [
        'import "@fontsource-variable/geist/index.css"',
        'import "@fontsource-variable/outfit/index.css"',
        'export * from "./src/media-render.ts"',
        'export * from "./src/media-video.ts"',
      ].join('\n'),
    },
    bundle: true,
    write: false,
    target: 'safari16',
    minify: true,
    loader: { '.woff2': 'dataurl' },
    globalName: 'FormaRenderer',
    outdir: 'dist',
  })
  const scripts = new Map(outputFiles.map((file) => [origin + file.path.split('/').pop(), file.contents]))
  const page = await browser.newPage({ offline: true, serviceWorkers: 'block', acceptDownloads: false })
  await page.route('**/*', (route) => {
    const url = route.request().url()
    if (url === origin)
      return route.fulfill({
        contentType: 'text/html',
        headers: {
          'Content-Security-Policy':
            "default-src 'none'; script-src 'self'; style-src 'self'; img-src data:; font-src data:; media-src blob:",
        },
        body: '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/stdin.css"><script src="/stdin.js"></script>',
      })
    const asset = scripts.get(url)
    if (!asset) return route.abort('blockedbyclient')
    return route.fulfill({
      contentType: url.endsWith('.css') ? 'text/css' : 'text/javascript',
      body: Buffer.from(asset),
    })
  })
  await page.goto(origin)
  return page
}

export async function renderMedia(
  input: MediaDoc,
  format: 'png' | 'svg' | 'video',
  seconds: number,
): Promise<{ bytes: Buffer; extension: string }> {
  if (!['png', 'svg', 'video'].includes(format)) throw Error('Choose png, svg or video.')
  const doc = parseMedia(input)
  if (!Number.isFinite(seconds) || seconds < 0 || seconds > doc.duration)
    throw Error('Choose a time inside the timeline.')
  if (format === 'video' && !doc.duration) throw Error('Set a duration to export a movie.')
  const browser = await launch()
  try {
    const page = await mediaPage(browser)
    const file = await page.evaluateHandle(
      async ({ doc, format, seconds }) => {
        const renderer = window.FormaRenderer
        const images = await renderer.prepareMedia(doc)
        if (format === 'svg') return new Blob([renderer.exportSVG(doc, seconds)], { type: 'image/svg+xml' })
        if (format === 'png') return renderer.exportPNG(doc, seconds, images)
        return renderer.exportVideo(doc, images)
      },
      { doc, format, seconds },
    )
    const info = await file.evaluate((blob) => ({ size: blob.size, type: blob.type }))
    if (!info.size || info.size > 60 * 1024 * 1024) throw Error('Export a nonempty file up to 60 MiB.')
    const extension = format === 'video' ? (info.type === 'video/mp4' ? 'mp4' : 'webm') : format

    // Keep large files out of a single giant JSON message and allocate once.
    const bytes = Buffer.alloc(info.size)
    const chunk = 1024 * 1024
    for (let start = 0; start < info.size; start += chunk) {
      const data = await file.evaluate(
        (blob, { start, chunk }) =>
          new Promise<string>((resolve, reject) => {
            const reader = new FileReader()
            reader.onerror = () => reject(Error('Could not read the encoded media.'))
            reader.onload = () => resolve(String(reader.result).split(',')[1])
            reader.readAsDataURL(blob.slice(start, start + chunk))
          }),
        { start, chunk },
      )
      if (bytes.write(data, start, 'base64') !== Math.min(chunk, info.size - start))
        throw Error('Incomplete media export.')
    }
    return { bytes, extension }
  } finally {
    await browser.close()
  }
}
