import type { LayoutDraft } from '../src/review-pages'

// Undo is local to this window. Each replay appends another checked layout
// event. Never rewind another writer's changes or any design revision.
type Step = { draft: LayoutDraft; page: string }
type History = { head: string; undo: Step[]; redo: Step[] }
const sessions = new Map<string, History>()
const keep = (stack: Step[], step: Step) => [...stack.slice(-19), step]
export function layoutHistory(project: string, head: string) {
  const history = sessions.get(project)
  return history?.head === head ? history : undefined
}
export function recordLayout(
  project: string,
  history: History | undefined,
  prior: Step,
  head: string,
  operation: 'edit' | 'undo' | 'redo',
) {
  const undo = history?.undo ?? []
  const redo = history?.redo ?? []
  sessions.delete(project)
  sessions.set(project, {
    head,
    undo: operation === 'undo' ? undo.slice(0, -1) : keep(undo, prior),
    redo: operation === 'undo' ? keep(redo, prior) : operation === 'redo' ? redo.slice(0, -1) : [],
  })
  if (sessions.size > 8) sessions.delete(sessions.keys().next().value!)
}
