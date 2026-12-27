// Run with: node --import tsx scripts/navigation-scale.ts [output.json]
// Measure the actual studio UI in a fresh Chromium context at each size. The
// board contents are synthetic. No QA results are written for these boards.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { arch, cpus, platform, release, tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Browser } from 'playwright'
import { check } from '../src/qa.ts'
import { serve } from '../src/server.ts'
import { Store } from '../src/store.ts'
import { sourceFrom } from '../src/validate.ts'
import { fixture } from './scale.ts'

const sizes = [12, 300, 1000]
const viewport = { width: 1376, height: 870 }
const key = (i: number) => 'team-' + String(i + 1).padStart(3, '0')

function corpus(count: number) {
  const { project, files } = fixture()
  const teams = Math.ceil(count / 3)
  project.id = 'canvas-' + count
  project.name = 'Navigation sample ' + count
  project.brief = 'Measure navigation through a controlled board of ' + count + ' states.'
  project.screens = Array.from({ length: teams }, (_, i) => {
    const sample = project.screens[i % project.screens.length]
    return {
      ...sample,
      id: key(i),
      name: 'Team ' + (i + 1),
      flow: 'Department ' + (1 + Math.floor(i / 10)),
      states: sample.states.slice(0, count - i * 3).map(({ next: _, ...state }) => state),
    }
  })
  files['project.json'] = Buffer.from(JSON.stringify(project))
  return sourceFrom(files)
}

function summarize(intervals: number[]) {
  const sorted = [...intervals].sort((a, b) => a - b)
  const at = (n: number) => Number(sorted[Math.ceil(sorted.length * n) - 1].toFixed(2))
  return {
    n: sorted.length,
    medianMs: at(0.5),
    p95Ms: at(0.95),
    maxMs: at(1),
    above20ms: sorted.filter((ms) => ms > 20).length,
    above33ms: sorted.filter((ms) => ms > 33).length,
  }
}

// Sample only our browser processes. Summed RSS can double-count shared pages.
async function sampleBrowser(browser: Browser) {
  if (platform() !== 'darwin') return () => undefined
  const session = await browser.newBrowserCDPSession()
  const exec = promisify(execFile)
  let peakMiB = 0,
    samples = 0,
    busy = false,
    stopped = false
  async function sample() {
    if (busy || stopped) return
    busy = true
    try {
      const { processInfo } = await session.send('SystemInfo.getProcessInfo')
      const ids = processInfo.map((p) => p.id).join(',')
      const { stdout } = await exec('/bin/ps', ['-p', ids, '-o', 'rss='])
      const total = stdout
        .trim()
        .split(/\s+/)
        .reduce((sum, n) => sum + Number(n), 0)
      if (total > 0) {
        peakMiB = Math.max(peakMiB, Math.round(total / 1024))
        samples++
      }
    } catch {
      // A short-lived renderer may exit before ps observes its process ID.
    } finally {
      busy = false
    }
  }
  void sample()
  const timer = setInterval(sample, 200)
  return () => {
    stopped = true
    clearInterval(timer)
    return samples ? { peakMiB, samples } : undefined
  }
}

