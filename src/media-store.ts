import { lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import type { MediaEntry } from './media-model.ts'
import { assert, regular } from './store-history.ts'

// The native app and Codex access the same library without a running server.
// A document is an opaque snapshot. Its renderer validates the creative schema.
const schema = readFileSync(new URL('./media.sql', import.meta.url), 'utf8')
const card = 'SELECT id,title,version,updated,width,height,duration FROM '
const id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/)
const request = z.discriminatedUnion('op', [
  z.object({ op: z.literal('list') }),
  z.object({ op: z.literal('history'), id }),
  z.object({ op: z.literal('read'), id, version: z.number().int().positive().optional() }),
  z.object({ op: z.literal('save'), id, base: z.number().int().nonnegative(), doc: z.unknown() }),
  z.object({ op: z.literal('export'), name: z.string(), base64: z.string() }),
])

// 60 MiB -> 80 MiB base64, plus the small JSON envelope.
const encodedLimit = 80 * 1024 * 1024
export const mediaBodyLimit = encodedLimit + 4096
const documentLimit = 10 * 1024 * 1024
const digest = (src: string) => createHash('sha256').update(src).digest('hex')

// Base64 data URLs need no JSON escaping. Count their original bytes toward
// the document limit while serializing only the compact snapshot.
function pack(doc: Record<string, unknown>) {
  const images: { index: number; hash: string; src: string }[] = []
  let bytes = 0
  if (Array.isArray(doc.layers)) {
    const layers = doc.layers.map((layer, index) => {
      const src = layer?.src
      if (
        layer?.kind !== 'image' ||
        typeof src !== 'string' ||
        !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(src)
      )
        return layer
      bytes += src.length
      assert(images.length < 256 && bytes <= documentLimit, 'Too much embedded image data')
      images.push({ index, hash: digest(src), src })
      return { ...layer, src: '' }
    })
    doc = { ...doc, layers }
  }
  const text = JSON.stringify(doc)
  assert(Buffer.byteLength(text) + bytes <= documentLimit, 'Composition exceeds 10 MiB')
  return { text, images }
}

function unpack(db: DatabaseSync, id: string, version: number, text: string) {
  const doc = JSON.parse(text)
  const images = db.prepare(`SELECT i.layer_index,i.digest,a.src FROM media_images i
    LEFT JOIN media_assets a ON a.id=i.id AND a.digest=i.digest WHERE i.id=? AND i.version=?`)
  let bytes = Buffer.byteLength(text)
  for (const { layer_index, digest: hash, src } of images.iterate(id, version)) {
    const layer = doc.layers?.[Number(layer_index)]
    assert(layer?.kind === 'image' && layer.src === '' && typeof src === 'string', 'Missing media image')
    bytes += Buffer.byteLength(src)
    assert(bytes <= documentLimit && digest(src) === hash, 'Damaged media image')
    layer.src = src
  }
  return doc
}

function exportFile(root: string, name: string, data: string) {
  assert(
    Buffer.byteLength(name) <= 180 &&
      /^[\p{L}\p{N}_-][\p{L}\p{N} _.\-]*\.(png|svg|mp4|webm|json|html|gif)$/u.test(name),
    'Invalid media filename',
  )
  assert(data.length > 0 && data.length <= encodedLimit, 'Export a nonempty file up to 60 MiB')
  const bytes = Buffer.from(data, 'base64')
  // Buffer.from silently tolerates invalid bytes and truncation.
  assert(bytes.toString('base64') === data, 'Invalid export data')
  const exports = join(root, 'exports')
  mkdirSync(exports, { recursive: true, mode: 0o700 })
  regular(exports, true)
  const folder = mkdtempSync(join(exports, 'media-'))
  const path = join(folder, name)
  try {
    writeFileSync(path, bytes, { flag: 'wx', mode: 0o600, flush: true })
    return { path }
  } catch (error) {
    rmSync(folder, { force: true, recursive: true })
    throw error
  }
}

export function mediaRequest(root: string, payload: unknown): unknown {
  const input = request.parse(payload)
  regular(root, true)
  if (input.op === 'export') return exportFile(root, input.name, input.base64)

  const path = join(root, 'media.sqlite')
  for (const suffix of ['', '-journal', '-wal', '-shm']) {
    const entry = lstatSync(path + suffix, { throwIfNoEntry: false })
    assert(!entry || (entry.isFile() && entry.nlink === 1), 'Invalid media library file')
    if (!entry && !suffix && input.op === 'list') return []
  }
  const db = new DatabaseSync(path, { timeout: 4000 })
  try {
    db.exec(schema)
    if (input.op === 'list') {
      return db
        .prepare(card + 'media_latest ORDER BY seq DESC')
        .all()
        .map((row) => ({ ...row }))
    }
    if (input.op === 'history') {
      return db
        .prepare(card + 'media_cards WHERE id=? ORDER BY seq DESC')
        .all(input.id)
        .map((row) => ({ ...row }))
    }
    if (input.op === 'read') {
      const select = 'SELECT id,version,updated,doc FROM media_versions WHERE id=?'
      const row = input.version
        ? db.prepare(select + ' AND version=?').get(input.id, input.version)
        : db.prepare(select + ' ORDER BY version DESC LIMIT 1').get(input.id)
      assert(row, 'Composition or version not found')
      return { ...row, doc: unpack(db, input.id, Number(row.version), String(row.doc)) }
    }
    const { id, title } = z.object({ id: z.string(), title: z.string() }).parse(input.doc)
    assert(id === input.id, 'Composition ID mismatch')
    assert(
      title.length <= 512 && title.trim() && !title.includes('\0') && [...title].length <= 256,
      'Enter a title up to 256 characters',
    )
    const { text, images } = pack(input.doc as Record<string, unknown>)

    // Serialize writers across native, HTTP and CLI processes. Closing the
    // connection on any error rolls the pending transaction back.
    db.exec('BEGIN IMMEDIATE')
    const latest = db.prepare('SELECT max(version) AS version FROM media_versions WHERE id=?').get(id)
    assert((latest?.version ?? 0) === input.base, 'Version conflict. Reload or save a copy.')
    const version = input.base + 1
    const updated = Date.now()
    const { lastInsertRowid } = db
      .prepare('INSERT INTO media_versions(id,version,title,updated,doc) VALUES(?,?,?,?,?)')
      .run(id, version, title, updated, text)
    if (images.length) {
      const known = db.prepare('SELECT 1 FROM media_assets WHERE id=? AND digest=?')
      const insert = db.prepare('INSERT INTO media_assets(id,digest,src) VALUES(?,?,?)')
      const link = db.prepare('INSERT INTO media_images(id,version,layer_index,digest) VALUES(?,?,?,?)')
      for (const { index, hash, src } of images) {
        if (!known.get(id, hash)) insert.run(id, hash, src)
        link.run(id, version, index, hash)
      }
    }
    const result = db.prepare(card + 'media_cards WHERE id=? AND seq=?').get(id, lastInsertRowid)
    assert(result, 'Missing saved composition')
    db.exec('COMMIT')
    return { ...result }
  } finally {
    db.close()
  }
}

export function mediaEntries(root: string, id?: string): MediaEntry[] {
  return mediaRequest(root, id === undefined ? { op: 'list' } : { op: 'history', id }) as MediaEntry[]
}
