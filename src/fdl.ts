import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { patchSource, type DesignEdit } from './language.ts'
import { workingBrief } from './language-brief.ts'
import type { Store } from './store.ts'
import type { DesignPage, Files, Source } from './types.ts'
import { slug, revision } from './validate.ts'
import { changes } from './qa-graph.ts'
import { compileFdl, designName, generated, mergeStyle } from './fdl-compile.ts'
import { documentSchema, fdlEdits, type FdlNode, type FdlEdits, type FdlDocument } from './fdl-schema.ts'

export { compileFdl, documentSchema, fdlEdits }
const message = z.string().trim().min(1).max(6000)
const options = {
  files: z.record(z.string(), z.string()).optional(),
  request: z
    .string()
    .regex(/^[a-zA-Z0-9_-]{1,100}$/)
    .optional(),
  mode: z.enum(['preview', 'apply']).optional(),
  reopen: z.boolean().optional(),
}
// Keep routine MCP tool discovery small. Detailed schemas are available on demand.
const object = z.record(z.string(), z.unknown())
export const fdlOps = {
  'fdl-schema': ['Get the FDL v2 document and edit schemas for declarative UI.', {}],
  fdl: [
    'Compile an FDL v2 document or folder. Preview, create a project or replace a revision.',
    {
      ...options,
      id: slug.optional(),
      revision: revision.optional(),
      message: message.optional(),
      document: object.optional(),
      from: z.string().min(1).optional(),
    },
  ],
  'fdl-edit': [
    'Edit authored FDL nodes, components, variants, values and tokens against a revision.',
    {
      ...options,
      id: slug,
      revision,
      message,
      edits: z.array(object).min(1).max(100),
    },
  ],
} as const

function findNode(doc: FdlDocument, key: string, id: string) {
  const [screen, state] = key.split('/')
  const root = doc.screens.find((s) => s.id === screen)?.states.find((s) => s.id === state)?.ui
  if (!root) throw Error('Unknown state ' + key)
  const pending = [root]
  while (pending.length) {
    const node: FdlNode = pending.pop()!
    if (node.id === id) return node
    pending.push(...(node.children ?? []))
  }
  throw Error(
    'Unknown authored element ' + id + ' in ' + key + '. Edit inherited children on their component.',
  )
}
export function editFdl(input: unknown, edits: FdlEdits) {
  const doc = documentSchema.parse(input)
  for (const edit of fdlEdits.parse(edits)) {
    if (edit.op === 'node') {
      const node = findNode(doc, edit.key, edit.id)
      Object.assign(node, mergeStyle(node, edit.set))
    } else if (edit.op === 'token') {
      const direction = doc.directions.find((d) => d.id === edit.direction)
      if (!direction || !Object.hasOwn(direction.tokens, edit.name))
        throw Error('Unknown direction token ' + edit.name)
      direction.tokens[edit.name] = edit.value
    } else if (edit.op === 'value') {
      if (!doc.values || !Object.hasOwn(doc.values, edit.name)) throw Error('Unknown field ' + edit.name)
      doc.values[edit.name] = edit.value
    } else {
      if (!doc.components || !Object.hasOwn(doc.components, edit.name))
        throw Error('Unknown component ' + edit.name)
      const component = doc.components[edit.name]
      if (edit.op === 'variant') {
        if (!component.variants || !Object.hasOwn(component.variants, edit.variant))
          throw Error('Unknown variant ' + edit.variant)
        component.variants[edit.variant] = mergeStyle(component.variants[edit.variant], edit.set)
      } else Object.assign(component, mergeStyle(component, edit.set))
    }
  }
  return doc
}

function folder(path: string) {
  if (!lstatSync(path).isDirectory()) throw Error('Expected an FDL source directory')
  const include = (name: string) =>
    name === designName || /^[A-Za-z][A-Za-z0-9_-]{0,79}\.(?:tsx|ts|css)$/.test(name)
  const files: Files = Object.create(null)
  let total = 0
  for (const name of readdirSync(path).filter(include).sort()) {
    const file = join(path, name)
    const stat = lstatSync(file)
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > 8388608 || (total += stat.size) > 67108864)
      throw Error('Invalid FDL input ' + name)
    files[name] = readFileSync(file)
  }
  if (!files[designName]) throw Error('Expected ' + designName)
  const document = JSON.parse(files[designName].toString())
  delete files[designName]
  return { document, files }
}

export function existing(source: Source) {
  return Object.fromEntries(Object.entries(source.files).filter(([key]) => !generated(key)))
}

export function readDocument(source: Source) {
  if (!source.files[designName]) throw Error('This project has no FDL v2 document')
  const document = JSON.parse(source.files[designName].toString())
  const original = compileFdl(document, existing(source))
  // A generic proposal may have changed the manifest independently. Never
  // silently erase those edits by recompiling the old authoring document.
  for (const [file, bytes] of Object.entries(original.files)) {
    if (generated(file) && !source.files[file]?.equals(bytes))
      throw Error('FDL source diverges from ' + file + '. Reconcile the full document with fdl first.')
  }
  return documentSchema.parse(document)
}

