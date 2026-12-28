import { peerOverview } from './consistency.ts'
import { z } from 'zod'
import { revision, slug, targetSchema } from './validate.ts'
import type { Store } from './store.ts'
import type { Source, Target } from './types.ts'
import type { Scene } from './audit-observe.ts'
import { auditFingerprint, policyFrom, reviewColors, reviewSystem } from './audit-system.ts'
import {
  compareDirections,
  groupBy,
  reviewComposition,
  reviewMirroring,
  reviewPlatform,
  type AuditIssue,
} from './audit-review.ts'

const input = {
  id: slug,
  revision: revision.optional(),
  targets: z.array(targetSchema).max(2000).optional(),
  offset: z.number().int().nonnegative().optional(),
  limit: z.number().int().min(1).max(100).optional(),
}
export const auditOps = {
  audit: [
    'Measure rendered hierarchy, design diversity, component and platform issues. Optional targets limit coverage.',
    input,
  ],
} as const
const auditArgs = z.strictObject(input)
export type AuditArgs = z.input<typeof auditArgs>
export type AuditFinding = AuditIssue & {
  key: string
  fingerprint: string
  alsoSeen?: { target: Required<Target>; fingerprint: string }[]
}

function targetsFor(
  source: Source,
  targets: Target[],
  resolveTarget: typeof import('./render.ts').resolveTarget,
) {
  const { project } = source
  const base = project.screens.flatMap((s) => s.states.map((state) => ({ key: s.id + '/' + state.id })))
  const extras: Target[] = []
  if (!targets.length)
    for (const { start: key } of project.directions) {
      const { screen } = resolveTarget(source, { key })
      extras.push({ key, locale: 'ar' }, { key, fontScale: 2 })
      if ((screen.platforms ?? project.platforms).some((p) => /\b(web|browser)\b/i.test(p)))
        extras.push({ key, width: 320 })
    }
  const views = new Map<string, Required<Target>>()
  for (const t of targets.length ? targets : [...base, ...extras]) {
    const view = resolveTarget(source, t).target
    views.set(JSON.stringify(view), view)
  }
  return { views: [...views.values()], states: base.length }
}

// Surface a representative of each rule before repeating one rule across
// dozens of related states. Pagination is applied after exception handling.
function ordered(items: AuditFinding[]) {
  const result: AuditFinding[] = []
  for (const severity of ['error', 'warning', 'review']) {
    const groups = [
      ...groupBy(
        items.filter((f) => f.severity === severity),
        (f) => f.code + '/' + (f.platform ?? ''),
      ).values(),
    ]
    for (let i = 0; groups.some((g) => g.length > i); i++)
      for (const group of groups) if (group[i]) result.push(group[i])
  }
  return result
}

