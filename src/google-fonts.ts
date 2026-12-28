// Family IDs select a pinned set of files. No arbitrary paths, HTML, CSS URLs,
// sample text or project fields can reach the provider.
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { googleFonts } from './google-font-catalog.ts'
import { readCoverage } from './font-samples.ts'
import { assert, digest, publishDirectory, regular, writeFiles } from './store-history.ts'
import { readBounded } from './sync-inventory.ts'
import { json, type Item } from './assets-library.ts'
import type { Store } from './store.ts'

export const googleFontSpec = z.strictObject({
  family: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .describe('Exact Google Fonts family, for example Cairo or Inter.'),
  weights: z
    .array(z.number().int().min(1).max(1000))
    .min(1)
    .max(12)
    .optional()
    .describe('Weights for static families. Variable fonts include their full range.'),
  italic: z.boolean().optional().describe('Also include italic files when available.'),
})
type Style = 'normal' | 'italic'
type Pin = [file: string, oid: string, length: number]
type Face = [style: Style, weight: string, ...Pin]
type Index = {
  revision: string
  families: Record<string, [directory: string, documents: Pin[], faces: Face[]]>
}
export type GoogleFontResult = {
  family: string
  faces: { weight: string; style: Style; bytes: string; ranges: [number, number][] }[]
  license: string
  source: string
}
let active: Index | undefined
const maxBytes = 24 * 1024 * 1024
function plan(value: unknown) {
  const request = googleFontSpec.parse(value)
  const family = googleFonts.find((f) => f.family.toLowerCase() === request.family.toLowerCase())
  assert(family, 'Choose a family listed in the Google Fonts catalogue.')
  const index = (active ??= JSON.parse(
    readFileSync(new URL('../fonts/google-index.json', import.meta.url), 'utf8'),
  ) as Index)
  const [directory, documents, faces] = index.families[family.family]
  assert(
    /^[a-f0-9]{40}$/.test(index.revision) && /^(ofl|ufl|apache)\/[a-z0-9]+$/.test(directory),
    'Invalid Google Fonts source.',
  )
  const selected: Face[] = []
  for (const style of ['normal', 'italic'] as const) {
    if (style === 'italic' && !request.italic && selected.length) continue
    const options = faces.filter((face) => face[0] === style)
    if (!options.length) continue
    if (options.length === 1) {
      selected.push(options[0])
      continue
    }
    // For static families mirror CSS weight matching, including the 400/500 pair.
    const weights = [...new Set(request.weights ?? [400])]
    for (const weight of weights) {
      const rank = (face: Face) => {
        const w = Number(face[1])
        if (weight >= 400 && weight <= 500) {
          if (w >= weight && w <= 500) return w - weight
          return w < weight ? 1000 + weight - w : 2000 + w - weight
        }
        return Math.abs(w - weight) + ((weight < 400 ? w > weight : w < weight) ? 1000 : 0)
      }
      const face = options.sort((a, b) => rank(a) - rank(b))[0]
      if (!selected.includes(face)) selected.push(face)
    }
  }
  assert(selected.length, 'This family has no compatible style.')
  assert(
    selected.reduce((n, r) => n + r[4], 0) <= maxBytes,
    'This selection exceeds 24 MiB. Choose fewer weights or omit italic.',
  )
  const source = 'https://github.com/google/fonts/tree/' + index.revision + '/' + directory
  return { family, documents, selected, source, revision: index.revision, directory }
}
type Plan = ReturnType<typeof plan>

