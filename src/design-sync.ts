/** Turn selected static production UI declarations into a reviewable checkout.
 * No app configuration, package scripts, tests or component code run here.
 */
import { existsSync, realpathSync } from 'node:fs'
import { dirname, extname, join, relative, sep } from 'node:path'
import { z } from 'zod'
import { json, type Item } from './assets-library.ts'
import { checkExports } from './design-library.ts'
import { compileFdl, existing, readDocument } from './fdl.ts'
import { assert, digest, prepare, publishDirectory, writeFiles } from './store-history.ts'
import type { Store } from './store.ts'
import { child, platforms, readBounded, scanRepository, type Unit } from './sync-inventory.ts'
import type { ComponentBinding, Files, Source } from './types.ts'
import { bindingDetails, revision, slug, sourceFrom } from './validate.ts'

const hash = z.string().regex(/^[a-f0-9]{64}$/)
const path = z.string().min(1).max(4096)
const file = z.string().min(1).max(512)
const key = slug.refine((s) => !['prototype', 'constructor'].includes(s), 'Reserved target')
const mapping = { file, replace: z.boolean().optional() }
const licensed = {
  ...mapping,
  source: bindingDetails.source,
  license: bindingDetails.license,
  sha256: hash,
  notice: z.strictObject({ file, sha256: hash }).optional(),
}
const spec = z.strictObject({
  tokens: z
    .array(
      z.strictObject({ ...mapping, name: z.string().min(1).max(128), target: key, sha256: hash.optional() }),
    )
    .max(1500)
    .optional(),
  assets: z
    .array(z.strictObject({ ...licensed, target: key }))
    .max(120)
    .optional(),
  bindings: z
    .array(z.strictObject({ ...licensed, component: key.max(72), symbol: bindingDetails.symbol }))
    .max(100)
    .optional(),
})
export const designSyncOps = {
  'design-sync': [
    'Discover production design tokens and components or stage explicit, licensed imports in a fresh checkout. Preserves local edits and reports conflicts. No live changes.',
    {
      id: slug,
      revision,
      from: path,
      direction: slug,
      platform: platforms,
      spec: spec.optional(),
      out: path.optional(),
      offset: z.number().int().min(0).default(0),
      limit: z.number().int().min(1).max(100).default(40),
    },
  ],
} as const
const args = z.strictObject(designSyncOps['design-sync'][1])
type Request = z.infer<typeof args>
type Plan = z.infer<typeof spec>
type Asset = NonNullable<Plan['assets']>[number]

const statePath = 'design-sync/state.json'
const pin = z.strictObject({
  key: z.string().min(1).max(180),
  platform: platforms,
  file,
  name: z.string().min(1).max(128),
  sha256: hash,
  valueHash: hash,
})
type Pin = z.infer<typeof pin>
const ledger = z.strictObject({ version: z.literal(1), entries: z.array(pin).max(5000) })
type Status = 'new' | 'aligned' | 'incoming' | 'local-override' | 'conflict' | 'source-changed' | 'unresolved'
type Change = {
  key: string
  file: string
  name: string
  sha256?: string
  before?: string
  after?: string
  base?: Pin
  status: Status
  action: 'apply' | 'track' | 'keep'
  reason?: string
  path?: string
}
type Proposal = Omit<Change, 'status' | 'action' | 'base'> & { replace?: boolean }
function merge(files: Files, platform: Request['platform']) {
  const prior = files[statePath] ? ledger.parse(JSON.parse(files[statePath].toString())).entries : []
  const pins = new Map(prior.map((item) => [item.key, item]))
  assert(prior.length === pins.size, 'Duplicate design sync record')
  const changes: Change[] = []
  const seen = new Set<string>()
  function select({ replace, ...row }: Proposal) {
    const { key, file, name, sha256, before, after } = row
    assert(!seen.has(key), 'Duplicate mapping for ' + key)
    seen.add(key)
    const base = pins.get(key)
    const status: Status =
      after === undefined
        ? 'unresolved'
        : before === after
          ? 'aligned'
          : !base
            ? before === undefined
              ? 'new'
              : 'local-override'
            : base.file !== file || base.platform !== platform || base.name !== name
              ? 'source-changed'
              : before !== undefined && digest(before) === base.valueHash
                ? 'incoming'
                : digest(after) === base.valueHash
                  ? 'local-override'
                  : 'conflict'
    const action =
      status === 'unresolved'
        ? 'keep'
        : status === 'aligned'
          ? 'track'
          : replace || status === 'new' || status === 'incoming'
            ? 'apply'
            : 'keep'
    changes.push({ ...row, base, status, action })
    // A skipped conflict must remain a conflict until there is a decision.
    if (action !== 'keep' && sha256 && after !== undefined)
      pins.set(key, { key, file, name, sha256, valueHash: digest(after), platform })
    return action === 'apply'
  }
  function save() {
    if (!pins.size) return
    const entries = [...pins.values()].sort((a, b) => a.key.localeCompare(b.key, 'en'))
    files[statePath] = json(ledger.parse({ version: 1, entries }))
  }
  return { select, save, changes }
}

