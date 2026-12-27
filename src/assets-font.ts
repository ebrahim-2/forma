import opentype from 'opentype.js'
import type { KitSpec } from './assets.ts'

// Hand-drawn five-column masters. Each integer is a row, from cap line down.
// The seventh row sits on the baseline. Rows eight and nine are descenders.
const masters: Record<string, number[]> = {
  A: [14, 17, 17, 31, 17, 17, 17],
  B: [30, 17, 17, 30, 17, 17, 30],
  C: [15, 16, 16, 16, 16, 16, 15],
  D: [30, 17, 17, 17, 17, 17, 30],
  E: [31, 16, 16, 30, 16, 16, 31],
  F: [31, 16, 16, 30, 16, 16, 16],
  G: [15, 16, 16, 23, 17, 17, 14],
  H: [17, 17, 17, 31, 17, 17, 17],
  I: [7, 2, 2, 2, 2, 2, 7],
  J: [7, 1, 1, 1, 1, 17, 14],
  K: [17, 18, 20, 24, 20, 18, 17],
  L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17],
  N: [17, 25, 25, 21, 19, 19, 17],
  O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16],
  Q: [14, 17, 17, 17, 21, 18, 13],
  R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30],
  T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14],
  V: [17, 17, 17, 17, 10, 10, 4],
  W: [17, 17, 17, 21, 21, 21, 10],
  X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4],
  Z: [31, 1, 2, 4, 8, 16, 31],
  a: [0, 0, 14, 1, 15, 17, 15],
  b: [16, 16, 30, 17, 17, 17, 30],
  c: [0, 0, 7, 8, 8, 8, 7],
  d: [1, 1, 15, 17, 17, 17, 15],
  e: [0, 0, 14, 17, 31, 16, 15],
  f: [3, 4, 15, 4, 4, 4, 4],
  g: [0, 0, 15, 17, 17, 17, 15, 1, 14],
  h: [16, 16, 30, 17, 17, 17, 17],
  i: [1, 0, 1, 1, 1, 1, 1],
  j: [1, 0, 1, 1, 1, 1, 1, 1, 6],
  k: [8, 8, 9, 10, 12, 10, 9],
  l: [2, 2, 2, 2, 2, 2, 1],
  m: [0, 0, 26, 21, 21, 21, 21],
  n: [0, 0, 22, 25, 17, 17, 17],
  o: [0, 0, 14, 17, 17, 17, 14],
  p: [0, 0, 30, 17, 17, 17, 30, 16, 16],
  q: [0, 0, 15, 17, 17, 17, 15, 1, 1],
  r: [0, 0, 11, 12, 8, 8, 8],
  s: [0, 0, 15, 16, 14, 1, 30],
  t: [0, 4, 15, 4, 4, 4, 3],
  u: [0, 0, 17, 17, 17, 19, 13],
  v: [0, 0, 17, 17, 17, 10, 4],
  w: [0, 0, 17, 17, 21, 21, 10],
  x: [0, 0, 17, 10, 4, 10, 17],
  y: [0, 0, 17, 17, 17, 17, 15, 1, 14],
  z: [0, 0, 31, 2, 4, 8, 31],
  0: [14, 17, 19, 21, 25, 17, 14],
  1: [4, 12, 4, 4, 4, 4, 14],
  2: [14, 17, 1, 6, 8, 16, 31],
  3: [30, 1, 1, 14, 1, 1, 30],
  4: [2, 6, 10, 18, 31, 2, 2],
  5: [31, 16, 30, 1, 1, 17, 14],
  6: [7, 8, 16, 30, 17, 17, 14],
  7: [31, 1, 2, 4, 8, 8, 8],
  8: [14, 17, 17, 14, 17, 17, 14],
  9: [14, 17, 17, 15, 1, 2, 28],
  '!': [1, 1, 1, 1, 1, 0, 1],
  '"': [5, 5],
  '#': [10, 10, 31, 10, 31, 10, 10],
  $: [4, 15, 20, 14, 5, 30, 4],
  '%': [25, 25, 2, 4, 8, 19, 19],
  '&': [12, 18, 20, 8, 21, 18, 13],
  "'": [1, 1],
  '(': [1, 2, 4, 4, 4, 2, 1],
  ')': [4, 2, 1, 1, 1, 2, 4],
  '*': [0, 4, 21, 14, 21, 4],
  '+': [0, 0, 4, 4, 31, 4, 4],
  ',': [0, 0, 0, 0, 0, 2, 2, 4],
  '-': [0, 0, 0, 0, 15],
  '.': [0, 0, 0, 0, 0, 0, 1],
  '/': [1, 1, 2, 4, 8, 16, 16],
  ':': [0, 0, 1, 0, 0, 0, 1],
  ';': [0, 0, 2, 0, 0, 2, 2, 4],
  '<': [0, 1, 2, 4, 2, 1],
  '=': [0, 0, 0, 15, 0, 15],
  '>': [0, 4, 2, 1, 2, 4],
  '?': [14, 17, 1, 2, 4, 0, 4],
  '@': [14, 17, 23, 21, 23, 16, 15],
  '[': [7, 4, 4, 4, 4, 4, 7],
  '\\': [16, 16, 8, 4, 2, 1, 1],
  ']': [7, 1, 1, 1, 1, 1, 7],
  '^': [4, 10, 17],
  _: [0, 0, 0, 0, 0, 0, 0, 31],
  '`': [2, 1],
  '{': [3, 4, 4, 8, 4, 4, 3],
  '|': [1, 1, 1, 1, 1, 1, 1],
  '}': [12, 2, 2, 1, 2, 2, 12],
  '~': [0, 0, 0, 9, 22],
}
type Settings = NonNullable<KitSpec['font']>
type FontSpec = Required<Omit<Settings, 'overrides'>> & Pick<Settings, 'overrides'>
function block(p: opentype.Path, x: number, y: number, w: number, h: number, r: number) {
  p.moveTo(x + r, y)
  p.quadTo(x, y, x, y + r)
  p.lineTo(x, y + h - r)
  p.quadTo(x, y + h, x + r, y + h)
  p.lineTo(x + w - r, y + h)
  p.quadTo(x + w, y + h, x + w, y + h - r)
  p.lineTo(x + w, y + r)
  p.quadTo(x + w, y, x + w - r, y)
  p.closePath()
}
function letter(spec: FontSpec, ch?: string) {
  const { style, width, tracking, weight } = spec
  const path = new opentype.Path()
  if (ch === ' ')
    return new opentype.Glyph({ name: 'space', unicode: 32, advanceWidth: 3 * width + tracking, path })
  const override = ch ? spec.overrides?.glyphs[ch] : undefined
  const rows = override
    ? override.map((row) => parseInt(row.replaceAll('#', '1').replaceAll('.', '0'), 2))
    : ch
      ? masters[ch]
      : [31, 17, 21, 21, 21, 17, 31]
  const mask = rows.reduce((n, b) => n | b)
  if (!mask) throw Error('Blank display glyph ' + ch)
  const left = ch && /\d/.test(ch) ? 0 : Math.clz32(mask) - 27
  const right = ch && /\d/.test(ch) ? 4 : 4 - Math.log2(mask & -mask)
  const cell = Math.round((width * weight) / 100)
  const bearing = Math.floor((width - cell + tracking) / 2) + 18
  for (const [y, row] of rows.entries()) {
    for (let x = left; x <= right; x++) {
      if (!(row & (16 >> x))) continue
      let end = x
      if (style === 'bar') while (end < right && row & (16 >> (end + 1))) end++
      const radius =
        style === 'dot'
          ? Math.floor(Math.min(cell, weight) / 2)
          : style === 'bar'
            ? Math.round(weight / 6)
            : 0
      block(path, bearing + (x - left) * width, 100 * (6 - y), cell + (end - x) * width, weight, radius)
      x = end
    }
  }
  const code = ch?.charCodeAt(0)
  return new opentype.Glyph({
    name: code ? 'uni' + code.toString(16).toUpperCase().padStart(4, '0') : '.notdef',
    unicode: code,
    advanceWidth: 36 + (right - left + 1) * width + tracking,
    path,
  })
}