// Preserve the original layout source, including custom React slots. A manifest-only
// edit would silently disappear the next time an FDL author compiled the project.
export function setFdlPages(source: Source, pages: DesignPage[]): Source {
  return compileFdl({ ...readDocument(source), pages }, existing(source))
}

// Preserve v1 metadata edits in the authored document. Keep automatically
// derived edges out of the document to prevent obsolete links after a UI edit.
export function patchFdlSource(
  source: Source,
  edits: DesignEdit[],
  files: Record<string, string> = {},
): Source {
  for (const name of Object.keys(files)) if (generated(name)) throw Error('Reserved FDL file ' + name)
  const doc = readDocument(source)
  const patched = patchSource(source, edits, files)
  const { screens, ...metadata } = patched.project
  for (const [i, screen] of screens.entries()) {
    for (const [j, state] of screen.states.entries()) {
      const authored = doc.screens[i].states[j]
      const derived = source.project.screens[i].states[j].next?.slice(authored.next?.length ?? 0) ?? []
      const next = [...(state.next ?? [])]
      for (const edge of derived) {
        const index = next.findIndex(
          (item) => item.action === edge.action && item.to === edge.to && !item.when && !item.outcome,
        )
        if (index === -1) throw Error('Use fdl-edit to change the generated transition ' + edge.action)
        next.splice(index, 1)
      }
      doc.screens[i].states[j] = { ...state, next: next.length ? next : undefined, ui: authored.ui }
    }
  }
  return compileFdl({ ...doc, ...metadata }, existing(patched))
}

function withoutDiscovery(source: Source) {
  const files = existing(source)
  const project = source.project
  if (
    project.directions.length === 1 &&
    project.directions[0].id === 'discovery' &&
    project.screens[0].entry === 'Brief.tsx'
  ) {
    const original = workingBrief({
      id: project.id,
      name: project.name,
      role: 'Reviewer',
      task: project.brief,
    })
    // Only remove untouched discovery placeholders, preserving custom assets.
    for (const name of ['Brief.tsx', 'brief.css'])
      if (files[name]?.equals(original.files[name])) delete files[name]
  }
  return files
}

export async function fdlOperation(
  store: Store,
  op: string,
  args: unknown,
  access: (s: string) => string,
): Promise<unknown> {
  if (op === 'fdl-schema')
    return { document: z.toJSONSchema(documentSchema), edits: z.toJSONSchema(fdlEdits) }
  if (op !== 'fdl' && op !== 'fdl-edit') throw Error('Unknown FDL operation')
  const a =
    op === 'fdl'
      ? z.strictObject(fdlOps.fdl[1]).parse(args)
      : z.strictObject(fdlOps['fdl-edit'][1]).parse(args)
  if (a.revision && (!a.id || !a.message)) throw Error('A revision requires a project id and message')
  const base = a.id && a.revision ? store.source(a.id, a.revision) : undefined
  const files: Files = Object.assign(Object.create(null), base ? withoutDiscovery(base) : {})
  let input: unknown
  if ('edits' in a) input = editFdl(readDocument(base!), fdlEdits.parse(a.edits))
  else {
    if (!!a.from === !!a.document) throw Error('Provide one of --document or --from')
    if (a.from) {
      const source = folder(access(a.from))
      input = source.document
      Object.assign(files, source.files)
    } else input = a.document
  }
  for (const [file, contents] of Object.entries(a.files ?? {})) files[file] = Buffer.from(contents)
  const draft = compileFdl(input, files)
  const id = draft.project.id
  if (a.id && a.id !== id) throw Error('Document id does not match project')
  const { execute, preflight } = await import('./core.ts')
  if (a.mode === 'preview') {
    const after = await preflight(draft)
    const before = base ? await preflight(base) : new Map<string, string>()
    return {
      id,
      preview: true,
      base: a.revision,
      ...changes(before, after),
      components: Object.keys((input as FdlDocument).components ?? {}),
      files: Object.keys(draft.files),
    }
  }
  const delta: Record<string, string | null> = Object.create(null)
  for (const [name, bytes] of Object.entries(draft.files)) {
    if (base?.files[name]?.equals(bytes)) continue
    const utf8 = bytes.toString()
    if (!Buffer.from(utf8).equals(bytes)) throw Error('Expected UTF-8 input ' + name)
    delta[name] = utf8
  }
  if (!base) return execute(store, 'create', { files: delta, request: a.request }, access)
  for (const file of Object.keys(base.files)) if (!Object.hasOwn(draft.files, file)) delta[file] = null
  return execute(
    store,
    'propose',
    { id, revision: a.revision, message: a.message, files: delta, request: a.request, reopen: a.reopen },
    access,
  )
}
