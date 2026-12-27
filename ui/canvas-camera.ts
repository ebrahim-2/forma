export type Point = { x: number; y: number }
export type Size = { width: number; height: number }
export type Rect = Point & Size
// World units are design pixels. The camera translates in viewport pixels,
// matching transform: translate(x, y) scale(zoom) with the origin at 0 0.
export type Camera = Point & { zoom: number }
export const MAX_ZOOM = 8
const MIN_ZOOM = 0.000001

export function midpoint(rect: Rect): Point {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
}
export function worldAt(camera: Camera, screen: Point): Point {
  return { x: (screen.x - camera.x) / camera.zoom, y: (screen.y - camera.y) / camera.zoom }
}
export function centered(size: Size, zoom: number, point: Point): Camera {
  return { x: size.width / 2 - point.x * zoom, y: size.height / 2 - point.y * zoom, zoom }
}
export function fitRect(size: Size, rect: Rect, gutter = 54): Camera {
  const width = Math.max(1, size.width - gutter * 2)
  const height = Math.max(1, size.height - gutter * 2)
  const zoom = Math.min(1, width / Math.max(1, rect.width), height / Math.max(1, rect.height))
  return centered(size, Math.max(MIN_ZOOM, zoom), midpoint(rect))
}
export function zoomAt(camera: Camera, anchor: Point, target: number, floor = 0.01): Camera {
  if (!Number.isFinite(target) || target <= 0) return camera
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, floor, target))
  if (zoom === camera.zoom) return camera
  const world = worldAt(camera, anchor)
  return { x: anchor.x - world.x * zoom, y: anchor.y - world.y * zoom, zoom }
}

// Remember the point at the viewport center so changing the window size
// or toggling a sidebar never changes which part of the design is in view.
export function bookmark(size: Size, camera: Camera) {
  return { ...worldAt(camera, { x: size.width / 2, y: size.height / 2 }), zoom: camera.zoom }
}
export function fromBookmark(size: Size, value: unknown): Camera | undefined {
  if (!value || typeof value !== 'object') return
  const { x, y, zoom } = value as Camera
  if (![x, y, zoom].every(Number.isFinite) || zoom < MIN_ZOOM || zoom > MAX_ZOOM) return
  if (Math.abs(x) > 1e12 || Math.abs(y) > 1e12) return
  return centered(size, zoom, { x, y })
}
