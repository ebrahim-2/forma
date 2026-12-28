// One state machine for the agent, the web viewer and the desktop app.
// Approval events are issued exclusively by the human review surfaces.
import type { Summary } from './store-types.ts'
import type { Project } from './types.ts'
import type { WorkEntry, Contribution } from './work-journal.ts'
import { readiness, indexProduct } from './intelligence.ts'

export const phases = {
  discovery: [
    'Product discovery',
    'Investigate comparable products and map the main task. Research and UX work can run in parallel.',
  ],
  concepts: ['Creative direction', 'Define competing approaches to the same task and setback.'],
  build: ['Interactive design', 'Turn the approved scope of the brief into interactive prototypes.'],
  feedback: [
    'Review comments',
    'Read pending comments and their original state, revise and link each response to the updated design.',
  ],
  expand: ['Selected design', 'Complete the chosen journey and design system, including edge cases.'],
  verify: ['Quality checks', 'Render and audit the latest revision.'],
  repair: ['Changes needed', 'Repair the blocking findings, then verify again.'],
  assess: ['Visual critique', 'Review the rendered journeys before reading the design rationale.'],
  present: ['Ready to present', 'Publish the review invitation for the current revision.'],
  direction: ['Choose a direction', 'Try the alternatives and choose which approach to develop.'],
  handoff: ['Approve handoff', 'Review the selected journey and approve this version for handoff.'],
  approved: ['Ready for export', 'Export the approved design and reconcile implementation evidence.'],
  history: ['Saved version', 'Return to the latest revision to continue.'],
} as const
export type Phase = keyof typeof phases
export function workScope(p: Project) {
  return JSON.stringify([p.id, p.brief, p.product?.mode, p.product?.audience, p.platforms])
}
export function choiceId(s: Summary) {
  return s.selected ? (s.approvals.find((a) => a.scope === 'direction:' + s.selected)?.id ?? null) : null
}

export function progress(s: Summary, report?: { ok: boolean; scope: string; at: string } | null) {
  const p = s.project,
    currentChoice = choiceId(s),
    scope = workScope(p)
  const log = s.work ?? []
  const planning = log.filter((w) => w.scope === scope)
  const current = log.filter((w) => w.revision === s.revision)
  const exact = current.filter((w) => w.choice === currentChoice)
  const latest = (items: WorkEntry[], kind: WorkEntry['data']['kind']) =>
    items.find((w) => w.data.kind === kind)
  const research = latest(planning, 'research'),
    journey = latest(planning, 'journey')
  const concepts = latest(planning, 'concepts')
  const tested = latest(current, 'verification')
  const lastAssessment = latest(exact, 'assessment')
  // Work entries are newest first. A critique belongs only to the verification
  // it follows, even when the underlying design revision has not changed.
  const assessment =
    tested &&
    lastAssessment &&
    current.indexOf(lastAssessment) < current.indexOf(tested) &&
    tested.data.kind === 'verification' &&
    report?.at === tested.data.at &&
    report.scope !== 'subset'
      ? lastAssessment
      : undefined
  const expanded = latest(exact, 'expansion')
  const discovery = p.directions.length === 1 && p.directions[0].id === 'discovery'
  const feedback = s.comments.filter((c) => !c.resolved)
  const gaps = readiness(p).findings.filter((f) => f.level === 'gap')
  if (!discovery && !s.selected && concepts?.data.kind === 'concepts') {
    for (const option of concepts.data.alternatives) {
      if (!p.directions.some((d) => d.id === option.id))
        gaps.push({
          level: 'gap',
          code: 'missing-concept',
          message: 'Build the agreed direction ' + option.id + ' before asking for a selection.',
        })
    }
  }
  const checked = tested?.data.kind === 'verification' ? tested.data : undefined
  const critique = assessment?.data.kind === 'assessment' ? assessment.data : undefined
  const needsPrework =
    discovery ||
    (s.managed && !log.length) ||
    log.some((w) => ['research', 'journey', 'concepts'].includes(w.data.kind))
  const missing = [!research && 'research', !journey && 'journey'].filter((v): v is string => !!v)
  function select(): Phase {
    if (s.revision !== s.latest) return 'history'
    if (feedback.length) return 'feedback'
    if (s.handoffApproved && !s.managed && report?.ok !== false) return 'approved'
    if (needsPrework && missing.length) return 'discovery'
    if (needsPrework && !concepts) return 'concepts'
    if (discovery) return 'build'
    if (gaps.length) return 'repair'
    if (s.selected && !expanded) return 'expand'
    if (!checked || !report || checked.at !== report.at || report.scope === 'subset') return 'verify'
    if (!report.ok || !checked.ok || critique?.decision === 'revise') return 'repair'
    if (!assessment) return 'assess'
    const requested = s.reviews.some((r) => r.revision === s.revision && r.workId === assessment.id)
    if (!requested) return 'present'
    if (s.handoffApproved) return 'approved'
    return s.selected ? 'handoff' : 'direction'
  }
  const phase = select()
  const [title, description] = phases[phase]
  return {
    phase,
    title,
    description,
    waiting: phase === 'direction' || phase === 'handoff',
    missing,
    gaps,
    checked,
    critique,
    assessmentId: assessment?.id,
    feedback,
    planning,
  }
}

