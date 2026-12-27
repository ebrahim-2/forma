import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { PNG } from 'pngjs'
import { z } from 'zod'
import type { EvidenceInput } from './store-types.ts'
import { assert, digest } from './store-history.ts'
import { revision, targetSchema } from './validate.ts'
import { child, platforms, readBounded, relativeFile, type Mapped, type Platform } from './sync-inventory.ts'

const label = z.string().trim().min(1).max(500)
const path = z.string().min(1).max(1023).transform(relativeFile)
const test = z.strictObject({ name: label, status: z.enum(['passed', 'failed', 'skipped']), artifact: path })
type Test = z.infer<typeof test>
const screenshot = targetSchema
  .required()
  .extend({ file: path, scale: z.number().int().min(1).max(4).default(1) })
type Capture = z.infer<typeof screenshot>
export const resultSchema = z.strictObject({
  version: z.literal(1),
  source: z.literal('app'),
  revision,
  platform: platforms,
  build: label,
  environment: label,
  sourceDigest: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  tests: z.array(test).max(10000).default([]),
  screenshots: z.array(screenshot).max(100).default([]),
  report: z.strictObject({ format: z.enum(['playwright', 'junit']), file: path }).optional(),
})
type Context = {
  root: string
  id: string
  revision: string
  platform: Platform
  build: string
  digest: string
  mappings: Mapped[]
}

// A small, deliberately restricted JUnit interchange subset. No DTDs, entity
// substitution, external documents, recovery of malformed data or embedded HTML.
function junit(xml: string, artifact: string) {
  assert(!/<!DOCTYPE|<!ENTITY|<\w+:/i.test(xml), 'Unsupported JUnit format')
  const text = xml.replace(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>/g, '')
  const tests: Test[] = []
  const stack: string[] = []
  let active: Test | undefined
  let pos = 0
  for (const m of text.matchAll(/<([^<>]+)>/g)) {
    assert(!text.slice(pos, m.index).includes('<'), 'Invalid JUnit document')
    pos = m.index + m[0].length
    const tag = m[1]
    if (tag.startsWith('?xml ')) continue
    const name = tag.match(/^\/?([\w-]+)(?:\s|\/|$)/)?.[1]
    assert(name, 'Unsupported JUnit tag')
    const ending = tag.startsWith('/')
    if (!ending) {
      if (!stack.length) assert(name === 'testsuite' || name === 'testsuites', 'Invalid JUnit root')
      if (name === 'testcase') {
        assert(!active, 'Nested JUnit case')
        const title = tag.match(/\sname\s*=\s*(?:"([^"]+)"|'([^']+)')/)
        assert(title, 'Missing JUnit test name')
        const id = (title[1] ?? title[2])
          .replaceAll('&lt;', '<')
          .replaceAll('&gt;', '>')
          .replaceAll('&quot;', '"')
          .replaceAll('&apos;', "'")
          .replaceAll('&amp;', '&')
        const flags = Array.from(tag.matchAll(/\s(?:status|result)\s*=\s*['"]([^'"]+)['"]/gi), (m) =>
          m[1].toLowerCase(),
        )
        const failed = flags.some((x) =>
          ['fail', 'failure', 'failed', 'error', 'timeout', 'timedout'].includes(x),
        )
        const completed = flags.every((x) =>
          ['run', 'completed', 'pass', 'passed', 'success', 'successful'].includes(x),
        )
        active = test.parse({
          name: id,
          artifact,
          status: failed ? 'failed' : completed ? 'passed' : 'skipped',
        })
      } else if (active) {
        assert(
          ['failure', 'error', 'skipped', 'system-out', 'system-err', 'properties', 'property'].includes(
            name,
          ),
          'Unsupported JUnit outcome',
        )
        if (name === 'failure' || name === 'error') active.status = 'failed'
        else if (name === 'skipped' && active.status === 'passed') active.status = 'skipped'
      }
      stack.push(name)
    }
    if (ending || tag.endsWith('/')) {
      assert(stack.pop() === name, 'Unbalanced JUnit tag')
      if (name === 'testcase') {
        tests.push(active!)
        active = undefined
      }
    }
  }
  assert(!stack.length && tests.length && !text.slice(pos).trim(), 'Invalid or empty JUnit report')
  return tests
}
function playwright(json: string, artifact: string) {
  const root = JSON.parse(json)
  assert(Array.isArray(root.suites) && !root.errors?.length, 'Expected a complete Playwright report')
  const tests: Test[] = []
  const queue = [...root.suites]
  while (queue.length) {
    const suite = queue.pop()
    for (const s of suite.suites ?? []) queue.push(s)
    for (const spec of suite.specs ?? []) {
      const runs = spec.tests
      assert(Array.isArray(runs) && runs.length, 'Missing Playwright runs')
      const statuses = runs.flatMap((r: any) => r.results.map((o: any) => o.status))
      const passed =
        spec.ok === true &&
        statuses.length &&
        statuses.every((s: string) => s === 'passed') &&
        runs.every(
          (r: any) => r.status === 'expected' && r.expectedStatus === 'passed' && r.results.length === 1,
        )
      const status = passed
        ? 'passed'
        : statuses.some((s: string) => ['failed', 'timedOut', 'interrupted'].includes(s))
          ? 'failed'
          : 'skipped'
      tests.push(test.parse({ name: spec.title, status, artifact }))
    }
  }
  assert(tests.length, 'Empty Playwright report')
  return tests
}

