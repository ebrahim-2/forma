import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PNG } from 'pngjs'
import { execute, preflight } from '../src/core.ts'
import { Store } from '../src/store.ts'
import { readSource } from '../src/validate.ts'

assert.equal(process.platform, 'darwin', 'This sample requires macOS with Swift and AppKit')
const root = join(import.meta.dirname, '..')
const artifact = 'evaluation/native-evidence/Roster.swift'
const tmp = mkdtempSync(join(tmpdir(), 'forma-native-'))
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
try {
  const binary = join(tmp, 'roster')
  const image = join(tmp, 'changed.png')
  execFileSync(
    'swiftc',
    ['-parse-as-library', '-module-cache-path', join(tmp, 'cache'), join(root, artifact), '-o', binary],
    { cwd: tmp, timeout: 90000 },
  )
  const build = 'appkit-test-' + sha(readFileSync(binary))
  const environment =
    'AppKit · macOS ' + execFileSync('/usr/bin/sw_vers', ['-productVersion'], { encoding: 'utf8' }).trim()
  const result = execFileSync(binary, [image], { cwd: tmp, encoding: 'utf8', timeout: 15000 }).trim()
  assert.equal(result, 'Verified Open 40h -> Mid 38h -> Open 40h')
  const png = readFileSync(image)
  const { width, height, data } = PNG.sync.read(png)
  assert(width >= 460 && height >= 236 && new Set(data).size > 32, 'Expected a nonblank AppKit image')

  // Add comparison targets only in this disposable project.
  const source = readSource(join(root, 'examples/roster'))
  source.project.platforms = [...new Set([...source.project.platforms, 'macos', 'ios', 'android'])]
  source.files['project.json'] = Buffer.from(JSON.stringify(source.project))
  const store = new Store(join(tmp, 'records'))
  const { id, revision } = store.create(source, 'appkit-example', await preflight(source))
  const target = { key: 'week-grid/changed', platform: 'macos', build, artifact }
  const initial = store.summary(id).coverage
  await execute(store, 'record', {
    id,
    revision,
    rows: [
      { ...target, kind: 'link', status: 'linked' },
      {
        ...target,
        kind: 'behavior',
        status: 'passed',
        image,
        environment,
        note: 'Offscreen native fixture. ' + result,
      },
    ],
  })
  const { coverage } = store.summary(id)
  const recorded = coverage.filter((c) => c.status !== 'unknown')
  assert.equal(recorded.length, 1)
  const [mac] = recorded
  assert.equal(mac.key, target.key)
  assert.equal(mac.platform, 'macos')
  assert.equal(mac.status, 'passed')
  assert.equal(mac.link?.artifact, artifact)
  assert.equal(mac.release, undefined)
  assert.equal(mac.visual, undefined)
  const screenshot = 'sha256:' + sha(png)
  assert.equal(mac.behavior?.artifact, screenshot)
  assert.deepEqual(store.asset(id, screenshot), png)
  const unchanged = ['web', 'ios', 'android']
  for (const platform of unchanged) {
    const before = initial.filter((c) => c.platform === platform)
    assert(before.some((c) => c.key === target.key))
    assert.deepEqual(
      coverage.filter((c) => c.platform === platform),
      before,
    )
  }
  console.log(
    JSON.stringify(
      {
        key: mac.key,
        build,
        environment,
        result,
        screenshot,
        width,
        height,
        bytes: png.length,
        macos: mac.status,
        unknown: unchanged,
        visual: 'untested',
        release: 'untested',
        disposable: true,
      },
      null,
      2,
    ),
  )
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
