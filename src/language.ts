import { z } from 'zod'
import {
  slug,
  stateKey,
  text,
  stateSchema,
  requirementSchema,
  decisionSchema,
  insightSchema,
  intentSchema,
  sourceFrom,
} from './validate.ts'
import type { Source, Project } from './types.ts'

// FDL v1 is a data-only set of composable edits. References always use durable
// IDs, never array offsets. No code or arbitrary property paths are evaluated.
export const editsSchema = z
  .array(
    z.discriminatedUnion('op', [
      z.strictObject({
        op: z.literal('intent'),
        set: intentSchema.omit({ references: true, requirements: true, decisions: true }).partial(),
      }),
      z.strictObject({ op: z.literal('reference'), value: insightSchema }),
      z.strictObject({ op: z.literal('decision'), value: decisionSchema }),
      z.strictObject({ op: z.literal('requirement'), value: requirementSchema }),
      z.strictObject({
        op: z.literal('token'),
        direction: slug,
        name: z.string().min(1).max(150),
        value: text,
      }),
      z.strictObject({
        op: z.literal('state'),
        key: stateKey,
        set: stateSchema.omit({ id: true }).partial(),
      }),
      z.strictObject({
        op: z.literal('link'),
        from: stateKey,
        action: text,
        to: stateKey,
        when: text.optional(),
        outcome: text.optional(),
      }),
      z.strictObject({ op: z.literal('unlink'), from: stateKey, action: text }),
    ]),
  )
  .min(1)
  .max(100)
export type DesignEdit = z.infer<typeof editsSchema>[number]

function upsert<T extends { id: string }>(items: T[], item: T) {
  const index = items.findIndex((i) => i.id === item.id)
  if (index === -1) items.push(item)
  else items[index] = item
}

function stateAt(project: Project, key: string) {
  const [screenId, stateId] = key.split('/')
  const state = project.screens.find((s) => s.id === screenId)?.states.find((s) => s.id === stateId)
  if (!state) throw Error('Unknown screen/state ' + key)
  return state
}

function apply(project: Project, edit: DesignEdit) {
  switch (edit.op) {
    case 'intent':
      project.product = intentSchema.parse({ ...project.product, ...edit.set })
      return
    case 'state':
      Object.assign(stateAt(project, edit.key), edit.set)
      return
    case 'link':
    case 'unlink': {
      const state = stateAt(project, edit.from)
      const edges = (state.next ??= [])
      const index = edges.findIndex((n) => n.action === edit.action)
      if (index !== edges.findLastIndex((n) => n.action === edit.action))
        throw Error('More than one matching transition. Replace next via a state edit.')
      if (edit.op === 'unlink') {
        if (index === -1) throw Error('Unknown transition ' + edit.action)
        edges.splice(index, 1)
      } else {
        const { op: _op, from: _from, ...edge } = edit
        if (index === -1) edges.push(edge)
        else edges[index] = edge
      }
      return
    }
    case 'token': {
      const dir = project.directions.find((d) => d.id === edit.direction)
      if (!dir) throw Error('Unknown direction ' + edit.direction)
      if (!Object.hasOwn(dir.tokens, edit.name)) throw Error('Unknown token ' + edit.name)
      dir.tokens[edit.name] = edit.value
      return
    }
    default: {
      const intent = project.product
      if (!intent) throw Error('Add an intent edit first with mode, audience, outcome and thesis.')
      if (edit.op === 'reference') upsert((intent.references ??= []), edit.value)
      if (edit.op === 'requirement') upsert((intent.requirements ??= []), edit.value)
      if (edit.op === 'decision') upsert((intent.decisions ??= []), edit.value)
    }
  }
}

// Validate the final project once so mutually related changes can land together.
export function patchSource(source: Source, edits: DesignEdit[], files: Record<string, string> = {}): Source {
  if (Object.hasOwn(files, 'project.json')) throw Error('Use propose for a complete manifest replacement.')
  const project = structuredClone(source.project)
  for (const edit of editsSchema.parse(edits)) apply(project, edit)
  const next = { ...source.files }
  for (const [name, contents] of Object.entries(files)) next[name] = Buffer.from(contents)
  next['project.json'] = Buffer.from(JSON.stringify(project, null, 2) + '\n')
  return sourceFrom(next)
}
