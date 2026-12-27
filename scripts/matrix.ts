import { resolve, join } from 'node:path'
import { writeFileSync, mkdirSync } from 'node:fs'
import { allKeys, base, dataRoot } from '../src/core.ts'
import { readSource } from '../src/validate.ts'
import { check } from '../src/qa.ts'
import type { Target } from '../src/types.ts'

const root = resolve(process.argv[2] ?? join(dataRoot, 'matrix'))
mkdirSync(root, { recursive: true })
for (const id of ['wayfare', 'roster', 'service']) {
  const source = readSource(join(base, 'examples', id))
  const narrow = id === 'roster' ? 1024 : 320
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
  const targets = sizes.flatMap((settings) => allKeys(source.project).map((key) => ({ key, ...settings })))
  const result = await check(source, targets, join(root, id))
  writeFileSync(join(root, id + '.json'), JSON.stringify(result, null, 2))
  console.log(id, result.cases.length + ' cases, ' + result.findings.length + ' findings', result.renderer)
  if (!result.ok || result.cases.length !== targets.length) {
    console.error(result.findings.slice(0, 8))
    process.exitCode = 1
  }
}
