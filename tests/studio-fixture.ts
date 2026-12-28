import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TestContext } from 'node:test'
import { chromium, webkit } from 'playwright'
import { serve } from '../src/server.ts'
import { Store } from '../src/store.ts'
import { readSource } from '../src/validate.ts'

// Use a fresh local library and browser context so preference and navigation
// checks never touch a real project, approval, or desktop setting.
export async function studioFixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'forma-workspace-ui-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const store = new Store(root)
  const { id, revision } = store.create(
    readSource(join(import.meta.dirname, '../examples/service')),
    'Workspace tests',
  )
  const site = await serve(store, 0)
  t.after(() => site.close())
  const browser =
    process.env.FORMA_WEBKIT === '1' || process.env.FORMA_CANVAS_ENGINE === 'webkit'
      ? await webkit.launch()
      : await chromium.launch({
          chromiumSandbox: true,
          ...(process.env.FORMA_CHROMIUM
            ? { executablePath: process.env.FORMA_CHROMIUM }
            : existsSync(chromium.executablePath())
              ? {}
              : { channel: 'chrome' }),
        })
  t.after(() => browser.close())

  const context = await browser.newContext({
    viewport: { width: 1200, height: 680 },
    colorScheme: 'dark',
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  page.setDefaultTimeout(8500)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()

  const verify = () => {
    assert.deepEqual(errors, [])
    assert.equal(store.summary(id).revision, revision)
  }
  return { context, page, click, verify, origin: site.origin, project: site.origin + '/?id=' + id }
}
