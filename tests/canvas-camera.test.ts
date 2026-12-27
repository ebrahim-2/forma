import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  bookmark,
  centered,
  fitRect,
  fromBookmark,
  midpoint,
  worldAt,
  zoomAt,
  MAX_ZOOM,
  type Point,
} from '../ui/canvas-camera.ts'

const viewport = { width: 1200, height: 780 }
const bounds = { x: -1300, y: 420, width: 2280, height: 880 }
const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-8)
const near = (actual: Point, expected: Point) => {
  close(actual.x, expected.x)
  close(actual.y, expected.y)
}

test('canvas fits the initial row with 45px gutters and fits a whole page with 54px gutters', () => {
  const initial = fitRect(viewport, bounds, 45)
  const fit = fitRect(viewport, bounds)
  close(bounds.x * initial.zoom + initial.x, 45)
  close(bounds.x * fit.zoom + fit.x, 54)
  close((bounds.x + bounds.width) * fit.zoom + fit.x, viewport.width - 54)
  assert.equal(fit.zoom, (viewport.width - 108) / bounds.width)
  const tall = fitRect(viewport, { ...bounds, height: 200000 })
  assert.ok(tall.zoom < 0.01)
  assert.equal(tall.zoom, (viewport.height - 108) / 200000)
  for (const size of [viewport, { width: 0, height: 0 }]) {
    const empty = fitRect(size, { ...bounds, width: 0, height: 0 })
    assert.equal(empty.zoom, 1)
    near(bookmark(size, empty), bounds)
  }
})

test('wheel and pinch zoom keep the same design point under the pointer through both limits', () => {
  const start = fitRect(viewport, bounds)
  for (const anchor of [
    { x: 0, y: 0 },
    { x: 935, y: 126 },
    { x: 1200, y: 780 },
  ]) {
    const target = worldAt(start, anchor)
    let current = start
    for (const z of [1, 0.1, 0.75, 8000, 1e-9, start.zoom]) {
      current = zoomAt(current, anchor, z)
      near(worldAt(current, anchor), target)
      assert.equal(current.zoom, Math.min(MAX_ZOOM, Math.max(0.01, z)))
    }
    near(current, start)
  }
  for (const z of [NaN, Infinity, -1, 0]) assert.equal(zoomAt(start, { x: 0, y: 0 }, z), start)
})

test('camera bookmarks retain center and scale across desktop window sizes and reject malformed storage', () => {
  const frame = midpoint(bounds)
  const start = centered(viewport, 2.25, frame)
  const saved = bookmark(viewport, start)
  near(saved, frame)
  const next = { width: 1920, height: 1080 }
  const camera = fromBookmark(next, JSON.parse(JSON.stringify(saved)))
  assert.ok(camera)
  assert.equal(camera.zoom, 2.25)
  near(bookmark(next, camera), frame)
  for (const invalid of [
    null,
    true,
    {},
    'bad',
    { ...saved, zoom: 0 },
    { ...saved, y: '0' },
    { ...saved, zoom: Infinity },
    { ...saved, x: NaN },
  ])
    assert.equal(fromBookmark(viewport, invalid), undefined)
})
