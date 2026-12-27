import { createHash } from 'node:crypto'
import type { Source } from './types.ts'
export async function preflight(src: Source) {
  const { compile } = await import('./render.ts')
  const { signatures } = await import('./qa-graph.ts')
  const result = signatures(src, await compile(src))
  // Acceptance criteria can change independently of the pixels. Preserve
  // unrelated app evidence when only one behavior has been redefined.
  for (const rule of [...(src.project.product?.requirements ?? [])].sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  )) {
    for (const key of rule.targets) {
      result.set(
        key,
        createHash('sha256')
          .update(JSON.stringify([result.get(key), rule.id, rule.statement, rule.acceptance]))
          .digest('hex'),
      )
    }
  }
  return result
}