// opentype.js stamps modified at encode time. Normalize it and the checksums so
// identical recipes produce identical bytes across machines and revisions.
function normalizeHead(bytes: Buffer) {
  const sum = (start: number, length: number) => {
    let n = 0
    for (let i = start; i < start + length; i += 4) n = (n + bytes.readUInt32BE(i)) >>> 0
    return n
  }
  for (let i = 12; i < 12 + bytes.readUInt16BE(4) * 16; i += 16) {
    if (bytes.toString('ascii', i, i + 4) !== 'head') continue
    const head = bytes.readUInt32BE(i + 8)
    bytes.copy(bytes, head + 28, head + 20, head + 28)
    bytes.writeUInt32BE(0, head + 8)
    bytes.writeUInt32BE(sum(head, bytes.readUInt32BE(i + 12)), i + 4)
    bytes.writeUInt32BE((0xb1b0afba - sum(0, bytes.length)) >>> 0, head + 8)
    return bytes
  }
  throw Error('Missing OTF head table')
}

export function displayFont(spec: FontSpec, license?: string) {
  const glyphs = [letter(spec)]
  for (let i = 32; i <= 126; i++) glyphs.push(letter(spec, String.fromCharCode(i)))
  const font = new opentype.Font({
    familyName: spec.family,
    styleName: 'Regular',
    unitsPerEm: 1000,
    ascender: 800,
    descender: -220,
    createdTimestamp: 1704067200,
    designer: 'Forma',
    description: 'Original modular Latin display type with tabular figures.',
    license,
    glyphs,
  })
  return normalizeHead(Buffer.from(font.toArrayBuffer()))
}
