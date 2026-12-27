// Package only the checked-in example sources. Never copy a user's active library.
import { chmodSync, readdirSync, mkdirSync, mkdtempSync, renameSync, rmSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { base, execute, runCheck } from '../src/core.ts'
import { Store } from '../src/store.ts'

const out = join(base, '.desktop-build')
mkdirSync(out, { recursive: true })
const dir = mkdtempSync(join(out, 'samples-'))
try {
  const store = new Store(dir)
  for (const id of ['wayfare', 'roster', 'service']) {
    const ref = (await execute(store, 'create', {
      from: join(base, 'examples', id),
      request: 'example-' + id,
    })) as { revision: string; desktopWarning?: string }
    if (ref.desktopWarning) throw Error(ref.desktopWarning)
    const qa = await runCheck(store, id, ref.revision, [])
    if (!qa.ok) throw Error(id + JSON.stringify(qa.findings.slice(0, 5)))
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
