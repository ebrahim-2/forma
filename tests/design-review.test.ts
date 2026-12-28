import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomFillSync } from 'node:crypto'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport, getDefaultEnvironment } from '@modelcontextprotocol/sdk/client/stdio.js'
import { PNG } from 'pngjs'
import { allKeys, base, execute } from '../src/core.ts'
import { type designReview } from '../src/design-review.ts'
import type { QAResult } from '../src/qa.ts'
import type { CheckReport } from '../src/reports.ts'
import { Store } from '../src/store.ts'
import { readSource } from '../src/validate.ts'

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'forma-design-review-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const store = new Store(root)
  const source = readSource(join(base, 'examples/service'))
  const { id, revision } = store.create(source, 'test')
  const dir = join(root, 'reports', id, revision)
  mkdirSync(dir, { recursive: true })
  const starts = source.project.directions.map((d) => d.start)
  const rows: QAResult[] = allKeys(source.project).map((key, i) => {
    // Three identical conflict views, including different PNG encodings.
    const conflict = key.includes('-conflict/')
    const image = new PNG({ width: 200, height: 200 })
    image.data.fill(conflict ? 222 : i + 5)
    const screenshot = i.toString().padStart(64, '0') + '.png'
    writeFileSync(
      join(dir, screenshot),
      PNG.sync.write(image, { filterType: conflict && key.startsWith('room-') ? 0 : 4 }),
    )
    return {
      key,
      screenshot,
      target: { key, width: 200, height: 200, locale: 'en', theme: 'light', fontScale: 1 },
      cached: false,
      status: 'passed',
      findings: [],
    }
  })
  const publish = (cases: QAResult[] = rows, scope: CheckReport['scope'] = 'all') =>
    store.publishCheck(id, {
      revision,
      ok: cases.every((c) => c.status === 'passed'),
      cases,
      scope,
      renderer: 'test',
      groups: [],
      findings: [],
      affected: [],
      removed: [],
      cached: 0,
      rendered: cases.length,
    })
  const review = (args = {}) =>
    execute(store, 'design-review', { id, revision, ...args }) as Promise<ReturnType<typeof designReview>>
  return { store, id, revision, dir, publish, rows, starts, review, source }
}

test('blind contacts group decoded pixels and keep declared state and inspection coverage separate', async (t) => {
  const { store, id, revision, dir, publish, rows, starts, review } = fixture(t)
  const report = publish()
  const conflicts = rows.filter((c) => c.key.includes('-conflict/'))
  const files = conflicts.map((c) => readFileSync(join(dir, c.screenshot!)))
  assert(!files[0].equals(files[1]))
  store.saveWork(id, revision, {
    kind: 'verification',
    summary: 'Fixture checks',
    ok: true,
    at: report.at,
    cases: 12,
    audited: 18,
    counts: { error: 0, warning: 0, review: 1, excepted: 0 },
    issues: [{ key: 'book-conflict/ready', code: 'competing-actions', detail: 'fixture', repair: 'fixture' }],
  })
  store.saveWork(
    id,
    revision,
    {
      kind: 'assessment',
      summary: 'Unshared comments',
      method: 'self',
      reviewer: 'Reviewer',
      inspected: starts,
      decision: 'present',
      findings: [],
      tradeoff: 'Hidden tradeoff',
    },
    report,
  )
  const before = store.summary(id)
  const savedFiles = readdirSync(dir)
  const full = await review()
  assert.equal(full.summary.images, 12)
  assert.equal(full.summary.uniqueImages, 10)
  assert.equal(full.summary.repeatedAcrossDirections, 1)
  assert.equal(full.assessment.inspectedStates, 3)
  assert.equal(full.assessment.imagesWithoutInspection, 7)
  assert.equal(full.assessment.uninspectedPossibleSetbacks, 3)
  assert.equal(full.assessment.method, 'self')
  assert(full.system.components.documented > 0)
  assert.deepEqual(
    full.items.slice(0, 3).map((item) => item.key),
    starts,
  )
  const row = full.items[3]
  assert(row.sharedTask && row.possibleSetback)
  assert.equal(row.uninspected, 3)
  assert.deepEqual([...row.examples].sort(), conflicts.map((c) => c.key).sort())
  assert.deepEqual(row.flags, ['competing-actions'])
  assert.equal(full.audit?.counts.review, 1)
  assert(!/Unshared|Hidden|recommended|rationale/.test(JSON.stringify(full)))
  const page = await review({ limit: 2, offset: 3 })
  assert.deepEqual(page.items, full.items.slice(3, 5))
  assert.equal(page.nextOffset, 5)
  assert.equal((await review({ offset: 10 })).nextOffset, null)
  assert.deepEqual(store.summary(id), before)
  assert.deepEqual(readdirSync(dir), savedFiles)
  await assert.rejects(review({ limit: 101 }))
  publish()
  const fresh = await review()
  assert.equal(fresh.assessment.method, null)
  assert.equal(fresh.audit, null)
})

