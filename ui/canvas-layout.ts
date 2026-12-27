import type { CanvasPage } from '../src/canvas-pages'
import type { Project } from '../src/types'
import { geometry, type Group, type Placement } from '../src/canvas-geometry'
import type { Rect, Camera, Size } from './canvas-camera'
import type { Case } from './shared'

export { extent } from '../src/canvas-geometry'
export type Artboard = Placement & { item?: Case }
export type Section = Omit<Group, 'frames'> & { frames: Artboard[] }
export type Drawing = {
  sections: Section[]
  frames: Artboard[]
  bounds: Rect
  initial: Rect
  byKey: Map<string, Artboard>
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
  const drawing: Drawing = geometry(p, page)
  for (const item of cases) {
    const frame = drawing.byKey.get(item.key)
    if (item.screenshot && frame && !frame.item) frame.item = item
  }
  return drawing
}
