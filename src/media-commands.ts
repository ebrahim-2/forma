import { lstatSync, readFileSync } from 'node:fs'
import { z } from 'zod'
import { mediaId, parseMedia, type MediaDoc } from './media-model.ts'
import { decodeShare, encodeShare, maxShareBytes } from './media-share.ts'
import { mediaRequest } from './media-store.ts'
import { mediaTemplates, templateDoc } from './media-templates.ts'
import type { Store } from './store.ts'

const version = z.number().int().positive()
const read = { id: mediaId, version: version.optional().describe('Defaults to the latest version.') }
const write = {
  id: mediaId,
  base: version.describe('Current saved version from media-read. Stale writes fail.'),
}
const document = z
  .record(z.string(), z.unknown())
  .describe('A complete forma.media/1 composition with a matching id.')
const change = z.strictObject({
  id: mediaId.describe('Existing layer ID.'),
  set: z
    .record(z.string(), z.unknown())
    .describe('Only changed layer fields, e.g. text, fill, x or keyframes. Arrays replace the entire field.'),
})

export const mediaOps = {
  'media-list': ['List local graphics and movies, newest save first. No app project required.', {}],
  'media-history': ['List immutable saved versions of one composition, newest first.', { id: mediaId }],
  'media-read': [
    'Read a graphic or movie version. The compact view omits embedded assets and animation values. Request full before media-save.',
    { ...read, detail: z.enum(['compact', 'full']).optional() },
  ],
  'media-create': [
    'Create a local graphic or movie. Use a template with an optional title or supply a full document. Existing IDs are protected.',
    {
      id: mediaId,
      template: z.enum(mediaTemplates).optional(),
      title: z.string().trim().min(1).max(180).optional(),
      document: document.optional(),
    },
  ],
  'media-save': ['Save a complete validated composition as the next local version.', { ...write, document }],
  'media-edit': [
    'Patch named layers atomically. Use one change per layer. Omitted layers, assets, comments and keyframes stay intact.',
    { ...write, changes: z.array(change).min(1).max(256) },
  ],
  'media-export': [
    'Render a PNG, SVG, silent video or editable share copy into a fresh local export folder. Nothing is sent.',
    {
      ...read,
      format: z.enum(['png', 'svg', 'video', 'share']),
      seconds: z.number().min(0).max(120).optional().describe('PNG or SVG frame time. Defaults to 0.'),
    },
  ],
  'media-import': [
    'Open an editable Forma share file as a new local composition. If its ID already exists, use the desktop to review and merge.',
    { from: z.string().min(1).max(4096) },
  ],
} as const

type Entry = { id: string; version: number; title: string; updated: number }

function load(root: string, id: string, version?: number) {
  const record = mediaRequest(root, { op: 'read', id, version }) as Omit<Entry, 'title'> & { doc: unknown }
  const doc = parseMedia(record.doc)
  if (doc.id !== id) throw Error('Unexpected composition ID.')
  return { ...record, doc }
}

function save(root: string, id: string, base: number, input: unknown) {
  const doc = parseMedia(input)
  return mediaRequest(root, { op: 'save', id, base, doc }) as Entry
}

function current(root: string, id: string, base: number) {
  const row = load(root, id)
  if (row.version !== base) throw Error('Version conflict. Reload or save a copy.')
  return row.doc
}

function compact(doc: MediaDoc) {
  const { lineage: _lineage, layers, ...details } = doc
  return {
    ...details,
    layers: layers.map(
      ({ id, name, kind, x, y, width, height, fill, text, hidden, start, end, keyframes }) => ({
        id,
        name,
        kind,
        x,
        y,
        width,
        height,
        fill,
        hidden,
        start,
        end,
        ...(kind === 'text' ? { text } : {}),
        keyframeCount: keyframes.length,
      }),
    ),
  }
}

export async function mediaOperation(
  store: Store,
  op: string,
  input: unknown,
  access: (path: string) => string,
) {
  const { root } = store
  switch (op) {
    case 'media-list':
      return mediaRequest(root, { op: 'list' }) as Entry[]
    case 'media-history': {
      const { id } = z.strictObject(mediaOps[op][1]).parse(input)
      return mediaRequest(root, { op: 'history', id }) as Entry[]
    }
    case 'media-read': {
      const { id, version, detail } = z.strictObject(mediaOps[op][1]).parse(input)
      const record = load(root, id, version)
      return detail === 'full' ? record : { ...record, doc: compact(record.doc) }
    }
    case 'media-create': {
      const { id, title, template, document } = z.strictObject(mediaOps[op][1]).parse(input)
      if (document) {
        if (title || template || document.lineage !== undefined)
          throw Error('Use one standalone document or a template. Use media-import for shared work.')
        return save(root, id, 0, document)
      }
      if (!template) throw Error('Choose a template or supply a document.')
      const doc = templateDoc(template, id)
      if (title) doc.title = title
      return save(root, id, 0, doc)
    }
    case 'media-save': {
      const { id, base, document } = z.strictObject(mediaOps[op][1]).parse(input)
      const previous = current(root, id, base)
      if (document.lineage !== undefined && document.lineage !== previous.lineage)
        throw Error('The shared origin cannot be edited.')
      return save(root, id, base, { ...document, lineage: previous.lineage })
    }
    case 'media-edit': {
      const { id, base, changes } = z.strictObject(mediaOps[op][1]).parse(input)
      const doc = current(root, id, base)
      const targets = new Set<string>()
      for (const { id: key, set } of changes) {
        if (targets.has(key)) throw Error('Combine changes for layer ' + key)
        targets.add(key)
        const index = doc.layers.findIndex((layer) => layer.id === key)
        if (index < 0) throw Error('Unknown layer ' + key)
        if (!Object.keys(set).length || Object.hasOwn(set, 'id') || Object.hasOwn(set, 'kind'))
          throw Error('Set layer properties without changing its ID or kind.')
        if (Object.hasOwn(set, 'text') && doc.layers[index].kind !== 'text')
          throw Error('Choose a text layer.')
        doc.layers[index] = { ...doc.layers[index], ...set }
      }
      return save(root, id, base, doc)
    }
    case 'media-import': {
      const { from } = z.strictObject(mediaOps[op][1]).parse(input)
      const path = access(from)
      const stat = lstatSync(path)
      if (!stat.isFile() || stat.size > maxShareBytes)
        throw Error('Choose a local Forma share file within the size limit.')
      const doc = await decodeShare(readFileSync(path, 'utf8'))
      return save(root, doc.id, 0, doc)
    }
    case 'media-export': {
      const { id, version, format, seconds } = z.strictObject(mediaOps[op][1]).parse(input)
      if (seconds !== undefined && (format === 'video' || format === 'share'))
        throw Error('Choose seconds for still exports only.')
      const record = load(root, id, version)
      const { bytes, extension } =
        format === 'share'
          ? { bytes: Buffer.from(await encodeShare(record.doc, record.version)), extension: 'forma.json' }
          : await (await import('./media-headless.ts')).renderMedia(record.doc, format, seconds ?? 0)
      const name = id + '-v' + record.version + '.' + extension
      const { path } = mediaRequest(root, { op: 'export', name, base64: bytes.toString('base64') }) as {
        path: string
      }
      return { id, version: record.version, format, extension, path, bytes: bytes.length }
    }
    default:
      throw Error('Unknown media operation')
  }
}
