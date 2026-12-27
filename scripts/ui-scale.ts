// An isolated, real review site. Only browser events are timed. Project creation,
// the offline thumbnail check and browser startup take place before measurement.
import assert from 'node:assert/strict'
import { cpus, arch, platform, release, tmpdir, totalmem } from 'node:os'
import { existsSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { runCheck } from '../src/core.ts'
import { chromium } from 'playwright'
import { serve } from '../src/server.ts'
import { Store } from '../src/store.ts'
import { fixture } from './scale.ts'

const viewport = { width: 1440, height: 900 }
const trials = 30
function summary(samples: number[]) {
  const sorted = [...samples].sort((a, b) => a - b)
  const percentile = (p: number) => Number(sorted[Math.ceil(p * sorted.length) - 1].toFixed(1))
  return { trials: samples.length, median: percentile(0.5), p95: percentile(0.95), max: percentile(1) }
}

// Use a second, small project with four choices. The main benchmark retains
// the same 300 checkpoints as the full versus selective rendering experiment.
function alternatives() {
  const sample = fixture()
  const p = sample.project
  p.id = 'preview-limit'
  p.name = 'Preview Limit'
  p.screens = p.screens.slice(0, 4)
  p.directions = p.screens.map((screen, i) => {
    screen.direction = 'option-' + i
    screen.states = screen.states.slice(0, 1)
    screen.states[0].next = []
    return { ...p.directions[0], name: 'Option ' + i, id: screen.direction, start: screen.id + '/ready' }
  })
  sample.files['project.json'] = Buffer.from(JSON.stringify(p))
  return sample
}

async function benchmark(temp: string) {
  const store = new Store(temp)
  const ref = store.create(fixture(), 'bench')
  const comparison = store.create(alternatives(), 'choices')
  const report = await runCheck(store, ref.id, ref.revision, [])
  assert(
    report.ok && report.cases.length === 300 && report.cases.every((c) => c.screenshot),
    'Expected 300 real QA snapshots',
  )
  const site = await serve(store, 0)
  try {
    // The offline QA browser blocks all host resolution including loopback.
    // This trusted integration test needs only the two local review servers.
    const executablePath = process.env.FORMA_CHROMIUM
    const choice = executablePath
      ? { executablePath }
      : existsSync(chromium.executablePath())
        ? {}
        : { channel: 'chrome' }
    const browser = await chromium.launch({
      ...choice,
      chromiumSandbox: true,
      args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
    })
    try {
      const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
      const errors: string[] = []
      page.on('pageerror', (err) => errors.push(err.message))
      page.setDefaultTimeout(8000)
      // A capture listener starts the clock at dispatch. A successful count alone
      // is insufficient: every mounted tile must have a decoded image and have
      // had a paint opportunity on the following animation frame.
      await page.addInitScript({
        content: `
        if(window===window.top) {
          window.stats={frames:0,tiles:0,artboards:0,staticPreviews:0}
          new MutationObserver(()=>{
            stats.frames=Math.max(stats.frames,document.querySelectorAll('.canvas .design iframe').length)
            stats.artboards=Math.max(stats.artboards,document.querySelectorAll('.designCanvas [data-frame]').length)
            stats.staticPreviews=Math.max(stats.staticPreviews,document.querySelectorAll('.canvasImage[data-preview="static"] iframe').length)
            stats.tiles=Math.max(stats.tiles,document.querySelectorAll('.catalog .tile').length)
          }).observe(document,{childList:true,subtree:true})
          window.arm=(event,expected,first)=>{
            window.measured=null
            document.addEventListener(event,()=>{
              const start=performance.now()
              let previous=null
              function sample(){
                const canvas=first===null
                const tiles=document.querySelectorAll(canvas?'.designCanvas [data-frame]':'.catalog .tile')
                const matched=canvas
                  ? document.querySelector('.pageSelect[aria-current="page"] small')?.textContent===String(expected)
                  : document.querySelector('[data-count]')?.dataset.count===String(expected)
                    && tiles[0]?.querySelector('strong')?.textContent===first
                const loaded=matched&&tiles.length>0&&Array.from(tiles).every(tile=>{
                  const img=tile.querySelector(canvas?'.canvasImage img[data-canvas-ready]':'img')
                  return img?.complete && (canvas ? img.naturalWidth>0&&img.naturalHeight>0
                    : img.naturalWidth===390 && img.naturalHeight===640)
                })
                if(loaded&&previous===tiles.length){
                  window.measured={elapsed:performance.now()-start,tiles:tiles.length}
                  return
                }
                previous=loaded?tiles.length:null
                requestAnimationFrame(sample)
              }
              requestAnimationFrame(sample)
            },{capture:true,once:true})
          }
        }
      `,
      })
      const tab = (name: string) => page.getByRole('button', { name, exact: true }).click()
      await page.goto(site.origin + '/?id=' + comparison.id)
      await page
        .locator('.designCanvas [data-frame] .canvasImage[data-preview="static"] [data-ready]')
        .first()
        .waitFor()
      await tab('Compare')
      await page.locator('.device[data-ready]').nth(2).waitFor()
      assert.equal(await page.locator('iframe').count(), 3)
      await page.getByLabel('Directions group').selectOption('3')
      await page.waitForFunction(
        () =>
          document.querySelectorAll('iframe').length === 1 && !!document.querySelector('.device[data-ready]'),
      )
      const { frames: maxLive, staticPreviews } = await page.evaluate(
        () => (window as any).stats as { frames: number; staticPreviews: number },
      )
      assert.equal(maxLive, 3)
      assert(staticPreviews > 0 && staticPreviews <= 4)
      await page.goto(site.origin + '/?id=' + ref.id)
      await page.locator('.designCanvas [data-frame] .canvasImage img[data-canvas-ready]').first().waitFor()
      assert.equal(await page.locator('iframe').count(), 0)
      await tab('Preview')
      await page.locator('.device[data-ready]').first().waitFor()
      const search = page.getByRole('searchbox', { name: 'Find screen or state' })
      const flows = page.getByLabel('All flows')
      async function measure(
        event: string,
        count: number,
        firstTeam: number | null,
        action: () => Promise<unknown>,
      ) {
        await page.evaluate(
          ({ event, count, firstTeam }) =>
            (window as any).arm(event, count, firstTeam === null ? null : 'Team ' + firstTeam),
          { event, count, firstTeam },
        )
        await action()
        await page.waitForFunction(() => !!(window as any).measured)
        const { elapsed, tiles } = await page.evaluate(
          () => (window as any).measured as { elapsed: number; tiles: number },
        )
        assert(tiles > 0 && tiles <= 30, 'Mounted an unbounded number of tiles: ' + tiles)
        return elapsed
      }
      await tab('More')
      await measure('click', 300, 1, () => tab('Screen connections'))
      assert.equal(await page.locator('iframe').count(), 0)
      await page.locator('.flowScroll').evaluate((el) => {
        el.scrollTop = el.scrollHeight
      })
      await page.locator('.tileName strong').getByText('Team 100', { exact: true }).first().waitFor()
      assert.equal(await page.locator('.tileName strong').getByText('Team 1', { exact: true }).count(), 0)
      const canvas: number[] = [],
        overview: number[] = [],
        query: number[] = [],
        filter: number[] = []
      for (let i = 0; i < trials; i++) {
        await tab('System')
        await page.locator('.systemDesk').waitFor()
        canvas.push(await measure('click', 300, null, () => tab('Canvas')))
        await tab('System')
        await page.locator('.systemDesk').waitFor()
        await tab('Canvas')
        await tab('More')
        overview.push(await measure('click', 300, 1, () => tab('Screen connections')))
        const dept = 1 + ((i * 7) % 10),
          first = 1 + (dept - 1) * 10
        filter.push(await measure('change', 30, first, () => flows.selectOption('Department ' + dept)))
        const number = first + ((i * 3) % 10)
        query.push(
          await measure('input', 3, number, () => search.fill('team-' + String(number).padStart(3, '0'))),
        )
      }
      const stats = await page.evaluate(
        () => (window as any).stats as { frames: number; tiles: number; artboards: number },
      )
      assert(stats.artboards > 0 && stats.artboards <= 30, 'Canvas did not virtualize the 300 states')
      assert(stats.tiles > 0 && stats.tiles <= 30, 'Screen connections did not virtualize the 300 states')
      assert(stats.frames <= 3)
      assert.deepEqual(errors, [])
      const result = {
        at: new Date().toISOString(),
        environment: {
          platform: platform(),
          os: release(),
          arch: arch(),
          cpu: cpus()[0].model,
          cores: cpus().length,
          memoryGiB: Math.round(totalmem() / 2 ** 30),
          browser: browser.version(),
          viewport,
        },
        states: report.cases.length,
        maxMountedArtboards: stats.artboards,
        maxFallbackPreviews: staticPreviews,
        maxMountedTiles: stats.tiles,
        maxLivePreviews: Math.max(maxLive, stats.frames),
        ms: {
          canvas: summary(canvas),
          overview: summary(overview),
          filter: summary(filter),
          search: summary(query),
        },
        samples: { canvas, overview, filter, query },
      }
      return result
    } finally {
      await browser.close()
    }
  } finally {
    site.close()
  }
}

const destination = process.argv[2] ? resolve(process.argv[2]) : undefined
if (destination) mkdirSync(destination, { recursive: true })
const scratch = mkdtempSync(join(destination ?? tmpdir(), 'forma-review-'))
try {
  // Optional source is a previous run's thumbnail cache. It is copied into the
  // isolated store. The normal checker validates the content keys and checksums.
  if (process.argv[3])
    cpSync(resolve(process.argv[3]), join(scratch, 'cache', fixture().project.id), { recursive: true })
  const result = await benchmark(scratch)
  const json = JSON.stringify(result, null, 2)
  if (destination) writeFileSync(join(destination, 'ui-scale-report.json'), json)
  console.log(json)
  assert(result.ms.canvas.max <= 2000, 'Warm canvas took over two seconds')
  assert(result.ms.overview.max <= 2000, 'Warm screen connections view took over two seconds')
  assert(
    result.ms.search.p95 <= 200 && result.ms.filter.p95 <= 200,
    'Filter or search exceeded the 200 ms p95 target',
  )
} finally {
  rmSync(scratch, { recursive: true, force: true })
}
