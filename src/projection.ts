// Both node:sqlite and the Tauri reader project the same event stream here.
// Revisions and each event list are most recent first, scoped to the viewed revision.
import type { Project } from './types.ts'
import type { Approval, Coverage, Evidence, Reply, Revision, Summary } from './store-types.ts'
import type { EventMap } from './store-records.ts'

export interface ReviewData {
  layout?: EventMap['layout']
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

// A link alone never verifies an app. A fresh failure always needs attention,
// including failures on optional checks. Missing optional results stay neutral.
function aggregate(cell: Coverage): Coverage['status'] {
  const required = (cell.required ?? ['behavior']).map((kind) => cell[kind])
  const observed = [cell.behavior, cell.visual, cell.release, cell.link]
  if (observed.some((item) => item && !item.stale && item.status === 'failed')) return 'failed'
  if (observed.some((item) => item && !item.stale && item.status === 'missing')) return 'missing'
  if (required.some((item) => item?.stale)) return 'stale'
  if (!cell.behavior) return cell.link ? (cell.link.stale ? 'stale' : cell.link.status) : 'unknown'
  if (cell.behavior.status === 'excluded') return 'excluded'
  if (required.some((item) => !item || item.status !== 'passed')) return 'missing'
  return 'passed'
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
  const verification = work.find((item) => item.revision === revision && item.data.kind === 'verification')
  const handoffApproved =
    !!selected &&
    approvals[0]?.revision === revision &&
    approvals[0]?.scope === 'handoff' &&
    (!verification || Date.parse(verification.at) <= Date.parse(approvals[0].at))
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
        const required =
          project.verification && Object.hasOwn(project.verification, platform)
            ? project.verification[platform]
            : (['behavior'] as const)
        const cell: Coverage = { key, platform, status: 'unknown', required: [...required] }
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
    if (item.kind !== 'link') {
      if (!activeBuild.has(slot)) activeBuild.set(slot, item.build)
      if (item.build !== activeBuild.get(slot)) item.stale = true
    }
    cell[item.kind] ??= item
  }
  for (const cell of coverage) cell.status = aggregate(cell)
  return {
    revision: revision,
    latest: latest,
    project,
    history,
    comments,
    approvals,
    evidence,
    reviews,
    ...(layout ? { layout } : {}),
    managed: managed || work.length > 0,
    work,
    coverage,
    selected,
    handoffApproved,
  }
}
