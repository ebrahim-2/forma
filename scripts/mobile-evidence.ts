import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { PNG } from 'pngjs'
import { preflight } from '../src/core.ts'
import { Store } from '../src/store.ts'
import { scanRepository } from '../src/sync-inventory.ts'
import { syncOperation } from '../src/sync.ts'
import { readSource } from '../src/validate.ts'
import { android, fixture, ios } from './mobile-devices.ts'

const { values } = parseArgs({ options: {
  work: { type: 'string' }, platform: { type: 'string', default: 'both' },
} })
assert(values.work && ['both', 'ios', 'android'].includes(values.platform),
  'Usage: npm run mobile-evidence -- --work PATH [--platform ios|android|both]')
const work = resolve(values.work)
mkdirSync(work, { recursive: true, mode: 0o700 })
const folder = mkdtempSync(join(work, 'run-'))
const store = new Store(join(folder, 'store'))
const design = readSource(join(fixture, '../../examples/service'))
const { id, revision } = store.create(design, 'native-fixture', await preflight(design))
const key = 'room-conflict/ready'
const required = ['rendered', 'textScaled', 'review', 'back', 'confirmed',
  ...['regular', 'expanded'].flatMap(size => ['target', 'safeArea', 'labels', 'textFits'].map(name => name + '-' + size))]
const save = (path: string, data: unknown) => writeFileSync(path, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' })
const drivers = { ios, android }

async function exercise(platform: keyof typeof drivers) {
  const dir = join(folder, platform)
  mkdirSync(dir)
  const sourceDigest = scanRepository(fixture, platform).digest
  const run = randomUUID()
  const { build, device } = await drivers[platform]({ work, dir, run })
  const raw = JSON.parse(readFileSync(join(dir, 'native.json'), 'utf8'))
  assert.equal(raw.run, run, 'Report belongs to a different invocation')
  const failed = required.filter(test => raw.checks?.[test] !== true)
  const status = failed.length ? 'failed' : 'passed'
  const bytes = readFileSync(join(dir, 'conflict.png'))
  const { width, height, data } = PNG.sync.read(bytes)
  assert(width > 300 && height > 600 && new Set(data).size > 32, 'Missing native image content')
  // The adapter supports integer density. Android reports a fractional display
  // density, so its image uses physical dimensions, without rounding or resampling.
  const scale = platform === 'ios' ? raw.screenScale : 1
  const environment = device + ' · ' + platform + ' ' + raw.os + ' · ' + width + '×' + height
  const results = join(dir, 'results.json')
  save(results, {
    version: 1, source: 'app', revision, platform, build, sourceDigest, environment,
    tests: [{ name: 'testNativeConflict', status, artifact: 'native.json' }],
    screenshots: [{ key, file: 'conflict.png', width: width / scale, height: height / scale,
      scale, locale: 'en', theme: 'light', fontScale: 1 }],
  })

  const before = store.summary(id).coverage
  await syncOperation(store, 'sync-app', {
    id, revision, from: fixture, platform, build,
    mapping: join(fixture, platform + '.json'), results, mode: 'apply', out: join(dir, 'sync.json'),
  }, path => resolve(path))
  const coverage = store.summary(id).coverage
  const others = (row: typeof coverage[number]) => row.platform !== platform || row.key !== key
  assert.deepEqual(coverage.filter(others), before.filter(others))
  const cell = coverage.find(row => !others(row))!
  assert.equal(cell.link?.status, 'linked')
  assert.equal(cell.behavior?.status, status)
  assert.equal(cell.behavior?.build, build)
  assert.equal(cell.release, undefined)
  assert.equal(cell.visual?.status, 'stale', 'No matching design screenshot was rendered')
  assert.deepEqual(store.asset(id, cell.visual.artifact), bytes)
  return { platform, status, failed, checks: required.length, environment, build, visual: cell.visual.status,
    release: 'unknown', capture: join(dir, 'conflict.png'), details: join(dir, 'native.json') }
}

const observations = []
for (const platform of ['ios', 'android'] as const) {
  if (values.platform !== 'both' && values.platform !== platform) continue
  try {
    const outcome = await exercise(platform)
    observations.push(outcome)
    if (outcome.status !== 'passed') process.exitCode = 1
  } catch (cause) {
    observations.push({ platform, status: 'incomplete', error: cause instanceof Error ? cause.message : String(cause) })
    process.exitCode = 1
  }
}
const report = { project: id, revision, key, folder, observations }
save(join(folder, 'summary.json'), report)
console.log(JSON.stringify(report, null, 2))