// A direction may be changed while its published comparison is still current.
// Handoff always requires a second invitation, tied to the exact choice event.
export function permissions(s: Summary, report?: { ok: boolean; scope: string; at: string } | null) {
  if (s.revision !== s.latest || report?.ok === false) return { direction: false, handoff: false }
  if (!s.managed) return { direction: true, handoff: !!s.selected }
  const step = progress(s, report)
  const lastPass = s.work.findIndex(
    (entry) => entry.revision === s.revision && entry.data.kind === 'verification',
  )
  const presented = new Set(
    s.work
      .slice(0, Math.max(0, lastPass))
      .filter(
        (w) => w.revision === s.revision && w.data.kind === 'assessment' && w.data.decision === 'present',
      )
      .map((w) => w.id),
  )
  const direction = !!(
    step.checked?.ok &&
    report?.ok &&
    report.scope !== 'subset' &&
    report.at === step.checked.at &&
    !step.feedback.length &&
    s.reviews.some((r) => r.revision === s.revision && r.workId && presented.has(r.workId))
  )
  return { direction, handoff: step.phase === 'handoff' }
}

export function validateContribution(
  s: Summary,
  data: Contribution,
  report?: { ok: boolean; scope: string; at: string } | null,
) {
  const p = s.project,
    status = progress(s, report)
  const current = status.phase
  const fail = (message: string): never => {
    throw Error(message)
  }
  const keyExists = (key: string) => index.nodes.has(key) || fail('Unknown state ' + key)
  const index = indexProduct(p)
  if (data.kind === 'research' || data.kind === 'journey') {
    // A standalone import may opt into planning before its first review.
    const imported = current === 'verify' && !s.managed && !s.selected && !s.approvals.length
    if ((current !== 'discovery' && !imported) || !status.missing.includes(data.kind))
      fail('Assignment complete or no longer open. Resume the project.')
    if (data.kind === 'journey' && p.product?.mode !== 'new' && !data.preserve.length)
      fail('Identify the existing behavior to preserve.')
    return
  }
  if (data.kind === 'concepts') {
    if (current !== 'concepts') fail('Complete research and journey mapping before concepts.')
    if (p.product?.mode !== 'enhance' && data.alternatives.length < 3)
      fail('Explore at least three approaches.')
    for (const field of ['id', 'approach', 'visual'] as const) {
      if (new Set(data.alternatives.map((a) => a[field].toLowerCase())).size !== data.alternatives.length)
        fail('Differentiate each concept’s ' + field + '.')
    }
    return
  }
  if (data.kind === 'expansion') {
    if (current !== 'expand' || data.direction !== s.selected)
      fail('Expand only the direction the reviewer chose.')
    data.checked.forEach(keyExists)
    const checked = new Set(data.checked)
    for (const [key, node] of index.nodes) {
      if (node.screen.direction === s.selected && !checked.has(key))
        fail('Check every state in the chosen direction.')
    }
    return
  }
  if (current !== 'assess') fail('Run complete checks on the current revision before assessment.')
  if (data.blind) {
    if (data.blind.checkedAt !== report?.at) fail('A newer check replaced the reviewed images.')
    const frames = data.blind.observations
    if (
      new Set(frames.map((f) => f.frame)).size !== frames.length ||
      frames.length !== data.inspected.length ||
      frames.some((f, i) => f.key !== data.inspected[i])
    )
      fail('Blind observations must match inspected states.')
  }
  data.inspected.forEach(keyExists)
  data.findings.forEach((f) => {
    if (!data.inspected.includes(f.key)) fail('Each finding needs an inspected state.')
  })
  const scopes = s.selected ? [s.selected] : p.directions.map((d) => d.id)
  if (!scopes.every((dir) => data.inspected.some((k) => index.nodes.get(k)?.screen.direction === dir)))
    fail('Inspect every candidate direction.')
  if (data.decision === 'revise' && !data.findings.length) fail('Describe at least one concrete repair.')
}
