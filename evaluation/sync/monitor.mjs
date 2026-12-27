// Run this from Codex or CI. Child processes launch only the trusted Forma CLI.
import { spawnSync } from 'node:child_process'
import { readFileSync, lstatSync } from 'node:fs'
import { resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

const [mode, id, platform, source, mapping, build, results] = process.argv.slice(2)
if (
  !process.env.FORMA_HOME ||
  !id ||
  !platform ||
  !source ||
  !mapping ||
  !['once', 'watch', 'ci'].includes(mode) ||
  (mode === 'ci' && (!build || !results))
) {
  throw Error(
    'Set FORMA_HOME, then run monitor.mjs once|watch|ci PROJECT PLATFORM SOURCE MAPPING [BUILD RESULTS]',
  )
}
const cwd = resolve(import.meta.dirname, '../..')
const home = resolve(process.env.FORMA_HOME)
function cli(...args) {
  const child = spawnSync(process.execPath, ['--import', 'tsx', 'src/cli.ts', ...args], {
    cwd,
    env: { ...process.env, FORMA_HOME: home },
    encoding: 'utf8',
    timeout: 120000,
    maxBuffer: 16 * 1024 * 1024,
  })
  if (child.error) throw child.error
  if (child.status !== 0) throw Error(child.stderr.slice(0, 2000))
  return JSON.parse(child.stdout)
}
function run() {
  const { revision } = cli('resume', id)
  const flags = [
    id,
    '--revision',
    revision,
    '--platform',
    platform,
    '--from',
    resolve(source),
    '--mapping',
    resolve(mapping),
  ]
  const scan = cli('inventory', ...flags, '--limit', '1')
  if (
    mode === 'watch' &&
    scan.sinceLast?.revision === revision &&
    scan.sinceLast.digest === scan.digest &&
    !scan.sinceLast.affected.length &&
    !scan.sinceLast.retired.length
  )
    return
  const currentBuild = mode === 'ci' ? build : (scan.sinceLast?.build ?? 'working-tree')
  if (mode === 'ci') {
    const info = lstatSync(results)
    if (!info.isFile() || info.nlink !== 1 || info.size > 4 * 1024 * 1024)
      throw Error('Expected a bounded results file')
    const envelope = JSON.parse(readFileSync(results, 'utf8'))
    if (envelope.sourceDigest !== scan.digest)
      throw Error('CI must pin the digest of the tested app in sourceDigest')
  }
  const report = cli(
    'sync-app',
    ...flags,
    '--mode',
    'apply',
    '--build',
    currentBuild,
    ...(mode === 'ci' ? ['--results', resolve(results)] : []),
  )
  const missing = [],
    unverified = []
  const tests = new Map((report.tests ?? []).map((t) => [t.key, t.status]))
  for (let start = 0; start < report.totals.states; start += 100) {
    const page = cli(
      'app-baseline',
      id,
      '--platform',
      platform,
      '--mode',
      'latest',
      '--offset',
      String(start),
      '--limit',
      '100',
    )
    if (page.revision !== revision || page.digest !== report.digest || page.build !== currentBuild)
      throw Error('Concurrent sync, retry the job')
    for (const m of page.mappings) {
      if (m.confidence !== 'explicit') continue
      if (!m.signature) missing.push(m.key)
      if (mode === 'ci' && m.tests.length && tests.get(m.key) !== 'passed') unverified.push(m.key)
    }
  }
  const visualDrift = (report.visuals ?? []).filter((v) => v.status !== 'passed').map((v) => v.key)
  console.log(
    JSON.stringify({
      id,
      revision,
      platform,
      build: currentBuild,
      digest: report.digest,
      changes: report.sinceLast,
      actions: report.totals.actions,
      missing,
      unverified,
      visualDrift,
      tested: [...tests.keys()],
    }),
  )
  if (mode === 'ci' && (!tests.size || missing.length || unverified.length || visualDrift.length))
    process.exitCode = 1
}
do {
  try {
    run()
  } catch (error) {
    if (mode !== 'watch') throw error
    console.error(String(error))
  }
  if (mode === 'watch') await wait(15000)
} while (mode === 'watch')
