import type { CanvasPage } from '../src/canvas-pages'
import type { Direction, Project, Screen, State } from '../src/types'
import type { Rect, Camera, Size } from './canvas-camera'
import type { Case } from './shared'

export type Artboard = Rect & {
  key: string
  name: string
  number: number
  dir: Direction
  screen: Screen
  state: State
  item?: Case
}
export type Section = Rect & { id: string; name: string; frames: Artboard[]; dir?: Direction }
export type Drawing = {
  sections: Section[]
  frames: Artboard[]
  bounds: Rect
  initial: Rect
  byKey: Map<string, Artboard>
}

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
export function visible(f: Rect, camera: Camera, size: Size, extra = 0) {
  const { x, y, zoom: z } = camera
  return (
    x + f.x * z < size.width + extra &&
    y + f.y * z < size.height + extra &&
    x + (f.x + f.width) * z > -extra &&
    y + (f.y + f.height) * z > -extra
  )
}

export function compose(p: Project, page: CanvasPage, cases: Case[] = []): Drawing {
  const index = new Map<string, { screen: Screen; state: State }>()
  const shots = new Map<string, Case>()
  for (const item of cases) if (item.screenshot && !shots.has(item.key)) shots.set(item.key, item)
  for (const screen of p.screens)
    for (const state of screen.states) index.set(screen.id + '/' + state.id, { screen, state })
  const directions = new Map(p.directions.map((d) => [d.id, d]))
  const grouped = page.kind === 'all' && p.directions.length > 1
  const byGroup = new Map<string, Artboard[]>()
  if (grouped) for (const d of p.directions) byGroup.set(d.id, [])
  for (const { key, name, x, y } of page.frames) {
    const { screen, state } = index.get(key)!
    const dir = directions.get(screen.direction)!
    const id = grouped ? dir.id : page.id
    if (!byGroup.has(id)) byGroup.set(id, [])
    byGroup
      .get(id)!
      .push({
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
        item: shots.get(key),
      })
  }
  const sections: Section[] = []
  const frames: Artboard[] = []
  // A large project should use both axes when viewed as a whole. Keep each
  // direction together and reserve the original slot for a manually moved frame.
  const across = grouped && page.frames.length > 24 ? Math.min(3, byGroup.size) : 1
  let baseX = 0,
    baseY = 0,
    bandBottom = 0,
    initial: Rect | undefined
  for (const [id, group] of byGroup) {
    if (!group.length) continue
    if (sections.length && sections.length % across === 0) {
      baseY = bandBottom + 240
      baseX = 0
    }
    const dir = grouped || page.kind === 'direction' ? group[0].dir : undefined
    const name = dir?.name ?? (page.kind === 'all' ? p.directions[0].name : page.name)
    const firstRow = group.some((f) => f.width > 600) ? 2 : 4
    const gap = 76
    const aspect = (group[0].height + 126) / (group[0].width + gap)
    const columns = Math.max(firstRow, Math.round(Math.sqrt((1.6 * group.length * aspect) / across)))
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
    const rect = extent(group)
    sections.push({ ...rect, id, name, frames: group, dir })
    if (!initial) {
      const first = extent(group.slice(0, firstRow))
      initial = { ...first, y: first.y - 116, height: first.height + 210 }
    }
    baseX = right + 195
    bandBottom = Math.max(bandBottom, top + rowHeight)
  }
  const outer = extent(frames)
  const bounds = { ...outer, y: outer.y - 120, height: outer.height + 224 }
  return {
    frames,
    sections,
    bounds,
    initial: initial ?? bounds,
    byKey: new Map(frames.map((f) => [f.key, f])),
  }
}
