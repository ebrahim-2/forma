import { useEffect, useState, useRef } from 'react'
import { api, params } from './shared'
import { viewer } from './CodexStudio'
import type { Focus } from '../src/bridge-store'

function receipt(item: Focus, status: 'visible' | 'rejected' | 'deferred', page?: string, key?: string) {
  return api('receipt' + params(item.id, item.revision), {
    window: viewer,
    nonce: item.nonce,
    status,
    page,
    key,
  })
}
function occupied() {
  return (
    !!document.querySelector('dialog[open],.mediaSpace,.briefForm,.picking,.playingBoard,.desk iframe') ||
    document.activeElement?.matches('input,textarea,select,[contenteditable]')
  )
}

export function useFollow(projects: { id: string; revision: string }[], open: (event: Focus) => void) {
  const [following, follow] = useState(false)
  const [pending, notify] = useState<Focus>()
  const [error, fail] = useState('')
  const paused = useRef(''),
    handling = useRef('')
  const focus = useRef(open)
  focus.current = open
  function view(item: Focus) {
    if (handling.current) return
    handling.current = item.nonce
    notify(undefined)
    fail('')
    focus.current({ ...item, page: item.page || 'all' })
    // A write is not delivery. Wait for the actual canvas or comparison dialog.
    const start = performance.now()
    async function confirm() {
      const target = document.querySelector<HTMLElement>(
        item.proposal ? '.draftPanel[data-proposal]' : '.canvasWindow[data-nonce]',
      )
      const match =
        target &&
        (item.proposal ? target.dataset.proposal === item.proposal : target.dataset.nonce === item.nonce)
      if (!match && performance.now() - start < 9000) {
        setTimeout(confirm, 80)
        return
      }
      try {
        await receipt(item, match ? 'visible' : 'rejected', target?.dataset.page, target?.dataset.key)
        if (!match) fail('The requested view is no longer available.')
      } catch {
        fail('Could not confirm delivery to Codex.')
      } finally {
        handling.current = ''
      }
    }
    setTimeout(confirm, 50)
  }
  useEffect(() => {
    let active = true,
      busy = false
    async function read() {
      if (document.hidden || busy || handling.current || !projects.length) return
      busy = true
      try {
        const item: Focus | undefined = (await api('next-focus', { window: viewer }))?.data
        if (!active || handling.current) return
        if (!item) {
          notify(undefined)
          return
        }
        const valid = projects.some((p) => p.id === item.id && p.revision === item.revision)
        if (!valid) {
          if (Date.now() - item.at > 13000) await receipt(item, 'rejected')
          return
        }
        if (following && !occupied() && paused.current !== item.nonce) view(item)
        else {
          notify((previous) => (previous?.nonce === item.nonce ? previous : item))
          if (paused.current !== item.nonce) {
            paused.current = item.nonce
            await receipt(item, 'deferred')
          }
        }
      } catch {
        if (active) fail('Could not read the Codex queue.')
      } finally {
        busy = false
      }
    }
    read()
    const timer = setInterval(read, 1100)
    window.addEventListener('focus', read)
    return () => {
      active = false
      clearInterval(timer)
      window.removeEventListener('focus', read)
    }
  }, [projects, following])
  return {
    pending,
    following,
    follow,
    error,
    clear: () => fail(''),
    view: () => pending && view(pending),
    dismiss: () => {
      if (pending)
        receipt(pending, 'rejected')
          .then(() => notify(undefined))
          .catch(() => fail('Unable to dismiss the request.'))
    },
  }
}
