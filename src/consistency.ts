import { z } from 'zod'
import type { Sample, Scene } from './audit-observe.ts'
import { groupBy, type AuditIssue } from './audit-review.ts'
import { auditFingerprint, policyFrom, reviewBindings } from './audit-system.ts'
import type { Store } from './store.ts'
import type { Source, Target } from './types.ts'
import { revision, slug, targetSchema } from './validate.ts'

const input = {
  id: slug,
  revision: revision.optional(),
  baseline: revision.optional(),
  targets: z.array(targetSchema).max(2000).optional(),
  targetOffset: z.number().int().nonnegative().optional(),
  targetLimit: z.number().int().min(1).max(60).optional(),
  offset: z.number().int().nonnegative().optional(),
  limit: z.number().int().min(1).max(100).optional(),
}
export const consistencyOps = {
  consistency: [
    'Compare rendered components, design roles and stable IDs across screens and an optional baseline revision. Page targets separately from findings.',
    input,
  ],
} as const
const args = z.strictObject(input)
type Args = z.input<typeof args>
type View = Required<Target>
type Measurements = NonNullable<Sample['consistency']>
type Style = Sample['style'] & Measurements['style']
type Instance = {
  target: View
  selector: string
  kind: Measurements['kind']
  key: string
  variant: string
  style: Style
  cohort: string
  anchor: string
  start: boolean
}
type Finding = AuditIssue & {
  fingerprint?: string
  font?: Scene['typography']['gaps'][number]['font']
  identity?: { kind: Instance['kind']; key: string; variant: string }
  reference?: { revision: string; target: View; selector: string }
  changes?: { property: keyof Style; expected: string; actual: string }[]
}

function reviewFonts(scenes: Scene[], add: (issue: Finding) => void) {
  const result = { checked: 0, unsupported: 0, limited: false }
  for (const { target, typography, truncated } of scenes) {
    result.checked += typography.checked
    result.unsupported += typography.unsupported
    result.limited ||= typography.limited || truncated
    for (const { selector, font } of typography.gaps) {
      const { family, style, requested, ranges, tag, stroke, synthesis } = font
      const weights = ranges.map(([lo, hi]) => (lo === hi ? String(lo) : lo + '–' + hi)).join(', ')
      const emphasis = tag === 'b' || tag === 'strong'
      add({
        code: 'font-weight-fallback',
        severity: 'review',
        target,
        selector,
        font,
        evidence:
          '<' +
          tag +
          '> requests ' +
          family +
          ' ' +
          requested +
          '. Loaded ' +
          style +
          ' weights cover ' +
          weights +
          '. Weight synthesis is ' +
          synthesis +
          '. Text stroke is ' +
          stroke +
          '.',
        repair:
          (emphasis ? 'Check whether inherited emphasis increased the weight. ' : '') +
          'Compare with the intended type style. Load a matching face or use a supported weight. Verify the rendered result with synthesis disabled.',
      })
    }
  }
  return result
}

function instances(source: Source, scenes: Scene[], matchAnchors: boolean) {
  const result: Instance[] = []
  for (const { screen, direction, target, elements } of scenes) {
    const { width, height, locale, theme, fontScale } = target
    const platforms = [...(screen.platforms ?? source.project.platforms)].sort()
    for (const node of elements) {
      const m = node.consistency!
      const { kind, key, variant } = m
      const context = [
        direction.id,
        platforms,
        width,
        height,
        locale,
        theme,
        fontScale,
        kind,
        key,
        variant,
        node.disabled,
        node.selected,
        m.expanded,
        m.busy,
        m.invalid,
      ]
      result.push({
        target,
        selector: node.selector,
        kind,
        key,
        variant,
        style: { ...node.style, ...m.style },
        start: target.key === direction.start,
        // "series" might name both the navigation button and its destination.
        // Only infer a shared ID across screens if the rendered role agrees.
        // A pinned instance on the same screen still detects a lost button.
        cohort: JSON.stringify(kind === 'id' ? [...context, m.style.role] : context),
        anchor: matchAnchors ? JSON.stringify([...context, target.key, node.selector]) : '',
      })
    }
  }
  return result
}

