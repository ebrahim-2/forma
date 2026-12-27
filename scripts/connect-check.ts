import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Store } from '../src/store.ts'
import { createSample } from '../src/samples.ts'
import { runCheck } from '../src/core.ts'

const folder = mkdtempSync(join(tmpdir(), 'forma-setup-'))
try {
  const store = new Store(folder)
  const { id, revision } = await createSample(store, 'wayfare')
  const checked = await runCheck(store, id, revision, [{ key: 'map-search/ready' }])
  if (!checked.ok) throw Error(checked.findings.map((item) => item.message).join('\n'))
  console.log('Git, SQLite, the preview compiler and the browser passed the setup check.')
} finally {
  rmSync(folder, { recursive: true, force: true })
}
