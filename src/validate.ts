import { z } from 'zod'
import { lstatSync, readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import type { Files, Source, Project } from './types.ts'

export const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/)
export const revision = z.string().regex(/^[0-9a-f]{40,64}$/)
const key = z.string().regex(/^[a-z0-9-]{1,80}\/[a-z0-9-]{1,80}$/)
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
export const targetSchema = z.strictObject({ key, ...view })
export const anchorSchema = z.strictObject({
  key,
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
const text = z.string().trim().min(1).max(10000)
const styles = z.record(z.string().min(1).max(150), z.string().max(5000))
const step = z.strictObject({
  click: text.optional(),
  fill: text.optional(),
  value: z.string().optional(),
  expect: text.optional(),
  press: text.optional(),
})
const state = z.strictObject({
  id: slug,
  name: text,
  goal: text,
  next: z
    .array(z.strictObject({ action: text, to: key, when: text.optional(), outcome: text.optional() }))
    .optional(),
  steps: z.array(step).max(100).optional(),
})
const platforms = z.array(text).min(1).max(50)
export const schema = z.strictObject({
  id: slug,
  name: text,
  brief: text,
  platforms,
  directions: z
    .array(
      z.strictObject({
        id: slug,
        name: text,
        rationale: text,
        accent: text,
        start: key,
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
        states: z.array(state).min(1),
        entry: text.optional(),
        components: z.array(slug).optional(),
        requiredStates: z.array(slug).optional(),
        platforms: platforms.optional(),
      }),
    )
    .min(1),
  decisions: z.array(text).optional(),
  system: styles.optional(),
  scenarios: z.array(text).optional(),
})
const allowed = /\.(?:tsx?|jsx?|css|json|md|txt|png|svg|webp|jpe?g|avif|gif|woff2?|ttf|otf|webm|mp4)$/i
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
  for (const d of p.directions) if (keys.get(d.start) !== d.id) throw Error('Invalid start for ' + d.id)
  for (const screen of p.screens)
    for (const state of screen.states)
      for (const link of state.next ?? []) {
        if (keys.get(link.to) !== screen.direction)
          throw Error('Broken transition ' + screen.id + ' to ' + link.to)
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
