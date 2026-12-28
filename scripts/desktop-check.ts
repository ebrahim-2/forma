import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync, readdirSync, cpSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { base, execute, runCheck } from '../src/core.ts'
import { Store } from '../src/store.ts'
import { fixture } from './scale.ts'
import { desktopRevision, inbox } from '../src/desktop.ts'

// Build an instrumented release application with the exact distribution assets.
// The test probe is compiled out of the distributable build.
const storeDir = mkdtempSync(join(tmpdir(), 'forma-acceptance-'))
const bin = join(
  base,
  'src-tauri',
  'target',
  'release',
  'bundle',
  'macos',
  'Forma.app',
  'Contents',
  'MacOS',
  'forma-desktop',
)
const samples = join(base, '.desktop-build', 'seed')
try {
  if (!existsSync(join(samples, 'projects')))
    execFileSync('npm', ['run', 'desktop:seed'], { cwd: base, stdio: 'inherit' })
  execFileSync(
    join(base, 'node_modules', '.bin', 'tauri'),
    ['build', '--bundles', 'app', '--features', 'acceptance'],
    { cwd: base, stdio: 'inherit' },
  )
  const resources = resolve(bin, '../../Resources/seed')
  for (const id of ['wayfare', 'roster', 'service', 'field-notes', 'paper-post', 'relay', 'meridian']) {
    assert(existsSync(join(resources, 'projects', id, 'records.sqlite')), 'Bundle is missing ' + id)
  }
  cpSync(resources, storeDir, { recursive: true })
  writeFileSync(join(storeDir, '.acceptance'), 'disposable')
  const store = new Store(storeDir)
  for (const project of store.list()) assert.equal(store.source(project.id).project.name, project.name)
  const sample = fixture()
  const ref = store.create(sample, 'acceptance-scale')
  await desktopRevision(store, ref.id, ref.revision)
  if (process.argv[3]) cpSync(resolve(process.argv[3]), join(storeDir, 'cache', ref.id), { recursive: true })
  const checked = await runCheck(store, ref.id, ref.revision, [])
  assert(checked.ok && checked.cases.length === 300)
  const probe = spawnSync(bin, [], {
    encoding: 'utf8',
    env: { ...process.env, FORMA_HOME: storeDir },
    timeout: 200000,
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  if (probe.error) throw probe.error
  const prefix = 'FORMA_RESULT '
  const line = probe.stdout.split('\n').find((row) => row.startsWith(prefix))
  assert(line, 'Desktop probe exited without returning measurements')
  const result = JSON.parse(line.slice(prefix.length))
  assert.equal(result.result.ok, true, JSON.stringify(result))
  assert.equal(probe.status, 0)
  const exports = join(storeDir, 'exports')
  const filenames = readdirSync(exports, { recursive: true, encoding: 'utf8' })
  const png = filenames.find((name) => name.endsWith('.png') && name.startsWith('media-'))
  const movie = filenames.find((name) => /\.(mp4|webm)$/.test(name) && name.startsWith('media-'))
  assert(png && movie, 'Native media export did not produce both files')
  assert.equal(readFileSync(join(exports, png)).subarray(1, 4).toString(), 'PNG')
  const encoded = readFileSync(join(exports, movie))
  assert(encoded.length > 10000)
  assert(encoded.toString('ascii', 4, 8) === 'ftyp' || encoded.toString('hex', 0, 4) === '1a45dfa3')
  const back = new Store(storeDir)
  const wayfare = back.summary('wayfare')
  assert.equal(wayfare.selected, 'map')
  assert.equal(wayfare.handoffApproved, true)
  assert.equal(wayfare.comments[0].replies.length, 1)
  assert.equal(wayfare.comments[0].anchor.element, 'open-stay')
  assert.equal(back.summary('roster').selected, null)
  const sera = back.summary('service')
  assert.equal(sera.selected, 'room')
  assert.equal(sera.handoffApproved, false)
  assert.equal(sera.layout?.revision, sera.revision)
  assert.equal(sera.layout?.pages.length, 1)
  const page = sera.layout.pages[0]
  assert.equal(page.name, 'Booking review')
  assert.ok(page.id.startsWith('review:'))
  const keys = sera.project.screens.flatMap((screen) =>
    screen.states.map((state) => screen.id + '/' + state.id),
  )
  assert.equal(keys.length, 12)
  assert.deepEqual(page.keys, keys)
  const [ticket] = inbox(back)
  assert.equal(ticket.task, 'Join a shift')
  const input = { ticket: ticket.id, id: 'shifts' }
  const created = await execute(back, 'begin', input)
  assert.deepEqual(await execute(back, 'begin', input), created)
  const first = back.summary('shifts')
  assert.equal(first.project.brief, ticket.task)
  assert.equal(first.selected, null)
  assert(
    existsSync(
      join(storeDir, 'previews', 'shifts', first.revision, first.project.directions[0].id + '.html'),
    ),
  )
  const json = JSON.stringify(
    {
      ...result,
      roundTrip: 'passed',
      reviewPage: { name: page.name, frames: page.keys.length },
      sampleStates: checked.cases.length,
    },
    null,
    2,
  )
  if (process.argv[2]) writeFileSync(resolve(process.argv[2]), json + '\n')
  console.log(json)
} finally {
  rmSync(storeDir, { recursive: true, force: true })
}
