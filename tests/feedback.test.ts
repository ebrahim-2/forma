import assert from 'node:assert/strict'
import test from 'node:test'
import { studioFixture } from './studio-fixture.ts'

test('Project loading announces progress, stops animation with reduced motion and recovers from a denied read', async (t) => {
  const { page, click, verify, project } = await studioFixture(t)
  let release!: () => void
  const blocked = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(
    '**/api/project?*',
    async (route) => {
      await blocked
      await route.fulfill({ status: 403, json: { error: 'Permission denied while reading the library' } })
    },
    { times: 1 },
  )
  await page.goto(project)
  try {
    await page.getByText('Opening project…').waitFor()
    assert.equal(
      await page
        .locator('.loadState .shimmer')
        .first()
        .evaluate((el) => getComputedStyle(el).animationName),
      'none',
    )
  } finally {
    release()
  }
  await page.getByText('Access denied', { exact: true }).waitFor()
  await click('Try again')
  await page.locator('.designCanvas').waitFor()
  assert.equal(await page.getByRole('alert').count(), 0)
  verify()
})

test('Blocked clipboard keeps the token export selectable without writing to the OS', async (t) => {
  const { page, click, verify, project } = await studioFixture(t)
  await page.goto(project)
  await click('System')
  await click('Export tokens')
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText() {
          throw new DOMException('Access denied', 'NotAllowedError')
        },
      },
    }),
  )
  await click('Copy JSON')
  await page.getByText(/Clipboard unavailable/).waitFor()
  const manual = page.getByRole('textbox', { name: 'Copy JSON' })
  assert(Object.keys(JSON.parse(await manual.inputValue())).length > 0)
  assert(await manual.evaluate((el) => el === document.activeElement))
  await click('Close')
  await click('Icon studio')
  await click('Copy SVG')
  const icon = page.getByRole('textbox', { name: 'Copy SVG' })
  assert.match(await icon.inputValue(), /<svg/)
  verify()
})

test('Repeated focus during a slow read keeps the active project request', async (t) => {
  const { page, project, verify } = await studioFixture(t)
  let release!: () => void
  const blocked = new Promise<void>((resolve) => {
    release = resolve
  })
  let requests = 0
  await page.route('**/api/project?*', async (route) => {
    requests++
    await blocked
    await route.continue()
  })
  await page.goto(project)
  try {
    await page.getByText('Opening project…').waitFor()
    await page.evaluate(() => {
      for (let n = 0; n < 4; n++) window.dispatchEvent(new Event('focus'))
    })
    await page.waitForTimeout(120)
    assert.equal(requests, 1)
  } finally {
    release()
  }
  await page.locator('.designCanvas').waitFor()
  verify()
})