function decode(bytes: Buffer, w: number, h: number) {
  assert(
    bytes.length >= 33 &&
      bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' &&
      bytes.toString('ascii', 12, 16) === 'IHDR' &&
      bytes[28] === 0,
    'Expected a non-interlaced PNG',
  )
  assert(
    bytes.readUInt32BE(16) === w && bytes.readUInt32BE(20) === h && w * h <= 12_000_000,
    'Screenshot dimensions mismatch or too large',
  )
  // Reject malformed duplicate headers before a decoder can allocate from them.
  let offset = 8,
    chunks = 0
  while (offset < bytes.length) {
    assert(++chunks <= 65536 && offset + 12 <= bytes.length, 'Invalid PNG chunk table')
    const kind = bytes.toString('ascii', offset + 4, offset + 8)
    assert(kind !== 'IHDR' || (offset === 8 && bytes.readUInt32BE(offset) === 13), 'Invalid PNG header')
    offset += bytes.readUInt32BE(offset) + 12
    assert(offset <= bytes.length, 'Invalid PNG chunk length')
  }
  return PNG.sync.read(bytes)
}
// Compare decoded RGBA. A density-scaled native capture is box-filtered to the
// logical viewport. Require a full match, leaving any drift for review.
function compare(actual: PNG, reference: PNG, scale: number) {
  let pixels = 0
  for (let y = 0; y < reference.height; y++) {
    for (let x = 0; x < reference.width; x++) {
      const offset = (y * reference.width + x) * 4
      for (let c = 0; c < 4; c++) {
        let total = 0
        for (let dy = 0; dy < scale; dy++)
          for (let dx = 0; dx < scale; dx++)
            total += actual.data[4 * ((y * scale + dy) * actual.width + x * scale + dx) + c]
        if (Math.round(total / (scale * scale)) !== reference.data[offset + c]) {
          pixels++
          break
        }
      }
    }
  }
  return pixels
}
function matchingPreview(ctx: Context, shot: Capture) {
  const dir = join(ctx.root, 'reports', ctx.id, ctx.revision)
  if (!existsSync(join(dir, 'report.json'))) return
  const location = child(ctx.root, 'reports/' + ctx.id + '/' + ctx.revision + '/report.json')
  const report = JSON.parse(readBounded(location, 32 * 1024 * 1024).toString())
  assert(report.revision === ctx.revision, 'Preview revision mismatch')
  const found = [...(report.regressions ?? []), ...(report.supplemental ?? []), ...report.cases].find(
    (c: any) =>
      c.key === shot.key &&
      c.target?.key === shot.key &&
      c.target.width === shot.width &&
      c.target.height === shot.height &&
      c.target.locale === shot.locale &&
      c.target.theme === shot.theme &&
      c.target.fontScale === shot.fontScale,
  )
  if (found?.status === 'passed' && found.screenshot) return readBounded(child(dir, found.screenshot), 16 * 1024 * 1024)
}

