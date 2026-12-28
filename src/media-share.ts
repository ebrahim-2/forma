import { z } from 'zod'
import { mediaId, parseMedia, type MediaDoc, type MediaLayer } from './media-model.ts'

// A copy contains one editable snapshot. The only reference to its predecessor
// is a version number and the digest of that version, never the older contents.
const version = z.number().int().positive()
const reference = z.strictObject({ version, hash: z.string().regex(/^[a-f0-9]{64}$/) })
const localLink = z.strictObject({ sharedId: mediaId, origin: reference.optional() })
const envelope = z.strictObject({
  format: z.literal('forma.share/1'),
  version,
  origin: reference.optional(),
  doc: z.unknown(),
})
const maxDoc = 10 * 1024 * 1024
export const maxShareBytes = maxDoc + 4096
const bytes = (text: string) => new TextEncoder().encode(text)
const tooLarge = 'This design exceeds 10 MB. Use smaller images or fewer layers.'
const invalid = 'Choose an editable JSON copy exported from Share in Forma.'

// Branches keep a fresh SQLite ID. Only the original design ID crosses
// devices. The local link is generated on import and never read from a file.
function link(doc: MediaDoc) {
  return doc.lineage ? localLink.parse(parseJSON(doc.lineage)) : { sharedId: doc.id, origin: undefined }
}

function snapshot(value: MediaDoc) {
  const { lineage, ...doc } = parseMedia(value)
  return { ...doc, id: link(value).sharedId }
}

export function localBranch(imported: MediaDoc): MediaDoc {
  return parseMedia({
    ...imported,
    id: crypto.randomUUID(),
    title: imported.title.slice(0, 172).trimEnd() + ' copy',
    lineage: JSON.stringify(link(imported)),
  })
}

function checked(doc: MediaDoc) {
  if (bytes(JSON.stringify(doc)).length > maxDoc) throw Error(tooLarge)
  return doc
}

function parseJSON(text: string) {
  try {
    return JSON.parse(text)
  } catch {
    throw Error(invalid)
  }
}

async function fingerprint(doc: MediaDoc) {
  // parseMedia normalizes field order, including after a SQLite/Rust round trip.
  // Without SubtleCrypto we still allow review, with every difference opt-in.
  if (!globalThis.crypto?.subtle) return
  const digest = await crypto.subtle.digest('SHA-256', bytes(JSON.stringify(snapshot(doc))))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function encodeShare(value: MediaDoc, savedVersion: number): Promise<string> {
  const doc = snapshot(value)
  const { origin } = link(value)
  return JSON.stringify({ format: 'forma.share/1', version: version.parse(savedVersion), origin, doc })
}

async function unpack(text: string) {
  if (text.length > maxShareBytes || bytes(text).length > maxShareBytes) throw Error(tooLarge)
  const result = envelope.safeParse(parseJSON(text))
  if (!result.success) throw Error(invalid)
  const { doc: input, version, origin } = result.data
  let doc: MediaDoc
  try {
    doc = parseMedia(input)
  } catch {
    throw Error('The design contains invalid data. Ask for a fresh copy from Forma.')
  }
  if (doc.lineage !== undefined) throw Error(invalid)
  const hash = await fingerprint(doc)
  doc.lineage = JSON.stringify({ sharedId: doc.id, origin: hash ? { version, hash } : undefined })
  return { doc: checked(doc), origin }
}

export async function decodeShare(text: string): Promise<MediaDoc> {
  return (await unpack(text)).doc
}

export type ShareChoice = 'mine' | 'incoming'
export type MediaChange = {
  label: string
  mine: string
  incoming: string
  conflict: boolean
}

export type SharePlan = {
  incoming: MediaDoc
  commonVersion?: number
  changes: MediaChange[]
  apply: (choices: Record<number, ShareChoice>) => MediaDoc
}

function display(value: unknown): string {
  if (value === undefined) return 'Absent'
  if (Array.isArray(value)) return value.join(' → ')
  if (typeof value === 'string') {
    if (value.startsWith('data:image/'))
      return 'Embedded image · ' + Math.ceil((value.length * 0.75) / 1024) + ' KB'
    return value || 'Empty'
  }
  if (value && typeof value === 'object') {
    if ('kind' in value && 'name' in value) {
      const layer = value as MediaLayer
      return [
        layer.name,
        layer.kind,
        layer.text || layer.fill,
        layer.width + ' × ' + layer.height,
        '(' + layer.x + ', ' + layer.y + ')',
        layer.hidden ? 'Hidden' : '',
      ]
        .filter(Boolean)
        .join(' · ')
    }
    if ('author' in value && 'text' in value) return String(value.author) + ' · ' + value.text
    return JSON.stringify(value)
  }
  return String(value)
}

function same(a: unknown, b: unknown) {
  return (
    a === b || (typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b))
  )
}

// Keep the primary stack intact. Anchor new layers next to their neighbours
// from the other stack, so merging unrelated additions never drops either.
function weave(primary: string[], secondary: string[]) {
  const result = primary.slice()
  let cursor = 0
  for (const id of secondary) {
    const index = result.indexOf(id)
    if (index < 0) result.splice(cursor++, 0, id)
    else cursor = index + 1
  }
  return result
}