test('subset review binds settings and snapshot indices to an archived run and exact revision', async (t) => {
  const { rows, publish, review, id, revision, source, store } = fixture(t)
  const first = rows[0],
    other = rows[1]
  const spot = publish(
    [
      first,
      { ...other, key: first.key, target: { ...first.target, locale: 'ar', fontScale: 2, theme: 'dark' } },
    ],
    'subset',
  )
  const current = await review()
  assert.equal(current.evidence.scope, 'subset')
  assert.equal(current.summary.uncheckedStates, 11)
  assert.equal(current.targets.total, 2)
  const second = current.items.find((c) => c.target?.locale === 'ar')
  assert(second?.snapshot?.includes('--index 1 --run ' + spot.run))
  assert.equal(second?.target?.fontScale, 2)
  publish()
  const failed = publish([{ ...first, status: 'failed' }], 'subset')
  const broad = await review()
  assert.equal(broad.evidence.openRegressions, 1)
  assert.equal(broad.evidence.checksPassed, false)
  assert.equal((await review({ run: failed.run })).summary.failed, 1)
  assert.deepEqual((await review({ run: spot.run })).items, current.items)
  const next = store.propose(id, revision, source, 'New version', 'next')
  assert.equal((await review({ revision: next.revision })).evidence.status, 'missing')
  assert.equal((await review()).summary.uniqueImages, 10)
  await assert.rejects(review({ revision: '0'.repeat(40) }))
})

test('broken, linked and mismatched artifacts give explicit gaps without a snapshot command', async (t) => {
  const { dir, review, rows, revision } = fixture(t)
  const file = join(dir, 'report.json')
  const cases = rows.slice(0, 6)
  const report = { revision, at: new Date().toISOString(), ok: true, scope: 'subset', cases }
  writeFileSync(file, '{')
  assert.equal((await review()).evidence.status, 'invalid')
  writeFileSync(file, JSON.stringify({ ...report, revision: '0'.repeat(40) }))
  assert.equal((await review()).evidence.status, 'mismatch')
  cases[0].screenshot = '../elsewhere.png'
  cases[1].screenshot = 'linked.png'
  symlinkSync(rows[9].screenshot!, join(dir, 'linked.png'))
  cases[2].screenshot = undefined
  writeFileSync(join(dir, cases[3].screenshot!), 'broken')
  cases[4].target.key = 'missing/key'
  const duplicate = join(dir, cases[5].screenshot!)
  const png = readFileSync(duplicate)
  writeFileSync(duplicate, Buffer.concat([png.subarray(0, 33), png.subarray(8)]))
  writeFileSync(file, JSON.stringify(report))
  const damaged = await review()
  assert.equal(damaged.summary.images, 0)
  assert.equal(damaged.summary.unavailableImages, 6)
  assert.equal(damaged.summary.invalidCases, 1)
  assert(damaged.items.every((c) => c.issue && !c.snapshot))
  assert.equal(damaged.items.filter((c) => c.issue === 'unreadable').length, 5)
  assert.equal(damaged.items.filter((c) => c.issue === 'missing').length, 1)
})

