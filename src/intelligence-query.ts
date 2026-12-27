import { indexProduct, reasoning, explain, readiness } from './intelligence.ts'
import { slug, stateKey, text } from './validate.ts'
import { graphFindings } from './qa-graph.ts'
import type { Summary } from './store-types.ts'
import type { Project } from './types.ts'

export const focusInput = {
  direction: slug.optional(),
  component: slug.optional(),
  requirement: slug.optional(),
  key: stateKey.optional(),
  token: text.optional(),
  platform: text.optional(),
  flow: text.optional(),
}
type Focus = Partial<Record<keyof typeof focusInput, string>>
type Page = { offset?: number; limit?: number }
type QAReport = {
  ok: boolean
  scope: string
  at: string
  cases: { key: string; status: string; screenshot?: string }[]
  findings: { code: string; key?: string; message: string }[]
}

function describeStatus(report: QAReport | null) {
  return report
    ? {
        ok: report.ok,
        scope: report.scope,
        at: report.at,
        targets: report.cases.length,
        findings: report.findings.length,
      }
    : null
}

function requested(project: Project, query: Focus) {
  const { nodes, incoming } = indexProduct(project)
  const requirements = project.product?.requirements ?? []
  const requirement = query.requirement && requirements.find((r) => r.id === query.requirement)
  if (query.requirement && !requirement) throw Error('Unknown requirement ' + query.requirement)
  const targets = requirement ? new Set(requirement.targets) : undefined
  const directions = new Map(project.directions.map((d) => [d.id, d]))
  if (query.direction && !directions.has(query.direction)) throw Error('Unknown direction ' + query.direction)
  if (query.key && !nodes.has(query.key)) throw Error('Unknown screen/state ' + query.key)
  if (query.platform && !project.platforms.includes(query.platform))
    throw Error('Unknown platform ' + query.platform)
  if (query.token && !project.directions.some((d) => Object.hasOwn(d.tokens, query.token!)))
    throw Error('Unknown token ' + query.token)
  if (
    query.component &&
    !Object.hasOwn(project.library?.bindings ?? {}, query.component) &&
    !project.screens.some((s) => s.components?.includes(query.component!))
  )
    throw Error('Unknown component ' + query.component)
  if (query.flow && !project.screens.some((s) => s.flow === query.flow))
    throw Error('Unknown flow ' + query.flow)
  const matches = [...nodes.values()].filter(
    ({ key, screen }) =>
      (!query.key || query.key === key) &&
      (!query.direction || query.direction === screen.direction) &&
      (!targets || targets.has(key)) &&
      (!query.flow || query.flow === screen.flow) &&
      (!query.component || screen.components?.includes(query.component)) &&
      (!query.platform || (screen.platforms ?? project.platforms).includes(query.platform)) &&
      (!query.token || Object.hasOwn(directions.get(screen.direction)!.tokens, query.token)),
  )
  return { nodes, incoming, matches }
}

function page<T>(array: T[], { offset = 0, limit = 12 }: Page) {
  return { total: array.length, offset, items: array.slice(offset, offset + limit) }
}

