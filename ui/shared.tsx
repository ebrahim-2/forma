import { useState, useEffect, useRef } from 'react'
import type { Project, Direction, Anchor, Target } from '../src/types'
import type { Summary } from '../src/store-types'
import { X, Check, CircleAlert, LoaderCircle } from 'lucide-react'

export type Case = {
  key: string
  target: Target
  screenshot?: string
  diff?: string
  status: string
  findings: { message: string; code: string }[]
  group?: string
  pixels?: number
}
export type Snapshot = Summary & {
  preview: string
  report?: {
    cases: Case[]
    scope: string
    at: string
    renderer: string
    ok: boolean
    findings: { message: string; code: string; key?: string }[]
    baseline?: string
    groups: { id: string; keys: string[] }[]
  }
}
export type Pick = { key: string; revision?: string; anchor?: Anchor }
export const auth = 'Bearer ' + document.querySelector('meta[name="forma"]')!.getAttribute('content')
export const params = (id: string, rev?: string) =>
  '?id=' + encodeURIComponent(id) + (rev ? '&revision=' + encodeURIComponent(rev) : '')
export async function api(url: string, payload?: unknown, etag?: string) {
  const r = await fetch('/api/' + url, {
    headers: {
      Authorization: auth,
      ...(payload ? { 'Content-Type': 'application/json' } : {}),
      ...(etag ? { 'If-None-Match': etag } : {}),
    },
    method: payload ? 'POST' : 'GET',
    body: payload ? JSON.stringify(payload) : undefined,
  })
  if (r.status === 304) return null
  const data = await r.json()
  if (!r.ok) throw Error(data.error || 'Could not read the project.')
  return { data, etag: r.headers.get('ETag') || '' }
}
export const when = (d: string) =>
  new Date(d).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })
