import type { DesignFrame, Project, Screen, State } from './types.ts'

export type CanvasFrame = DesignFrame & { name: string }
export type CanvasPage = {
  id: string
  name: string
  description?: string
  kind: 'all' | 'direction' | 'authored' | 'review'
  frames: CanvasFrame[]
}

function frameName(screen: Screen, state: State) {
  const name = state.name.trim()
  return screen.states.length === 1 || /^(ready|default|initial|base|normal)$/i.test(name)
    ? screen.name
    : name
}

// Both the desktop canvas and the Codex interface use this projection. Generated
// pages never enter the source manifest, including when opening older revisions.
export function designPages(project: Project): CanvasPage[] {
  const all: CanvasPage = { id: 'all', name: 'All screens', kind: 'all', frames: [] }
  const byKey = new Map<string, CanvasFrame>()
  const groups = new Map<string, CanvasFrame[]>()
  for (const screen of project.screens) {
    const group = groups.get(screen.direction) ?? []
    groups.set(screen.direction, group)
    for (const state of screen.states) {
      const frame = { key: screen.id + '/' + state.id, name: frameName(screen, state) }
      byKey.set(frame.key, frame)
      group.push(frame)
      all.frames.push(frame)
    }
  }
  const pages = [all]
  for (const page of project.pages ?? []) {
    const frames = page.frames.map((frame) => {
      const state = byKey.get(frame.key)
      if (!state) throw Error('Unknown state ' + frame.key + ' on page ' + page.id)
      return { ...frame, name: frame.name ?? state.name }
    })
    pages.push({ ...page, kind: 'authored', frames })
  }
  if (project.directions.length > 1) {
    for (const direction of project.directions) {
      pages.push({
        id: 'direction:' + direction.id,
        name: direction.name,
        kind: 'direction',
        frames: groups.get(direction.id) ?? [],
      })
    }
  }
  return pages
}

export function canvasPage(pages: CanvasPage[], id: string, key?: string) {
  const page = pages.find((p) => p.id === id)
  if (!page) throw Error('Unknown canvas page ' + id)
  if (key && !page.frames.some((frame) => frame.key === key))
    throw Error('No frame ' + key + ' on page ' + id)
  return page
}
