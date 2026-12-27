import { canvasPage, type CanvasPage } from './canvas-pages.ts'
import { workspacePages } from './review-pages.ts'
import type { Summary } from './store-types.ts'
import { geometry } from './canvas-geometry.ts'

type CanvasQuery = { page?: string; key?: string; offset?: number; limit?: number }

function describe(page: CanvasPage) {
  return {
    id: page.id,
    name: page.name,
    kind: page.kind,
    description: page.description,
    frames: page.frames.length,
  }
}

// The summary request stays compact even for a canvas with thousands of states.
// A second request for one page returns just the requested range of artboards.
export function queryCanvas(s: Summary, query: CanvasQuery) {
  const { page, key, offset = 0, limit = 24 } = query
  const pages = workspacePages(s.project, s.layout)
  const ref = { id: s.project.id, revision: s.revision, layout: s.layout?.id ?? null, offset }
  if (!page) {
    if (key) canvasPage(pages, 'all', key)
    const matching = key ? pages.filter((p) => p.frames.some((f) => f.key === key)) : pages
    return { ...ref, total: matching.length, items: matching.slice(offset, offset + limit).map(describe) }
  }
  const target = canvasPage(pages, page, key)
  const matching = key ? target.frames.filter((f) => f.key === key) : target.frames
  const frames = matching.slice(offset, offset + limit)
  const drawing = geometry(s.project, target)
  const overrides = new Set(s.layout?.positions.filter((pos) => pos.page === page).map((pos) => pos.key))
  const comments = new Map<string, number>()
  for (const { anchor, resolved } of s.comments) {
    if (!resolved) comments.set(anchor.key, (comments.get(anchor.key) ?? 0) + 1)
  }
  return {
    ...ref,
    page: describe(target),
    bounds: drawing.bounds,
    total: matching.length,
    items: frames.map((frame) => {
      const { screen, state, width, height, x, y, overlaps } = drawing.byKey.get(frame.key)!
      return {
        key: frame.key,
        name: frame.name,
        x,
        y,
        placement: overrides.has(frame.key) ? 'override' : frame.x === undefined ? 'automatic' : 'authored',
        overlaps,
        width,
        height,
        direction: screen.direction,
        flow: screen.flow,
        screen: screen.name,
        state: state.name,
        goal: state.goal,
        openComments: comments.get(frame.key) ?? 0,
      }
    }),
  }
}