test('CLI and MCP return the same contact list and a usable snapshot reference', async (t) => {
  const { store, id, revision, publish, rows, dir, starts } = fixture(t)
  const full = publish()
  const env = { ...getDefaultEnvironment(), FORMA_HOME: store.root }
  const args = ['--import', 'tsx', 'src/cli.ts']
  const cli = (...command: string[]) =>
    JSON.parse(execFileSync(process.execPath, [...args, ...command], { cwd: base, env, encoding: 'utf8' }))
  const result = cli('design-review', id, '--revision', revision, '--limit', '1')
  const image = cli(...result.items[0].snapshot.split(' '))
  assert.equal(image.key, result.items[0].key)
  assert.equal(image.revision, revision)
  const client = new Client({ name: 'design-review', version: '1' })
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: [...args, 'mcp'], cwd: base, env }),
  )
  try {
    const names = new Set((await client.listTools()).tools.map((t) => t.name))
    for (const tool of ['patterns', 'art-review', 'consistency', 'studies', 'taste', 'learn', 'simulate'])
      assert(names.has('forma_' + tool))
    const exportReview = (out: string) =>
      client.callTool({ name: 'forma_art-review', arguments: { id, revision, task: 'Choose a table', out } })
    assert((await exportReview('../outside')).isError)
    assert(!(await exportReview('independent')).isError)
    assert.equal(
      JSON.parse(readFileSync(join(store.root, 'workspace', 'independent', 'response.json'), 'utf8'))
        .observations.length,
      12,
    )
    for (const op of ['patterns', 'taste']) {
      const response = await client.callTool({ name: 'forma_' + op, arguments: { id, revision } })
      assert(!response.isError && Array.isArray(response.content))
      assert.deepEqual(JSON.parse(response.content[0].text), cli(op, id, '--revision', revision))
    }
    async function call(args: Record<string, unknown>) {
      const response = await client.callTool({
        name: 'forma_design-review',
        arguments: { id, revision, ...args },
      })
      assert(!response.isError)
      assert(Array.isArray(response.content) && response.content[0].type === 'text')
      const [summary, ...attachments] = response.content
      return { data: JSON.parse(summary.text), attachments, text: summary.text }
    }
    for (const args of [{}, { images: false }]) {
      const response = await call({ limit: 1, ...args })
      assert.deepEqual(response.data, result)
      assert.equal(response.attachments.length, 0)
    }
    const enabled = await call({ images: true })
    assert.equal(enabled.attachments.length, 6)
    assert(!enabled.text.includes('iVBOR'))
    for (const [i, key] of starts.entries()) {
      const label = enabled.attachments[2 * i],
        image = enabled.attachments[2 * i + 1]
      assert.equal(label.type, 'text')
      assert(label.text.includes(key))
      assert.equal(enabled.data.items[i].image, i + 1)
      assert.equal(image.type, 'image')
      assert.equal(image.mimeType, 'image/png')
      assert.deepEqual(
        Buffer.from(image.data, 'base64'),
        readFileSync(join(dir, rows.find((r) => r.key === key)!.screenshot!)),
      )
    }
    const paged = await call({ images: true, offset: 3, limit: 1 })
    assert.equal(paged.attachments.length, 2)
    assert(paged.attachments[0].text.includes(paged.data.items[0].key))

    const unsafe = publish([{ ...rows[0], screenshot: '../secret.png' }], 'subset')
    assert.equal((await call({ run: unsafe.run, images: true })).attachments.length, 0)
    const bad = join(dir, rows[0].screenshot!)
    writeFileSync(bad, 'bad file')
    const broken = publish([rows[0]], 'subset')
    assert.equal((await call({ images: true, run: broken.run })).attachments.length, 0)
    const valid = await call({ images: true, run: full.run, limit: 3 })
    assert.equal(valid.attachments.length, 4)
    assert(valid.attachments[0].text.includes(starts[1]))

    const large = rows
      .filter((r) => starts.includes(r.key))
      .map((row, i) => {
        if (i === 2) return row
        const noise = new PNG({ width: 720, height: 720 })
        randomFillSync(noise.data)
        const screenshot = 'large-' + i + '.png'
        writeFileSync(join(dir, screenshot), PNG.sync.write(noise))
        return { ...row, screenshot, target: { ...row.target, width: 720, height: 720 } }
      })
    const capped = publish(large, 'subset')
    const limited = await call({ images: true, run: capped.run })
    assert.equal(limited.attachments.length, 4)
    assert.deepEqual(
      limited.data.items.slice(0, 3).map((c: { image?: number }) => c.image),
      [1, undefined, 2],
    )
    assert(limited.attachments[2].text.includes(starts[2]))
  } finally {
    await client.close()
  }
})

