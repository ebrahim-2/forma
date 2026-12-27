import type { Project, Direction } from '../src/types'

export type SharedTask = { id: string; name: string; routes: Record<string, string> }

/** Match sibling screens by stable direction-local role and state id.
 * Never guess from similar copy or nth screen order. Ambiguous roles stay independent. */
export function sharedTasks(p: Project, directions: Direction[]): SharedTask[] {
  if (directions.length < 2) return []
  const grouped = new Map<string, SharedTask>()
  for (const direction of directions) {
    const prefix = direction.id + '-'
    for (const screen of p.screens) {
      if (screen.direction !== direction.id || !screen.id.startsWith(prefix)) continue
      for (const state of screen.states) {
        const key = screen.id + '/' + state.id
        const id = key.slice(prefix.length)
        if (key === direction.start) continue
        const task = grouped.get(id) ?? { id, name: state.name, routes: Object.create(null) }
        task.routes[direction.id] = key
        grouped.set(id, task)
      }
    }
  }
  return [...grouped.values()].filter((task) => directions.every((d) => task.routes[d.id]))
}
