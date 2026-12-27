// Import without replacing projects or removing the original library.
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { base, dataRoot } from '../src/core.ts'
import { desktopSync } from '../src/desktop.ts'
import { Store } from '../src/store.ts'

const source = resolve(process.argv[2] ?? join(base, '.forma'))
if (source === dataRoot || !existsSync(join(source, 'projects')))
  throw Error('Choose a different, existing Forma library.')
const original = new Store(source)
const target = new Store(dataRoot)
const occupied = new Set(target.list().map((item) => item.id))
for (const { id } of original.list()) {
  if (occupied.has(id)) {
    console.log('Kept existing project', id)
    continue
  }
  const stage = mkdtempSync(join(tmpdir(), 'forma-upgrade-'))
  try {
    const { path } = original.backup(id, join(stage, 'copy'))
    target.recover(path)
    console.log('Imported', id, await desktopSync(target, id))
  } finally {
    rmSync(stage, { recursive: true, force: true })
  }
}
