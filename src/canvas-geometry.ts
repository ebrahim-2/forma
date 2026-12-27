import type { CanvasPage } from './canvas-pages.ts'
import type { Direction, Project, Screen, State } from './types.ts'

export type Rect = { x: number; y: number; width: number; height: number }
export type Placement = Rect & {
  key: string
  name: string
  number: number
  dir: Direction
  screen: Screen
  state: State
  overlaps: string[]
}
export type Group = Rect & { id: string; name: string; frames: Placement[]; dir?: Direction }

export function extent(rects: Rect[]): Rect {
  let x = Infinity,
    y = Infinity,
    r = -Infinity,
    b = -Infinity
  for (const f of rects) {
    x = Math.min(x, f.x)
    y = Math.min(y, f.y)
    r = Math.max(r, f.x + f.width)
    b = Math.max(b, f.y + f.height)
  }
  return rects.length ? { x, y, width: r - x, height: b - y } : { x: 0, y: 0, width: 800, height: 600 }
}

// Keep explicit positions, including intentional overlaps. When an occupied
// automatic slot collides, relocate just that frame below its row group.
function conflicts(a: Rect, b: Rect) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}
function avoidCollisions(groups: Group[], fixed: Placement[]) {
  if (!fixed.length) return
  const bands = new Map<number, Placement[]>()
  const visit = (frame: Rect, cb: (entries: Placement[]) => void) => {
    const start = Math.floor(frame.y / 1024)
    for (let i = start; i <= Math.floor((frame.y + frame.height - 1) / 1024); ++i) {
      const entries = bands.get(i) ?? []
      if (!bands.has(i)) bands.set(i, entries)
      cb(entries)
    }
  }
  for (const f of fixed) {
    visit(f, (others) => {
      for (const other of others) {
        if (!conflicts(f, other)) continue
        // A frame may occupy two vertical bands. Report each pair once.
        if (f.overlaps.length < 8 && !f.overlaps.includes(other.key)) f.overlaps.push(other.key)
        if (other.overlaps.length < 8 && !other.overlaps.includes(f.key)) other.overlaps.push(f.key)
      }
      others.push(f)
    })
  }
  const moved = new Set(fixed)
  let bottom = -Infinity
  const displaced: Placement[] = []
  for (const group of groups) {
    for (const f of group.frames) {
      if (moved.has(f)) continue
      bottom = Math.max(bottom, f.y + f.height)
      let blocked = false
      visit(f, (others) => {
        blocked ||= others.some((other) => conflicts(other, f))
      })
      if (blocked) displaced.push(f)
    }
  }
  const obstacles = [...fixed].sort((a, b) => a.y - b.y)
  for (const f of displaced) {
    f.y = bottom + 126
    // Leave every unrelated slot in place, even when two rows have overrides.
    for (const other of obstacles) if (conflicts(f, other)) f.y = other.y + other.height + 126
    bottom = f.y + f.height
  }
  if (displaced.length) for (const group of groups) Object.assign(group, extent(group.frames))
}

// Preserve source order. Prefer cuts between adjacent flows, but keep even a
// project with 1,000 uniquely named states down to a few rows of landmarks.
function segments(groups: Map<string, Placement[]>, count: number) {
  const result: { id: string; group: Placement[]; label?: string }[] = []
  for (const [id, frames] of groups) {
    if (!frames.length) continue
    if (count < 48 || frames.length < 25) {
      result.push({ id, group: frames })
      continue
    }
    const target = Math.max(18, Math.ceil(count / 12))
    let i = 0
    while (i < frames.length) {
      let end = i + target
      if (frames.length - end < target / 2) end = frames.length
      else {
        for (let d = 0; d < target / 2; d++) {
          const boundary = [end + d, end - d].find(
            (at) => frames[at].screen.flow !== frames[at - 1].screen.flow,
          )
          if (boundary !== undefined) {
            end = boundary
            break
          }
        }
      }
      const group = frames.slice(i, end)
      const flow = group[0].screen.flow
      const last = group.at(-1)!.screen.flow
      const repeats = frames[i - 1]?.screen.flow === flow || frames[end]?.screen.flow === flow
      const range = repeats ? ' · ' + (i + 1) + '–' + end : ''
      const label = flow === last ? flow + range : flow + ' – ' + last
      result.push({ id: id + ':' + i, group, label })
      i = end
    }
  }
  return result
}

