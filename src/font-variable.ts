import { digest } from './store-history.ts'
import { faces, roles, type TypeRecipe } from './font-samples.ts'

// Rebuilding an Arabic font from outlines alone drops contextual joining,
// mark anchors and per-axis adjustments. Rewrite name and fvar only. All
// byte offsets below refer to the OpenType format, on trusted bundled data.
function sum(b: Buffer) {
  let n = 0
  for (let i = 0; i < b.length; i += 4) n = (n + b.readUInt32BE(i)) >>> 0
  return n
}

function updateNames(name: Buffer, changes: Map<number, string>) {
  if (name.readUInt16BE(0) !== 0) throw Error('Unexpected name format')
  const strings = name.readUInt16BE(4)
  const names: { keys: Buffer; text: Buffer }[] = []
  for (let pos = 6; pos < 6 + name.readUInt16BE(2) * 12; pos += 12) {
    if (changes.has(name.readUInt16BE(pos + 6))) continue
    const start = strings + name.readUInt16BE(pos + 10)
    names.push({
      keys: name.subarray(pos, pos + 8),
      text: name.subarray(start, start + name.readUInt16BE(pos + 8)),
    })
  }
  for (const [id, text] of changes) {
    const keys = Buffer.from([0, 3, 0, 1, 4, 9, 0, 0]) // Windows Unicode BMP, en-US
    keys.writeUInt16BE(id, 6)
    names.push({ keys, text: Buffer.from(text, 'utf16le').swap16() })
  }
  names.sort((a, b) => Buffer.compare(a.keys, b.keys))
  const header = Buffer.alloc(6 + names.length * 12)
  header.writeUInt16BE(names.length, 2)
  header.writeUInt16BE(header.length, 4)
  let offset = 0
  names.forEach(({ keys, text }, index) => {
    const pos = 6 + 12 * index
    keys.copy(header, pos)
    header.writeUInt16BE(text.length, pos + 8)
    header.writeUInt16BE(offset, pos + 10)
    offset += text.length
  })
  return Buffer.concat([header, ...names.map((item) => item.text)])
}

function instances(fvar: Buffer, recipe: TypeRecipe, names: Map<number, string>) {
  const axisCount = fvar.readUInt16BE(8)
  const axisSize = fvar.readUInt16BE(10)
  const first = fvar.readUInt16BE(4)
  const axes = Array.from({ length: axisCount }, (_, index) => {
    const pos = first + index * axisSize
    return fvar.toString('ascii', pos, pos + 4)
  })
  const expected = faces[recipe.face].width ? 'wght wdth' : 'wght'
  if (axes.join(' ') !== expected) throw Error('Unexpected master axes')
  const header = Buffer.from(fvar.subarray(0, first + axisCount * axisSize))
  const length = 4 + axisCount * 4
  // A default Regular instance uses the existing subfamily name. If roles
  // coincide, expose their common coordinates only once, as required by fvar.
  const slots = new Map<string, { coords: number[]; labels: string[] }>()
  const add = (weight: number, width: number, label: string) => {
    const coords = axes.map((tag) => (tag === 'wght' ? weight : width))
    const key = coords.join(',')
    const slot = slots.get(key)
    if (slot) slot.labels.push(label)
    else slots.set(key, { coords, labels: [label] })
  }
  add(400, 100, 'Regular')
  for (const role of roles) {
    const { weight, width } = recipe[role]
    add(weight, width, role[0].toUpperCase() + role.slice(1))
  }
  header.writeUInt16BE(slots.size, 12)
  header.writeUInt16BE(length, 14)
  const records = Array.from(slots.values(), ({ coords, labels }, index) => {
    const rec = Buffer.alloc(length)
    const id = index === 0 ? 2 : 500 + index
    if (id !== 2) names.set(id, labels.join(' '))
    rec.writeUInt16BE(id, 0)
    coords.forEach((value, i) => rec.writeInt32BE(value * 65536, 4 + 4 * i))
    return rec
  })
  return Buffer.concat([header, ...records])
}

export function makeVariable(master: Buffer, recipe: TypeRecipe) {
  const n = master.readUInt16BE(4)
  const dir = Buffer.from(master.subarray(0, 12 + n * 16))
  const tables = new Map<string, Buffer>()
  for (let p = 12; p < dir.length; p += 16) {
    const offset = dir.readUInt32BE(p + 8)
    tables.set(dir.toString('ascii', p, p + 4), master.subarray(offset, offset + dir.readUInt32BE(p + 12)))
  }
  for (const table of ['name', 'fvar', 'gvar', 'GSUB', 'GPOS', 'GDEF', 'head']) {
    if (!tables.has(table)) throw Error('Missing font table ' + table)
  }
  const { family, face } = recipe
  const uid = digest(
    Buffer.from(JSON.stringify([family, face, ...roles.map((r) => [recipe[r].weight, recipe[r].width])])),
  ).slice(0, 10)
  const code = (family.replace(/[^A-Za-z0-9]/g, '') || 'Forma') + uid
  const names = new Map<number, string>([
    [1, family],
    [3, '1.000;FRMA;' + code + '-Regular'],
    [4, family + ' Regular'],
    [5, 'Version 1.000'],
    [6, code + '-Regular'],
    [25, code],
  ])
  tables.set('fvar', instances(tables.get('fvar')!, recipe, names))
  tables.set('name', updateNames(tables.get('name')!, names))
  let cursor = dir.length
  let headOffset = 0
  const parts: Buffer[] = [dir]
  Array.from(tables).forEach(([tag, data], i) => {
    const pos = 12 + 16 * i
    const padded = Buffer.alloc((data.length + 3) & ~3)
    data.copy(padded)
    if (tag === 'head') {
      headOffset = cursor
      padded.writeUInt32BE(0, 8)
    }
    dir.writeUInt32BE(sum(padded), pos + 4)
    dir.writeUInt32BE(cursor, pos + 8)
    dir.writeUInt32BE(data.length, pos + 12)
    cursor += padded.length
    parts.push(padded)
  })
  const bytes = Buffer.concat(parts)
  bytes.writeUInt32BE((0xb1b0afba - sum(bytes)) >>> 0, headOffset + 8)
  return bytes
}
