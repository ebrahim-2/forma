import { refinementSchema } from './refinement.ts'
import { z } from 'zod'
import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import type { Files, Source, Project } from './types.ts'

export const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/)
export const revision = z.string().regex(/^[0-9a-f]{40,64}$/)
export const stateKey = z.string().regex(/^[a-z0-9-]{1,80}\/[a-z0-9-]{1,80}$/)
export const view = {
  fontScale: z.number().min(1).max(2).optional(),
  locale: z
    .string()
    .regex(/^[a-zA-Z-]{2,32}$/)
    .optional(),
  theme: z.enum(['light', 'dark']).optional(),
  width: z.number().int().min(200).max(2400).optional(),
  height: z.number().int().min(200).max(2600).optional(),
}
export const targetSchema = z.strictObject({ key: stateKey, ...view })
export const anchorSchema = z.strictObject({
  key: stateKey,
  ...view,
  element: z.string().max(300).optional(),
  excerpt: z.string().max(500).optional(),
  reference: z
    .string()
    .regex(/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.png$/)
    .optional(),
  x: z.number().min(0).max(1).optional(),
  y: z.number().min(0).max(1).optional(),
})
export const text = z.string().trim().min(1).max(10000)
const styles = z.record(z.string().min(1).max(150), z.string().max(5000))
const step = z.strictObject({
  click: text.optional(),
  fill: text.optional(),
  value: z.string().optional(),
  expect: text.optional(),
  press: text.optional(),
})
export const stateSchema = z.strictObject({
  refinements: z.array(refinementSchema).max(200).optional(),
  id: slug,
  name: text,
  goal: text,
  next: z
    .array(z.strictObject({ action: text, to: stateKey, when: text.optional(), outcome: text.optional() }))
    .optional(),
  steps: z.array(step).max(100).optional(),
})
const platforms = z.array(text).min(1).max(50)
export const insightSchema = z.strictObject({
  id: slug,
  kind: z.enum(['observation', 'assumption', 'reference']),
  insight: text,
  source: text.optional(),
})
export const requirementSchema = z.strictObject({
  id: slug,
  statement: text,
  acceptance: text,
  targets: z.array(stateKey),
  sources: z.array(slug).optional(),
})
export const decisionSchema = z.strictObject({
  id: slug,
  choice: text,
  reason: text,
  rejected: text.optional(),
  requirements: z.array(slug).optional(),
  targets: z.array(stateKey),
})
export const briefContext = {
  baseline: text.max(1000).optional(),
  focus: text.max(500).optional(),
  preserve: text.max(2000).optional(),
}
export const intentSchema = z.strictObject({
  baseline: briefContext.baseline,
  focus: briefContext.focus,
  mode: z.enum(['new', 'redesign', 'enhance']),
  audience: text,
  outcome: text,
  thesis: text,
  preserve: z.array(text).optional(),
  questions: z.array(text).optional(),
  platforms: z.record(text, text).optional(),
  references: z.array(insightSchema).optional(),
  requirements: z.array(requirementSchema).optional(),
  decisions: z.array(decisionSchema).optional(),
})
const canvasCoordinate = z.number().finite().min(-1_000_000).max(1_000_000)
const autoFrame = z.strictObject({ key: stateKey, name: text.max(200).optional() })
export const designPageSchema = z.strictObject({
  id: slug.refine((id) => id !== 'all', 'The all page is automatic'),
  name: text.max(200),
  description: text.max(2000).optional(),
  frames: z
    .array(z.union([autoFrame, autoFrame.extend({ x: canvasCoordinate, y: canvasCoordinate })]))
    .min(1),
})
const libraryText = z.string().regex(/\S/)
const label = libraryText.max(120)
const guidance = libraryText.max(2000)
const tokenName = z
  .string()
  .min(1)
  .max(150)
  .refine(
    (id) => id === id.trim() && !['__proto__', 'prototype', 'constructor'].includes(id),
    'Expected a token name without surrounding whitespace or a reserved property',
  )