// Single source of geometry for page queries, human navigation and previews.
// Coordinates are in design pixels. Camera transforms never enter this model.
export function geometry(p: Project, page: CanvasPage) {
  const index = new Map<string, { screen: Screen; state: State }>()
  for (const screen of p.screens)
    for (const state of screen.states) index.set(screen.id + '/' + state.id, { screen, state })
  const directions = new Map(p.directions.map((d) => [d.id, d]))
  const grouped = page.kind === 'all' && p.directions.length > 1
  const byGroup = new Map<string, Placement[]>()
  const fixed: Placement[] = []
  if (grouped) for (const d of p.directions) byGroup.set(d.id, [])
  for (const { key, name, x, y } of page.frames) {
    const { screen, state } = index.get(key)!
    const dir = directions.get(screen.direction)!
    const id = grouped ? dir.id : page.id
    if (!byGroup.has(id)) byGroup.set(id, [])
    const frame: Placement = {
      key,
      name,
      dir,
      screen,
      state,
      number: 0,
      x: x ?? NaN,
      y: y ?? NaN,
      width: dir.width,
      height: dir.height,
      overlaps: [],
    }
    byGroup.get(id)!.push(frame)
    if (x !== undefined && y !== undefined) fixed.push(frame)
  }
  const sections: Group[] = []
  const frames: Placement[] = []
  const clusters = segments(byGroup, page.frames.length)
  const across = page.frames.length < 25 ? 1 : Math.ceil(Math.sqrt(clusters.length))
  let baseX = 0,
    baseY = 0,
    bandBottom = 0,
    firstCount = 0
  for (const { id, group, label } of clusters) {
    if (sections.length && sections.length % across === 0) {
      baseY = bandBottom + 240
      baseX = 0
    }
    const dir = grouped || page.kind === 'direction' ? group[0].dir : undefined
    const name = label
      ? (grouped ? dir!.name + ' · ' : '') + label
      : (dir?.name ?? (page.kind === 'all' ? p.directions[0].name : page.name))
    const firstRow = group.some((f) => f.width > 600) ? 2 : 4
    if (!firstCount) firstCount = firstRow
    const gap = 76
    const aspect = (group[0].height + 126) / (group[0].width + gap)
    const columns = Math.max(
      firstRow,
      Math.round(Math.sqrt((1.6 * group.length * aspect) / (label ? 1 : across))),
    )
    let left = baseX,
      top = baseY,
      right = baseX,
      rowHeight = 0
    for (const [i, f] of group.entries()) {
      if (i && i % columns === 0) {
        top += rowHeight + 126
        left = baseX
        rowHeight = 0
      }
      if (!Number.isFinite(f.x)) f.x = left
      if (!Number.isFinite(f.y)) f.y = top
      f.number = frames.length + 1
      frames.push(f)
      right = Math.max(right, left + f.width)
      left += f.width + gap
      rowHeight = Math.max(rowHeight, f.height)
    }
    sections.push({ ...extent(group), id, name, frames: group, dir })
    baseX = right + 195
    bandBottom = Math.max(bandBottom, top + rowHeight)
  }
  avoidCollisions(sections, fixed)
  const first = extent(sections[0]?.frames.slice(0, firstCount) ?? [])
  const outer = extent(frames)
  const bounds = { ...outer, y: outer.y - 120, height: outer.height + 224 }
  return {
    frames,
    sections,
    bounds,
    initial: frames.length ? { ...first, y: first.y - 116, height: first.height + 210 } : bounds,
    byKey: new Map(frames.map((f) => [f.key, f])),
  }
}