// Only resolve a unique declaration in this file. Never guess a CSS cascade,
// substitute a global of the same name, or interpret source expressions.
function literals(u: Unit) {
  const values = new Map<string, string | null>()
  for (const { name, value } of u.tokens) {
    values.set(name, !values.has(name) || values.get(name) === value ? value : null)
  }
  function resolve(name: string, depth = 0): string | undefined {
    if (depth > 24) return
    const raw = values.get(name)
    if (!raw) return
    const alias = raw.match(/^var\((--[\w-]+)\)$/)?.[1] ?? raw.match(/^\{([\w.-]+)\}$/)?.[1]
    if (alias) return resolve(alias, depth + 1)
    const hex = raw.match(/^(#|0x)([a-f\d]+)$/i)
    if (hex) {
      const [, prefix, value] = hex
      if (![3, 4, 6, 8].includes(value.length)) return
      const alpha =
        prefix !== '#' || u.file.endsWith('.xml') ? (value.length === 8 ? 2 : value.length === 4 ? 1 : 0) : 0
      return '#' + value.slice(alpha) + value.slice(0, alpha)
    }
    const dimension = raw.match(/^(-?\d+(?:\.\d+)?)(\.?dp|\.?sp|f)$/)
    if (dimension) {
      const number = Number(dimension[1])
      if (dimension[2] === 'f') return String(number)
      return dimension[2].endsWith('sp') ? number / 16 + 'rem' : number + 'px'
    }
    if (!/[{};<>@\\\u0000-\u001f]/.test(raw)) return raw
  }
  return { values, resolve }
}

function assetKind(ext: string, bytes: Buffer): Item['kind'] {
  const formats: Record<string, [Item['kind'], string]> = {
    '.ttf': ['font', '00010000'],
    '.otf': ['font', '4f54544f'],
    '.woff': ['font', '774f4646'],
    '.woff2': ['font', '774f4632'],
    '.png': ['image', '89504e470d0a1a0a'],
    '.jpg': ['image', 'ffd8ff'],
    '.jpeg': ['image', 'ffd8ff'],
    '.webp': ['image', '52494646'],
    '.gif': ['image', '47494638'],
  }
  const supported = formats[ext]
  assert(
    supported &&
      bytes.length > 12 &&
      bytes.toString('hex', 0, 8).startsWith(supported[1]) &&
      (ext !== '.webp' || bytes.toString('ascii', 8, 12) === 'WEBP'),
    'Expected a PNG, JPEG, WebP, GIF, TTF, OTF, WOFF or WOFF2 matching its extension',
  )
  return supported[0]
}
function reader(root: string) {
  let total = 0
  return ({ file, sha256 }: { file: string; sha256: string }, limit = 8 * 1024 * 1024) => {
    const bytes = readBounded(child(root, file), limit)
    assert((total += bytes.length) <= 64 * 1024 * 1024, 'Imports exceed 64 MiB')
    assert(digest(bytes) === sha256, 'Source hash changed. Review ' + file + ' before importing.')
    return bytes
  }
}
function notice(
  row: Pick<Asset, 'notice' | 'source' | 'license' | 'sha256'>,
  read: ReturnType<typeof reader>,
) {
  const credits = [row.source, row.license, 'Source SHA-256 ' + row.sha256]
  if (row.notice) {
    assert(
      /(?:^|\/)(?:license|licence|copying|copyright|credits?|ofl|notice)(?:[._ -][^/]+)?$/i.test(
        row.notice.file,
      ),
      'Choose a license or notice file',
    )
    const text = read(row.notice, 131072)
    assert(!text.includes(0) && Buffer.from(text.toString()).equals(text), 'Expected a UTF-8 notice')
    credits.push('', text.toString())
  }
  return Buffer.from(credits.join('\n') + '\n')
}
function fingerprint(files: Files, paths: string[], meta?: ComponentBinding) {
  if (!meta && paths.every((name) => !files[name])) return
  return digest(
    json([
      paths.map((name) => [name, files[name] ? digest(files[name]) : null]),
      meta ? [meta.file, meta.symbol, meta.sha256, meta.license, meta.source] : null,
    ]),
  )
}
function exportRoot(store: Store, root: string, out: string) {
  assert(!existsSync(out), 'Choose a new output folder')
  const parent = realpathSync(dirname(out))
  const distance = relative(realpathSync(root), parent)
  assert(distance === '..' || distance.startsWith('..' + sep), 'Choose a folder outside the source app')
  const first = relative(realpathSync(store.root), parent).split(sep)[0].toLowerCase()
  assert(!['projects', 'reports', 'cache'].includes(first), 'Keep drafts outside the project database')
}
function materialize(original: Source, { project, files }: Source) {
  if (original.files['design.fdl.json']) {
    return compileFdl(
      { ...readDocument(original), directions: project.directions, library: project.library },
      existing({ project, files }),
    )
  }
  if (JSON.stringify(project) !== JSON.stringify(original.project)) files['project.json'] = json(project)
  return sourceFrom(files)
}

export async function designSyncOperation(
  store: Store,
  op: string,
  input: unknown,
  access: (path: string) => string,
) {
  assert(op === 'design-sync', 'Unknown design sync operation')
  const a = args.parse(input)
  const { id, revision, direction, platform, offset, limit } = a
  const original = store.source(id, revision)
  const project = structuredClone(original.project)
  const files = { ...original.files }
  const target = project.directions.find((d) => d.id === direction)
  assert(target, 'Unknown design direction ' + direction)
  const root = access(a.from)
  const out = a.out && access(a.out)
  if (out) exportRoot(store, root, out)
  const { tokens = [], assets = [], bindings = [] } = a.spec ?? {}
  const inventory =
    assets.length && !tokens.length && !bindings.length
      ? { files: [] as Unit[], digest: null, skippedLinks: 0 }
      : scanRepository(root, platform)
  const byFile = new Map(inventory.files.map((u) => [u.file, { ...u, ...literals(u) }]))
  const declarations = [...byFile.values()].flatMap(
    ({ file, hash, values, resolve, components, screens }) => {
      const shared = { file, sha256: hash }
      const tokenRows = [...values].map(([name, value]) => ({
        ...shared,
        kind: 'token',
        name,
        value,
        resolved: resolve(name),
      }))
      const symbols = [...components, ...screens].map((name) => ({ ...shared, kind: 'component', name }))
      return [...tokenRows, ...symbols]
    },
  )
  const { select, changes, save } = merge(files, platform)
  const read = reader(root)
  for (const { file, name, target: key, sha256, replace } of tokens) {
    const unit = byFile.get(file)
    if (sha256) assert(unit?.hash === sha256, 'Source hash changed. Review ' + file + ' before importing.')
    const before = Object.hasOwn(target.tokens, key) ? target.tokens[key] : undefined
    const after = unit?.resolve(name)
    const apply = select({
      key: 'token:' + direction + ':' + key,
      file,
      name,
      sha256: unit?.hash,
      before,
      after,
      replace,
      reason:
        after === undefined
          ? 'Missing, ambiguous or unresolved declaration. Choose a unique literal.'
          : undefined,
    })
    if (apply && after !== undefined) {
      if (key === 'accent' && target.accent === before) target.accent = after
      target.tokens[key] = after
    }
  }
  for (const asset of assets) {
    const { file, target: key, source, license, sha256, replace } = asset
    const bytes = read(asset)
    const ext = extname(file).toLowerCase()
    const kind = assetKind(ext, bytes)
    const folder = 'design-sync/' + direction + '/' + key + '/'
    const name = key + ext
    const path = folder + name
    const item: Item = { path: name, sha256, source, license, kind, subject: key }
    const proposed = {
      [path]: bytes,
      [folder + 'forma-assets.json']: json({ version: 1, direction, items: [item] }),
      [folder + 'NOTICE.txt']: notice(asset, read),
    }
    const paths = Object.keys(proposed)
    assert(
      !Object.keys(files).some((p) => p.startsWith(folder) && !paths.includes(p)),
      'Asset folder contains other files. Choose a different target: ' + folder,
    )
    if (
      select({
        key: 'asset:' + direction + ':' + key,
        file,
        name,
        sha256,
        path,
        replace,
        before: fingerprint(files, paths),
        after: fingerprint(proposed, paths),
      })
    )
      Object.assign(files, proposed)
  }
  const modules: [string, ComponentBinding][] = []
  for (const binding of bindings) {
    const { component, symbol, file, sha256, source, license, replace } = binding
    assert(
      /\.tsx$/.test(file) && byFile.get(file)?.hash === sha256,
      'Choose a scanned .tsx file at its current SHA-256: ' + file,
    )
    const bytes = read(binding, 262144)
    const path = 'Library-' + component + '.tsx'
    const next: ComponentBinding = { file: path, symbol, source, license, sha256 }
    const previous = project.library?.bindings?.[component]
    assert(previous || !files[path], 'A local file already uses ' + path)
    const proposed = { [path]: bytes, ['design-sync/NOTICE-' + component + '.txt']: notice(binding, read) }
    const paths = Object.keys(proposed)
    if (
      select({
        key: 'binding:' + component,
        file,
        name: symbol,
        sha256,
        path,
        replace,
        before: fingerprint(files, paths, previous),
        after: fingerprint(proposed, paths, next),
      })
    ) {
      project.library ??= {}
      project.library.bindings = { ...project.library.bindings, [component]: next }
      Object.assign(files, proposed)
      modules.push([component, next])
    }
  }
  save()
  const draft = changes.some((c) => c.action !== 'keep')
    ? materialize(original, { project, files })
    : original
  const checksum = prepare(draft, id)
  await checkExports(draft, modules)
  const changedFiles = Object.keys(draft.files)
    .sort()
    .filter((name) => !original.files[name]?.equals(draft.files[name]))
    .map((path) => ({ path, sha256: digest(draft.files[path]) }))
  const report = {
    id,
    revision,
    direction,
    platform,
    sourceHash: inventory.digest,
    skippedLinks: inventory.skippedLinks,
    checksum,
    changedFiles,
    changes,
    declarations,
  }
  if (out)
    publishDirectory(out, (stage) => {
      writeFiles(stage, { 'report.json': json(report) })
      if (changes.length) writeFiles(join(stage, 'draft'), draft.files)
    })
  return {
    ...report,
    reportPath: out ? join(out, 'report.json') : undefined,
    draft: out && changes.length ? join(out, 'draft') : undefined,
    total: declarations.length,
    offset,
    declarations: declarations.slice(offset, offset + limit),
    next: !changes.length
      ? 'Map reviewed file names and symbols in spec before staging a draft.'
      : !changedFiles.length
        ? 'No new edits. Check any preserved overrides or unresolved sources.'
        : !out
          ? 'Choose a fresh out folder to inspect the candidate checkout.'
          : 'Review report.json, the source credits and the draft. Use propose against the exact base revision only after review.',
  }
}
