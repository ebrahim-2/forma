import { designPages, type CanvasPage } from './canvas-pages.ts'
import type { Project } from './types.ts'

// Review pages reference the product by stable state keys. Moving frames does
// not change the design revision, QA evidence or the human's approvals.
export type ReviewPage = { id: string; name: string; keys: string[] }
export type Placement = { page: string; key: string; x: number; y: number }
export type LayoutDraft = { pages: ReviewPage[]; positions: Placement[] }
export type ReviewLayout = LayoutDraft & { id: string; revision: string; at: string }

export function workspacePages(p: Project, layout?: ReviewLayout | null): CanvasPage[] {
  const pages = designPages(p)
  if (!layout) return pages
  const byKey = new Map(pages[0].frames.map((frame) => [frame.key, frame]))
  const positions = new Map(layout.positions.map((pos) => [pos.page + '/' + pos.key, pos]))
  for (const item of layout.pages) {
    pages.push({
      id: item.id,
      name: item.name,
      kind: 'review',
      frames: item.keys.flatMap((key) => byKey.get(key) ?? []),
    })
  }
  return pages.map((page) => ({
    ...page,
    frames: page.frames.map((frame) => {
      const pos = positions.get(page.id + '/' + frame.key)
      return pos ? { ...frame, x: pos.x, y: pos.y } : frame
    }),
  }))
}

// Drop orphaned keys when an upstream revision removes a state or a page.
export function layoutFor(pages: CanvasPage[], layout?: ReviewLayout | null): LayoutDraft {
  const keys = new Map(pages.map((p) => [p.id, new Set(p.frames.map((f) => f.key))]))
  return {
    pages: pages
      .filter((p) => p.kind === 'review')
      .map((p) => ({ id: p.id, name: p.name, keys: p.frames.map((f) => f.key) })),
    positions: layout?.positions.filter((pos) => keys.get(pos.page)?.has(pos.key)) ?? [],
  }
}
