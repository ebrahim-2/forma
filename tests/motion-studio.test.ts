import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { base } from '../src/core.ts'
import { Store } from '../src/store.ts'
import { readSource } from '../src/validate.ts'
import { serve } from '../src/server.ts'
import { readExport } from '../src/studio-export.ts'

test(
  'Brand colors, motion timelines and illustration layers round-trip through the desktop studio routes',
  { timeout: 90000 },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'forma-motion-ui-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const store = new Store(root)
    const { id, revision } = store.create(readSource(join(base, 'examples/wayfare')), 'motion-art')
    const site = await serve(store, 0)
    t.after(() => site.close())
    const browser = await chromium.launch({
      chromiumSandbox: true,
      ...(process.env.FORMA_CHROMIUM
        ? { executablePath: process.env.FORMA_CHROMIUM }
        : existsSync(chromium.executablePath())
          ? {}
          : { channel: 'chrome' }),
    })
    t.after(() => browser.close())
    const page = await browser.newPage({
      viewport: { width: 1260, height: 800 },
      reducedMotion: 'no-preference',
    })
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(10000)
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const field = (name: string) => page.getByLabel(name, { exact: true })
    const verify = async (name: string) => {
      const zone = page.locator('.' + name)
      assert.ok(await zone.evaluate((n) => n.scrollWidth <= n.clientWidth + 1))
      if (process.env.FORMA_STUDIO_CAPTURE) {
        await page.evaluate(() =>
          Promise.all(
            document
              .getAnimations()
              .filter((a) => a.effect?.getTiming().iterations === 1)
              .map((a) => a.finished.catch(() => undefined)),
          ),
        )
        await page.screenshot({ path: join(process.env.FORMA_STUDIO_CAPTURE, name + '.png') })
      }
    }
    const share = async (label: string, tool: string) => {
      await button(label).click()
      const share = button('Share with Codex')
      const problem = page.getByRole('alert')
      await share.or(problem).first().waitFor({ timeout: 30000 })
      assert.equal(
        await problem.first().isVisible(),
        false,
        await problem.allTextContents().then((v) => v.join(', ')),
      )
      await share.click()
      await button('Shared').waitFor()
      const latest = store.summary(id)
      assert.equal(latest.revision, revision)
      const [title, data] = latest.comments
        .find((c) => c.body.startsWith('Forma studio · ' + tool + ' · '))!
        .body.split('\n')
      const { ticket, checksum, direction } = JSON.parse(data)
      assert.equal(title, 'Forma studio · ' + tool + ' · ' + direction)
      return readExport(store, { id, revision, ticket, checksum })
    }
    await page.goto(site.origin + '/?id=' + id)
    await button('System').click()
    await button('Brand studio').click()
    await field('Brand color').fill('#b32146')
    await field('Highlight color').fill('#f5b716')
    await page.getByRole('button', { name: /Use colors in/ }).click()
    await button('Motion studio').click()
    await verify('motionStudio')
    await button('Edit JSON').click()
    assert.match(await field('Scene JSON').inputValue(), /#b32146/i)
    await button('Close scene editor').click()
    await field('Duration (ms)').fill('35')
    assert.ok(await button('Export Rive').isDisabled())
    await field('Duration (ms)').fill('900')
    await field('Motion easing').selectOption('linear')
    await button('Play').click()
    await button('Pause').click()
    await button('Reset playback').click()
    await field('Scrub all inputs').fill('18')
    assert.equal(await field('Scrub all inputs').inputValue(), '18')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    assert.ok(await field('Reduced motion · system').isChecked())
    await button('Reset playback').click()
    await page.getByLabel('Vector preview').locator('polygon').last().click()
    assert.equal(await button('playing').getAttribute('aria-pressed'), 'false')
    assert.equal(await button('muted').getAttribute('aria-pressed'), 'true')
    await button('Play').click()
    await button('Reverse').click()
    await field('Motion scene').selectOption('steps')
    assert.equal(await field('Rive inputs').getByRole('button').count(), 3)
    await button('Edit JSON').click()
    const scene = JSON.parse(await field('Scene JSON').inputValue())
    await field('Scene JSON').fill('{}')
    await button('Apply scene').click()
    await page.getByRole('alert').waitFor()
    scene.name = 'خطوات'
    await field('Choose scene JSON').setInputFiles({
      name: 'scene.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(scene)),
    })
    await page.waitForFunction(() => document.querySelector('textarea')?.value.includes('خطوات'))
    await button('Apply scene').click()
    await page.getByText('خطوات', { exact: true }).waitFor()
    const motion = await share('Export Rive', 'motion')
    const manifest = JSON.parse(readFileSync(join(motion.path, 'manifest.json'), 'utf8'))
    assert.equal(manifest.proof.verifiedCombinations, 8)
    assert.equal(manifest.artboard, 'خطوات')
    await button('Illustration studio').click()
    await verify('artStudio')
    assert.equal(await field('Illustration primary').inputValue(), '#b32146')
    assert.equal(await field('Illustration accent').inputValue(), '#f5b716')
    await button('Football').click()
    const img = page.getByAltText('Football illustration')
    const before = await img.getAttribute('src')
    await button('Dark').click()
    assert.notEqual(await img.getAttribute('src'), before)
    await field('Illustration background').selectOption('solid')
    await field('Illustration style').selectOption('duotone')
    await field('Illustration primary').fill('#155bb4')
    await button('Use brand').click()
    await button('Edit layers').click()
    const art = JSON.parse(await field('Illustration JSON').inputValue())
    assert.equal(art.primary, '#b32146')
    art.description = 'Match day'
    await field('Illustration JSON').fill(JSON.stringify({ ...art, layers: [{ path: '<text>' }] }))
    await button('Apply recipe').click()
    await page.getByRole('alert').waitFor()
    await field('Illustration JSON').fill(JSON.stringify(art))
    await button('Apply recipe').click()
    await page.getByAltText('Match day illustration').waitFor()
    await button('Finance').click()
    await button('Custom draft').click()
    await page.getByAltText('Match day illustration').waitFor()
    const illustration = await share('Export illustrations', 'illustration')
    assert.deepEqual(illustration.spec, art)
    const direction = field('System direction')
    const current = await direction.inputValue()
    await direction.selectOption(store.summary(id).project.directions.find((d) => d.id !== current)!.id)
    assert.equal(await button('Custom draft').count(), 0)
    await direction.selectOption(current)
    await page.getByAltText('Match day illustration').waitFor()
    await button('Motion studio').click()
    await page.getByText('خطوات', { exact: true }).waitFor()
    await button('Brand studio').click()
    await field('Brand color').fill('#019498')
    await page.getByRole('button', { name: /Use colors in/ }).click()
    await button('Illustration studio').click()
    await page.getByAltText('Match day illustration').waitFor()
    assert.equal(await field('Illustration primary').inputValue(), '#019498')
    assert.equal(store.summary(id).comments.length, 2)
    assert.deepEqual(errors, [])
  },
)