// Google Fonts publishes Git blob IDs for every source file. Verify the exact
// size and blob against our checked-in tree even on a warm offline cache.
function matches(data: Buffer, [, oid, length]: Pin) {
  return (
    data.length === length &&
    createHash('sha1')
      .update('blob ' + data.length + '\0')
      .update(data)
      .digest('hex') === oid
  )
}
async function download({ revision, directory }: Plan, pin: Pin) {
  const url =
    'https://raw.githubusercontent.com/google/fonts/' +
    revision +
    '/' +
    directory +
    '/' +
    encodeURIComponent(pin[0])
  let response
  try {
    response = await fetch(url, {
      redirect: 'error',
      credentials: 'omit',
      signal: AbortSignal.timeout(30000),
    })
  } catch {
    throw Error(
      'Connect to the internet to load this Google font for the first time, or choose a bundled family.',
    )
  }
  if (!response.ok || !response.body) {
    await response.body?.cancel()
    throw Error('Could not load the pinned Google font (' + response.status + '). Try again later.')
  }
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.byteLength
    assert(size <= pin[2], 'Google font exceeds the expected size.')
    chunks.push(Buffer.from(chunk))
  }
  const data = Buffer.concat(chunks)
  assert(matches(data, pin), 'Google font did not match its pinned source. No file was installed.')
  return data
}
async function file(store: Store, selection: Plan, pin: Pin) {
  const [name, oid, length] = pin
  assert(
    /^[a-zA-Z0-9_.,[\]-]+\.(ttf|txt)$/.test(name) &&
      /^[a-f0-9]{40}$/.test(oid) &&
      Number.isSafeInteger(length) &&
      length > 0 &&
      length <= maxBytes,
    'Invalid Google font record.',
  )
  if (selection.family.bundled) {
    const id = selection.family.family === 'Noto Sans Arabic' ? 'sans' : 'kufi'
    const local = new URL('../fonts/' + id + (name.endsWith('.ttf') ? '.ttf' : '-OFL.txt'), import.meta.url)
    const data = readFileSync(local)
    assert(matches(data, pin), 'Bundled font did not match its source.')
    return data
  }
  const cache = join(store.root, 'Google Fonts')
  mkdirSync(cache, { recursive: true, mode: 0o700 })
  regular(cache, true)
  const path = join(cache, oid)
  if (existsSync(path)) {
    const cached = readBounded(path, maxBytes)
    if (matches(cached, pin)) return cached
  }
  const data = await download(selection, pin)
  const temp = join(cache, randomUUID() + '.part')
  writeFileSync(temp, data, { mode: 0o600, flag: 'wx' })
  renameSync(temp, path)
  return data
}
async function load(store: Store, value: unknown) {
  const selection = plan(value)
  const pins = [...selection.documents, ...selection.selected.map(([, , ...pin]) => pin)]
  const files: Record<string, Buffer> = Object.create(null)
  // Small batches keep a static family with many selected weights bounded.
  for (let i = 0; i < pins.length; i += 4) {
    await Promise.all(
      pins.slice(i, i + 4).map(async (pin) => {
        files[pin[0]] = await file(store, selection, pin)
      }),
    )
  }
  const faces = selection.selected.map(([style, weight, name]) => ({ style, weight, data: files[name] }))
  return { selection, faces, files }
}

// Some older static faces only expose Unicode cmap format 4. Derive real glyph
// coverage locally, including idRangeOffset lookup and missing-glyph holes.
function coverage(data: Buffer): [number, number][] {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const ranges: [number, number][] = []
  const append = (start: number, end: number) => {
    if (start > end) return
    const last = ranges.at(-1)
    if (last && last[1] + 1 === start) last[1] = end
    else ranges.push([start, end])
  }
  try {
    for (const [start, end] of readCoverage(view)) append(start, end)
    return ranges
  } catch {
    const u16 = (at: number) => view.getUint16(at)
    for (let i = 12; i < 12 + 16 * u16(4); i += 16) {
      if (view.getUint32(i) !== 0x636d6170) continue
      const cmap = view.getUint32(i + 8)
      for (let j = cmap + 4; j < cmap + 4 + 8 * u16(cmap + 2); j += 8) {
        if (u16(j) !== 0 && !(u16(j) === 3 && u16(j + 2) === 1)) continue
        const table = cmap + view.getUint32(j + 4)
        if (u16(table) !== 4) continue
        const bytes = u16(table + 6)
        const ends = table + 14,
          starts = ends + bytes + 2,
          deltas = starts + bytes,
          offsets = deltas + bytes
        for (let n = 0; n < bytes; n += 2) {
          const from = u16(starts + n),
            end = u16(ends + n),
            delta = u16(deltas + n),
            at = offsets + n,
            offset = u16(at)
          for (let code = from; code <= end && code < 65535; code++) {
            const glyph = offset ? u16(at + offset + 2 * (code - from)) : code
            if ((!offset || glyph !== 0) && (glyph + delta) & 65535) append(code, code)
          }
        }
        return ranges
      }
    }
    throw Error('Unable to read the Unicode map for this Google font.')
  }
}

