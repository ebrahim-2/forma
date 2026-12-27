import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { PNG } from 'pngjs'

// Exercise the production component separately from the surrounding canvas,
// using predictable PNG requests and an untrusted sandbox fixture.
const bundle = () =>
  build({
    stdin: {
      resolveDir: join(import.meta.dirname, '..'),
      loader: 'tsx',
      contents: `
      import {createRoot} from 'react-dom/client'
      import {CanvasImage} from './ui/CanvasImage.tsx'
      import './ui/style.css'
      const root=createRoot(document.querySelector('#root'))
      const project={
        id:'test',directions:[{id:'posts',name:'Post',width:320,height:640}],
        screens:[{id:'post',direction:'posts',states:[{id:'edit'},{id:'done'}]}],
      }
      window.frameSet=(items)=>{
        root.render(items.map(({file,priority=true,live=false,revision='a',zoom=1},index)=>
          <div key={index} style={{position:'relative',width:320,height:640}}>
           <CanvasImage
            s={{project,revision,preview:'/sample'}}
            item={file?{key:'post/edit',screenshot:file+'.png',target:{width:320,height:640}}:undefined}
            width={320} height={640} frameKey="post/edit" name="Draft"
            zoom={zoom} priority={priority} live={live}
            onNavigate={key=>document.documentElement.dataset.last=key}/>
          </div>))
      }
    `,
    },
    jsx: 'automatic',
    bundle: true,
    write: false,
    outdir: 'out',
    define: { 'process.env.NODE_ENV': '"production"' },
  })

test(
  'Canvas artboards share uncropped images, isolate revisions, and limit static runtimes',
  { timeout: 65000 },
  async (t) => {
    const { outputFiles } = await bundle()
    const browser = await chromium.launch({
      chromiumSandbox: true,
      ...(process.env.FORMA_CHROMIUM
        ? { executablePath: process.env.FORMA_CHROMIUM }
        : existsSync(chromium.executablePath())
          ? {}
          : { channel: 'chrome' }),
    })
    t.after(() => browser.close())
    const page = await browser.newPage({ viewport: { width: 1400, height: 840 }, deviceScaleFactor: 1 })
    page.setDefaultTimeout(10000)
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    const png = new PNG({ width: 320, height: 640 })
    png.data.fill(255)
    const bytes = PNG.sync.write(png)
    const requests: string[] = []
    let release!: () => void, saturated!: () => void
    const proceed = new Promise<void>((done) => {
      release = done
    })
    const blocked = new Promise<void>((done) => {
      saturated = done
    })
    let running = 0,
      maximum = 0
    await page.route('http://forma.test/**', async (route) => {
      const url = new URL(route.request().url())
      if (url.pathname === '/api/png') {
        const file = url.searchParams.get('file')!
        requests.push(file)
        maximum = Math.max(maximum, ++running)
        if (running === 4) saturated()
        if (file.startsWith('hold')) await proceed
        running--
        return route.fulfill({
          contentType: 'image/png',
          body: file === 'broken.png' ? Buffer.from('bad png') : bytes,
        })
      }
      if (url.pathname === '/sample')
        return route.fulfill({
          contentType: 'text/html',
          body: `
      <button onclick="parent.postMessage({type:'forma:navigate',key:'post/done'},'*')">Send</button>
      <script>parent.postMessage({type:'forma:ready',key:'post/edit'},'*')</script>`,
        })
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><div id="root"></div>' })
    })
    await page.goto('http://forma.test')
    await page.addStyleTag({ content: outputFiles.find((f) => f.path.endsWith('.css'))!.text })
    await page.addScriptTag({ content: outputFiles.find((f) => f.path.endsWith('.js'))!.text })
    type Frame = { file?: string; priority?: boolean; live?: boolean; revision?: string; zoom?: number }
    const draw = (items: Frame[]) =>
      page.evaluate(
        (items) => (window as unknown as { frameSet: (frames: Frame[]) => void }).frameSet(items),
        items,
      )
    const complete = (height: number, count = 1) =>
      page.waitForFunction(
        ([height, count]) => {
          const images = Array.from(document.querySelectorAll<HTMLImageElement>('img[data-canvas-ready]'))
          return images.length === count && images.every((image) => image.naturalHeight === height)
        },
        [height, count],
      )
    await draw([{ file: 'cover' }, { file: 'cover' }])
    await complete(640, 2)
    assert.deepEqual(requests, ['cover.png'])
    const first = page.locator('img').first()
    assert.equal(await first.evaluate((img) => getComputedStyle(img).objectFit), 'contain')
    assert.equal(await page.locator('iframe').count(), 0)
    await draw([])
    await first.waitFor({ state: 'detached' })
    await draw([{ file: 'cover' }])
    await complete(640)
    assert.equal(requests.length, 1)
    await draw([{ file: 'cover', zoom: 0.2 }])
    await complete(320)
    await draw([{ file: 'cover' }])
    await complete(640)
    assert.equal(requests.length, 2)
    const initial = await first.getAttribute('src')
    await draw([{ file: 'cover', revision: 'b' }])
    await page.waitForFunction(
      (initial) => document.querySelector('img')?.src !== initial && !!document.querySelector('img'),
      initial,
    )
    await complete(640)
    assert.equal(requests.length, 3)
    const busy = Array.from({ length: 20 }, (_, i) => ({ file: 'hold' + i }))
    await draw(busy)
    await blocked
    assert.equal(maximum, 4)
    await draw([{ file: 'cover' }])
    await complete(640)
    release()
    await draw([{ file: 'broken' }, ...Array.from({ length: 10 }, () => ({}))])
    await page.locator('[data-preview=static] [data-ready]').nth(3).waitFor()
    assert.equal(await page.locator('iframe').count(), 4)
    assert.equal(requests.filter((r) => r.startsWith('hold')).length, 4)
    await draw([{ file: 'cover', live: true }])
    await page.locator('[data-preview=live] [data-ready]').waitFor()
    const frame = page.locator('iframe')
    assert.equal(await frame.count(), 1)
    assert.equal(await frame.getAttribute('sandbox'), 'allow-scripts')
    await page.frameLocator('iframe').getByRole('button', { name: 'Send' }).click()
    await page.waitForFunction(() => document.documentElement.dataset.last === 'post/done')
    await draw([{ file: 'cover' }])
    await complete(640)
    assert.equal(await frame.count(), 0)
    assert.deepEqual(errors, [])
  },
)
