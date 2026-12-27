import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { serve } from '../src/server.ts'
import { Store } from '../src/store.ts'
import { readSource } from '../src/validate.ts'
import { compile, documentFor } from '../src/render.ts'
import type { StyleSample } from '../ui/system-sample.tsx'

const base = join(import.meta.dirname, '..')
const key = 'map-search/ready'
type Harness = typeof window & {
  start: (theme: string, locale: string, key?: string) => Window
  samples: (StyleSample | null)[]
}
const fixture = `
export default function App({theme, locale}) {
  return <main style={{display:'flex',flexDirection:'column',gap:12,padding:10}}>
    <h1 style={{font:'600 24px/30px "DM Sans",sans-serif'}}>{locale}</h1>
    <button disabled data-id="reserve" data-component="action" data-variant="primary"
      style={{position:'absolute',left:20,top:230,width:160,height:40,padding:'1px 2px 3px 4px',borderRadius:10,
      backgroundColor:theme==='dark'?'#102030':'#aabbcc',boxShadow:'0 2px 8px rgba(0,0,0,.15)'}}>
      <svg width="16" height="16"><path d="M0 0L10 10"/></svg><span>Reserve</span>
    </button>
    <input type="password" defaultValue="PRIVATE" placeholder="Password" />
    <textarea aria-label="Address" defaultValue="PRIVATE" />
    <select><option>PRIVATE</option></select>
    <div role="textbox" contentEditable suppressContentEditableWarning><span>PRIVATE</span></div>
    <span hidden>PRIVATE</span><span style={{position:'absolute',top:9000}}>PRIVATE</span>
    {locale==='fr' && Array.from({length:300}, (_,i) => <span style={{position:'absolute',top:400}} key={i}>Row {i}</span>)}
  </main>
}`

// Keep the real preview origin, signed revision and CSP. Replace the parent
// application with this small harness to observe the sampler's actual output.
async function harness() {
  const result = await build({
    stdin: {
      resolveDir: base,
      loader: 'tsx',
      contents: `
      import {createRoot} from 'react-dom/client'
      import {flushSync} from 'react-dom'
      import {api} from './ui/transport'
      import {SystemSample} from './ui/system-sample'
      const root = createRoot(document.getElementById('root'))
      api('project?id=wayfare').then(({data:s}) => {
        window.samples = []
        window.start = (theme, locale, frameKey = 'map-search/ready') => {
          flushSync(() => root.render(<SystemSample {...{s,theme,locale,frameKey}} onSample={item => window.samples.push(item)} />))
          return document.querySelector('iframe')?.contentWindow
        }
      })
    `,
    },
    bundle: true,
    write: false,
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
  })
  return result.outputFiles[0].contents
}