export async function googleFont(store: Store, spec: unknown): Promise<GoogleFontResult> {
  const {
    selection: { family, source },
    faces,
  } = await load(store, spec)
  return {
    family: family.family,
    license: family.license,
    source,
    faces: faces.map(({ weight, style, data }) => ({
      weight,
      style,
      ranges: coverage(data),
      bytes: data.toString('base64'),
    })),
  }
}

export async function exportGoogleFont(store: Store, spec: unknown, out: string) {
  const { selection, faces, files: raw } = await load(store, spec)
  const {
    family: { family, license },
    source,
  } = selection
  const files: Record<string, Buffer> = Object.create(null)
  for (const [name] of selection.documents) files[name] = raw[name]
  const metadata = faces.map(({ style, weight, data }) => {
    const path = style + '-' + weight.replace(' ', '-') + '.ttf'
    files[path] = data
    return { style, weight, path, sha256: digest(data) }
  })
  const css = metadata
    .map(({ style, weight, path }) =>
      [
        '@font-face {',
        '  font-family: "' + family + '";',
        '  src: url("./' + path + '") format("truetype");',
        '  font-style: ' + style + ';',
        '  font-weight: ' + weight + ';',
        '  font-display: swap;',
        '}',
      ].join('\n'),
    )
    .join('\n')
  files['font.css'] = Buffer.from(css + '\n')
  const items: Item[] = metadata.map(({ path, sha256 }) => ({
    path,
    sha256,
    subject: family,
    kind: 'font',
    license,
    source,
  }))
  items.push({
    path: 'font.css',
    sha256: digest(files['font.css']),
    subject: family,
    kind: 'style',
    source: 'Forma Google Fonts picker',
    license: null,
  })
  files['forma-assets.json'] = json({ version: 1, items })
  files['recipe.json'] = json(googleFontSpec.parse(spec))
  files['NOTICE.txt'] = Buffer.from(
    [
      family + ' · ' + license,
      source,
      'Files are unchanged apart from their filenames. Distribute the original license with the font.',
      ...selection.selected.map((f, i) => metadata[i].path + ' ← ' + f[2]),
    ].join('\n') + '\n',
  )
  const preview =
    '<!doctype html><meta charset="utf-8"><title>' +
    family +
    '</title><link rel="stylesheet" href="google-font/font.css"><style>body{margin:40px auto;max-width:850px;font:16px/1.6 system-ui;color:#232534}p{font-family:"' +
    family +
    '",sans-serif;font-size:32px;font-synthesis:none}</style><h1>' +
    family +
    '</h1><a href="' +
    source +
    '">' +
    license +
    '</a>' +
    metadata
      .map(
        ({ weight, style }) =>
          '<h2>' +
          style +
          ' · ' +
          weight +
          '</h2><p dir="auto" style="font-style:' +
          style +
          ';font-weight:' +
          weight.split(' ')[0] +
          '">ABCDEFGHIJKLMNOPQRSTUVWXYZ 0123456789</p><p lang="ar" dir="rtl" style="font-style:' +
          style +
          ';font-weight:' +
          weight.split(' ')[0] +
          '">أهلاً بالعالم ١٢٣٤٥٦٧٨٩٠</p>',
      )
      .join('')
  publishDirectory(out, (stage) => {
    writeFiles(join(stage, 'google-font'), files)
    writeFiles(stage, { 'preview.html': Buffer.from(preview) })
  })
  return {
    path: out,
    directory: join(out, 'google-font'),
    css: join(out, 'google-font', 'font.css'),
    manifest: join(out, 'google-font', 'forma-assets.json'),
    family,
    license,
    source,
    faces: metadata,
  }
}
