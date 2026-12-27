// Both node:sqlite and the Tauri reader project the same event stream here.
// Revisions and each event list are most recent first, scoped to the viewed revision.
import type { Project } from './types.ts'
import type { Approval, Coverage, Evidence, Reply, Revision, Summary } from './store-types.ts'
import type { EventMap } from './store-records.ts'

export interface ReviewData {
  layout?:EventMap['layout']
  project: Project
  revision: string
  latest: string
  history: Revision[]
  approvals: Approval[]
  choice?: Approval | null
  replies: EventMap['reply'][]
  pending: EventMap['comment'][]
  observations: EventMap['evidence'][]
  reviews: EventMap['review'][]
  managed?: boolean
  work?: EventMap['work'][]
}

export function projectSummary({
  project,
  revision,
  latest,
  history,
  approvals,
  choice,
  replies,
  pending,
  observations,
  reviews,
  layout,
  managed = false,
  work = [],
}: ReviewData): Summary {
  const lastChange = new Map<string, number>()
  const sequence = new Map(history.map((item, i) => [item.revision, history.length - i]))
  const cutoff = sequence.get(revision)
  if (!cutoff) throw new Error('Unknown revision')
  for (const item of history) {
    const index = sequence.get(item.revision)!
    if (index <= cutoff) for (const key of item.changed) if (!lastChange.has(key)) lastChange.set(key, index)
  }
  const changedSince = (key: string, rev: string) => (lastChange.get(key) ?? 0) > (sequence.get(rev) ?? 0)
  const selected = project.directions.find((item) => 'direction:' + item.id === choice?.scope)?.id ?? null
  const handoffApproved =
    !!selected && approvals[0]?.revision === revision && approvals[0]?.scope === 'handoff'
  const threads = new Map<string, Reply[]>()
  for (const { commentId, ...item } of [...replies].reverse()) {
    const thread = threads.get(commentId) ?? []
    thread.push(item)
    threads.set(commentId, thread)
  }
  const comments = pending.map((item) => {
    const replies = threads.get(item.id) ?? []
    return {
      ...item,
      replies,
      resolved: replies.at(-1)?.resolved ?? false,
      stale: changedSince(item.anchor.key, item.revision),
    }
  })
  const coverage: Coverage[] = []
  const bySlot = new Map<string, Coverage>()
  for (const screen of project.screens) {
    const required = new Set([...screen.states.map((state) => state.id), ...(screen.requiredStates ?? [])])
    for (const state of required)
      for (const platform of screen.platforms ?? project.platforms) {
        const key = screen.id + '/' + state
        const cell: Coverage = { key, platform, status: 'unknown' }
        bySlot.set(key + '\0' + platform, cell)
        coverage.push(cell)
      }
  }
  const evidence: Evidence[] = observations.map((item) => ({
    ...item,
    stale: item.status === 'stale' || changedSince(item.key, item.revision),
  }))
  // Newest reported result wins for each kind. An old report imported later
  // remains evidence of its original build and cannot replace a newer result.
  const activeBuild = new Map<string, string>()
  evidence.sort((a, b) => b.at.localeCompare(a.at))
  for (const item of evidence) {
    const slot = item.key + '\0' + item.platform
    const cell = bySlot.get(slot)
    if (!cell) continue
    if (item.kind === 'behavior' || item.kind === 'visual') {
      if (!activeBuild.has(slot)) activeBuild.set(slot, item.build)
      if (item.build !== activeBuild.get(slot)) item.stale = true
    }
    cell[item.kind] ??= item
  }
  for (const cell of coverage) {
    const state = cell.behavior ?? cell.link
    if (state) cell.status = state.stale ? 'stale' : state.status
  }
  return {
    revision: revision,
    latest: latest,
    project,
    history,
    comments,
    approvals,
    evidence,
    reviews,
    ...(layout ? {layout}:{}),
    managed: managed || work.length > 0,
    work,
    coverage,
    selected,
    handoffApproved,
  }
}