function compare(mine: MediaDoc, incoming: MediaDoc, base?: MediaDoc) {
  const changes: MediaChange[] = []
  const changeset = (choices?: Record<number, ShareChoice>): MediaDoc => {
    let index = 0
    function choose<T>(label: string, local: T, other: T, prior?: T, confirm = false): T {
      if (same(local, other) || (base && same(other, prior))) return local
      const conflict = !base || !same(local, prior) || confirm
      const row = index++
      if (!choices) {
        changes.push({ label, mine: display(local), incoming: display(other), conflict })
        return local
      }
      const choice = choices[row] ?? (conflict ? undefined : 'incoming')
      if (choice !== 'mine' && choice !== 'incoming')
        throw Error('Choose which copy to use for ' + label + '.')
      return choice === 'incoming' ? other : local
    }

    function fields<T extends object>(label: string, local: T, other: T, prior?: T) {
      const values = { ...local }
      // Inputs come from the strict schemas. Include optional properties absent
      // on one side, so clearing an easing or note anchor is an explicit edit.
      const keys = Object.keys({ ...local, ...other }) as (keyof T)[]
      for (const key of keys) {
        const name = String(key)
          .replace(/([A-Z])/g, ' $1')
          .toLowerCase()
        const path = label ? label + ' · ' + name : name[0].toUpperCase() + name.slice(1)
        values[key] = choose(path, local[key], other[key], prior?.[key], !label && key === 'title')
      }
      return values
    }

    function collection<T, K>(
      local: T[],
      other: T[],
      prior: T[],
      key: (v: T) => K,
      label: (v: T) => string,
      edit: (label: string, a: T, b: T, c?: T) => T,
    ) {
      const map = (items: T[]) => new Map(items.map((v) => [key(v), v]))
      const a = map(local),
        b = map(other),
        c = map(prior)
      const output: T[] = []
      for (const id of new Set([...a.keys(), ...b.keys()])) {
        const left = a.get(id),
          right = b.get(id),
          old = c.get(id)
        const path = label((left ?? right)!)
        // A fresh ID collision, or a deletion versus an edit, is resolved as
        // one item. Mixing properties would invent a different object.
        const value =
          left && right && (old || !base) ? edit(path, left, right, old) : choose(path, left, right, old)
        if (value) output.push(value)
      }
      return output
    }

    const properties = ({ title, width, height, duration, fps, background }: MediaDoc) => ({
      title,
      width,
      height,
      duration,
      fps,
      background,
    })
    const settings = fields('', properties(mine), properties(incoming), base && properties(base))

    const layers = collection(
      mine.layers,
      incoming.layers,
      base?.layers ?? [],
      (l) => l.id,
      (l) => l.name,
      (name, left, right, old) => {
        if (left.kind !== right.kind || (old && old.kind !== left.kind)) return choose(name, left, right, old)
        const { keyframes: a, ...one } = left
        const { keyframes: b, ...two } = right
        const keyframes = collection(
          a,
          b,
          old?.keyframes ?? [],
          (k) => k.time,
          (k) => name + ' · ' + k.time + 's',
          fields,
        ).sort((a, b) => a.time - b.time)
        return { ...fields(name, one, two, old), keyframes }
      },
    )
    // Compare relative order independently of additions/deletions. This
    // decision must not depend on earlier choices, or row indexes would shift.
    const ids = (doc: MediaDoc) => doc.layers.map((l) => l.id)
    const local = ids(mine),
      other = ids(incoming),
      old = base ? ids(base) : []
    const shared = (id: string) => local.includes(id) && other.includes(id) && (!base || old.includes(id))
    const left = local.filter(shared),
      right = other.filter(shared)
    const order = choose('Layer order', left, right, old.filter(shared))
    const stack = order === right ? weave(other, local) : weave(local, other)
    layers.sort((a, b) => stack.indexOf(a.id) - stack.indexOf(b.id))

    const names = new Map([...incoming.layers, ...mine.layers].map((l) => [l.id, l.name]))
    const notes = collection(
      mine.notes,
      incoming.notes,
      base?.notes ?? [],
      (n) => n.id,
      (n) =>
        [n.author, n.layerId && names.get(n.layerId), 'note at ' + n.time + 's'].filter(Boolean).join(' · '),
      fields,
    )
    return { format: mine.format, id: mine.id, ...settings, layers, notes, lineage: incoming.lineage }
  }
  changeset()
  return {
    changes,
    apply(choices: Record<number, ShareChoice>) {
      // Valid independent edits may be invalid together (e.g. a shorter cut
      // and a later keyframe). Validate again before the caller can save.
      return parseMedia(changeset(choices))
    },
  }
}

export async function planShare(
  value: MediaDoc,
  text: string,
  readVersion: (version: number) => Promise<MediaDoc | undefined>,
): Promise<SharePlan> {
  const mine = snapshot(value)
  const { doc, origin } = await unpack(text)
  if (doc.id !== mine.id) throw Error('Different design. Open this copy from the studio library.')
  let base: MediaDoc | undefined
  if (origin) {
    const candidate = await readVersion(origin.version)
    if (candidate && candidate.id === value.id && (await fingerprint(candidate)) === origin.hash)
      base = snapshot(candidate)
  }
  return {
    incoming: doc,
    commonVersion: base ? origin?.version : undefined,
    ...compare({ ...mine, id: value.id }, doc, base),
  }
}
