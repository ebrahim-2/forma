import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { execute } from '../src/core.ts'
import { inbox, queueBrief } from '../src/desktop.ts'
import { serve } from '../src/server.ts'
import { Store } from '../src/store.ts'

test('New project to inbox, discovery and a reopened portable preview', { timeout: 60000 }, async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'forma-intake-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const store = new Store(root)
  const studio = await serve(store, 0)
  t.after(() => studio.close())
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
  page.setDefaultTimeout(12000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.goto(studio.origin)
  const saved = page.getByText('Saved briefs', { exact: true })
  await saved.click()
  await page.getByText('No saved briefs yet.').waitFor()
  await button('Close').click()
  await button('New project').click()
  await button('App design').click()
  const name = page.getByLabel('Product name')
  await button('Save brief').click()
  assert.ok(await name.evaluate((el) => (el as HTMLInputElement).validity.valueMissing))

  const task = 'احفظ الملاحظات دون اتصال بالإنترنت'
  const role = 'Field researchers'
  await name.fill('  Field notes  ')
  await page.getByLabel('What are we designing?').selectOption('redesign')
  await page.getByLabel('Who will use it?').fill(role)
  await page.getByLabel('What should they be able to do?').fill(task)
  await page.getByLabel('Web').uncheck()
  await button('Save brief').click()
  assert.equal(await page.getByRole('alert').innerText(), 'Choose at least one platform.')
  assert.throws(() => queueBrief(store, { name: 'Field notes', mode: 'redesign', role, task, platforms: [] }))
  assert.deepEqual(inbox(store), [])

  await page.getByLabel('iOS').check()
  await page.getByLabel('Android').check()
  await button('Save brief').click()
  const prompt = await page.getByLabel('Codex request').inputValue()
  const reopened = new Store(root)
  const [brief] = inbox(reopened)
  assert.ok(prompt.includes(brief.id))
  const { id: ticket, at, ...details } = brief
  assert.ok(Number.isFinite(Date.parse(at)))
  assert.deepEqual(details, {
    name: 'Field notes',
    role,
    task,
    platforms: ['ios', 'android'],
    mode: 'redesign',
  })
  assert.deepEqual(await execute(reopened, 'inbox', { ticket }), { items: [brief], total: 1, offset: 0 })
  await assert.rejects(execute(reopened, 'begin', { ticket: 'invalid', id: 'notes' }))
  assert.deepEqual(reopened.list(), [])

  await page.reload()
  await saved.click()
  const openSaved = page.getByRole('button', { name: /Field notes/ })
  await openSaved.click()
  assert.equal(await page.getByLabel('Codex request').inputValue(), prompt)
  await button('Back').click()
  await openSaved.waitFor()
  const input = { ticket, id: 'notes' }
  const created = await execute(reopened, 'begin', input)
  assert.deepEqual(await execute(reopened, 'begin', input), created)
  const snapshot = reopened.summary(input.id)
  assert.equal(snapshot.history.length, 1)
  assert.equal(snapshot.project.product?.mode, 'redesign')
  assert.equal(snapshot.project.product?.audience, role)
  assert.equal(snapshot.project.brief, task)
  assert.deepEqual(snapshot.project.platforms, brief.platforms)
  assert.deepEqual(inbox(reopened), [brief])
  await page.reload()
  await button('Open Field notes').click()
  await page.getByRole('heading', { name: 'Field notes', exact: true }).waitFor()
  // A new brief has no design choices yet. The product brief stays in front.
  await button('More').click()
  assert.equal(await button('Project brief').getAttribute('aria-current'), 'page')
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.designCanvas').count(), 0)
  await button('Project Field notes').click()
  await saved.click()
  await page.getByRole('button', { name: /Field notes.*iOS/ }).click()
  assert.equal(await page.getByLabel('Codex request').inputValue(), prompt)
  await button('Close').click()
  await button('Canvas').click()
  await button('Preview').click()
  await page.locator('[data-ready]').waitFor()
  assert.equal(await button('Choose').count(), 0)

  // Open only the generated artifact. No server or preview compilation is needed.
  await page.context().setOffline(true)
  const file = pathToFileURL(join(root, 'previews', input.id, snapshot.revision, 'discovery.html'))
  const ready = page.locator('html[data-forma-ready="brief/ready"]')
  await page.goto(file.href)
  await ready.waitFor()
  const background = () => ready.evaluate((e) => getComputedStyle(e).backgroundColor)
  const light = await background()
  assert.equal(await ready.getAttribute('dir'), 'ltr')
  file.search = new URLSearchParams({ key: 'brief/ready', locale: 'ar', theme: 'dark' }).toString()
  await page.goto(file.href)
  await ready.waitFor()
  await page.reload()
  await ready.waitFor()
  assert.equal(await ready.getAttribute('lang'), 'ar')
  assert.equal(await ready.getAttribute('dir'), 'rtl')
  assert.equal(await ready.getAttribute('data-theme'), 'dark')
  assert.notEqual(await background(), light)
  assert.equal(await page.locator('[data-id="task"]').innerText(), task)
  assert.deepEqual(errors, [])
})
