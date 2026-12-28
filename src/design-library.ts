import { z } from 'zod'
import { catalog, json } from './assets-library.ts'
import { desktopRevision } from './desktop.ts'
import { compileFdl, existing, readDocument } from './fdl.ts'
import { changes } from './qa-graph.ts'
import { preflight } from './preflight.ts'
import { compile, type Bundle } from './render.ts'
import { assert, digest, prepare } from './store-history.ts'
import type { Store } from './store.ts'
import type { ComponentBinding, Direction, Files, Source } from './types.ts'
import { bindingDetails, revision, slug, sourceFrom } from './validate.ts'

const sourceRef = { project: slug, revision }
const reference = z.strictObject(sourceRef)
const plan = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('adopt'),
    ...sourceRef,
    direction: slug,
    target: slug,
    skip: z.array(z.string().min(1).max(170)).max(4000).optional(),
  }),
  z.strictObject({
    kind: z.literal('bind'),
    component: slug.max(72),
    ...bindingDetails,
    code: z.string().min(1).max(262144),
  }),
])
export const libraryRequest = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('catalog') }),
  z.strictObject({ action: z.literal('inspect'), source: reference.optional() }),
  z.strictObject({ action: z.literal('preview'), plan }),
  z.strictObject({ action: z.literal('apply'), plan, checksum: z.string().regex(/^[a-f0-9]{64}$/) }),
])
export type LibraryRequest = z.infer<typeof libraryRequest>
export type LibraryPlan = z.infer<typeof plan>
type Difference = {
  id: string
  kind: 'Token' | 'Rule' | 'Guide' | 'Module'
  name: string
  before?: string
  after: string
  skipped: boolean
}
export type LibraryPreview = {
  checksum: string
  title: string
  items: Difference[]
  affected: string[]
  modules: { id: string; entries: string[]; declared: string[] }[]
  changed: boolean
}
export type LibraryCatalog = ReturnType<Store['list']>
export type LibraryVersions = ReturnType<typeof versions>
export type LibraryInventory = Awaited<ReturnType<typeof inventory>>

