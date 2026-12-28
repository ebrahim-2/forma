import type { HomeProject } from './home.ts'
import type { MediaEntry } from './media-model.ts'

export type ProjectType = 'app' | 'graphic' | 'motion'
export type ProjectCard = {
  key: string
  id: string
  name: string
  updated: number
  example: boolean
} & ({ type: 'app'; app: HomeProject } | { type: 'graphic' | 'motion'; media: MediaEntry })

// Existing app stars use bare IDs. Media lives in a separate namespace, and a
// composition keeps its star and address when a timeline is added or removed.
export function projectCards(apps: HomeProject[], designs: MediaEntry[]): ProjectCard[] {
  const items: ProjectCard[] = apps.map((app) => ({
    type: 'app',
    key: app.id,
    id: app.id,
    name: app.name,
    updated: Date.parse(app.updated),
    example: app.example,
    app,
  }))
  for (const media of designs)
    items.push({
      type: media.duration > 0 ? 'motion' : 'graphic',
      key: 'media:' + media.id,
      id: media.id,
      name: media.title,
      updated: media.updated,
      example: false,
      media,
    })
  return items
}

function address(item: ProjectCard) {
  return item.type === 'app' ? 'app:' + item.id : item.key
}

export function matchingCards(items: ProjectCard[], type: ProjectType | 'all', search: string) {
  const query = search.trim().toLowerCase()
  const exact = /^(app|media):/.test(query)
  return items.filter((item) => {
    if (type !== 'all' && type !== item.type) return false
    if (exact) return address(item) === query
    return !query || item.id.includes(query) || item.name.toLowerCase().includes(query)
  })
}

export const byName = (a: ProjectCard, b: ProjectCard) =>
  a.name.localeCompare(b.name, undefined, { numeric: true }) || a.key.localeCompare(b.key)
export const byRecent = (a: ProjectCard, b: ProjectCard) => b.updated - a.updated || byName(a, b)

// Only return the fields Codex needs to route the next query. Covers, notes,
// layer data and brief text stay in the local library.
export function projectRecord(item: ProjectCard) {
  const { id, name, example, updated } = item
  const fields = { key: address(item), id, name, example, updated: new Date(updated).toISOString() }
  if (item.type === 'app') {
    const { revision, briefOnly, screens, platforms } = item.app
    return { ...fields, type: item.type, revision, briefOnly, screens, platforms }
  }
  const { version, width, height, duration } = item.media
  return { ...fields, type: item.type, version, width, height, duration }
}
