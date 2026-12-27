import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { initStudy, scoreStudy } from '../scripts/benchmark.ts'
import { makeStudy, verifyStudy } from '../scripts/study.ts'
import type { Sheet } from '../evaluation/study/contract.ts'
import { launch } from '../src/qa-browser.ts'

function setup(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'journal-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'study')
  initStudy(dir, 1)
  const input = join(dir, 'review/P001.json'),
    html = join(root, 'packet.html')
  return { input, dir, root, html, blank: JSON.parse(readFileSync(input, 'utf8')) as Sheet }
}

test('Only a blank anonymous assignment enters a packet, never facilitator files or prior observations', (t) => {
  const { input, dir, root, html, blank } = setup(t)
  makeStudy(input, html)
  const code = readFileSync(html, 'utf8')
  assert.doesNotMatch(
    code,
    /\bforma\b|claude|codex|runs\.json|protocol\.json|localStorage|sessionStorage|https?:\/\//i,
  )
  assert.ok(!code.includes(dir))
  assert.throws(() => makeStudy(input, html), /EEXIST/)
  assert.throws(() => makeStudy(join(dir, 'private/runs.json'), join(root, 'invalid.html')))
  assert.throws(() => verifyStudy(input, input))
  const modified = join(root, 'modified.json')
  blank.sessions[0].trials[0].completedUnaided = true
  writeFileSync(modified, JSON.stringify(blank))
  assert.throws(() => makeStudy(modified, join(root, 'invalid.html')))
  writeFileSync(modified, JSON.stringify({ ...blank, mapping: { private: 'do not disclose' } }))
  assert.throws(() => makeStudy(modified, join(root, 'invalid.html')))
})

test('Offline timer, failed recovery, resume, ranks, masked download and actual scorer interoperate with synthetic entries', async (t) => {
  const { input, dir, root, html, blank } = setup(t)
  makeStudy(input, html)
  const browser = await launch()
  t.after(() => browser.close())
  const context = await browser.newContext({
    offline: true,
    acceptDownloads: true,
    viewport: { width: 320, height: 640 },
  })
  const errors: string[] = []
  const requests: string[] = []
  context.on('request', (r) => requests.push(r.url()))
  const url = pathToFileURL(html).href
  async function open() {
    const p = await context.newPage()
    p.setDefaultTimeout(3500)
    p.on('pageerror', (err) => errors.push(err.message))
    await p.goto(url)
    return p
  }
  let page = await open()
  const button = async (name: string) => page.getByRole('button', { name, exact: true }).click()
  const save = async (name: string) => {
    const waiting = page.waitForEvent('download')
    await button(name)
    const download = await waiting
    const path = join(root, download.suggestedFilename())
    await download.saveAs(path)
    return path
  }
  const radio = async (name: string, value: string) =>
    page.locator('input[name="' + name + '"][value="' + value + '"]').check()
  for (const [i, s] of blank.sessions.entries()) {
    for (const [j, assigned] of s.trials.entries()) {
      assert.equal(await page.locator('h1').textContent(), s.title)
      assert.equal(await page.locator('.example b').textContent(), assigned.label)
      assert.equal(await page.locator('.example p').textContent(), assigned.variant)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      await button('Start timer')
      if (i === 0 && j === 0)
        await page.waitForFunction(() => document.getElementById('clock')!.textContent !== '00:00')
      await button('Stop timer')
      await radio('recovered', j === 0 ? 'No' : 'Yes')
      await radio('success', 'Yes')
      await page.locator('[name=lost]').fill(j === 0 ? '2' : '0')
      if (j === 0) {
        await button('Save attempt')
        assert.match(await page.locator('[role=alert]').innerText(), /recovering/)
        await radio('success', 'No')
        await page.locator('[name=blockers]').fill('Synthetic obstacle\nSecond synthetic obstacle')
      }
      await button('Save attempt')
      if (i === 0 && j === 0) {
        const progress = await save('Download progress')
        assert.throws(() => verifyStudy(input, progress))
        await page.close()
        page = await open()
        const modified = JSON.parse(readFileSync(progress, 'utf8'))
        modified.sessions[0].trials[0].label = 'Z'
        const file = page.locator('input[type=file]')
        await file.setInputFiles({
          name: 'wrong.json',
          mimeType: 'application/json',
          buffer: Buffer.from(JSON.stringify(modified)),
        })
        await page.getByText('Select a progress file', { exact: false }).waitFor()
        await file.setInputFiles(progress)
        await page.getByText('Attempt 2 of 3', { exact: false }).waitFor()
      }
    }
    for (const [k, a] of s.trials.entries())
      await page.locator('select[name="' + a.label + '"]').selectOption(k === 2 ? '3' : '1')
    if (i === 0) {
      await page.locator('[name=reason]').fill('   ')
      await button('Save ranking')
      assert.match(await page.locator('[role=alert]').innerText(), /influenced/)
    }
    await page.locator('[name=reason]').fill('Synthetic preference only')
    await button('Save ranking')
  }
  const result = await save('Download results')
  assert.equal(result, join(root, 'P001.json'))
  assert.deepEqual(verifyStudy(input, result), { participant: 'P001', complete: true })
  assert.deepEqual(errors, [])
  assert.ok(requests.every((req) => req === url || req.startsWith('blob:')))
  const sheet = JSON.parse(readFileSync(result, 'utf8')) as Sheet
  for (const s of sheet.sessions) {
    assert.deepEqual(
      s.trials.map((t) => t.rank),
      [1, 1, 3],
    )
    assert.equal(s.trials[0].successfulSeconds, null)
    assert.deepEqual(s.trials[0].blockers, ['Synthetic obstacle', 'Second synthetic obstacle'])
    assert.ok(s.trials[1].successfulSeconds! > 0)
    assert.deepEqual(s.trials[2].blockers, [])
  }
  const invalid = join(root, 'invalid.json')
  sheet.sessions[0].trials[0].successfulSeconds = 9
  writeFileSync(invalid, JSON.stringify(sheet))
  assert.throws(() => verifyStudy(input, invalid))
  writeFileSync(input, readFileSync(result))
  const score = scoreStudy(dir)
  assert.equal(score.status, 'internal')
  assert.equal(score.decision, 'not assessed')
  assert.ok(!score.issues.some((issue) => issue.includes('Incomplete reviews')))
  assert.equal(
    Object.values(score.overall).reduce((n, v) => n + v.observed, 0),
    18,
  )
})
