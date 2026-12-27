import { posix as path } from 'node:path'
import { z } from 'zod'
import type { Files } from './types.ts'
import { digest, publishDirectory, writeFiles } from './store-history.ts'
import { revision, slug } from './validate.ts'

import { assetKind as kind } from './assets.ts'
const entry = z.object({
  path: z.string().min(1).max(240),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  kind,
  subject: z.string().trim().min(1).max(180).optional(),
  theme: z.enum(['light', 'dark']).optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  source: z.string().trim().min(1).max(500),
  license: z.string().trim().min(1).max(500).nullable().optional(),
})
export type Item = z.infer<typeof entry>
const manifest = z.object({
  version: z.literal(1),
  project: slug.optional(),
  revision: revision.optional(),
  direction: slug.optional(),
  items: z.array(entry).max(4000),
})
export const json = (obj: unknown) => Buffer.from(JSON.stringify(obj, null, 2) + '\n')

function inferred(file: string): Item['kind'] | undefined {
  if (/\.(svg|png|webp|gif|avif|jpe?g)$/i.test(file)) return 'image'
  if (/\.(woff2?|otf|ttf)$/i.test(file)) return 'font'
  if (/\.riv$/i.test(file)) return 'motion'

  if (/\.(webm|mp4)$/i.test(file)) return 'video'
  if (/\.css$/i.test(file)) return 'style'
  if (/(^|\/)tokens\.json$/i.test(file)) return 'tokens'
}
function metadata(files: Files) {
  const declarations = new Map<
    string,
    { item: Item; manifest: string; project?: string; revision?: string; direction?: string }
  >()
  const issues: string[] = []
  const ambiguous = new Set<string>()
  for (const file of Object.keys(files).sort()) {
    if (path.basename(file) !== 'forma-assets.json') continue
    let doc: z.infer<typeof manifest>
    try {
      if (files[file].length > 2 * 1024 * 1024) throw Error()
      doc = manifest.parse(JSON.parse(files[file].toString()))
    } catch {
      issues.push('Invalid or oversized asset manifest ' + file)
      continue
    }
    const { items, project, revision, direction } = doc
    for (const item of items) {
      // Never use a manifest path to read files from the host or create an export.
      if (
        path.isAbsolute(item.path) ||
        item.path.includes('\\') ||
        item.path.split('/').some((p) => ['', '..', '.'].includes(p))
      ) {
        issues.push('Ignoring unsafe asset declaration in ' + file)
        continue
      }
      const relative = path.join(path.dirname(file), item.path)
      const media = inferred(relative)
      if (!Object.hasOwn(files, relative) || !media) {
        issues.push('Missing or unsupported asset ' + relative)
        continue
      }
      if (
        media !== item.kind &&
        !(media === 'image' && ['mark', 'illustration', 'icon'].includes(item.kind))
      ) {
        issues.push('Incorrect media type for ' + relative)
        continue
      }
      if (declarations.has(relative)) {
        issues.push('Conflicting declarations for ' + relative)
        ambiguous.add(relative)
      }
      declarations.set(relative, { item, manifest: file, project, revision, direction })
    }
  }
  for (const file of ambiguous) declarations.delete(file)
  return { declarations, issues }
}

type CatalogItem = Omit<Item, 'source'> & {
  bytes: number
  status: 'matched' | 'changed' | 'undeclared'
  source: string | null
  manifest?: string
  generatedFrom?: { project: string; revision?: string; direction?: string }
}

type Options = {
  id: string
  revision: string
  kind?: Item['kind']
  out?: string
  offset?: number
  limit?: number
}
export function catalog(files: Files, { id, revision, kind, out, offset = 0, limit = 40 }: Options) {
  const paths = Object.keys(files).sort()
  const { declarations, issues } = metadata(files)
  const notices = paths.filter((file) =>
    /(?:^|[\/._ -])(?:copyright|credits?|licenses?|notice|ofl)(?:[._ -][^/]*)?\.(txt|md)$/i.test(file),
  )
  const items: CatalogItem[] = []
  for (const file of paths) {
    const media = inferred(file)
    if (!media) continue
    const sha256 = digest(files[file])
    const declared = declarations.get(file)
    const current = declared?.item.sha256 === sha256 ? declared : undefined
    if (declared && !current) issues.push('Asset changed since declaration ' + file)
    const type = current?.item.kind ?? media
    if (kind && type !== kind) continue
    items.push({
      path: file,
      kind: type,
      bytes: files[file].length,
      sha256,
      status: current ? 'matched' : declared ? 'changed' : 'undeclared',
      subject: current?.item.subject,
      theme: current?.item.theme,
      width: current?.item.width,
      height: current?.item.height,
      source: current?.item.source ?? null,
      license: current?.item.license ?? null,
      manifest: declared?.manifest,
      generatedFrom: current?.project
        ? { project: current.project, revision: current.revision, direction: current.direction }
        : undefined,
    })
  }
  const index = { id, revision, total: items.length, notices, issues }
  if (out)
    publishDirectory(out, (stage) => {
      const originals: Files = Object.create(null)
      for (const item of items) originals['originals/' + item.path] = files[item.path]
      for (const file of notices) originals['originals/' + file] = files[file]
      for (const file of new Set(items.map((i) => i.manifest)))
        if (file) originals['originals/' + file] = files[file]
      writeFiles(stage, { ...originals, 'index.json': json({ ...index, items }) })
    })
  return {
    ...index,
    offset,
    items: items.slice(offset, offset + limit),
    nextOffset: offset + limit < items.length ? offset + limit : null,
    path: out,
  }
}
