import { enqueue } from './bridge-store.ts'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { mkdirSync, readdirSync, readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs'
import { z } from 'zod'
import { briefContext } from './validate.ts'
import type { Store } from './store.ts'
import { canvasPage } from './canvas-pages.ts'
import { workspacePages } from './review-pages.ts'
import { regular, slug, sha } from './store-history.ts'

export function libraryRoot(base: string) {
  const local =
    process.platform === 'darwin'
      ? join(homedir(), 'Library', 'Application Support', 'dev.forma.studio', 'Library')
      : join(base, '.forma')
  return resolve(process.env.FORMA_HOME || local)
}

function atomicText(path: string, text: string) {
  const tmp = path + '.' + randomUUID() + '.part'
  writeFileSync(tmp, text, { mode: 0o600, flag: 'wx' })
  renameSync(tmp, path)
}

export const intakeSchema = z.strictObject({
  ...briefContext,
  name: z.string().trim().min(1).max(100),
  task: z.string().trim().min(1).max(6000),
  role: z.string().trim().min(1).max(240),
  mode: z.enum(['new', 'redesign', 'enhance']),
  platforms: z
    .array(z.enum(['web', 'android', 'ios', 'macos']))
    .min(1)
    .max(4),
})
export const inboxId = z.string().uuid()
const briefSchema = intakeSchema.extend({ id: inboxId, at: z.string().datetime({ offset: true }) })
export function queueBrief(store: Store, body: unknown) {
  const brief = { ...intakeSchema.parse(body), id: randomUUID(), at: new Date().toISOString() }
  const dir = join(store.root, 'inbox')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  regular(dir, true)
  atomicText(join(dir, brief.id + '.json'), JSON.stringify(brief))
  return brief
}
export function inbox(store: Store, only?: string) {
  const dir = join(store.root, 'inbox')
  if (!existsSync(dir)) return []
  regular(dir, true)
  return (only ? [inboxId.parse(only) + '.json'] : readdirSync(dir).filter((k) => k.endsWith('.json')))
    .map((name) => {
      const file = join(dir, name)
      regular(file)
      const item = briefSchema.parse(JSON.parse(readFileSync(file, 'utf8')))
      if (item.id + '.json' !== name) throw Error('Brief ID mismatch')
      return item
    })
    .sort((a, b) => b.at.localeCompare(a.at))
}

// Derived render artifacts can be regenerated at any time from the immutable source.
// A desktop session reads just the requested direction. No compiler is launched on open.
export async function desktopRevision(store: Store, id: string, revision: string) {
  const { compile, documentFor } = await import('./render.ts')
  const dir = join(store.root, 'previews', slug(id), sha(revision))
  const source = store.source(id, revision)
  const bundle = await compile(source)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  regular(dir, true)
  for (const d of source.project.directions) {
    atomicText(join(dir, slug(d.id) + '.html'), documentFor(source, { key: d.start }, bundle, true))
  }
  return source.project.directions.length
}
export async function desktopSync(store: Store, id?: string) {
  const projects = id ? [{ id }] : store.list()
  let revisions = 0,
    directions = 0
  for (const ref of projects)
    for (const row of store.summary(ref.id).history) {
      directions += await desktopRevision(store, ref.id, row.revision)
      revisions++
    }
  return { projects: projects.length, revisions, directions }
}

export function showProject(
  store: Store,
  id: string,
  revision: string,
  page?: string,
  key?: string,
  window?: string,
) {
  const summary = store.summary(id)
  if (summary.revision !== revision) throw Error('Stale review request. Resume the latest revision.')
  const target = page ?? (key ? 'all' : undefined)
  if (target) canvasPage(workspacePages(summary.project, summary.layout), target, key)
  const event = {
    id,
    revision,
    nonce: randomUUID(),
    at: Date.now(),
    ...(target && { page: target }),
    ...(key && { key }),
    ...(window && { window }),
  }
  const queued = enqueue(store, event)
  // Keep the latest hint for pre-2.2 viewers.
  atomicText(join(store.root, 'focus.json'), JSON.stringify(queued))
  return queued
}
export function focusRequest(store: Store) {
  const file = join(store.root, 'focus.json')
  if (!existsSync(file)) return null
  regular(file)
  return JSON.parse(readFileSync(file, 'utf8'))
}
