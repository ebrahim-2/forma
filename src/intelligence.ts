// Shared by the desktop, web review site and agent queries. Keep the graph entirely in memory.
import type { Project, Screen, State } from './types.ts'

export type Finding = {
  code: string
  level: 'gap' | 'review'
  message: string
  key?: string
}

type Node = { key: string; screen: Screen; state: State }
type Incoming = { from: string; action: string }

export function indexProduct(project: Project) {
  const nodes = new Map<string, Node>()
  const incoming = new Map<string, Incoming[]>()
  for (const screen of project.screens) {
    for (const state of screen.states) {
      const key = screen.id + '/' + state.id
      nodes.set(key, { key, screen, state })
      for (const { action, to } of state.next ?? []) {
        const edges = incoming.get(to) ?? []
        edges.push({ from: key, action })
        incoming.set(to, edges)
      }
    }
  }
  return { nodes, incoming }
}

// Decisions can reference a rule scoped to a larger flow. Keep the original
// targets intact so callers can tell direct links from supporting context.
export function reasoning(project: Project, keys: Set<string>) {
  const intent = project.product
  const related = (item: { targets: string[] }) => item.targets.some((k) => keys.has(k))
  const decisions = (intent?.decisions ?? []).filter(related)
  const requirementsInScope = new Set(decisions.flatMap((item) => item.requirements ?? []))
  const requirements = (intent?.requirements ?? []).filter(
    (item) => related(item) || requirementsInScope.has(item.id),
  )
  const sourceIds = new Set(requirements.flatMap((item) => item.sources ?? []))
  const references = (intent?.references ?? []).filter((r) => sourceIds.has(r.id))
  return { requirements, decisions, references }
}

export function explain(project: Project, key: string) {
  const { nodes, incoming } = indexProduct(project)
  if (!nodes.has(key)) throw Error('Unknown screen/state ' + key)
  return { ...reasoning(project, new Set([key])), incoming: incoming.get(key) ?? [] }
}

export function readiness(project: Project) {
  const { product } = project
  const findings: Finding[] = []
  const gap = (code: string, message: string, key?: string) =>
    findings.push({ level: 'gap', code, message, key })
  const review = (code: string, message: string, key?: string) =>
    findings.push({ level: 'review', code, message, key })
  if (!product) gap('brief', 'Record who will use this product, their task and the creative direction.')
  else {
    if (product.mode !== 'new' && !product.preserve?.length)
      gap('preserve', 'Describe the existing behavior and identity the change should preserve.')
    if (!product.references?.length)
      review('sources', 'Identify the evidence behind this brief or document the assumptions.')
    else if (product.references.every((r) => r.kind === 'assumption'))
      review('assumptions', 'The brief rests on assumptions. Validate them with the intended audience.')
    if (!product.requirements?.length)
      gap('requirements', 'Describe a testable user outcome and its acceptance conditions.')
    if (!product.decisions?.length)
      review('decisions', 'Record the rationale for important experience choices.')
    for (const q of product.questions ?? []) gap('question', q)
    for (const platform of project.platforms) {
      if (!product.platforms?.[platform])
        review('platform', 'Describe input and layout constraints for ' + platform + '.')
    }
  }
  const { nodes } = indexProduct(project)
  for (const r of product?.requirements ?? []) {
    if (!r.targets.length) gap('unmapped', 'Map ' + r.id + ' to a screen state before review.')
    else if (!r.targets.some((k) => nodes.get(k)?.state.steps?.some((step) => step.expect))) {
      review('acceptance', 'Add an observable assertion for ' + r.id + '.', r.targets[0])
    }
  }
  for (const d of product?.decisions ?? []) {
    if (!d.targets.length)
      review('unlinked-decision', 'Link ' + d.id + ' to a screen state for future reviews.')
  }
  for (const screen of project.screens) {
    for (const id of screen.requiredStates ?? []) {
      const key = screen.id + '/' + id
      if (!nodes.has(key)) gap('missing-state', 'Missing required state ' + key + '.', key)
    }
  }
  if (project.directions.length > 1 && project.directions.filter((d) => d.recommended).length !== 1)
    review('recommendation', 'Recommend one direction and explain the tradeoff.')
  const rationales = new Set<string>()
  for (const dir of project.directions) {
    const idea = dir.rationale.trim().toLowerCase()
    if (rationales.has(idea))
      review('same-rationale', 'Clarify what ' + dir.name + ' does differently for the user.', dir.start)
    rationales.add(idea)
    const start = nodes.get(dir.start)
    if (!start?.state.steps?.length)
      review('journey', 'Exercise the main task from ' + dir.name + '.', dir.start)
  }
  return { ready: !findings.some((f) => f.level === 'gap'), findings }
}