// A component declaration applies to a screen. Its variants point to authored
// examples, and only a rendered observation can establish exact DOM presence.
export function designSystem({ project, revision, selected }: Summary, query: Focus & Page) {
  const { matches } = requested(project, query)
  const keys = new Set(matches.map((m) => m.key))
  const screens = new Map(matches.map(({ screen }) => [screen.id, screen]))
  const directionIds = new Set(matches.map(({ screen }) => screen.direction))
  const directions = project.directions.filter((d) => directionIds.has(d.id))
  const tokenGuides = new Map(Object.entries(project.library?.tokens ?? {}))
  const componentGuides = new Map(Object.entries(project.library?.components ?? {}))
  const bindings = new Map(Object.entries(project.library?.bindings ?? {}))
  const gaps: { kind: string; id: string; missing: string[]; direction?: string }[] = []
  const tokens = directions.flatMap(({ id: direction, tokens }) =>
    Object.entries(tokens)
      .filter(([name]) => !query.token || name === query.token)
      .map(([name, value]) => {
        const guide = tokenGuides.get(name)
        if (!guide) gaps.push({ kind: 'token', id: name, direction, missing: ['description'] })
        const aliasValue = guide?.alias && tokens[guide.alias]
        return { direction, name, value, ...guide, aliasValue }
      }),
  )
  const usage = new Map<string, number>()
  for (const screen of screens.values()) {
    for (const id of new Set(screen.components)) {
      if (!query.component || id === query.component) usage.set(id, (usage.get(id) ?? 0) + 1)
    }
  }
  const globalScope =
    !query.direction && !query.key && !query.platform && !query.flow && !query.token && !query.requirement
  if (globalScope) {
    for (const id of bindings.keys())
      if ((!query.component || query.component === id) && !usage.has(id)) usage.set(id, 0)
  }
  const components = [...usage].map(([id, screenCount]) => {
    const guide = componentGuides.get(id)
    const variants = guide?.variants?.filter((v) => keys.has(v.key)) ?? []
    const missing = []
    if (!guide) missing.push('summary')
    if (!guide?.usage) missing.push('usage')
    if (!guide?.accessibility) missing.push('accessibility')
    if (!variants.length) missing.push('variants')
    if (missing.length) gaps.push({ kind: 'component', id, missing })
    return {
      id,
      screenCount,
      binding: bindings.get(id),
      summary: guide?.summary,
      variantCount: variants.length,
      ...(query.component && guide ? { ...guide, variants } : {}),
    }
  })
  const patterns = (project.library?.patterns ?? [])
    .map((pattern) => ({ ...pattern, keys: pattern.keys.filter((key) => keys.has(key)) }))
    .filter((pattern) => pattern.keys.length)
  const decisions = reasoning(project, keys).decisions.map((d) => ({ ...d, targets: targetList(d, keys) }))
  const states = page(matches, query)
  return {
    id: project.id,
    revision,
    selected,
    pin: project.library?.pin,
    modules: page(
      [...bindings]
        .filter(([id]) => usage.has(id))
        .map(([id, binding]) => ({
          id,
          ...binding,
          guide: componentGuides.get(id)?.summary,
          screenCount: usage.get(id) ?? 0,
        })),
      query,
    ),
    rules: page(
      Object.entries(project.system ?? {}).map(([name, text]) => ({ name, text })),
      query,
    ),
    notes: page(project.decisions ?? [], query),
    directions: page(
      directions.map(({ id, name, rationale }) => ({ id, name, rationale })),
      query,
    ),
    tokens: page(tokens, query),
    components: page(components, query),
    states: {
      ...states,
      items: states.items.map(({ key, screen, state }) => ({
        key,
        direction: screen.direction,
        screen: screen.name,
        name: state.name,
        goal: state.goal,
        declaredComponents: screen.components ?? [],
      })),
    },
    decisions: page(decisions, query),
    patterns: page(patterns, query),
    gaps: page(gaps, query),
  }
}

const targetList = (item: { targets: string[] }, keys: Set<string>) => item.targets.filter((k) => keys.has(k))
function facts(project: Project, keys: Set<string>) {
  const linked = reasoning(project, keys)
  return {
    requirements: linked.requirements.map((r) => ({ ...r, targets: targetList(r, keys) })),
    decisions: linked.decisions.map((d) => ({ ...d, targets: targetList(d, keys) })),
    references: linked.references,
  }
}

// Context pages contain data only for states on this page. Query why for the
// full targets behind any single decision or change scope with impact.
export function context(summary: Summary, query: Focus & Page, report: QAReport | null) {
  const { project, selected, revision } = summary
  const { matches } = requested(project, query)
  const result = page(matches, query)
  const keys = new Set(result.items.map((n) => n.key))
  const { product } = project
  const reviews = summary.comments.filter((c) => !c.resolved && keys.has(c.anchor.key))
  const { requirements, decisions, references } = facts(project, keys)
  const directionIds = new Set(result.items.map((n) => n.screen.direction))
  const screenIds = new Set(result.items.map((n) => n.screen.id))
  const evidence = summary.coverage.filter(
    (c) => keys.has(c.key) && (!query.platform || query.platform === c.platform),
  )
  return {
    id: project.id,
    revision,
    brief: project.brief,
    selected,
    intent: product && {
      mode: product.mode,
      baseline: product.baseline,
      focus: product.focus,
      audience: product.audience,
      thesis: product.thesis,
      outcome: product.outcome,
      preserve: product.preserve,
      questions: product.questions,
      platforms: query.platform ? product.platforms?.[query.platform] : product.platforms,
    },
    directions: project.directions
      .filter((d) => directionIds.has(d.id))
      .map((d) => ({ id: d.id, rationale: d.rationale, tokens: d.tokens })),
    screens: project.screens
      .filter((s) => screenIds.has(s.id))
      .map((s) => ({
        id: s.id,
        flow: s.flow,
        direction: s.direction,
        components: s.components,
        entry: s.entry ?? 'App.tsx',
      })),
    states: {
      ...result,
      items: result.items.map(({ key, state }) => ({
        key,
        goal: state.goal,
        next: state.next?.map((edge) => [edge.action, edge.to]),
      })),
    },
    requirements,
    decisions,
    references,
    open: page(
      reviews.map((c) => ({
        id: c.id,
        key: c.anchor.key,
        element: c.anchor.element,
        body: c.body,
        stale: c.stale,
      })),
      {},
    ),
    coverage: evidence.map((c) => [c.key, c.platform, c.status]),
    preview: report
      ? {
          scope: report.scope,
          cases: page(
            report.cases
              .filter((c) => keys.has(c.key))
              .map((c) => ({ key: c.key, status: c.status, image: !!c.screenshot })),
            { limit: query.limit },
          ),
          findings: page(
            report.findings.filter((f) => f.key && keys.has(f.key)),
            {},
          ),
        }
      : null,
  }
}