function versions(store: Store, { project, revision }: z.infer<typeof reference>) {
  const s = store.summary(project, revision)
  return {
    history: s.history.map(({ revision, at, message }) => ({ revision, at, message })),
    directions: s.project.directions.map(({ id, name, accent, tokens }) => ({
      id,
      name,
      accent,
      colors: Object.values(tokens)
        .filter((t) => /^#[a-f0-9]{6}$/i.test(t))
        .slice(0, 8),
    })),
  }
}

function paths(bundle: Bundle, file: string) {
  return [...bundle.values()].filter((m) => m.deps.includes(file)).map((m) => m.entry)
}

function usage(src: Source, bundle: Bundle, id: string, file: string) {
  return {
    id,
    entries: paths(bundle, file),
    declared: src.project.screens.filter((s) => s.components?.includes(id)).map((s) => s.id),
  }
}

async function inventory(src: Source, revision: string) {
  const data = catalog(src.files, { id: src.project.id, revision, limit: 4000 })
  const bundle = await compile(src)
  return {
    notices: data.notices,
    issues: data.issues,
    assets: data.items.map((item) => {
      const entries = new Set(paths(bundle, item.path))
      return {
        ...item,
        screens: src.project.screens.filter((s) => entries.has(s.entry ?? 'App.tsx')).map((s) => s.id),
      }
    }),
    modules: Object.entries(src.project.library?.bindings ?? {}).map(([id, binding]) =>
      usage(src, bundle, id, binding.file),
    ),
  }
}

// Resolve each requested export in Forma's isolated build process. No project
// script runs on the host. Only the imported set and approved packages exist
// here, so imports cannot silently capture a donor application's private code.
export async function checkExports(src: Source, modules: [string, ComponentBinding][]) {
  if (!modules.length) return
  const files: Files = Object.create(null)
  const entry = 'ModuleProbe.tsx'
  const lines = modules.map(([, binding], i) => {
    files[binding.file] = src.files[binding.file]
    return 'import { ' + binding.symbol + ' as C' + i + ' } from "./' + binding.file + '"'
  })
  lines.push('export default [' + modules.map((_, i) => 'C' + i).join(',') + ']')
  files[entry] = Buffer.from(lines.join('\n'))
  const project = { ...src.project, screens: [{ ...src.project.screens[0], entry }] }
  await compile({ project, files })
}

function requireDirection(src: Source, id: string): Direction {
  const direction = src.project.directions.find((d) => d.id === id)
  assert(direction, 'Unknown library direction ' + id)
  return direction
}

function makeDraft(store: Store, original: Source, intent: LibraryPlan) {
  const project = structuredClone(original.project)
  const lib = (project.library ??= {})
  const files = { ...original.files }
  const pin = lib.pin
  const keep =
    intent.kind === 'adopt' &&
    pin?.project === intent.project &&
    pin.direction === intent.direction &&
    pin.target === intent.target
      ? pin.overrides
      : []
  const skipped = new Set(intent.kind === 'adopt' ? (intent.skip ?? keep) : [])
  const items: Difference[] = []
  const modules: [string, ComponentBinding][] = []
  const include = (kind: Difference['kind'], name: string, before: string | undefined, after: string) => {
    if (before === after) return false
    const id = kind + ':' + name
    items.push({ id, kind, name, before, after, skipped: skipped.has(id) })
    return !skipped.has(id)
  }
  function bind(id: string, binding: ComponentBinding, bytes: Buffer) {
    const previous = lib.bindings?.[id]
    const describe = (b: ComponentBinding) => [b.symbol, b.source, b.license, b.sha256].join(' · ')
    if (!include('Module', id, previous && describe(previous), describe(binding))) return
    assert(previous || !Object.hasOwn(files, binding.file), 'A local file already uses ' + binding.file)
    modules.push([id, binding])
    lib.bindings = { ...lib.bindings, [id]: binding }
    files[binding.file] = bytes
  }
  let title: string
  if (intent.kind === 'bind') {
    const { component, source, symbol, license, code } = intent
    const bytes = Buffer.from(code)
    const file = 'Library-' + component + '.tsx'
    bind(component, { source, symbol, license, file, sha256: digest(bytes) }, bytes)
    title = 'Bind ' + symbol + ' to ' + component
  } else {
    assert(intent.project !== project.id, 'Select another project to reuse its library.')
    const donor = store.source(intent.project, intent.revision)
    const from = requireDirection(donor, intent.direction)
    const target = requireDirection({ project, files }, intent.target)
    const other = donor.project.library
    title =
      'Use ' +
      donor.project.name.slice(0, 120) +
      ' · ' +
      from.name.slice(0, 120) +
      ' ' +
      intent.revision.slice(0, 8)
    // Never evaluate donor metadata as code. Neither source-relative anchors
    // nor a donor project's pages, product decisions or assets are copied.
    for (const [name, value] of Object.entries(from.tokens)) {
      if (['__proto__', 'constructor', 'prototype'].includes(name)) continue
      const guide = other?.tokens?.[name]
      const previous = Object.hasOwn(target.tokens, name) ? target.tokens[name] : undefined
      const describe = (value: string, doc?: unknown) => value + (doc ? ' · ' + JSON.stringify(doc) : '')
      const before = previous === undefined ? undefined : describe(previous, lib.tokens?.[name])
      if (include('Token', name, before, describe(value, guide ?? lib.tokens?.[name]))) {
        if (name === 'accent' && target.accent === previous) target.accent = value
        target.tokens[name] = value
        if (guide) lib.tokens = { ...lib.tokens, [name]: guide }
      }
    }
    for (const [name, rule] of Object.entries(donor.project.system ?? {})) {
      if (['__proto__', 'constructor', 'prototype'].includes(name)) continue
      if (include('Rule', name, project.system?.[name], rule))
        project.system = { ...project.system, [name]: rule }
    }
    for (const [id, binding] of Object.entries(other?.bindings ?? {}))
      bind(id, binding, donor.files[binding.file])
    const local = new Set(project.screens.flatMap((s) => s.components ?? []))
    for (const [name, guide] of Object.entries(other?.components ?? {})) {
      if (!local.has(name) && !Object.hasOwn(lib.bindings ?? {}, name)) continue
      const { variants: _, ...portable } = guide
      const { variants, ...previous } = lib.components?.[name] ?? {}
      if (
        include('Guide', name, lib.components?.[name] && JSON.stringify(previous), JSON.stringify(portable))
      )
        lib.components = { ...lib.components, [name]: variants ? { ...portable, variants } : portable }
    }
    lib.pin = {
      project: intent.project,
      revision: intent.revision,
      direction: from.id,
      target: target.id,
      overrides: items.filter((i) => i.skipped).map((i) => i.id),
    }
  }
  // FDL recompile carries the pin, tokens and imported modules through future
  // document edits. Reject divergent manifests instead of erasing changes.
  const source = files['design.fdl.json']
    ? compileFdl(
        {
          ...readDocument(original),
          directions: project.directions,
          system: project.system,
          library: lib,
        },
        existing({ project, files }),
      )
    : sourceFrom({ ...files, 'project.json': json(project) })
  return { source, modules, items, title }
}

export async function manageLibrary(store: Store, id: string, base: string, raw: unknown) {
  const request = libraryRequest.parse(raw)
  slug.parse(id)
  revision.parse(base)
  if (request.action === 'catalog') return store.list().filter((ref) => ref.id !== id)
  if (request.action === 'inspect' && request.source) return versions(store, request.source)
  const original = store.source(id, base)
  if (request.action === 'inspect') return inventory(original, base)
  const { source, items, modules, title } = makeDraft(store, original, request.plan)
  await checkExports(source, modules)
  const after = await preflight(source)
  const checksum = digest(JSON.stringify([id, base, title, prepare(source, id), items]))
  const changed =
    items.some((i) => !i.skipped) ||
    (request.plan.kind === 'adopt' &&
      JSON.stringify(original.project.library?.pin) !== JSON.stringify(source.project.library?.pin))
  if (request.action === 'preview') {
    const bundle = await compile(source)
    const preview: LibraryPreview = {
      checksum,
      title,
      items,
      changed,
      affected: changes(await preflight(original), after).affected,
      modules: modules.map(([name, binding]) => usage(source, bundle, name, binding.file)),
    }
    return preview
  }
  assert(changed, 'This version is already installed.')
  assert(request.checksum === checksum, 'The library preview changed. Review the impact again.')
  const saved = store.propose(id, base, source, title, 'library-' + checksum, after)
  try {
    await desktopRevision(store, id, saved.revision)
    return saved
  } catch {
    return { ...saved, desktopWarning: 'Library saved. Run desktop-sync to rebuild previews.' }
  }
}
