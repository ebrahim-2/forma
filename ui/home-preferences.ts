import { useState } from 'react'

type Preferences = { dismissGuide: boolean; starred: string[]; sort: 'recent' | 'name' }
const key = 'forma.home.v1'

function read(): Preferences {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}')
    return {
      dismissGuide: saved.dismissGuide === true,
      starred: Array.isArray(saved.starred) ? saved.starred.filter((id: unknown) => typeof id === 'string') : [],
      sort: saved.sort === 'name' ? 'name' : 'recent',
    }
  } catch {
    return { dismissGuide: false, starred: [], sort: 'recent' }
  }
}

// Library preferences belong to this device. Starring a project never changes its revision or activity.
export function useHomePreferences() {
  const [preferences, setPreferences] = useState(read)
  const [unsaved, setUnsaved] = useState(false)
  function change(patch: Partial<Preferences>) {
    const next = { ...preferences, ...patch }
    setPreferences(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
      setUnsaved(false)
    } catch {
      setUnsaved(true)
    }
  }
  const starred = new Set(preferences.starred)
  function toggleStar(id: string) {
    const next = new Set(starred)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    change({ starred: [...next] })
  }
  return { ...preferences, starred, change, toggleStar, unsaved }
}