async function run(
  browser: Browser,
  launchStart: number,
  origin: string,
  source: ReturnType<typeof corpus>,
  images: Map<string, Buffer>,
) {
  const { project } = source
  const cases = project.screens.flatMap((screen) =>
    screen.states.map((state) => {
      const key = screen.id + '/' + state.id
      return {
        key,
        target: { key, locale: 'en', theme: 'light', width: 390, height: 640, fontScale: 1 },
        screenshot: screen.id + '-' + state.id + '.png',
        status: 'unmeasured',
        findings: [],
      }
    }),
  )
  const last = cases.at(-1)!.key
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.setDefaultTimeout(15000)
  try {
    // Preserve production page/layout reads and the image decode pipeline. The
    // benchmark-only client maps each state to a distinct URL backed by one of
    // three real renders. No screenshots or report metadata enter the store.
    await page.route('**/api/project?*', async (route) => {
      const response = await route.fetch()
      if (response.status() === 304) return route.fulfill({ response })
      const data = await response.json()
      data.report = {
        ok: false,
        renderer: 'navigation-fixture',
        scope: 'subset',
        cases,
        findings: [],
        groups: [],
      }
      await route.fulfill({ response, json: data })
    })
    let downloads = 0
    await page.route('**/api/png?*', async (route) => {
      const name = new URL(route.request().url()).searchParams.get('file')!
      const bytes = images.get(name.split('-').at(-1)!.replace('.png', ''))
      assert(bytes)
      downloads++
      await route.fulfill({ contentType: 'image/png', body: bytes })
    })
    await page.addInitScript({
      content: `
      if (window === top) {
        window.__name = fn=>fn
        const usable = () => {
          const board = document.querySelector('.canvasWindow')
          const image = board?.querySelector('[data-frame="team-001/ready"] img')
          if (image?.complete && image.naturalHeight && document.querySelector('.frameFace')) {
            requestAnimationFrame(()=> {window.usableAtMs=performance.now()})
          } else requestAnimationFrame(usable)
        }
        requestAnimationFrame(usable)
      }
    `,
    })
    await page.goto(origin + '/?id=' + project.id, { waitUntil: 'domcontentloaded' })
    const first = await page.waitForFunction(() => (window as any).usableAtMs as number)
    const launchToUsableMs = Math.round(performance.now() - launchStart)
    const usableAtMs = Number((await first.jsonValue()).toFixed(1))
    await page.waitForFunction(() => {
      const frames = [...document.querySelectorAll('.canvasWindow .artboard')]
      return frames.length && frames.every((f) => f.querySelector<HTMLImageElement>('img')?.naturalWidth)
    })
    const pan = await page.evaluate(async (small) => {
      const board = document.querySelector<HTMLElement>('.canvasWindow')!
      const first = board.querySelector<HTMLElement>('.frameFace')!.getBoundingClientRect()
      const length = small ? Math.min(460, first.height) : 1650
      const counts = () => ({
        artboards: board.querySelectorAll('.artboard').length,
        navigator: document.querySelectorAll('.treeEntry').length,
        iframes: document.querySelectorAll('iframe').length,
      })
      const initial = counts()
      let maxArtboards = initial.artboards
      let previous = board.style.backgroundPosition
      const tick = () => new Promise<number>((done) => requestAnimationFrame(done))
      let prev = await tick(),
        lastCommit = prev,
        delta = 0
      const animation: number[] = [],
        commits: number[] = []
      const steps = 180
      for (let i = 1; i <= steps + 2; i++) {
        if (i <= steps) {
          const offset = (length * (1 - Math.cos((i * 2 * Math.PI) / steps))) / 2
          board.dispatchEvent(
            new WheelEvent('wheel', {
              deltaY: offset - delta,
              deltaX: small ? 0 : (offset - delta) * 0.5,
              bubbles: true,
              cancelable: true,
            }),
          )
          delta = offset
        }
        const time = await tick()
        animation.push(time - prev)
        prev = time
        const current = board.style.backgroundPosition
        if (current !== previous) {
          commits.push(time - lastCommit)
          lastCommit = time
          previous = current
        }
        maxArtboards = Math.max(maxArtboards, board.querySelectorAll('.artboard').length)
      }
      return { initial, maxArtboards, animation, commits, steps, length }
    }, cases.length === 12)
    assert(pan.commits.length > 90, 'Too few camera updates to measure')
    const panDownloads = downloads
    const start = await page.evaluate(() => {
      const now = performance.now()
      document.querySelector<HTMLButtonElement>('[aria-label="Fit page"]')!.click()
      return now
    })
    await page.waitForFunction((n) => {
      const selector = n === 12 ? '.artboard' : '.flowLandmark'
      const groups = [...document.querySelectorAll(selector)]
      return (
        groups.length &&
        (n !== 12 || groups.length === 12) &&
        groups.every((group) => group.querySelector<HTMLImageElement>('img')?.naturalWidth)
      )
    }, cases.length)
    const fit = await page.evaluate(async (start) => {
      await new Promise(requestAnimationFrame)
      return {
        firstSamplesMs: Number((performance.now() - start).toFixed(1)),
        flowGroups: document.querySelectorAll('.flowLandmark').length,
        mountedArtboards: document.querySelectorAll('.artboard').length,
        stageButtons: document.querySelectorAll('.canvasStage button').length,
      }
    }, start)
    await page.keyboard.press('Control+k')
    const find = page.getByLabel('Search project')
    await find.fill(last)
    await page.locator('.canvasResults button').waitFor()
    await page.evaluate(() => {
      document.addEventListener(
        'keydown',
        () => {
          ;(window as any).navigationStart = performance.now()
        },
        { once: true, capture: true },
      )
    })
    await find.press('Enter')
    await page.waitForFunction((last) => {
      const selected = document.querySelector<HTMLElement>('.canvasWindow')?.dataset.key
      return (
        selected === last &&
        !!document.querySelector<HTMLImageElement>('.activeBoard img')?.naturalWidth &&
        !!document.querySelector('.framePanel')
      )
    }, last)
    const jumpMs = await page.evaluate(async () => {
      await new Promise(requestAnimationFrame)
      return Number((performance.now() - (window as any).navigationStart).toFixed(1))
    })
    assert.deepEqual(errors, [])
    return {
      states: cases.length,
      usableAtMs,
      launchToUsableMs,
      initial: pan.initial,
      pan: {
        wheelEvents: pan.steps,
        verticalExcursionPx: Math.round(pan.length),
        maxArtboards: pan.maxArtboards,
        requestsThroughPan: panDownloads,
        animationFrame: summarize(pan.animation),
        cameraUpdates: summarize(pan.commits),
      },
      fit,
      jump: { last, enterToImageMs: jumpMs },
      requests: downloads,
    }
  } finally {
    await page.close()
  }
}