export function loadResults(file: string, ctx: Context) {
  const raw = readBounded(file)
  const data = resultSchema.parse(JSON.parse(raw.toString()))
  const base = { build: data.build, platform: data.platform, environment: data.environment }
  assert(
    data.build === ctx.build && data.platform === ctx.platform && data.revision === ctx.revision,
    'Result build, platform or design revision mismatch',
  )
  assert(!data.sourceDigest || data.sourceDigest === ctx.digest, 'App source digest changed since this run')
  let tests = data.tests
  let provenance = digest(raw)
  if (data.report) {
    assert(!tests.length, 'Supply either tests or a report')
    const bytes = readBounded(child(dirname(file), data.report.file), 16 * 1024 * 1024)
    provenance = digest(bytes)
    tests = (data.report.format === 'junit' ? junit : playwright)(bytes.toString(), data.report.file)
  }
  assert(
    tests.length <= 10000 && (tests.length || data.screenshots.length),
    'Expected tests or screenshots within limits',
  )
  const testIndex = new Map(tests.map((t) => [t.name, t]))
  assert(testIndex.size === tests.length, 'Duplicate test name, supply unique scenario names')
  const observations: (EvidenceInput & { asset?: Buffer })[] = []
  const outcomes: { key: string; status: string; missing: string[] }[] = []
  const trust = 'imported-' + (data.report?.format ?? 'app-results')
  for (const binding of ctx.mappings) {
    if (!binding.tests.length || !binding.signature || !tests.length) continue
    const bound = binding.tests.map((name) => testIndex.get(name))
    if (!bound.some(Boolean)) continue
    const missing = binding.tests.filter((name) => !testIndex.has(name))
    const status = bound.some((t) => t?.status === 'failed')
      ? 'failed'
      : bound.every((t) => t?.status === 'passed')
        ? 'passed'
        : 'stale'
    const artifact = (bound.find((t) => t?.status === 'failed') ?? bound.find(Boolean))!.artifact
    outcomes.push({ key: binding.key, status, missing })
    observations.push({
      ...base,
      key: binding.key,
      kind: 'behavior',
      status,
      artifact,
      note: trust + ' · ' + provenance + ' · ' + binding.tests.join(', ').slice(0, 2000),
    })
  }
  if (tests.length) assert(outcomes.length, 'No test names matched an active, verified binding')
  const seen = new Set<string>()
  const visuals = []
  let total = 0,
    pixelsRead = 0
  for (const shot of data.screenshots) {
    assert(!seen.has(shot.key), 'One screenshot per state per sync')
    seen.add(shot.key)
    assert(
      ctx.mappings.some((m) => m.key === shot.key && m.signature),
      'Screenshot needs a mapped state with source',
    )
    const bytes = readBounded(child(dirname(file), shot.file), 16 * 1024 * 1024)
    total += bytes.length
    pixelsRead += shot.width * shot.height * shot.scale ** 2
    assert(total <= 48 * 1024 * 1024 && pixelsRead <= 48_000_000, 'Screenshot batch too large')
    const actual = decode(bytes, shot.width * shot.scale, shot.height * shot.scale)
    const reference = matchingPreview(ctx, shot)
    const pixels = reference ? compare(actual, decode(reference, shot.width, shot.height), shot.scale) : null
    const status = pixels === null ? 'stale' : pixels ? 'failed' : 'passed'
    const note =
      (pixels === null
        ? 'No matching passing Forma preview'
        : pixels + ' different pixels vs ' + digest(reference!)) +
      ' · imported app PNG · ' +
      [shot.width + '×' + shot.height, shot.locale, shot.theme, shot.fontScale, shot.scale + 'x'].join(' ')
    visuals.push({ ...shot, pixels, status })
    observations.push({
      ...base,
      key: shot.key,
      kind: 'visual',
      status,
      asset: bytes,
      artifact: 'sha256:' + digest(bytes),
      note,
    })
  }
  return { trust, tests: outcomes, visuals, observations, provenance }
}