const variant = z.strictObject({
  name: label,
  description: guidance,
  key: stateKey,
  anchor: z.string().max(300).regex(/^\S+$/).optional(),
})
const componentGuide = z.strictObject({
  summary: guidance,
  usage: guidance.optional(),
  avoid: guidance.optional(),
  accessibility: guidance.optional(),
  anatomy: z.array(libraryText.max(300)).min(1).max(32).optional(),
  variants: z.array(variant).min(1).max(64).optional(),
  code: libraryText.max(16000).optional(),
})
const tokenGuide = z.strictObject({
  description: guidance,
  group: label.optional(),
  alias: tokenName.optional(),
})
const pattern = z.strictObject({
  name: label,
  guidance,
  keys: z.array(stateKey).min(1).max(128),
})
export const bindingDetails = {
  symbol: z.string().regex(/^(default|[A-Z][a-zA-Z0-9_]{0,99})$/),
  source: text.max(500),
  license: text.max(500),
}
const binding = z.strictObject({
  ...bindingDetails,
  file: z.string().regex(/^Library-[a-z0-9-]{1,72}\.tsx$/),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
})
const librarySchema = z
  .strictObject({
    pin: z.strictObject({
      project: slug,
      revision,
      direction: slug,
      target: slug,
      overrides: z.array(z.string().min(1).max(170)).max(4000),
    }).optional(),
    bindings: z.record(slug, binding)
      .refine((items) => Object.keys(items).length <= 100, 'At most 100 React modules')
      .optional(),
    components: z
      .record(slug, componentGuide)
      .refine((items) => Object.keys(items).length <= 500, 'At most 500 component guides')
      .optional(),
    tokens: z
      .record(tokenName, tokenGuide)
      .refine((items) => Object.keys(items).length <= 2000, 'At most 2000 token guides')
      .optional(),
    patterns: z.array(pattern).max(128).optional(),
  })
  .refine((value) => Buffer.byteLength(JSON.stringify(value)) <= 1024 * 1024, 'Library exceeds 1 MiB')
