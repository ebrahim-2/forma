import { createHash } from 'node:crypto'
import type { Source, Project, State } from './types.ts'
import type { Bundle } from './render.ts'
import type { Finding } from './qa.ts'

export const hash = (s: string | Buffer) => createHash('sha256').update(s).digest('hex')

export function graphFindings(project: Project): Finding[] {
  const findings: Finding[] = []
  const states = new Map<string, State>(),
    directions = new Map<string, string>()
  for (const s of project.screens) {
    for (const state of s.states) {
      const key = s.id + '/' + state.id
      states.set(key, state)
      directions.set(key, s.direction)
    }
    for (const required of s.requiredStates ?? [])
      if (!s.states.some((st) => st.id === required))
        findings.push({
          code: 'missing-state',
          key: s.id + '/' + required,
          message: 'Missing required ' + required + ' state for ' + s.name + '.',
        })
  }
  const reached = new Set<string>()
  const stack = project.directions.map((d) => d.start)
  for (const [key, state] of states)
    for (const edge of state.next ?? []) {
      if (!states.has(edge.to) || directions.get(edge.to) !== directions.get(key))
        findings.push({
          code: 'broken-link',
          key,
          message: '“' + edge.action + '” cannot reach ' + edge.to + ' in this direction.',
        })
    }
  while (stack.length) {
    const key = stack.pop()!
    if (reached.has(key)) continue
    reached.add(key)
    for (const edge of states.get(key)?.next ?? []) stack.push(edge.to)
  }
  // No invented links. A flow without any declared edges is treated as a catalog.
  const mapped = new Set([...states].filter(([, s]) => s.next?.length).map(([k]) => directions.get(k)))
  for (const key of states.keys())
    if (!reached.has(key) && mapped.has(directions.get(key)))
      findings.push({
        code: 'unreachable',
        key,
        message: 'No declared path to ' + key + ' from its direction’s start.',
      })

  // Detect forced cycles (a single way forward at every step). A choice to go
  // back, repeat a search or restart intentionally is not evidence of a trap.
  const visited = new Set<string>()
  for (const start of states.keys()) {
    let key = start
    const chain = new Set<string>()
    while (!visited.has(key)) {
      visited.add(key)
      const next = states.get(key)?.next
      if (next?.length !== 1) break
      chain.add(key)
      key = next[0].to
      if (chain.has(key)) {
        const path = [...chain]
        findings.push({
          code: 'navigation-loop',
          key,
          message:
            'Every declared action returns to the same cycle. ' +
            path.slice(path.indexOf(key)).concat(key).join(' → '),
        })
        break
      }
    }
  }
  return findings
}

export function signatures(source: Source, compiled: Bundle, includeJourneyOverrides = false) {
  const { project: p, files } = source
  const digests = new Map<string, string>()
  for (const [entry, mod] of compiled) {
    // Include the emitted output as well as the transitive source closure.
    // This covers changes to resolution, CSS imports, assets and vendor packages.
    digests.set(
      entry,
      hash(JSON.stringify([entry, mod.deps.map((f) => [f, hash(files[f])]), hash(mod.css), hash(mod.js)])),
    )
  }
  const out = new Map<string, string>()
  for (const direction of p.directions) {
    const screens = p.screens.filter((s) => s.direction === direction.id)
    const all = [...new Set(screens.map((s) => digests.get(s.entry ?? 'App.tsx')))].sort()
    // A script on A may visit B. Include B's presentation overrides in A's
    // QA cache key, while preserving the distinct set of authored changes.
    if (includeJourneyOverrides) {
      const overrides = screens.flatMap((s) =>
        s.states.filter((t) => t.refinements?.length).map((t) => [s.id, t.id, t.refinements]),
      )
      if (overrides.length) all.push(hash(JSON.stringify(overrides)))
    }
    const meta = hash(JSON.stringify([p.id, direction, p.system, p.scenarios, p.platforms]))
    const routes = hash(JSON.stringify(screens.map((s) => [s.id, s.entry, s.states.map((st) => st.id)])))
    for (const s of screens) {
      const entry = digests.get(s.entry ?? 'App.tsx')
      for (const state of s.states) {
        // Interaction scripts may visit any component in their own direction.
        out.set(
          s.id + '/' + state.id,
          hash(
            JSON.stringify([
              meta,
              routes,
              { ...s, states: undefined },
              state,
              state.steps?.length ? all : entry,
            ]),
          ),
        )
      }
    }
  }
  return out
}

export function changes(before: Map<string, string>, after: Map<string, string>) {
  return {
    affected: [...after.keys()].filter((k) => before.get(k) !== after.get(k)),
    removed: [...before.keys()].filter((k) => !after.has(k)),
  }
}
