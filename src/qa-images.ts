import { PNG } from 'pngjs'
import pixelmatch from 'pixelmatch'
import { join } from 'node:path'
import { readFileSync, writeFileSync, renameSync } from 'node:fs'
import { randomUUID, createHash } from 'node:crypto'
import { hash } from './qa-graph.ts'

export function atomic(path: string, data: Buffer | string) {
  const tmp = path + '.' + randomUUID() + '.tmp'
  writeFileSync(tmp, data, { flag: 'wx' })
  renameSync(tmp, path)
}

// Group only exact changes. Unrelated unchanged text, e.g. the name of a
// customer in another row, should not split an otherwise identical button fix.
export function compare(before: string, after: string, directory: string) {
  const old = readFileSync(before),
    next = readFileSync(after)
  if (old.equals(next)) return { pixels: 0 }
  const a = PNG.sync.read(old),
    b = PNG.sync.read(next)
  const { width, height } = a
  if (width !== b.width || height !== b.height)
    throw Error('Viewport changed. Compare both revisions at a matching size.')
  const diff = new PNG({ width, height })
  const pixels = pixelmatch(a.data, b.data, diff.data, width, height, {
    includeAA: true,
    threshold: 0,
    diffMask: true,
  })
  if (!pixels) return { pixels: 0 }
  // Include changed coordinates and both colors in the signature, not just
  // the mask. The mask alone would conflate distinct problems of the same shape.
  const signature = createHash('sha256').update(width + 'x' + height)
  const slab = Buffer.alloc(12 * 1024)
  let pos = 0
  for (let i = 0; i < diff.data.length; i += 4) {
    if (!diff.data[i + 3]) continue
    slab.writeUInt32LE(i, pos)
    slab.writeUInt32LE(a.data.readUInt32LE(i), pos + 4)
    slab.writeUInt32LE(b.data.readUInt32LE(i), pos + 8)
    pos += 12
    if (pos === slab.length) {
      signature.update(slab)
      pos = 0
    }
  }
  const group = signature.update(slab.subarray(0, pos)).digest('hex').slice(0, 24)
  const output = PNG.sync.write(diff)
  const path = join(directory, 'diff-' + hash(output) + '.png')
  atomic(path, output)
  return { pixels, group, diff: path }
}