export function why(summary: Summary, key: string) {
  const { project, revision } = summary
  const answer = explain(project, key)
  const { screen, state } = indexProduct(project).nodes.get(key)!
  return {
    id: project.id,
    revision,
    key,
    goal: state.goal,
    rationale: answer.decisions.length ? 'recorded' : 'unknown',
    ...answer,
    direction: project.directions.find((d) => d.id === screen.direction)?.rationale,
    feedback: page(
      summary.comments.filter((c) => c.anchor.key === key),
      {},
    ),
    approvals: summary.approvals.filter((a) => a.scope === 'direction:' + screen.direction).slice(0, 3),
    changes: summary.history
      .slice(summary.history.findIndex((item) => item.revision === revision))
      .filter((r) => r.changed.includes(key))
      .map(({ revision, message }) => ({ revision, message }))
      .slice(0, 5),
  }
}

export function impact(summary: Summary, query: Focus & Page) {
  const { project } = summary
  const { matches, incoming } = requested(project, query)
  const keys = new Set(matches.map((n) => n.key))
  const neighbors = new Set<string>()
  const screens = new Set<string>()
  for (const { screen, state, key } of matches) {
    screens.add(screen.id)
    for (const { from } of incoming.get(key) ?? []) if (!keys.has(from)) neighbors.add(from)
    for (const { to } of state.next ?? []) if (!keys.has(to)) neighbors.add(to)
  }
  const coverage = summary.coverage.filter(
    (c) => keys.has(c.key) && (!query.platform || query.platform === c.platform),
  )
  const { requirements, decisions } = reasoning(project, keys)
  return {
    id: project.id,
    revision: summary.revision,
    basis: query.token
      ? 'All states in directions defining this token. Confirm actual changes with a baseline render.'
      : 'Declared project relationships. Neighboring states share a transition with the selected states.',
    screens: screens.size,
    states: page([...keys], query),
    adjacent: page([...neighbors], query),
    requirements: requirements.map((d) => d.id),
    decisions: decisions.map((d) => d.id),
    openComments: summary.comments.filter((c) => keys.has(c.anchor.key) && !c.resolved).length,
    appChecks: coverage.filter((c) => c.status !== 'excluded').length,
    verifiedBehavior: coverage.filter((c) => c.status === 'passed').length,
  }
}

export function critique(summary: Summary, query: Page, report: QAReport | null) {
  const { project } = summary
  const planning = readiness(project)
  const graph = graphFindings(project)
  const open = summary.comments.filter((c) => !c.resolved)
  const requestedKeys = new Set(
    project.screens.flatMap((screen) => screen.states.map((st) => screen.id + '/' + st.id)),
  )
  const observed = new Set(report?.cases.map((c) => c.key))
  const unchecked = [...requestedKeys].filter((k) => !observed.has(k))
  const blockers = [
    ...planning.findings.filter((f) => f.level === 'gap'),
    ...graph,
    ...open.map((c) => ({ code: 'feedback', key: c.anchor.key, id: c.id, message: c.body })),
    ...(report?.findings ?? []),
    ...(report?.scope === 'subset' && !unchecked.length
      ? [{ code: 'subset', message: 'Refresh the complete default run before review.' }]
      : []),
    ...(unchecked.length
      ? [
          {
            code: 'unchecked',
            message:
              'Run a full preview check. ' +
              unchecked.length +
              ' states have no result in the latest report.',
          },
        ]
      : []),
  ]
  return {
    id: project.id,
    revision: summary.revision,
    briefReady: planning.ready,
    reviewReady: !blockers.length && !!report?.ok,
    report: describeStatus(report),
    blockers: page(blockers, query),
    review: page(
      planning.findings.filter((f) => f.level === 'review'),
      query,
    ),
    questions: [
      project.product?.thesis && 'Which visible choices express “' + project.product.thesis + '”?',
      project.directions.length > 1 &&
        'Test each direction on the same setback. How does the task change beyond styling?',
      project.product?.mode !== 'new' &&
        project.product?.preserve?.length &&
        'Which learned behaviors have changed? Walk the existing and proposed paths.',
      'What can disappear without slowing the main task? Inspect real renders before deciding.',
    ].filter(Boolean),
  }
}
