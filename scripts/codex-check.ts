// Explicit, live test. Uses the signed-in CLI with a fictional project only.
// No model call takes place during regular npm test or packaging.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { Store } from '../src/store.ts'
import { serve } from '../src/server.ts'
import { runCheck } from '../src/core.ts'
import { sourceFrom } from '../src/validate.ts'
import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import { connection } from '../src/codex-run.ts'

assert(
  process.argv[2] === '--live',
  'Pass --live to use the signed-in Codex account and its usage allowance.',
)
const account = connection()
assert(account.connected, account.issue)
const root = mkdtempSync(join(tmpdir(), 'forma-live-check-'))
try {
  const store = new Store(root)
  const id = 'notes',
    key = 'home/ready'
  const project = {
    id,
    platforms: ['web'],
    name: 'Notes',
    brief: 'Take notes',
    screens: [
      {
        id: 'home',
        direction: 'one',
        flow: 'Notes',
        name: 'Home',
        states: [{ id: 'ready', name: 'Ready', goal: 'Take a note' }],
      },
    ],
    directions: [
      {
        id: 'one',
        name: 'Simple',
        start: key,
        rationale: 'Quick',
        accent: '#4346ad',
        tokens: { ink: '#333333' },
        width: 390,
        height: 780,
      },
    ],
  }
  const { revision } = store.create(
    sourceFrom({
      'project.json': Buffer.from(JSON.stringify(project)),
      'App.tsx': Buffer.from(
        'export default function App(){return <main style={{padding:40}}><button style={{height:50,width:160}} data-id="create">New note</button></main>}',
      ),
    }),
    'source',
  )
  assert((await runCheck(store, id, revision, [])).ok)
  const browser = await chromium.launch({
    chromiumSandbox: true,
    ...(process.env.FORMA_CHROMIUM
      ? { executablePath: process.env.FORMA_CHROMIUM }
      : existsSync(chromium.executablePath())
        ? {}
        : { channel: 'chrome' }),
  })
  const site = await serve(store, 0)
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 680 } })
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await page.goto(site.origin + '/?id=' + id)
    const frame = page.locator('[data-frame="home/ready"]')
    await frame.locator('.frameFace').dblclick()
    await frame.locator('[data-ready]').waitFor()
    await button('Ask about an element').click()
    await frame.frameLocator('iframe').locator('button').press('Enter')
    await page.getByLabel('What should change?').fill('Change only the button label to Write a note.')
    await button('Review request').click()
    await page.getByAltText('Image for Codex').waitFor()
    await page.getByText('Full prompt and design data').click()
    assert.match(await page.locator('.requestData').innerText(), /Write a note/)
    await button('Send to Codex').click()
    await page.locator('.draftPanel[data-proposal],dialog [role=alert]').first().waitFor({ timeout: 170000 })
    const issue = page.locator('dialog [role=alert]')
    assert(!(await issue.count()), (await issue.allTextContents()).join(' '))
    const stage = page.locator('.draftStage')
    assert.equal(await stage.frameLocator('iframe').first().locator('button').innerText(), 'New note')
    assert.equal(await stage.frameLocator('iframe').last().locator('button').innerText(), 'Write a note')
    assert.equal(store.summary(id).revision, revision)
    await button('Discard draft').click()
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    assert.equal(store.summary(id).revision, revision)
    console.log(
      JSON.stringify({
        version: account.version,
        fixture: id,
        live: true,
        canvasSelection: true,
        maskedImage: true,
        reviewedOutbound: true,
        original: 'New note',
        proposed: 'Write a note',
        discarded: true,
        headUnchanged: true,
      }),
    )
  } finally {
    await browser.close()
    site.close()
  }
} finally {
  rmSync(root, { recursive: true, force: true })
}
