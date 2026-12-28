import { memo, useEffect, useLayoutEffect, useState } from 'react'
import type { Anchor } from '../src/types'
import { Device, locate, params, type Case, type Snapshot } from './shared'
import { picture } from './transport'
import './canvas-image.css'

export type CanvasImageProps = {
  s: Snapshot
  item?: Case
  frameKey: string
  width: number
  height: number
  name: string
  priority: boolean
  zoom?: number
  live?: boolean
  reset?: number
  onNavigate?: (key: string) => void
  onPick?: (anchor: Anchor) => void
  onCancel?: () => void
}

const maxDownloads = 4
const maxBytes = 64 * 1024 * 1024
const maxEntries = 96
const maxPreviews = 4
const thumbnailEdge = 320

type Listener = { priority: boolean; show: (url: string | null) => void }
type Entry = {
  path: string
  small: boolean
  loading: boolean
  image?: HTMLImageElement
  bytes: number
  users: Set<Listener>
}

// Keep decoded images close to a returning viewport. A visible frame always
// owns its URL, even if that puts the live set over the idle cache budget.
const images = new Map<string, Entry>()
const waiting = new Set<Entry>()
let active = 0
let bytes = 0

function trim() {
  for (const [key, entry] of images) {
    if (bytes <= maxBytes && images.size <= maxEntries) break
    if (entry.users.size || !entry.image) continue
    URL.revokeObjectURL(entry.image.src)
    bytes -= entry.bytes
    images.delete(key)
  }
}

async function decode(blob: Blob) {
  const image = new Image()
  image.src = URL.createObjectURL(blob)
  try {
    await image.decode()
    return image
  } catch (error) {
    URL.revokeObjectURL(image.src)
    throw error
  }
}

// Fit-to-page may show hundreds of states. Keep only reduced copies in that
// view so rendering every screen doesn't retain every full-size bitmap.
async function miniature(image: HTMLImageElement) {
  const canvas = document.createElement('canvas')
  const ratio = thumbnailEdge / Math.max(image.naturalWidth, image.naturalHeight)
  canvas.width = Math.round(image.naturalWidth * ratio)
  canvas.height = Math.round(image.naturalHeight * ratio)
  try {
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve))
  } finally {
    canvas.width = canvas.height = 0
  }
}

async function download(entry: Entry) {
  let image: HTMLImageElement | undefined
  try {
    let blob = await picture(entry.path)
    if (!entry.users.size) return
    image = await decode(blob)
    if (entry.small) {
      const reduced = await miniature(image)
      if (reduced) {
        URL.revokeObjectURL(image.src)
        image = await decode(reduced)
        blob = reduced
      }
    }
    entry.image = image
    entry.bytes = image.naturalWidth * image.naturalHeight * 4 + blob.size
    bytes += entry.bytes
    for (const listener of entry.users) listener.show(image.src)
  } catch {
    if (image) URL.revokeObjectURL(image.src)
    for (const listener of entry.users) listener.show(null)
  } finally {
    entry.loading = false
    active--
    if (!entry.image) images.delete(cacheKey(entry.path, entry.small))
    trim()
    pump()
  }
}

function pump() {
  while (active < maxDownloads && waiting.size) {
    let next: Entry | undefined
    for (const candidate of waiting) {
      next ??= candidate
      if (Array.from(candidate.users).some((user) => user.priority)) {
        next = candidate
        break
      }
    }
    if (!next) return
    waiting.delete(next)
    next.loading = true
    active++
    void download(next)
  }
}

function cacheKey(path: string, small: boolean) {
  return (small ? 'small:' : 'full:') + path
}

function subscribe(path: string, small: boolean, listener: Listener) {
  const key = cacheKey(path, small)
  const entry: Entry = images.get(key) ?? { path, small, bytes: 0, loading: false, users: new Set() }
  // Map insertion order is recency order, including warm remounts.
  images.delete(key)
  images.set(key, entry)
  entry.users.add(listener)
  if (entry.image) listener.show(entry.image.src)
  else if (!entry.loading) {
    waiting.add(entry)
    queueMicrotask(pump)
  }
  return () => {
    entry.users.delete(listener)
    if (!entry.users.size && waiting.delete(entry)) images.delete(key)
    trim()
  }
}

function Preview({
  s,
  frameKey,
  width,
  height,
  live,
  reset,
  item,
  onNavigate,
  onPick,
  onCancel,
}: CanvasImageProps) {
  const { dir } = locate(s.project, frameKey)
  if (!dir) return null
  return (
    <div className="canvasImage" data-preview={live ? 'live' : 'static'} inert={!live}>
      <Device
        s={s}
        dir={dir}
        route={frameKey}
        zoom
        view={{
          width,
          height,
          locale: item?.target.locale ?? 'en',
          theme: item?.target.theme ?? 'light',
          fontScale: item?.target.fontScale,
          reset: reset ?? 0,
        }}
        choosing={!!(live && onPick)}
        pick={onPick ?? ignore}
        navigate={live && onNavigate ? onNavigate : ignore}
        cancel={onCancel}
      />
    </div>
  )
}
const ignore = () => {}

// Missing reports should never create one executing iframe per project state.
// Wake another visible frame when its predecessor leaves the viewport.
const previews = new Set<() => void>()
function LimitedPreview(props: CanvasImageProps) {
  const [allowed, allow] = useState(false)
  useEffect(() => {
    const start = () => allow(true)
    previews.add(start)
    if (previews.size <= maxPreviews) start()
    return () => {
      const order = Array.from(previews)
      previews.delete(start)
      if (order.indexOf(start) < maxPreviews) order[maxPreviews]?.()
    }
  }, [])
  return allowed ? <Preview {...props} /> : <FrameName name={props.name} />
}

function Unchecked(props: CanvasImageProps) {
  return props.priority ? <LimitedPreview {...props} /> : <FrameName name={props.name} />
}

function FrameName({ name }: { name: string }) {
  return (
    <div className="canvasImage canvasImageEmpty" aria-hidden="true">
      <strong dir="auto">{name}</strong>
      <span>Open to preview</span>
    </div>
  )
}

function Saved({ path, small, ...props }: CanvasImageProps & { path: string; small: boolean }) {
  const [url, set] = useState<string | null>()
  const { priority } = props
  useLayoutEffect(() => subscribe(path, small, { priority, show: set }), [path, small, priority])
  if (url === null) return <Unchecked {...props} />
  return (
    <div className={url ? 'canvasImage' : 'canvasImage shimmer'} data-preview="saved">
      {url && (
        <img src={url} alt={props.name} draggable={false} data-canvas-ready="" onError={() => set(null)} />
      )}
    </div>
  )
}

// Camera movement only changes which detail level is needed. Do not
// rerender images or disturb a playing prototype for every zoom increment.
export function CanvasImage({ zoom = 1, ...props }: CanvasImageProps) {
  const edge = Math.max(props.width, props.height)
  const small = edge > thumbnailEdge && edge * zoom * window.devicePixelRatio <= thumbnailEdge
  return <FrameContent {...props} small={small} />
}

const FrameContent = memo(function FrameContent(props: CanvasImageProps & { small: boolean }) {
  const { s, item, frameKey, width, height, live } = props
  if (live) return <Preview {...props} />
  if (
    !item?.screenshot ||
    item.key !== frameKey ||
    (item.target.width ?? width) !== width ||
    (item.target.height ?? height) !== height
  ) {
    return <Unchecked {...props} />
  }
  const path = 'png' + params(s.project.id, s.revision) + '&file=' + encodeURIComponent(item.screenshot)
  return <Saved key={path} {...props} path={path} />
})
