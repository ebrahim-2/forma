import { z } from 'zod'

export const mediaId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/)
const position = z.number().min(-100000).max(100000)
const opacity = z.number().min(0).max(1)
const time = z.number().min(0).max(120)
const color = z.string().regex(/^#[a-fA-F0-9]{6}([a-fA-F0-9]{2})?$/, 'Use #rrggbb or #rrggbbaa')
const label = z.string().trim().min(1).max(180)
const span = z.number().positive().max(32768)
const keyframe = z.strictObject({
  time,
  x: position.optional(),
  y: position.optional(),
  rotation: position.optional(),
  opacity: opacity.optional(),
  scale: z.number().min(0).max(100).optional(),
  easing: z.enum(['linear', 'ease-in', 'ease-out', 'ease-in-out']).optional(),
})
export type MediaKeyframe = z.infer<typeof keyframe>
const layer = z.strictObject({
  id: mediaId,
  name: label,
  kind: z.enum(['rect', 'ellipse', 'text', 'image', 'path']),
  x: position.default(0),
  y: position.default(0),
  width: span.default(240),
  height: span.default(120),
  rotation: position.default(0),
  opacity: opacity.default(1),
  fill: color.default('#172042'),
  stroke: color.default('#000000'),
  strokeWidth: z.number().min(0).max(1024).default(0),
  radius: z.number().min(0).max(16384).default(0),
  text: z.string().max(5000).default(''),
  font: z.enum(['Outfit', 'Geist', 'serif', 'monospace']).default('Outfit'),
  weight: z.number().int().min(100).max(900).default(600),
  size: z.number().positive().max(4096).default(72),
  align: z.enum(['left', 'center', 'right']).default('left'),
  lineHeight: z.number().min(0.4).max(4).default(1.1),
  src: z.string().max(9_000_000).default(''),
  pathWidth: span.optional(),
  pathHeight: span.optional(),
  path: z
    .string()
    .max(50_000)
    .regex(/^[MmLlHhVvCcSsQqTtAaZz0-9.eE ,+\-\s]*$/)
    .default(''),
  start: time.default(0),
  end: time.default(0),
  hidden: z.boolean().default(false),
  keyframes: z.array(keyframe).max(240).default([]),
})
export type MediaLayer = z.infer<typeof layer>
export function mediaLayer(input: z.input<typeof layer>) {
  return layer.parse(input)
}
const note = z.strictObject({
  id: mediaId,
  author: label,
  text: z.string().trim().min(1).max(4000),
  time,
  layerId: mediaId.optional(),
  resolved: z.boolean(),
  created: z.number().int().nonnegative(),
})
export type MediaNote = z.infer<typeof note>
const dimension = z.number().int().min(32).max(4096)
const documentSchema = z.strictObject({
  format: z.literal('forma.media/1'),
  id: mediaId,
  title: label,
  width: dimension,
  height: dimension,
  duration: time,
  fps: z.union([z.literal(24), z.literal(30), z.literal(60)]).default(30),
  background: color.default('#ffffff'),
  layers: z.array(layer).max(256),
  notes: z.array(note).max(500).default([]),
  lineage: z.string().max(1024).optional(),
})
export type MediaDoc = z.infer<typeof documentSchema>
export type MediaEntry = Pick<MediaDoc, 'id' | 'title' | 'width' | 'height' | 'duration'> & {
  version: number
  updated: number // Unix milliseconds, shared by the desktop and Node stores.
}

// Reject active formats, remote URLs and oversized raster headers before any decoder sees them.
function pixels(url: string) {
  const prefix = /^data:image\/(png|jpeg|webp);base64,/.exec(url)
  if (!prefix) return 0
  const b64 = url.slice(prefix[0].length)
  if (!b64.length || b64.length % 4 !== 0 || /[^A-Za-z0-9+/=]/.test(b64)) return 0
  let data: string
  try {
    data = atob(b64.slice(0, 262144))
  } catch {
    return 0
  }
  const byte = (i: number) => data.charCodeAt(i)
  const be = (i: number) => byte(i) * 256 + byte(i + 1)
  const little = (i: number) => byte(i) + 256 * byte(i + 1) + 65536 * byte(i + 2)
  let w = 0,
    h = 0
  if (prefix[1] === 'png' && data.startsWith('\x89PNG\r\n\x1a\n') && data.slice(12, 16) === 'IHDR') {
    w = be(16) * 65536 + be(18)
    h = be(20) * 65536 + be(22)
    // APNG timing is independent of the playhead. Only accept stills.
    let idat = false
    for (let i = 8; i + 8 <= data.length; ) {
      const chunk = data.slice(i + 4, i + 8)
      if (chunk === 'acTL') return 0
      if (chunk === 'IDAT') {
        idat = true
        break
      }
      i += be(i) * 65536 + be(i + 2) + 12
    }
    if (!idat) return 0
  } else if (prefix[1] === 'jpeg' && be(0) === 0xffd8) {
    for (let i = 2; i < data.length - 9 && byte(i) === 255; ) {
      if (byte(i + 1) === 255) {
        i++
        continue
      }
      if ([192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207].includes(byte(i + 1))) {
        h = be(i + 5)
        w = be(i + 7)
        break
      }
      i += 2 + be(i + 2)
    }
  } else if (prefix[1] === 'webp' && data.startsWith('RIFF') && data.slice(8, 12) === 'WEBP') {
    switch (data.slice(12, 16)) {
      case 'VP8X':
        if (byte(20) & 2) return 0
        w = little(24) + 1
        h = little(27) + 1
        break
      case 'VP8 ':
        w = (byte(26) + 256 * byte(27)) & 16383
        h = (byte(28) + 256 * byte(29)) & 16383
        break
      case 'VP8L':
        w = (little(21) & 16383) + 1
        h = ((little(22) >> 6) & 16383) + 1
        break
    }
  }
  return w > 0 && h > 0 && w * h <= 24_000_000 ? w * h : 0
}

export function parseMedia(input: unknown): MediaDoc {
  if (input && typeof input === 'object') {
    const raw = input as Record<string, unknown>
    if (
      (Array.isArray(raw.notes) && raw.notes.length > 500) ||
      (Array.isArray(raw.layers) &&
        (raw.layers.length > 256 ||
          raw.layers.some((l) => Array.isArray(l?.keyframes) && l.keyframes.length > 240)))
    )
      throw Error('Too many layers, keyframes or comments.')
  }
  const doc = documentSchema.parse(input)
  if (doc.width * doc.height > 16_000_000) throw Error('Canvas exceeds 16 megapixels.')
  if (
    doc.duration &&
    (doc.duration < 0.1 || doc.width % 2 || doc.height % 2 || doc.width * doc.height > 8_294_400)
  )
    throw Error('Use even movie dimensions up to 4K and a duration of at least 0.1 seconds.')
  const ids = new Set<string>()
  for (const item of [...doc.layers, ...doc.notes]) {
    if (ids.has(item.id)) throw Error('Duplicate layer or note ID: ' + item.id)
    ids.add(item.id)
  }
  let total = 0
  for (const l of doc.layers) {
    if (l.src || l.kind === 'image') {
      const count = pixels(l.src)
      if (l.kind !== 'image' || !count || (total += count) > 48_000_000)
        throw Error('Use embedded static PNG, JPEG or WebP images up to 24 MP each and 48 MP combined.')
    }
    if (l.kind === 'path') {
      l.pathWidth ??= l.width
      l.pathHeight ??= l.height
    }
    if (l.kind === 'path' && !/^\s*[Mm]/.test(l.path)) throw Error('A vector path must begin with a move.')
    const end = l.end || doc.duration
    if (end > doc.duration || (doc.duration ? l.start >= end : l.start || l.keyframes.length))
      throw Error('Check clip bounds for ' + l.name)
    let last = -1
    for (const k of l.keyframes) {
      if (k.time <= last || k.time < l.start || k.time > end)
        throw Error('Keyframes must be ordered and inside the clip for ' + l.name)
      last = k.time
    }
  }
  if (new TextEncoder().encode(JSON.stringify(doc)).length > 10 * 1024 * 1024)
    throw Error('This document exceeds 10 MiB. Reduce image size before saving.')
  return doc
}
