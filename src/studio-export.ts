// The webview may choose a tool and a recipe, never a file path. One private
// receipt per export lets Codex read the exact recipe a person chose.
import { mkdirSync, readdirSync, existsSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { z } from 'zod'
import { slug, revision } from './validate.ts'
import { assert, digest, regular } from './store-history.ts'
import { readBounded } from './sync-inventory.ts'
import { assetOperation } from './assets.ts'
import type { Store } from './store.ts'

const recipe = z.strictObject({
  tool: z.enum(['brand', 'icons', 'type', 'google-font', 'motion', 'illustration', 'benchmark']),
  direction: slug,
  spec: z.unknown(),
})
const receipt = recipe.extend({
  id: slug,
  revision,
  ticket: z.string().uuid(),
  created: z.iso.datetime(),
  files: z.record(z.string(), z.string().length(64)),
})
function folder(store: Store, id: string, create = false) {
  const root = join(store.root, 'Studio exports')
  if (create) mkdirSync(root, { recursive: true, mode: 0o700 })
  regular(root, true)
  const base = join(root, slug.parse(id))
  if (create) mkdirSync(base, { recursive: true, mode: 0o700 })
  regular(base, true)
  return base
}
function fingerprint(dir: string) {
  const files: Record<string, string> = Object.create(null)
  let count = 0,
    bytes = 0
  function visit(root: string, prefix = '', depth = 0) {
    assert(depth <= 12, 'Unexpected studio folder depth')
    for (const item of readdirSync(root, { withFileTypes: true }).sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
    )) {
      assert(++count <= 5000, 'Too many files in studio export')
      const path = join(root, item.name)
      const key = prefix + item.name
      if (key === 'studio-receipt.json') continue
      if (item.isDirectory()) {
        regular(path, true)
        visit(path, key + '/', depth + 1)
      } else {
        const content = readBounded(path, 64 * 1024 * 1024)
        bytes += content.length
        assert(bytes <= 512 * 1024 * 1024, 'Studio export too large')
        files[key] = digest(content)
      }
    }
  }
  visit(dir)
  return files
}
export async function studioExport(store: Store, id: string, rev: string, body: unknown) {
  const input = recipe.parse(body)
  const { direction, tool, spec } = input
  const p = store.summary(id, rev).project
  assert(
    p.directions.some((d) => d.id === direction),
    'Unknown direction',
  )
  const ticket = randomUUID(),
    out = join(folder(store, id, true), ticket)
  if (tool === 'brand')
    await assetOperation(store, 'brand-kit', { id, revision: rev, direction, spec, out }, (v) => v)
  if (tool === 'icons') await assetOperation(store, 'icons', { spec, out }, (v) => v)
  if (tool === 'motion') await (await import('./motion.ts')).exportMotion(spec, out)
  if (tool === 'google-font') await (await import('./google-fonts.ts')).exportGoogleFont(store, spec, out)
  if (tool === 'type') await (await import('./font-tools.ts')).exportType(spec, out)
  if (tool === 'illustration') (await import('./illustration-kit.ts')).exportArt(spec, out)
  if (tool === 'benchmark') (await import('./comparison-pack.ts')).projectPack(store, id, rev, spec, out)
  regular(out, true)
  const files = fingerprint(out)
  const record = JSON.stringify(
    receipt.parse({ id, revision: rev, ticket, created: new Date().toISOString(), ...input, files }),
  )
  writeFileSync(join(out, 'studio-receipt.json'), record, { flag: 'wx', mode: 0o600 })
  return { ticket, path: out, checksum: digest(record), total: Object.keys(files).length }
}
export const exportArgs = {
  id: slug,
  revision: revision.optional(),
  ticket: z.string().uuid(),
  checksum: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
}
export function readExport(store: Store, params: unknown) {
  const input = z.strictObject(exportArgs).parse(params)
  const out = join(folder(store, input.id), input.ticket)
  assert(existsSync(out), 'Studio export not found')
  regular(out, true)
  const raw = readBounded(join(out, 'studio-receipt.json'), 4 * 1024 * 1024)
  const r = receipt.parse(JSON.parse(raw.toString()))
  assert(
    r.id === input.id && r.ticket === input.ticket && (!input.revision || input.revision === r.revision),
    'Wrong project or revision',
  )
  assert(!input.checksum || digest(raw) === input.checksum, 'Studio receipt changed')
  assert(JSON.stringify(fingerprint(out)) === JSON.stringify(r.files), 'Studio assets changed after export')
  store.summary(input.id, r.revision)
  return { ...r, path: out, checksum: digest(raw) }
}