export function locate(p: Project, key: string) {
  const [screenId, id] = key.split('/')
  const screen = p.screens.find((s) => s.id === screenId)
  const state = screen?.states.find((s) => s.id === id)
  const dir = p.directions.find((d) => d.id === screen?.direction)
  return { screen, state, dir }
}
export function label(p: Project, key: string) {
  const { screen, state } = locate(p, key)
  return screen && state ? screen.name + ' · ' + state.name : key
}
export function Badge({ text, positive = false }: { text: string; positive?: boolean }) {
  return (
    <span className={'badge ' + (positive ? 'good' : '')}>
      {positive && <Check size={13} />}
      {text}
    </span>
  )
}
export function Picture({
  s,
  file,
  hash,
  alt,
  revision = s.revision,
}: {
  s: Snapshot
  revision?: string
  file?: string
  hash?: string
  alt: string
}) {
  const [url, setUrl] = useState('')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let current = true,
      src = ''
    setFailed(false)
    setUrl('')
    if (file || hash)
      fetch(
        '/api/' +
          (hash ? 'evidence' : 'png') +
          params(s.project.id, revision) +
          (hash ? '&hash=' + encodeURIComponent(hash) : '&file=' + encodeURIComponent(file!)),
        { headers: { Authorization: auth } },
      )
        .then((r) => {
          if (!r.ok) throw Error()
          return r.blob()
        })
        .then((blob) => {
          if (current) {
            src = URL.createObjectURL(blob)
            setUrl(src)
          }
        })
        .catch(() => current && setFailed(true))
    return () => {
      current = false
      if (src) URL.revokeObjectURL(src)
    }
  }, [file, hash, revision])
  if (url && !failed) return <img src={url} alt={alt} onError={() => setFailed(true)} />
  return (
    <span className="imageEmpty">
      {!failed && file ? <LoaderCircle className="spin" /> : failed ? 'Image unavailable' : 'No snapshot'}
    </span>
  )
}
export function Layer({
  title,
  close,
  children,
  wide = false,
}: {
  title: string
  close: () => void
  children: React.ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      className={wide ? 'sheet wide' : 'sheet'}
      ref={ref}
      onCancel={close}
      aria-label={title}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <section>
        <header>
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </section>
    </dialog>
  )
}
export type Viewer = {
  locale: string
  theme: string
  reset: number
  fontScale?: number
  width?: number
  height?: number
}
export function Device({
  s,
  dir,
  view,
  route,
  choosing,
  pick,
  navigate,
  pin,
  cancel,
  zoom = false,
}: {
  s: Snapshot
  dir: Direction
  view: Viewer
  route: string
  choosing: boolean
  pick: (a: Anchor) => void
  navigate: (key: string) => void
  pin?: Anchor
  cancel?: () => void
  zoom?: boolean
}) {
  const area = useRef<HTMLDivElement>(null),
    frame = useRef<HTMLIFrameElement>(null)
  const [scale, set] = useState(0.65)
  const [position, place] = useState<{ x: number; y: number } | null>()
  const [error, fail] = useState(''),
    [ready, loaded] = useState(false)
  const w = view.width || dir.width,
    h = view.height || dir.height
  const url =
    s.preview +
    '?' +
    new URLSearchParams({
      key: route,
      locale: view.locale,
      theme: view.theme,
      width: String(w),
      height: String(h),
      fontScale: String(view.fontScale || 1),
    })
  useEffect(() => {
    place(undefined)
    if (!pin || !ready) return
    if (pin.element)
      frame.current?.contentWindow?.postMessage(
        { type: 'forma:locate', key: pin.key, element: pin.element },
        '*',
      )
    else if (pin.x !== undefined && pin.y !== undefined) place({ x: pin.x, y: pin.y })
  }, [pin, ready, url])
  const setPicker = () =>
    frame.current?.contentWindow?.postMessage({ type: 'forma:pick', active: choosing }, '*')
  useEffect(() => {
    const el = area.current!
    const update = () =>
      set(Math.min(1, Math.max(0.08, Math.min((el.clientWidth - 6) / w, (el.clientHeight - 6) / h))))
    const ob = new ResizeObserver(update)
    ob.observe(el)
    update()
    return () => ob.disconnect()
  }, [w, h])
  useEffect(() => {
    loaded(false)
    fail('')
    const t = setTimeout(() => {
      if (!area.current?.querySelector('[data-ready]')) fail('Preview did not respond. Try reset.')
    }, 20000)
    return () => clearTimeout(t)
  }, [url, view.reset])
  useEffect(() => {
    setPicker()
  }, [choosing, ready])
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== 'null' || event.source !== frame.current?.contentWindow) return
      const msg = event.data
      if (!msg || typeof msg !== 'object') return
      if (msg.type === 'forma:error' && typeof msg.message === 'string') {
        fail(msg.message.slice(0, 300))
        return
      }
      const key = msg.type === 'forma:anchor' ? msg.anchor?.key : msg.key
      if (typeof key !== 'string') return
      const found = locate(s.project, key)
      if (!found.state || found.dir?.id !== dir.id) return
      if (msg.type === 'forma:located' && pin?.element && msg.element === pin.element && key === pin.key) {
        const { x, y } = msg
        place(msg.matched && [x, y].every((v) => Number.isFinite(v) && v >= 0 && v <= 1) ? { x, y } : null)
      }
      if (msg.type === 'forma:cancel' && choosing) {
        cancel?.()
        return
      }
      if (msg.type === 'forma:ready') {
        loaded(true)
        fail('')
        setPicker()
      }
      if (msg.type === 'forma:navigate' || msg.type === 'forma:ready') navigate(key)
      if (msg.type === 'forma:anchor' && choosing) {
        const { element, x, y, excerpt } = msg.anchor
        if (![x, y].every((v) => Number.isFinite(v) && v >= 0 && v <= 1)) return
        pick({
          key,
          x,
          y,
          element: typeof element === 'string' ? element.slice(0, 200) : undefined,
          excerpt: typeof excerpt === 'string' ? excerpt.slice(0, 300) : undefined,
          locale: view.locale,
          theme: view.theme,
          width: w,
          height: h,
          fontScale: view.fontScale || 1,
        })
      }
    }
    window.addEventListener('message', receive)
    return () => window.removeEventListener('message', receive)
  })
  const ratio = zoom ? 1 : scale
  return (
    <div className={'deviceArea' + (zoom ? ' zoom' : '')} ref={area}>
      <div
        className={'device' + (choosing ? ' picking' : '')}
        data-ready={ready ? 'true' : undefined}
        style={{
          width: w * ratio,
          height: h * ratio,
          borderRadius: Math.min(26, ratio * (w < 650 ? 28 : 14)),
        }}
      >
        <iframe
          ref={frame}
          sandbox="allow-scripts"
          title={dir.name + ' preview'}
          key={view.reset + url}
          src={url}
          style={{ width: w, height: h, transform: 'scale(' + ratio + ')' }}
        />
        {!ready && !error && (
          <div className="veil">
            <LoaderCircle className="spin" />
          </div>
        )}
        {error && (
          <div className="veil">
            <CircleAlert />
            {error}
          </div>
        )}
        {pin && position === null && (
          <small className="anchorNote">Element unavailable in this example</small>
        )}
        {pin && position && (
          <span className="pinmark" style={{ left: position.x * 100 + '%', top: position.y * 100 + '%' }}>
            1
          </span>
        )}
      </div>
    </div>
  )
}
