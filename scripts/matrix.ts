import { resolve, join } from 'node:path'
import { writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { allKeys, dataRoot } from '../src/core.ts'
import { createSample, samples } from '../src/samples.ts'
import { Store } from '../src/store.ts'
import { check } from '../src/qa.ts'
import type { Target } from '../src/types.ts'

const root = resolve(process.argv[2] ?? join(dataRoot, 'matrix'))
mkdirSync(root, { recursive: true })
// Use the same importer as desktop seeding, including generated FDL source.
// A fresh temporary store keeps the sample revisions separate from user projects.
const stage = mkdtempSync(join(root, '.samples-'))
const summary: Record<string, unknown> = {}
try {
  const store = new Store(stage)
  for (const id of samples) {
    const { revision } = await createSample(store, id)
    const source = store.source(id, revision)
    const narrow = ['roster', 'relay'].includes(id) ? 1024 : 320
    const sizes: Omit<Target, 'key'>[] = [
      {},
      { fontScale: 1.5 },
      { width: 1440, height: 960 },
      { locale: 'ar' },
      { theme: 'dark' },
      { width: narrow, height: 840, locale: 'ar', fontScale: 1.5 },
      { height: 900, theme: 'dark', fontScale: 2 },
      { locale: 'ar', theme: 'dark' },
      { width: narrow, height: 740 },
    ]
    const keys = allKeys(source.project)
    const targets = sizes.flatMap((settings) => keys.map((key) => ({ key, ...settings })))
    const result = await check(source, targets, join(root, id))
    writeFileSync(join(root, id + '.json'), JSON.stringify(result, null, 2))
    console.log(id, result.cases.length + ' cases, ' + result.findings.length + ' findings', result.renderer)
    if (!result.ok || result.cases.length !== targets.length) {
      console.error(result.findings.slice(0, 8))
      process.exitCode = 1
    }
    const groups = new Map<string, Omit<Target, 'key'> & { passed: number; failed: number }>()
    for (const item of result.cases) {
      const { key, ...view } = item.target
      const spec = JSON.stringify(view)
      const row = groups.get(spec) ?? { ...view, passed: 0, failed: 0 }
      row[item.status]++
      groups.set(spec, row)
    }
    const { renderer, ok, findings } = result
    summary[id] = { renderer, ok, findings, total: result.cases.length, cases: [...groups.values()] }
  }
  writeFileSync(join(root, 'browser-matrix.json'), JSON.stringify(summary, null, 2) + '\n')
} finally {
  rmSync(stage, { recursive: true, force: true })
}
