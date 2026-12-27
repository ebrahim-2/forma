import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Store } from './store.ts'
import { revision, slug } from './validate.ts'
export function reportDir(store: Store, id: string, rev: string) {
  return join(store.root, 'reports', slug.parse(id), revision.parse(rev))
}
export function reportFor(store: Store, id: string, rev: string) {
  const path = join(reportDir(store, id, rev), 'report.json')
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null
}