export async function runAudit(store: Store, args: AuditArgs, options: { peers?: boolean } = {}) {
  const { id, revision: requested, targets = [], limit, offset = 0 } = auditArgs.parse(args)
  const { revision } = store.summary(id, requested)
  const source = store.source(id, revision)
  const { project } = source
  const policy = policyFrom(source)
  const { resolveTarget } = await import('./render.ts')
  const { views, states } = targetsFor(source, targets, resolveTarget)
  const { captureAudit } = await import('./audit-observe.ts')
  const { cases, renderer } = await captureAudit(source, views, options.peers ? 'combined' : 'audit')
  const peerScenes: Scene[] = []
  const scenes: Scene[] = []
  const recorded = new Map<string, AuditFinding>()
  const add = (issue: AuditIssue) => {
    const key = issue.target.key
    const fingerprint = auditFingerprint(id, issue)
    recorded.set(fingerprint, { key, fingerprint, ...issue })
  }
  for (const [i, item] of cases.entries()) {
    const target = views[i]
    if ('failure' in item) {
      add({
        code: 'render-error',
        severity: 'error',
        target,
        evidence: item.failure,
        repair: 'Fix rendering and repeat the audit before drawing conclusions.',
      })
      continue
    }
    const { layout } = item
    const scene = options.peers
      ? { ...item.scene, elements: item.scene.elements.filter((n) => !n.consistency?.extra) }
      : item.scene
    scenes.push(scene)
    const standard =
      target.width === scene.direction.width &&
      target.height === scene.direction.height &&
      target.locale === 'en' &&
      target.theme === 'light' &&
      target.fontScale === 1
    if (scene.truncated)
      add({
        code: 'scan-truncated',
        severity: 'warning',
        target,
        evidence: 'Element scan reached its safety limit.',
        repair: 'Inspect this state directly. Missing variants cannot be inferred reliably.',
      })
    for (const f of layout)
      add({
        code: f.code,
        severity: standard && f.code !== 'overflow' ? 'error' : 'warning',
        target,
        selector: f.selector,
        evidence: f.message,
        repair:
          f.code === 'overflow'
            ? 'Reflow content and isolate necessary two-dimensional views such as maps in their own scrollers.'
            : 'Inspect line wrapping and intrinsic track sizes. Let rows and controls grow with the label.',
      })
    reviewPlatform(project, scene, add)
    // Stress views test platform and layout. Do not count them as new
    // examples of a visual trope or redundant color.
    if (standard || targets.length) {
      if (options.peers)
        peerScenes.push({ ...item.scene, elements: item.scene.elements.filter((n) => n.consistency) })
      reviewComposition(scene, add)
      reviewColors(scene, add)
    }
  }
  const complete = !targets.length && scenes.length === views.length && scenes.every((s) => !s.truncated)
  const components = reviewSystem(scenes, policy, complete, add)
  const comparisons = compareDirections(project, scenes, add)
  reviewMirroring(scenes, add)
  const exceptions = policy.exceptions.map((entry) => {
    const issue = recorded.get(entry.fingerprint)
    if (!issue) return { ...entry, status: complete ? 'unmatched' : 'unobserved', issue: undefined }
    if (issue.code === 'render-error' || issue.code === 'scan-truncated')
      return { ...entry, status: 'ineligible', issue }
    recorded.delete(entry.fingerprint)
    return { ...entry, status: 'applied', issue }
  })
  // Keep exception matching case-specific. Condense repeated advisories only
  // after applying exceptions, retaining the other exact targets and IDs.
  const active = [...recorded.values()]
  const related = groupBy(active, (f) =>
    f.severity === 'error'
      ? f.fingerprint
      : JSON.stringify([f.code, f.platform, f.severity, f.key, f.selector, f.evidence, f.repair]),
  )
  const rows = [...related.values()].map(([first, ...rest]) =>
    rest.length
      ? { ...first, alsoSeen: rest.map(({ target, fingerprint }) => ({ target, fingerprint })) }
      : first,
  )
  const findings = ordered(rows)
  const count = (level: AuditIssue['severity']) => findings.filter((f) => f.severity === level).length
  const summary = {
    error: count('error'),
    warning: count('warning'),
    review: count('review'),
    excepted: exceptions.filter((e) => e.status === 'applied').length,
  }
  const recurring = [...groupBy(findings, (f) => f.code).entries()]
    .map(([code, items]) => {
      const keys = new Set(items.map((i) => i.key))
      return { code, findings: items.length, states: keys.size, examples: [...keys].slice(0, 4) }
    })
    .filter((item) => item.states > 1)
  return {
    version: 1 as const,
    id,
    revision,
    renderer,
    ok: summary.error === 0,
    scope: targets.length ? ('subset' as const) : ('all' as const),
    source: {
      directions: project.directions.length,
      screens: project.screens.length,
      states,
      platforms: project.platforms,
      policy: !!source.files['audit.json'],
      requiredVariantCoverage: complete,
    },
    rendered: scenes.length,
    requested: views.length,
    summary,
    total: findings.length,
    offset,
    findings: findings.slice(offset, limit === undefined ? undefined : offset + limit),
    recurring,
    comparisons,
    components,
    ...(options.peers
      ? { consistency: peerOverview(source, revision, peerScenes, scenes.length === views.length) }
      : {}),
    exceptions,
    limitations: [
      'A clean audit does not establish design quality, accessibility conformance or native implementation. Review the actual journey and failure recovery.',
      'Hit areas are browser rectangles in CSS pixels. Check platform units, label behavior, expanded native hit areas and applicable exceptions.',
      'Similarity compares initial views and declared graph structure. Check task meaning, copy, interaction and motion separately.',
      ...(!complete ? ['Incomplete coverage. No missing variants inferred.'] : []),
    ],
  }
}

export async function auditOperation(store: Store, op: string, a: unknown, _access: (s: string) => string) {
  if (op !== 'audit') throw Error('Unknown audit operation')
  const args = auditArgs.parse(a)
  return runAudit(store, { ...args, limit: args.limit ?? 30 })
}
