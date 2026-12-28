import { useEffect, useState } from 'react'
import { byName, byRecent, matchingCards, type ProjectCard, type ProjectType } from '../src/project-cards'
import { listMedia, message, type Entry } from './media-library'

export { projectCards, type ProjectCard, type ProjectType } from '../src/project-cards'
export type Filter = 'all' | ProjectType
export const typeLabels = { app: 'App design', graphic: 'Graphic', motion: 'Motion video' }

export function filterCards(
  items: ProjectCard[],
  filter: Filter,
  query: string,
  stars: Set<string> | undefined,
  sort: 'name' | 'recent',
) {
  const results = matchingCards(items, filter, query)
  const own = results
    .filter((item) => !item.example && (!stars || stars.has(item.key)))
    .sort(sort === 'name' ? byName : byRecent)
  const examples = stars ? [] : results.filter((item) => item.example).sort(byName)
  return { own, examples, first: own[0] ?? examples[0] }
}

// A missing or inaccessible media store must not prevent opening an app.
export function useHomeMedia() {
  const [items, setItems] = useState<Entry[]>()
  const [error, fail] = useState('')
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let active = true
    let pending = false
    async function load() {
      if (pending || document.hidden) return
      pending = true
      try {
        const list = await listMedia()
        if (active) {
          // Versions are immutable. Preserve the cards when a background poll
          // finds the same heads in the same order.
          setItems((old) =>
            old?.length === list.length &&
            old.every(
              (entry, i) =>
                entry.id === list[i].id &&
                entry.version === list[i].version &&
                entry.updated === list[i].updated,
            )
              ? old
              : list,
          )
          fail('')
        }
      } catch (error) {
        if (active) fail(message(error))
      } finally {
        pending = false
      }
    }
    void load()
    const interval = setInterval(load, 10000)
    window.addEventListener('focus', load)
    document.addEventListener('visibilitychange', load)
    return () => {
      active = false
      clearInterval(interval)
      window.removeEventListener('focus', load)
      document.removeEventListener('visibilitychange', load)
    }
  }, [attempt])
  return { items, error, retry: () => retry((x) => x + 1) }
}