const dir = mkdtempSync(join(tmpdir(), 'forma-navigation-'))
try {
  const store = new Store(join(dir, 'projects'))
  const sources = sizes.map(corpus)
  for (const source of sources) store.create(source, 'navigation-' + source.project.id)
  const sample = fixture()
  const rendered = await check(
    sample,
    sample.project.screens[0].states.map((s) => ({ key: 'team-001/' + s.id })),
    join(dir, 'sample'),
  )
  const images = new Map(rendered.cases.map((row) => [row.key.split('/')[1], readFileSync(row.screenshot!)]))
  const launch = () =>
    chromium.launch({
      chromiumSandbox: true,
      ...(process.env.FORMA_CHROMIUM
        ? { executablePath: process.env.FORMA_CHROMIUM }
        : existsSync(chromium.executablePath())
          ? {}
          : { channel: 'chrome' }),
    })
  const site = await serve(store, 0)
  try {
    const results = []
    let version = ''
    for (const source of sources) {
      const start = performance.now()
      const browser = await launch()
      const launchMs = Math.round(performance.now() - start)
      version = browser.version()
      try {
        const stop = await sampleBrowser(browser)
        try {
          const task = await run(browser, start, site.origin, source, images)
          results.push({ ...task, launchMs, browserRss: stop() })
        } catch (error) {
          stop()
          throw error
        }
      } finally {
        await browser.close()
      }
    }
    const report = {
      at: new Date().toISOString(),
      environment: {
        browser: version,
        node: process.version,
        platform: platform(),
        os: release(),
        cpu: cpus()[0].model,
        arch: arch(),
        viewport,
        deviceScaleFactor: 1,
      },
      method: [
        'One fresh Chromium process and profile per board. Usable time runs from navigation to one animation frame after the first decoded image and its selection surface. Launch-to-usable includes browser launch and detection, excluding server setup.',
        'On macOS the peak sums browser process RSS sampled every 200 ms. Shared memory may count twice and short spikes may be missed. Single run per size. Host caches may be warm.',
        'Production studio on loopback. Three real 390×640 source PNGs repeated under unique URLs in a Playwright fixture. No product QA certification or native FPS measurement.',
        '180 synthetic wheel events, one per animation frame, over an out-and-back camera path, then two settling frames. Intervals use animation timestamps. Camera updates count observed transform changes.',
        'Fit time includes a visible sample per group. Search navigation runs from Enter to a decoded selected frame with its details panel.',
      ],
      results,
    }
    const json = JSON.stringify(report, null, 2) + '\n'
    if (process.argv[2]) writeFileSync(process.argv[2], json)
    process.stdout.write(json)
  } finally {
    site.close()
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}