// A screen with 200 list rows should not outweigh two independent screens.
// Prefer the starting state in a tie. Keep exact prior selectors for anchors
// that legitimately have several instances of one component on one screen.
function representative(group: Instance[]) {
  const styles = [...groupBy(group, (i) => JSON.stringify(i.style)).values()].map((items) => {
    const keys = new Set(items.map((i) => i.target.key))
    const screens = new Set([...keys].map((key) => key.split('/')[0]))
    return { item: items.find((i) => i.start) ?? items[0], states: keys.size, screens: screens.size }
  })
  styles.sort(
    (a, b) => b.screens - a.screens || b.states - a.states || Number(b.item.start) - Number(a.item.start),
  )
  return styles[0].item
}

function difference(node: Instance, base: Instance, revision: string, prior: boolean): Finding | undefined {
  const changes = (Object.keys(base.style) as (keyof Style)[])
    .filter((k) => node.style[k] !== base.style[k])
    .map((property) => ({ property, expected: base.style[property], actual: node.style[property] }))
  if (!changes.length) return
  const { kind, key, variant, target, selector } = node
  const interaction = changes.some(({ property }) =>
    ['role', 'targetHeight', 'cursor', 'tabStop', 'pointerEvents'].includes(property),
  )
  return {
    code: prior ? 'baseline-drift' : 'component-drift',
    severity: kind === 'id' ? 'review' : 'warning',
    target,
    selector,
    identity: { kind, key, variant },
    reference: { revision, target: base.target, selector: base.selector },
    changes,
    evidence:
      kind +
      ' ' +
      key +
      '/' +
      variant +
      ' differs from ' +
      base.target.key +
      ' in ' +
      changes.map((c) => c.property).join(', ') +
      '.',
    repair:
      kind === 'id'
        ? 'Verify that the ID means the same thing here. Mark shared parts with data-component or data-role and name intentional variants.'
        : interaction
          ? 'Compare focus order, control semantics and hit area with the reference. Test the action by keyboard and pointer.'
          : 'Reuse the reference component and shared tokens, or name the intentional treatment with data-variant.',
  }
}

async function observe(source: Source, targets: View[], prior: boolean, add: (issue: Finding) => void) {
  const { captureAudit } = await import('./audit-observe.ts')
  const { cases, renderer } = await captureAudit(source, targets, 'consistency')
  const scenes: Scene[] = []
  const label = prior ? 'Baseline' : 'Current'
  for (const [i, item] of cases.entries()) {
    const target = targets[i]
    if ('failure' in item) {
      add({
        code: 'render-error',
        severity: 'error',
        target,
        evidence: label + ' preview failed. ' + item.failure,
        repair: 'Fix the preview before comparing these measurements.',
      })
      continue
    }
    const { scene } = item
    if (scene.truncated)
      add({
        code: 'scan-truncated',
        severity: 'error',
        target,
        evidence: label + ' scan exceeded its element or identity limits.',
        repair:
          'Split dense screens into states and use short stable anchors before repeating the comparison.',
      })
    if (!scene.elements.length)
      add({
        code: 'unmeasured-target',
        severity: 'review',
        target,
        evidence: label + ' preview displayed no named components, design roles or IDs.',
        repair:
          'Mark the visible parts with data-component or data-role, and add data-id for precise selection.',
      })
    scenes.push(scene)
  }
  return { scenes, renderer }
}

function collect(offset: number, limit: number) {
  const summary = { error: 0, warning: 0, review: 0 }
  const buckets: Record<Finding['severity'], Finding[]> = { error: [], warning: [], review: [] }
  let unmeasured = 0
  function add(issue: Finding) {
    if (['unmeasured-target', 'no-peer', 'missing-part', 'no-baseline'].includes(issue.code)) unmeasured++
    if (summary[issue.severity]++ < offset + limit) buckets[issue.severity].push(issue)
  }
  return {
    add,
    result: () => ({
      summary,
      unmeasured,
      total: summary.error + summary.warning + summary.review,
      findings: [...buckets.error, ...buckets.warning, ...buckets.review].slice(offset, offset + limit),
    }),
  }
}