export const schema = z.strictObject({
  id: slug,
  name: text,
  brief: text,
  product: intentSchema.optional(),
  platforms,
  verification: z.record(
    text,
    z.array(z.enum(['behavior', 'visual', 'release'])).min(1).max(3),
  ).optional(),
  directions: z
    .array(
      z.strictObject({
        id: slug,
        name: text,
        rationale: text,
        accent: text,
        start: stateKey,
        tokens: styles,
        width: view.width.unwrap(),
        height: view.height.unwrap(),
        recommended: z.boolean().optional(),
      }),
    )
    .min(1),
  screens: z
    .array(
      z.strictObject({
        id: slug,
        name: text,
        direction: slug,
        flow: text,
        states: z.array(stateSchema).min(1),
        entry: text.optional(),
        components: z.array(slug).optional(),
        requiredStates: z.array(slug).optional(),
        platforms: platforms.optional(),
      }),
    )
    .min(1),
  pages: z.array(designPageSchema).optional(),
  decisions: z.array(text).optional(),
  system: styles.optional(),
  library: librarySchema.optional(),
  scenarios: z.array(text).optional(),
})
const allowed = /\.(?:tsx?|jsx?|css|json|md|txt|png|svg|webp|jpe?g|avif|gif|woff2?|ttf|otf|webm|mp4|riv)$/i
export function validName(path: string) {
  if (
    path.length > 240 ||
    !allowed.test(path) ||
    path.split('/').some((x) => !/^[a-zA-Z0-9_@][a-zA-Z0-9_@. +()-]*$/.test(x) || x === 'node_modules')
  )
    throw Error('Invalid source path ' + path)
}
function unique(values: string[], what: string) {
  if (new Set(values).size !== values.length) throw Error('Duplicate ' + what)
}
function validateLibrary(p: Project, files: Files, keys: Map<string, string>) {
  if (!p.library) return
  const { components = {}, tokens = {}, patterns = [], bindings = {}, pin } = p.library
  if (pin && (pin.project === p.id || !p.directions.some(d => d.id === pin.target)))
    throw Error('Invalid library source or target')
  for (const [id, binding] of Object.entries(bindings)) {
    const file = files[binding.file]
    if (binding.file !== 'Library-' + id + '.tsx' || !file ||
      file.length > 262144 || createHash('sha256').update(file).digest('hex') !== binding.sha256)
      throw Error('Missing or changed React module for ' + id + '. Reimport the component.')
  }
  const uses = new Map<string, Set<string>>()
  for (const screen of p.screens) {
    for (const id of screen.components ?? []) {
      if (!uses.has(id)) uses.set(id, new Set())
      uses.get(id)!.add(screen.id)
    }
  }
  const names = (items: { name: string }[]) => items.map((item) => item.name.trim().toLowerCase())
  for (const [id, doc] of Object.entries(components)) {
    const screens = uses.get(id)
    if (!screens && !Object.hasOwn(bindings, id)) throw Error('Unknown library component ' + id)
    const variants = doc.variants ?? []
    unique(names(variants), 'variant on ' + id)
    for (const { key } of variants) {
      if (!keys.has(key) || !screens?.has(key.split('/')[0]))
        throw Error('Variant must reference a state on a screen declaring ' + id + ' (' + key + ')')
    }
  }
  unique(names(patterns), 'library pattern')
  for (const { name, keys: targets } of patterns) {
    unique(targets, 'state on pattern ' + name)
    for (const key of targets) if (!keys.has(key)) throw Error('Unknown state ' + key + ' on pattern ' + name)
  }
  const docs = new Map(Object.entries(tokens))
  const seen = new Set<string>()
  for (const direction of p.directions) {
    for (const name of Object.keys(direction.tokens)) {
      seen.add(name)
      const alias = docs.get(name)?.alias
      if (alias && !Object.hasOwn(direction.tokens, alias))
        throw Error('Unknown alias target ' + alias + ' for ' + name + ' in ' + direction.id)
    }
  }
  const checked = new Set<string>()
  for (const name of docs.keys()) {
    if (!seen.has(name)) throw Error('Unknown library token ' + name)
    const chain = new Set<string>()
    for (let next: string | undefined = name; next && !checked.has(next); next = docs.get(next)?.alias) {
      if (chain.has(next)) throw Error('Circular token alias at ' + next)
      chain.add(next)
    }
    for (const token of chain) checked.add(token)
  }
}
export function validate({ project: p, files }: Source) {
  schema.parse(p)
  if (
    !files['project.json'] ||
    JSON.stringify(JSON.parse(files['project.json'].toString())) !== JSON.stringify(p)
  )
    throw Error('Manifest and project differ')
  let size = 0
  unique(
    Object.keys(files).map((f) => f.toLowerCase()),
    'source path',
  )
  for (const [path, data] of Object.entries(files)) {
    validName(path)
    if (!Buffer.isBuffer(data) || data.length > 8 * 1024 * 1024 || (size += data.length) > 64 * 1024 * 1024)
      throw Error('Source size limit exceeded')
  }
  unique(p.platforms, 'platform')
  for (const [platform, required] of Object.entries(p.verification ?? {})) {
    if (!p.platforms.includes(platform)) throw Error('Unknown verification platform ' + platform)
    unique(required, 'verification dimension')
    if (!required.includes('behavior')) throw Error('Behavior verification is required')
  }
  unique(
    p.directions.map((x) => x.id),
    'direction ID',
  )
  unique(
    p.screens.map((x) => x.id),
    'screen ID',
  )
  const keys = new Map<string, string>()
  for (const screen of p.screens) {
    if (!p.directions.some((x) => x.id === screen.direction)) throw Error('Unknown direction on ' + screen.id)
    if (!files[screen.entry ?? 'App.tsx']) throw Error('Missing entry for ' + screen.id)
    if (screen.platforms?.some((x) => !p.platforms.includes(x))) throw Error('Unknown platform')
    if (screen.platforms) unique(screen.platforms, 'target platform')
    unique(
      screen.states.map((x) => x.id),
      'state on ' + screen.id,
    )
    for (const state of screen.states) keys.set(screen.id + '/' + state.id, screen.direction)
  }
  const pages = p.pages ?? []
  unique(
    pages.map((page) => page.id),
    'canvas page ID',
  )
  for (const page of pages) {
    unique(
      page.frames.map((frame) => frame.key),
      'frame on page ' + page.id,
    )
    for (const frame of page.frames)
      if (!keys.has(frame.key)) throw Error('Unknown state ' + frame.key + ' on page ' + page.id)
  }
  validateLibrary(p, files, keys)
  if (p.product) validateLinks(p.product, keys, p.platforms)
  for (const d of p.directions) if (keys.get(d.start) !== d.id) throw Error('Invalid start for ' + d.id)
  for (const screen of p.screens)
    for (const state of screen.states)
      for (const link of state.next ?? []) {
        if (keys.get(link.to) !== screen.direction)
          throw Error('Broken transition ' + screen.id + ' to ' + link.to)
      }
}
function validateLinks(
  product: NonNullable<Project['product']>,
  keys: Map<string, string>,
  platforms: string[],
) {
  const { references = [], requirements = [], decisions = [] } = product
  const sources = references.map((r) => r.id)
  const rules = requirements.map((r) => r.id)
  unique(sources, 'reference ID')
  unique(rules, 'requirement ID')
  unique(
    decisions.map((d) => d.id),
    'decision ID',
  )
  for (const platform of Object.keys(product.platforms ?? {})) {
    if (!platforms.includes(platform)) throw Error('Unknown platform in product intent ' + platform)
  }
  for (const ref of references) {
    if (ref.kind !== 'assumption' && !ref.source)
      throw Error('Missing source for ' + ref.id + '. Mark unverified ideas as assumptions.')
  }
  for (const item of [...requirements, ...decisions]) {
    unique(item.targets, 'target on ' + item.id)
    for (const target of item.targets)
      if (!keys.has(target)) throw Error('Unknown target ' + target + ' on ' + item.id)
  }
  for (const item of requirements) {
    for (const ref of item.sources ?? [])
      if (!sources.includes(ref)) throw Error('Unknown source ' + ref + ' on ' + item.id)
  }
  for (const item of decisions) {
    for (const rule of item.requirements ?? [])
      if (!rules.includes(rule)) throw Error('Unknown requirement ' + rule + ' on ' + item.id)
  }
}
export function sourceFrom(files: Files): Source {
  if (!Object.hasOwn(files, 'project.json')) throw Error('Expected project.json at the root')
  const source = { project: JSON.parse(files['project.json'].toString()) as Project, files }
  validate(source)
  return source
}
export function readSource(path: string): Source {
  const files: Files = Object.create(null)
  let count = 0,
    size = 0
  function walk(root: string, rel = '') {
    const abs = join(root, rel)
    const stat = lstatSync(abs)
    if (stat.isSymbolicLink()) throw Error('No symlinks in source: ' + rel)
    if (stat.isDirectory()) {
      for (const f of readdirSync(abs).sort())
        if (!['.git', 'node_modules', '.DS_Store', '.forma'].includes(f)) walk(root, rel ? rel + '/' + f : f)
    } else {
      validName(rel)
      if (
        !stat.isFile() ||
        stat.nlink !== 1 ||
        stat.size > 8388608 ||
        (size += stat.size) > 67108864 ||
        ++count > 5000
      )
        throw Error('Unsupported file or size: ' + rel)
      files[rel] = readFileSync(abs)
    }
  }
  walk(resolve(path))
  return sourceFrom(files)
}
export function exportSource(src: Source, path: string) {
  validate(src)
  const root = resolve(path)
  mkdirSync(root)
  for (const [file, data] of Object.entries(src.files)) {
    mkdirSync(dirname(join(root, file)), { recursive: true })
    writeFileSync(join(root, file), data, { flag: 'wx' })
  }
  return root
}