test('a fresh critic receives neutral frames and returns findings bound to the exact review run', async (t) => {
  const { store, id, revision, starts, publish, source, rows, dir } = fixture(t)
  const run = publish()
  store.saveWork(id, revision, {
    kind: 'verification',
    summary: 'Test',
    ok: true,
    at: run.at,
    cases: 12,
    audited: 12,
    counts: { error: 0, warning: 0, review: 0, excepted: 0 },
    issues: [],
  })
  const out = join(store.root, 'neutral')
  const task = 'Find a room and recover when the first is unavailable.'
  const exportBundle = () => execute(store, 'art-review', { id, revision, task, out })
  await exportBundle()
  await assert.rejects(exportBundle(), /already exists/)
  const json = readFileSync(join(out, 'response.json'), 'utf8')
  const spec = JSON.parse(json)
  assert(!json.includes(id) && !json.includes(revision))
  for (const d of source.project.directions) {
    assert(!json.includes(d.rationale))
    assert(!json.includes(d.start))
  }
  assert.equal(spec.observations.length, 12)
  assert.equal(readdirSync(out).length, 14)
  for (const row of spec.observations) {
    assert.match(row.frame, /^[A-C]-[1-4]$/)
    PNG.sync.read(readFileSync(join(out, row.frame + '.png')))
    row.evidence = 'The next action is visible.'
  }
  Object.assign(spec, { decision: 'revise', summary: 'Clarify availability', tradeoff: 'Less context.' })
  const decode = (answer: unknown = spec) =>
    execute(store, 'art-review', {
      id,
      revision,
      spec: answer,
      method: 'independent',
      reviewer: 'Design reviewer',
    }) as Promise<any>
  await assert.rejects(decode(), /repair/)
  spec.observations[0].repair = 'Use a text label for status.'
  await assert.rejects(decode({ ...spec, observations: spec.observations.slice(1) }), /every frame/)
  await assert.rejects(decode({ ...spec, task: 'A different task' }), /does not match/)
  const { report, saved } = await decode()
  assert.equal(saved, false)
  assert(starts.includes(report.findings[0].key))
  assert.equal(report.blind.observations[0].key, report.findings[0].key)
  assert.equal(store.summary(id).work.length, 1)
  await assert.rejects(
    execute(store, 'contribute', { id, revision, report: { ...report, findings: [], decision: 'present' } }),
    /match the decoded/,
  )
  await assert.rejects(
    execute(store, 'contribute', { id, revision, report: { ...report, decision: 'present' } }),
    /match the decoded/,
  )
  const result = (await execute(store, 'contribute', { id, revision, report })) as any
  assert.equal(result.phase, 'repair')
  assert.equal(store.summary(id).approvals.length, 0)
  publish()
  await assert.rejects(decode(), /does not match/)
  writeFileSync(join(dir, rows[0].screenshot!), 'broken')
  await assert.rejects(execute(store, 'art-review', { id, revision, task, out: out + '-again' }), /damaged/)
  assert(!readdirSync(store.root).includes('neutral-again'))
})

test('art review respects direction scope, target parity, and stale revisions', async (t) => {
  const { id, revision, store, publish, rows, starts, source } = fixture(t)
  const out = join(store.root, 'blinded')
  const generate = (targets?: string[]) =>
    execute(store, 'art-review', { id, revision, out, task: 'Compare.', targets }) as Promise<any>
  await assert.rejects(generate(), /full check/)
  publish()
  await assert.rejects(generate(starts.slice(1)), /every active/)
  await assert.rejects(generate([...starts, starts[0]]), /Repeated/)
  const different = structuredClone(rows)
  different[0].target.theme = 'dark'
  publish(different)
  await assert.rejects(generate(), /same viewport/)
  publish()
  store.approve(id, revision, 'direction:book', 'Keep this view.')
  await assert.rejects(generate(starts), /scope/)
  assert.equal((await generate()).captures, 4)
  store.propose(id, revision, source, 'Next draft', 'next')
  await assert.rejects(generate(), /Stale/)
})
