import type { Direction, Project, Screen, State } from '../src/types'

export type BoardFilter = { query: string; direction: string; flow: string }
export type BoardItem = {
  key: string
  state: State
  screen: Screen
  direction: Direction
  x: number
  y: number
  width: number
  height: number
}
export type Lane = { name: string; accent: string; y: number; id: string }
export type Path = { from: BoardItem; to: BoardItem; action: string; reverse: boolean; route: string }
export type Viewport = { x: number; y: number; width: number; height: number }
type Group = { direction: Direction; flow: string; columns: { screen: Screen; states: State[] }[] }
const padding = 52
const gap = 108
const rowGap = 70
const columnsPerRow = 5

/** Separate directions, put each screen's states in a column and wrap long journeys.
 * Logical positions stay fixed when the user zooms, pans or resizes. */
export function arrange(project: Project, filter: BoardFilter) {
  const directions = new Map(project.directions.map((d) => [d.id, d]))
  const groups = new Map<string, Group>()
  const term = filter.query.trim().toLowerCase()
  for (const screen of project.screens) {
    const direction = directions.get(screen.direction)
    if (
      !direction ||
      (filter.direction && filter.direction !== screen.direction) ||
      (filter.flow && filter.flow !== screen.flow)
    )
      continue
    const states = term
      ? screen.states.filter((state) =>
          [
            screen.id + '/' + state.id,
            screen.name,
            screen.flow,
            screen.components?.join(' '),
            direction.name,
            state.name,
            state.goal,
          ]
            .join(' ')
            .toLowerCase()
            .includes(term),
        )
      : screen.states
    if (!states.length) continue
    const id = screen.direction + '/' + screen.flow
    const group: Group = groups.get(id) ?? { direction, flow: screen.flow, columns: [] }
    group.columns.push({ screen, states })
    groups.set(id, group)
  }
  const items: BoardItem[] = []
  const lanes: Lane[] = []
  let right = 0,
    top = 36
  for (const [id, { direction, flow, columns }] of groups) {
    const wide = direction.width > direction.height
    const width = wide ? 296 : 202
    const height = wide ? 242 : 320
    const count = wide ? 4 : columnsPerRow
    for (let start = 0; start < columns.length; start += count) {
      const row = columns.slice(start, start + count)
      const range = columns.length > count ? '  /  ' + (start + 1) + '–' + (start + row.length) : ''
      lanes.push({
        id: id + '/' + start,
        name: direction.name + '  /  ' + flow + range,
        accent: direction.accent,
        y: top,
      })
      top += 48
      row.forEach(({ screen, states }, i) => {
        states.forEach((state, j) => {
          const x = padding + i * (width + gap),
            y = top + j * (height + rowGap)
          items.push({ screen, state, key: screen.id + '/' + state.id, direction, x, y, width, height })
          right = Math.max(right, x + width)
        })
      })
      top += Math.max(...row.map((c) => c.states.length)) * (height + rowGap) + 5
    }
  }
  const index = new Map(items.map((item) => [item.key, item]))
  const links: Path[] = []
  const incoming = new Map<string, Path[]>()
  const outgoing = new Map<string, Path[]>()
  for (const from of items)
    for (const edge of from.state.next ?? []) {
      const to = index.get(edge.to)
      if (!to) continue
      const reverse =
        from.screen === to.screen ? to.y <= from.y : to.y < from.y || (to.y === from.y && to.x < from.x)
      const path = { from, to, action: edge.action, reverse, route: route(from, to, reverse) }
      links.push(path)
      if (!incoming.has(to.key)) incoming.set(to.key, [])
      if (!outgoing.has(from.key)) outgoing.set(from.key, [])
      incoming.get(to.key)!.push(path)
      outgoing.get(from.key)!.push(path)
    }
  return { items, index, lanes, links, incoming, outgoing, width: right + padding, height: top }
}
export type Board = ReturnType<typeof arrange>

/** Keep orthogonal detours in the gutters, including return paths and cross-row edges. */
function route(a: BoardItem, b: BoardItem, reverse: boolean) {
  if (a.key === b.key) return `M${a.x},${a.y + 90} c-42 0 -42 58 -4 58`
  if (a.y === b.y && Math.abs(b.x - a.x) < a.width + gap + 1) {
    const y = a.y + a.height * 0.5 + (reverse ? 14 : -14)
    return `M${a.x + (reverse ? 0 : a.width)},${y} H${b.x + (reverse ? b.width + 5 : -5)}`
  }
  if (a.x === b.x && Math.abs(b.y - a.y) === a.height + rowGap) {
    const x = a.x + a.width * 0.5 + (reverse ? 14 : -14)
    return `M${x},${a.y + (reverse ? 0 : a.height)} V${b.y + (reverse ? b.height + 5 : -5)}`
  }
  if (a.x === b.x) {
    const right = a.x + a.width,
      mid = right + (reverse ? 36 : 23)
    return `M${right},${a.y + a.height * 0.34} H${mid} V${b.y + b.height * 0.31} H${b.x + b.width + 4}`
  }
  const side = b.x > a.x ? 1 : -1
  const x = a.x + (side === 1 ? a.width : 0),
    y = a.y + a.height * 0.64
  const end = b.x + (side === 1 ? 0 : b.width),
    bottom = b.y + b.height * 0.65
  const midY = b.y + (b.y > a.y ? -34 : b.height + 34)
  const startX = x + side * 28,
    endX = end - side * 28
  return `M${x},${y} H${startX} V${midY} H${endX} V${bottom} H${end - side * 4}`
}

export function intersects(item: BoardItem, box: Viewport) {
  return (
    item.x + item.width > box.x &&
    item.y + item.height > box.y &&
    item.x < box.x + box.width &&
    item.y < box.y + box.height
  )
}
