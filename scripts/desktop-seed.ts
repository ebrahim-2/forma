import { samples, createSample, reviewSample } from '../src/samples.ts'
// Package only the checked-in example sources. Never copy a user's active library.
import {
  readFileSync,
  writeFileSync,
  chmodSync,
  readdirSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  existsSync,
} from 'node:fs'
import { join } from 'node:path'
import { base, runCheck, reportFor } from '../src/core.ts'
import { Store } from '../src/store.ts'

const out = join(base, '.desktop-build')
mkdirSync(out, { recursive: true })
const dir = mkdtempSync(join(out, 'samples-'))
try {
  const store = new Store(dir)
  for (const id of samples) {
    const ref = await createSample(store, id)
    if (id === 'service') await reviewSample(store, ref.revision)
    else await runCheck(store, id, ref.revision, [])
    const qa = reportFor(store, id, ref.revision)
    if (!qa.ok) throw Error(id + JSON.stringify(qa.findings.slice(0, 5)))
    // Only the canonical example evidence ships. First user check archives
    // this report before replacing it, just as it does for 2.1 libraries.
    const report = join(dir, 'reports', id, ref.revision)
    if (qa.runs.length !== 1 || qa.regressions.length) throw Error('Unexpected sample check history')
    const run = join(report, 'run-' + qa.run + '.json')
    const { run: _run, ...sample } = JSON.parse(readFileSync(run, 'utf8'))
    writeFileSync(join(report, 'report.json'), JSON.stringify(sample))
    rmSync(run)
    console.log(id, qa.cases.length, 'previews checked')
  }
  rmSync(join(dir, 'cache'), { recursive: true, force: true })
  // Apple signing removes extended attributes on the staging copy, including Git objects.
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) chmodSync(join(entry.parentPath, entry.name), 0o644)
  }
  const seed = join(out, 'seed')
  if (existsSync(seed)) rmSync(seed, { recursive: true, force: true })
  renameSync(dir, seed)
} finally {
  if (existsSync(dir)) rmSync(dir, { recursive: true, force: true })
}
