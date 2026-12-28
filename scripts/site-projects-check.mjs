import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { tsImport } from 'tsx/esm/api'

const { decodeShare } = await tsImport('../src/media-share.ts', import.meta.url)

async function download(page, panel) {
  const pending = page.waitForEvent('download')
  await panel.locator('.get-copy').click()
  const file = await pending
  const sample = await decodeShare(readFileSync(await file.path(), 'utf8'))
  assert.equal(file.suggestedFilename(), sample.id + '.forma.json')
  return sample
}

// Run against both the real public sources and the network-disabled single file.
export async function checkProjects(page, checkAccessibility) {
  const projects = page.locator('#projects')
  const type = (id) => projects.locator('.kinds [aria-controls="' + id + '"]')
  const app = projects.locator('#app')
  const graphic = projects.locator('#graphic')
  const movie = projects.locator('#video')
  assert.equal(await app.locator('img').count(), 3)
  const step = app.locator('#next-step')
  for (const [action, result] of [
    ['Choose a date', /Saturday is full/],
    ['Switch to Sunday', /available for two/],
    ['Reserve sample walk', /keeps both hikers/],
    ['Explore again', /Start at Valley Falls/],
  ]) {
    const before = await app.locator('img').evaluateAll((imgs) => imgs.map((img) => img.src))
    assert.equal(await step.textContent(), action)
    await step.press('Enter')
    await app.locator('#next-step:not([aria-busy])').waitFor()
    assert.match(await app.locator('.walk-controls p').textContent(), result)
    const after = await app.locator('img').evaluateAll((imgs) => imgs.map((img) => img.src))
    assert(after.every((src, i) => src !== before[i]))
  }
  await type('graphic').press('Enter')
  assert(await app.isHidden())
  assert(await graphic.isVisible())
  const colors = []
  for (const tone of ['amber', 'dusk', 'lagoon']) {
    const button = graphic.locator('button[data-tone="' + tone + '"]')
    await button.press('Space')
    assert.equal(await button.getAttribute('aria-pressed'), 'true')
    const pixel = await graphic.locator('canvas').evaluate((canvas) =>
      Array.from(canvas.getContext('2d').getImageData(0, 0, 1, 1).data),
    )
    assert.equal(pixel.pop(), 255)
    colors.push('#' + Buffer.from(pixel).toString('hex'))
  }
  assert.equal(new Set(colors).size, 3)
  const cover = await download(page, graphic)
  assert.equal(cover.id, 'tour-afterglow-lagoon')
  assert.equal(cover.layers.length, 14)
  assert.equal(cover.background, colors.at(-1))
  if (checkAccessibility) await checkAccessibility('graphic project')

  await type('video').press('Space')
  assert(await graphic.isHidden())
  assert(await movie.isVisible())
  const timeline = movie.getByRole('slider')
  const sample = await download(page, movie)
  assert.equal(sample.duration, 6)
  assert.equal(sample.layers.filter((layer) => layer.id.startsWith('ring-')).length, 28)
  const snapshot = () => movie.locator('canvas').evaluate((canvas) => canvas.toDataURL())
  const preview = await snapshot()
  await timeline.press('Home')
  assert.equal(await timeline.inputValue(), '0')
  assert(preview !== (await snapshot()), 'The title sequence should move when seeking')
  await timeline.press('End')
  assert.equal(await timeline.inputValue(), '6')
  await movie.getByRole('button', { name: 'Play Phase Shift' }).click()
  if (checkAccessibility) {
    await page.clock.fastForward(700)
    assert(Number(await timeline.inputValue()) < sample.duration)
  }
  await movie.getByRole('button', { name: 'Pause Phase Shift' }).click()
  assert(await movie.getByRole('button', { name: 'Play Phase Shift' }).isVisible())
  if (checkAccessibility) await checkAccessibility('motion project')
  await type('app').press('Enter')
  assert(await movie.isHidden())
  assert.equal(await type('app').getAttribute('aria-pressed'), 'true')
}