// A retained page can still silently lose the only measurable instance of
// a formerly named component. A new variant of the same part is legitimate.
function missingParts(
  observed: Scene[],
  historical: Instance[],
  revision: string,
  add: (issue: Finding) => void,
) {
  const parts = new Map<string, Set<string>>()
  for (const scene of observed) {
    if (scene.truncated) continue
    const names = new Set(scene.elements.map((n) => n.consistency!.kind + ':' + n.consistency!.key))
    parts.set(JSON.stringify(scene.target), names)
  }
  for (const { target, kind, key, variant, selector } of historical) {
    const names = parts.get(JSON.stringify(target))
    const name = kind + ':' + key
    if (kind === 'id' || !names || names.has(name)) continue
    names.add(name)
    add({
      code: 'missing-part',
      severity: 'review',
      target,
      identity: { kind, key, variant },
      reference: { revision, target, selector },
      evidence: 'The baseline displayed ' + kind + ' ' + key + ' here. No variant is currently measurable.',
      repair:
        'Check that the part is still reachable and named. If removal was intentional, record why it changed.',
    })
  }
}

function compare(
  source: Source,
  revision: string,
  scenes: Scene[],
  observed: Scene[],
  add: (issue: Finding) => void,
  baseline: string | null = null,
  historical: Instance[] = [],
) {
  const current = new Set(observed.map((s) => s.target))
  const typography = reviewFonts(observed, add)
  if (baseline) missingParts(observed, historical, baseline, add)
  const byCohort = groupBy(historical, (i) => i.cohort)
  const exact = new Map(historical.map((i) => [i.anchor, i]))
  const groups = groupBy(instances(source, scenes, !!baseline), (i) => i.cohort)
  const paired = new Set<View>()
  const matched = new Set<View>()
  let compared = 0,
    againstBaseline = 0,
    measured = 0
  for (const [cohort, group] of groups) {
    const priorGroup = byCohort.get(cohort)
    const reference = priorGroup && representative(priorGroup)
    const peers = new Set(group.map((i) => i.target.key)).size > 1
    const shared = peers ? (group.find((i) => !current.has(i.target)) ?? representative(group)) : undefined
    for (const node of group) {
      if (!current.has(node.target)) continue
      measured++
      const before = exact.get(node.anchor) ?? reference
      if (!shared && !before) continue
      paired.add(node.target)
      compared++
      // A changed majority must never flag the one unchanged approved screen.
      if (before && baseline) {
        againstBaseline++
        matched.add(node.target)
        const finding = difference(node, before, baseline, true)
        if (finding) add(finding)
      } else if (shared && shared.target.key !== node.target.key) {
        const finding = difference(node, shared, revision, false)
        if (finding) add(finding)
      }
    }
  }
  for (const { target, elements } of observed) {
    if (!elements.length) continue
    if (!paired.has(target))
      add({
        code: 'no-peer',
        severity: 'review',
        target,
        evidence: 'No matching variant in another state or baseline view in this window.',
        repair: 'Include a matching state and environment in targets, or mark the shared role consistently.',
      })
    else if (baseline && !matched.has(target))
      add({
        code: 'no-baseline',
        severity: 'review',
        target,
        evidence:
          'Only current peers matched this view. The requested baseline has no comparable measured variant.',
        repair:
          'Verify the direction and platform, or include a state with the original component in targets.',
      })
  }
  return { measured, compared, againstBaseline, unpaired: measured - compared, typography }
}

// The conductor already has an audit browser pass. Reuse that exact evidence
// for current peers. The separate consistency operation can also pin history.
export function peerOverview(source: Source, revision: string, scenes: Scene[], rendered: boolean) {
  const { add, result } = collect(0, 8)
  for (const scene of scenes) {
    if (!scene.elements.length)
      add({
        code: 'unmeasured-target',
        severity: 'review',
        target: scene.target,
        evidence: 'No visible component, role or ID to compare.',
        repair: 'Mark the shared parts with data-component or data-role.',
      })
  }
  const counts = compare(source, revision, scenes, scenes, add)
  const stats = result()
  return { ...counts, ...stats, complete: rendered && !stats.unmeasured && scenes.every((s) => !s.truncated) }
}

