import { useEffect, useRef, useState } from 'react'
import { parseMedia, type MediaDoc } from '../src/media-model'
import { listMedia, readMedia, saveMedia, message, type Saved } from './media-library'

// Exactly one write in flight. A new edit while saving becomes the next version.
// The database rejects stale base versions, including concurrent Codex writes.
export function useMedia(initial: Saved) {
  const [saved, remember] = useState(initial)
  const [doc, set] = useState(initial.doc)
  const [busy, wait] = useState(false)
  const [problem, fail] = useState('')
  const [changed, notify] = useState(false)
  const [validation, warn] = useState('')
  const past = useRef<MediaDoc[]>([]),
    future = useRef<MediaDoc[]>([])
  const modified = doc !== saved.doc
  function edit(value: MediaDoc) {
    try {
      const parsed = parseMedia(value)
      past.current = [...past.current.slice(-35), doc]
      future.current = []
      set(parsed)
      warn('')
    } catch (e) {
      warn(e instanceof Error && e.name !== 'ZodError' ? e.message : 'Check the value and document limits.')
    }
  }
  function travel(undo: boolean) {
    const [from, to] = undo ? [past, future] : [future, past]
    const target = from.current.pop()
    if (!target) return
    to.current.push(doc)
    set(target)
    warn('')
  }
  function reset(value: Saved) {
    past.current = []
    future.current = []
    remember(value)
    set(value.doc)
    fail('')
    notify(false)
    warn('')
    const q = new URLSearchParams(location.search)
    q.set('media', value.doc.id)
    window.history.replaceState(null, '', '?' + q)
  }
  async function recover(copy: boolean) {
    wait(true)
    try {
      const { lineage, ...local } = doc
      reset(
        await (copy
          ? saveMedia({ ...local, id: crypto.randomUUID(), title: doc.title.slice(0, 170) + ' copy' }, 0)
          : readMedia(doc.id)),
      )
    } catch (e) {
      fail(message(e))
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    if (!modified || busy || problem || changed) return
    const id = setTimeout(() => {
      wait(true)
      saveMedia(doc, saved.version)
        .then((next) => remember({ ...next, doc }))
        .catch((e) => fail(message(e)))
        .finally(() => wait(false))
    }, 360)
    return () => clearTimeout(id)
  }, [modified, doc, busy, problem, saved.version, changed])
  useEffect(() => {
    if (modified || busy || problem || changed) return
    let live = true
    const check = () => {
      if (!document.hidden)
        listMedia()
          .then((all) => {
            if (live && all.some((x) => x.id === doc.id && x.version > saved.version)) notify(true)
          })
          .catch(() => {})
    }
    const t = setInterval(check, 5000)
    window.addEventListener('focus', check)
    return () => {
      live = false
      clearInterval(t)
      window.removeEventListener('focus', check)
    }
  }, [modified, busy, problem, changed, doc.id, saved.version])
  useEffect(() => {
    if (!modified) return
    const guard = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [modified])
  return {
    doc,
    saved,
    modified,
    busy,
    problem,
    changed,
    validation,
    recover,
    edit,
    undo: () => travel(true),
    redo: () => travel(false),
    canUndo: !!past.current.length,
    canRedo: !!future.current.length,
    retry: () => fail(''),
    warn,
  }
}