test(
  'Style sampler measures sandboxed and portable artboards, omits values and tears down its single frame',
  { timeout: 60000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'forma-style-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const store = new Store(dir)
    const source = readSource(join(base, 'examples/wayfare'))
    source.files['App.tsx'] = Buffer.from(fixture)
    store.create(source, 'sample')
    const app = await serve(store, 0)
    t.after(() => app.close())
    const browser = await chromium.launch({
      chromiumSandbox: true,
      ...(process.env.FORMA_CHROMIUM
        ? { executablePath: process.env.FORMA_CHROMIUM }
        : existsSync(chromium.executablePath())
          ? {}
          : { channel: 'chrome' }),
    })
    t.after(() => browser.close())
    const page = await browser.newPage()
    page.setDefaultTimeout(16000)
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    const script = await harness()
    await page.route(app.origin + '/main.js', (route) =>
      route.fulfill({ contentType: 'application/javascript', body: Buffer.from(script) }),
    )
    await page.goto(app.origin)
    await page.waitForFunction(() => !!(window as Harness).start)
    const result = async (index: number): Promise<StyleSample | null> => {
      await page.waitForFunction((i) => (window as Harness).samples.length > i, index)
      await page.locator('iframe').waitFor({ state: 'detached' })
      return page.evaluate((i) => (window as Harness).samples[i], index)
    }
    const response = page.waitForResponse((r) => r.url().startsWith(app.previewOrigin))
    const sandbox = await page.evaluate(() => {
      const source = (window as Harness).start('dark', 'en')
      const data = { type: 'forma:system', key: 'map-search/ready', elements: [] }
      for (const mismatch of [
        { source: window },
        { origin: 'https://invalid.test' },
        { data: { ...data, key: 'other/ready' } },
        { data: { ...data, elements: Array(241) } },
      ]) {
        window.dispatchEvent(new MessageEvent('message', { source, origin: 'null', data, ...mismatch }))
      }
      return document.querySelector('iframe')?.getAttribute('sandbox')
    })
    assert.equal(sandbox, 'allow-scripts')
    const measured = await response
    assert.equal(measured.status(), 200)
    assert.match(measured.headers()['content-security-policy'], /sandbox allow-scripts/)
    const probe = readFileSync(join(base, 'src/system-probe.js'), 'utf8')
    const end = '</script></body></html>'
    const measuredDocument = await measured.text()
    assert(measuredDocument.endsWith(probe + end))
    assert.equal(measuredDocument.match(/<script nonce=/g)?.length, 1)
    const sample = await result(0)
    assert.equal(sample?.key, key)
    assert(!JSON.stringify(sample).includes('PRIVATE'))
    const find = (tag: string) => sample?.elements.find((e) => e.tag === tag)
    assert.equal(find('input')?.label, 'Password')
    assert.equal(find('textarea')?.label, 'Address')
    assert.equal(find('svg')?.width, 16)
    assert.equal(find('h1')?.font, 'DM Sans')
    assert.equal(find('h1')?.size, 24)
    assert.equal(find('main')?.gap, 12)
    const action = find('button')
    assert(action?.interactive && action.disabled)
    assert.deepEqual(
      [action.label, action.id, action.component, action.variant],
      ['Reserve', 'reserve', 'action', 'primary'],
    )
    assert.deepEqual([action.x, action.y, action.width, action.height, action.radius], [20, 230, 160, 40, 10])
    assert.deepEqual(action.padding, [1, 2, 3, 4])
    assert.equal(action.background, 'rgb(16, 32, 48)')
    assert.match(action.shadow, /8px/)

    const url = new URL(measured.url())
    url.searchParams.delete('measure')
    const request = (extra: string) =>
      page.request.get(url.href + extra, { headers: { 'sec-fetch-dest': 'iframe' } })
    const ordinary = await request('')
    assert.equal(ordinary.status(), 200)
    assert(!(await ordinary.text()).includes(probe))
    assert.equal((await request('&measure=0')).status(), 400)
    assert.equal((await request('&measure=1&extra=1')).status(), 400)

    // Same suffix insertion as native, against a portable document rendered
    // once with different defaults. Its query must still drive the sample.
    const portable = documentFor(source, { key, theme: 'dark' }, await compile(source), true)
    await page.route(app.previewOrigin + '/**', (route) =>
      route.fulfill({ contentType: 'text/html', body: portable.slice(0, -end.length) + probe + end }),
    )
    await page.evaluate(() => {
      ;(window as Harness).start('light', 'fr')
    })
    const resampled = await result(1)
    assert.equal(resampled?.elements.length, 240)
    assert.equal(resampled?.elements.find((e) => e.tag === 'h1')?.label, 'fr')
    assert.equal(resampled?.elements.find((e) => e.id === 'reserve')?.background, 'rgb(170, 187, 204)')

    // A hostile frame can send structured messages. No arbitrary style, markup
    // or unrecognized fields may be carried into the parent application.
    await page.evaluate((item) => {
      const source = (window as Harness).start('dark', 'fr')
      const extra = 'url(https://invalid.test/)'
      const unsafe = {
        ...item,
        label: '<img>',
        font: extra,
        shadow: extra,
        color: extra,
        background: extra,
        html: extra,
      }
      const data = {
        type: 'forma:system',
        key: 'map-search/ready',
        elements: [unsafe, { ...item, width: Infinity }],
      }
      window.dispatchEvent(new MessageEvent('message', { source, origin: 'null', data }))
    }, action)
    const guarded = await result(2)
    assert.equal(guarded?.elements.length, 1)
    assert(!JSON.stringify(guarded).includes('invalid.test'))
    assert.equal(guarded?.elements[0].label, 'img')
    await page.evaluate(() => {
      ;(window as Harness).start('light', 'en', 'missing/frame')
    })
    assert.equal(await result(3), null)
    assert.deepEqual(errors, [])
  },
)