export async function runConsistency(store: Store, raw: Args) {
  const {
    id,
    targets = [],
    targetOffset = 0,
    targetLimit = 24,
    offset = 0,
    limit = 30,
    ...options
  } = args.parse(raw)
  const { revision, selected, approvals } = store.summary(id, options.revision)
  const source = store.source(id, revision)
  const policy = policyFrom(source)
  const { resolveTarget } = await import('./render.ts')
  const scope = targets.length ? 'subset' : selected ? 'selected' : 'all'
  const requested = targets.length
    ? targets
    : source.project.screens
        .filter((s) => !selected || s.direction === selected)
        .flatMap((s) => s.states.map((state) => ({ key: s.id + '/' + state.id })))
  const normalized = new Map<string, View>()
  let selectedOnly = !!selected
  for (const t of requested) {
    const { direction, target } = resolveTarget(source, t)
    if (direction.id !== selected) selectedOnly = false
    normalized.set(JSON.stringify(target), target)
  }
  const views = [...normalized.values()].slice(targetOffset, targetOffset + targetLimit)
  if (!views.length) throw Error('No targets at this targetOffset')
  const next = targetOffset + views.length
  const nextTargetOffset = next < normalized.size ? next : null
  const full = !targetOffset && !nextTargetOffset
  // summary.selected respects reopened checkpoints. Never silently compare
  // an alternative direction to a previous creative mandate.
  const approved = selectedOnly && approvals[0]?.revision !== revision ? approvals[0]?.revision : undefined
  const baseline = options.baseline ?? approved ?? null
  if (baseline === revision) throw Error('Choose a baseline distinct from the revision being measured')
  const prior = baseline ? store.source(id, baseline) : undefined
  const baselineSource = options.baseline ? 'explicit' : approved ? 'approval' : null

  // Include a consistent start view across target windows, but never extend
  // an explicit list of targets with unrequested current screens.
  const current = new Set(views.map((v) => JSON.stringify(v)))
  const anchors = new Map<string, View>()
  const previous = new Map<string, View>()
  const priorStates = new Map(
    prior?.project.screens.flatMap((s) =>
      s.states.map((state) => [s.id + '/' + state.id, s.direction] as const),
    ),
  )
  for (const view of views) {
    const { direction } = resolveTarget(source, view)
    const start = { ...view, key: direction.start }
    const anchor = JSON.stringify(start)
    if (!full && normalized.has(anchor) && !current.has(anchor)) anchors.set(anchor, start)
    if (!prior) continue
    if (priorStates.get(view.key) === direction.id) previous.set(JSON.stringify(view), view)
    const oldDirection = prior.project.directions.find((d) => d.id === direction.id)
    if (oldDirection) {
      const reference = { ...view, key: oldDirection.start }
      previous.set(JSON.stringify(reference), reference)
    }
  }

  const { add, result } = collect(offset, limit)
  const { scenes, renderer } = await observe(source, [...views, ...anchors.values()], false, add)
  const observed = scenes.filter((s) => current.has(JSON.stringify(s.target)))
  const completeScan = full && observed.length === views.length && observed.every((s) => !s.truncated)
  const exemptions = new Set(policy.exceptions.map((item) => item.fingerprint))
  let excepted = 0
  reviewBindings(observed, policy, completeScan && !targets.length, (issue) => {
    const fingerprint = auditFingerprint(id, issue)
    if (exemptions.has(fingerprint)) excepted++
    else add({ ...issue, fingerprint })
  })

  const old = prior && previous.size ? (await observe(prior, [...previous.values()], true, add)).scenes : []
  const counts = compare(
    source,
    revision,
    scenes,
    observed,
    add,
    baseline,
    prior ? instances(prior, old, true) : [],
  )
  const { summary, total, findings, unmeasured } = result()
  return {
    version: 1,
    id,
    revision,
    baseline,
    baselineSource,
    scope,
    selected,
    renderer,
    ok: summary.error === 0,
    complete:
      completeScan && unmeasured === 0 && old.length === previous.size && old.every((s) => !s.truncated),
    targetOffset,
    targetLimit,
    nextTargetOffset,
    targetTotal: normalized.size,
    requested: views.length,
    rendered: observed.length,
    anchors: anchors.size,
    baselineRendered: old.length,
    ...counts,
    summary,
    excepted,
    total,
    offset,
    findings,
    limitations: [
      'Named parts in initial browser views only. Verify typography, motion, control behavior and native hit areas directly.',
      'A reference or majority style is a comparison point. Only explicit audit rules and failed or incomplete renders produce errors.',
      ...(!full ? ['Partial scan. Compare parts outside this window with explicit targets.'] : []),
    ],
  }
}

export async function consistencyOperation(store: Store, op: string, a: unknown) {
  if (op !== 'consistency') throw Error('Unknown consistency operation')
  return runConsistency(store, args.parse(a))
}
