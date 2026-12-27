import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { stateKey } from './validate.ts'
import { current, put } from './store-records.ts'
import { designPages } from './canvas-pages.ts'
import type { ReviewLayout } from './review-pages.ts'

const coordinate = z.number().int().min(-10000000).max(10000000)
const input = z.strictObject({
  base: z.string().uuid().nullable(),
  pages: z
    .array(
      z.strictObject({
        id: z.string().regex(/^review:[0-9a-f-]{36}$/),
        name: z.string().trim().min(1).max(120),
        keys: z.array(stateKey).max(20000),
      }),
    )
    .max(250),
  positions: z
    .array(z.strictObject({ page: z.string().max(100), key: stateKey, x: coordinate, y: coordinate }))
    .max(20000),
})

export function saveLayout(db: DatabaseSync, revision: string, value: unknown): ReviewLayout {
  const { project } = current(db, revision)
  const { base, pages, positions } = input.parse(value)
  const latest = db.prepare("SELECT id FROM events WHERE kind='layout' ORDER BY seq DESC LIMIT 1").get()
  if ((latest?.id ?? null) !== base) throw Error('The canvas changed in another window. Try again.')
  const allowed = new Map(designPages(project).map((p) => [p.id, new Set(p.frames.map((f) => f.key))]))
  const keys = allowed.get('all')!
  for (const page of pages) {
    if (
      allowed.has(page.id) ||
      new Set(page.keys).size !== page.keys.length ||
      page.keys.some((k) => !keys.has(k))
    )
      throw Error('Unknown or duplicate canvas entry.')
    allowed.set(page.id, new Set(page.keys))
  }
  const moved = new Set<string>()
  for (const pos of positions) {
    const target = pos.page + '/' + pos.key
    if (moved.has(target) || !allowed.get(pos.page)?.has(pos.key)) throw Error('Invalid artboard position.')
    moved.add(target)
  }
  return put(db, 'layout', { revision, pages, positions })
}
