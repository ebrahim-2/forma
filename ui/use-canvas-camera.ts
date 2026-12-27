import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  bookmark,
  centered,
  fitRect,
  fromBookmark,
  midpoint,
  zoomAt,
  type Camera,
  type Rect,
  type Size,
} from './canvas-camera'

import { visible } from './canvas-layout'

type Options = {
  frames: Rect[]
  bounds: Rect
  initial: Rect
  storageKey: string
  hand: boolean
  onBlank: () => void
}
type View = { camera: Camera; size: Size }
type Actions = {
  fit: (rect?: Rect) => void
  center: (rect: Rect) => void
  moveTo: (x: number, y: number) => void
  zoom: (factor: number) => void
  actual: () => void
}
const empty: View = { camera: { x: 0, y: 0, zoom: 1 }, size: { width: 0, height: 0 } }
const controls = 'button,a,input,textarea,select,summary,[role="button"],[contenteditable]'
const overlay = '[data-canvas-ui]'
const isInside = (target: EventTarget | null, selector: string) =>
  target instanceof Element && !!target.closest(selector)

export function useCanvasCamera(options: Options) {
  const ref = useRef<HTMLDivElement>(null)
  const latest = useRef(options)
  const active = useRef<Actions | null>(null)
  const [view, draw] = useState(empty)
  const [dragging, setDragging] = useState(false)
  const [space, setSpace] = useState(false)
  useLayoutEffect(() => {
    latest.current = options
  })

  // Camera updates should not invalidate the pointer listeners or the methods
  // used by the page list and keyboard shortcuts.
  const actions = useMemo<Actions>(
    () => ({
      fit: (rect) => active.current?.fit(rect),
      center: (rect) => active.current?.center(rect),
      moveTo: (x, y) => active.current?.moveTo(x, y),
      zoom: (factor) => active.current?.zoom(factor),
      actual: () => active.current?.actual(),
    }),
    [],
  )

  const { storageKey } = options
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const key = 'forma.camera.v1.' + storageKey
    const abort = new AbortController()
    const { signal } = abort
    const capture = { signal, capture: true }
    const wheelCapture = { ...capture, passive: false }
    let { camera, size } = empty
    let pending = 0
    let delayedSave = 0
    let dirty = false
    let touched = false
    let held = false
    let suppressClick = false
    let drag:
      | { id: number; startX: number; startY: number; start: Camera; moved: boolean; blank: boolean }
      | undefined
    let pinch: { camera: Camera; x: number; y: number } | undefined

    function save() {
      if (!dirty) return
      dirty = false
      try {
        localStorage.setItem(key, JSON.stringify(bookmark(size, camera)))
      } catch {
        /* A private review can use an in-memory camera. */
      }
    }
    function resize() {
      const next = { width: el!.clientWidth, height: el!.clientHeight }
      if (!next.width || !next.height || (next.width === size.width && next.height === size.height)) return
      let saved: Camera | undefined
      if (!size.width) {
        try {
          saved = fromBookmark(next, JSON.parse(localStorage.getItem(key) ?? 'null'))
        } catch {
          /* Ignore invalid or unavailable local storage. */
        }
        if (saved && !latest.current.frames.some((frame) => visible(frame, saved!, next))) saved = undefined
        touched = !!saved
      } else if (touched) {
        saved = centered(next, camera.zoom, bookmark(size, camera))
      }
      size = next
      camera = saved ?? fitRect(size, latest.current.initial, 45)
      draw({ camera, size })
    }
    // Always compute against the most recent input, even if several trackpad
    // events arrive before React draws the next animation frame.
    function move(next: Camera) {
      if (!size.width || ![next.x, next.y, next.zoom].every(Number.isFinite)) return
      camera = next
      dirty = touched = true
      if (pending) return
      pending = requestAnimationFrame(() => {
        pending = 0
        draw({ camera, size })
        window.clearTimeout(delayedSave)
        delayedSave = window.setTimeout(save, 180)
      })
    }
    const screenCenter = () => ({ x: size.width / 2, y: size.height / 2 })
    const minZoom = () => Math.min(0.01, camera.zoom, fitRect(size, latest.current.bounds).zoom)
    const moveTo = (x: number, y: number) => move(centered(size, camera.zoom, { x, y }))
    active.current = {
      fit: (rect) => move(rect ? fitRect(size, rect) : fitRect(size, latest.current.bounds, 72)),
      center: (rect) => move(centered(size, camera.zoom, midpoint(rect))),
      zoom: (factor) => move(zoomAt(camera, screenCenter(), camera.zoom * factor, minZoom())),
      actual: () => move(zoomAt(camera, screenCenter(), 1)),
      moveTo,
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(el)

    const point = (e: MouseEvent) => {
      const r = el.getBoundingClientRect()
      return Number.isFinite(e.clientX) && Number.isFinite(e.clientY)
        ? { x: e.clientX - r.left, y: e.clientY - r.top }
        : screenCenter()
    }
    el.addEventListener(
      'wheel',
      (e) => {
        if (isInside(e.target, overlay)) return
        e.preventDefault()
        if (pinch || drag) return
        const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? size.height : 1
        const dx = e.deltaX * unit,
          dy = e.deltaY * unit
        if (e.ctrlKey || e.metaKey) {
          move(zoomAt(camera, point(e), camera.zoom * Math.exp(-dy * 0.008), minZoom()))
        } else {
          const sideways = e.shiftKey && !dx
          move({ ...camera, x: camera.x - (sideways ? dy : dx), y: camera.y - (sideways ? 0 : dy) })
        }
      },
      wheelCapture,
    )
    // WebKit exposes a cumulative scale from the start of a pinch. Applying
    // each scale to the previous frame instead would compound the gesture.
    el.addEventListener(
      'gesturestart',
      (e) => {
        if (isInside(e.target, overlay) || drag) return
        e.preventDefault()
        pinch = { camera, ...point(e as MouseEvent) }
      },
      wheelCapture,
    )
    el.addEventListener(
      'gesturechange',
      (e) => {
        if (!pinch) return
        e.preventDefault()
        const { scale } = e as Event & { scale: number }
        move(zoomAt(pinch.camera, pinch, pinch.camera.zoom * scale, minZoom()))
      },
      wheelCapture,
    )
    el.addEventListener(
      'gestureend',
      (e) => {
        if (pinch) e.preventDefault()
        pinch = undefined
      },
      wheelCapture,
    )

    function release() {
      if (drag && el!.hasPointerCapture(drag.id)) el!.releasePointerCapture(drag.id)
      drag = undefined
      setDragging(false)
    }
    el.addEventListener(
      'pointerdown',
      (e) => {
        if (drag || pinch || e.button > 1 || !e.isPrimary) return
        suppressClick = false
        if (isInside(e.target, overlay)) return
        const blank = !isInside(e.target, '[data-frame],' + controls)
        const pan = held || latest.current.hand || e.button === 1
        if (!blank && !pan) return
        e.preventDefault()
        e.stopPropagation()
        el.setPointerCapture(e.pointerId)
        drag = {
          id: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          start: camera,
          moved: false,
          blank: blank && !pan,
        }
        setDragging(true)
      },
      capture,
    )
    el.addEventListener(
      'pointermove',
      (e) => {
        if (drag?.id !== e.pointerId) return
        const dx = e.clientX - drag.startX,
          dy = e.clientY - drag.startY
        if (!drag.moved && dx * dx + dy * dy < 9) return
        drag.moved = true
        move({ ...drag.start, x: drag.start.x + dx, y: drag.start.y + dy })
      },
      capture,
    )
    el.addEventListener(
      'pointerup',
      (e) => {
        if (drag?.id !== e.pointerId) return
        const clear = drag.blank && !drag.moved
        suppressClick = true
        e.stopPropagation()
        release()
        if (clear) latest.current.onBlank()
      },
      capture,
    )
    function cancel(e: PointerEvent) {
      if (drag?.id === e.pointerId) release()
    }
    el.addEventListener('pointercancel', cancel, capture)
    el.addEventListener('lostpointercapture', cancel, capture)
    function click(e: MouseEvent) {
      if (!suppressClick || !e.detail) return
      suppressClick = false
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    el.addEventListener('click', click, capture)
    el.addEventListener('auxclick', click, capture)

    window.addEventListener(
      'keydown',
      (e) => {
        if (
          e.code !== 'Space' ||
          e.metaKey ||
          e.ctrlKey ||
          e.altKey ||
          e.defaultPrevented ||
          isInside(e.target, 'input,textarea,select,[contenteditable],[role="textbox"]') ||
          document.querySelector('dialog[open]')
        )
          return
        if (
          isInside(e.target, 'button:focus-visible,summary:focus-visible') &&
          !isInside(e.target, '[data-frame]')
        )
          return
        e.preventDefault()
        held = true
        setSpace(true)
      },
      { signal },
    )
    window.addEventListener(
      'keyup',
      (e) => {
        if (e.code !== 'Space') return
        held = false
        setSpace(false)
      },
      { signal },
    )
    window.addEventListener(
      'blur',
      () => {
        held = false
        pinch = undefined
        setSpace(false)
        release()
      },
      { signal },
    )
    window.addEventListener('pagehide', save, { signal })
    return () => {
      active.current = null
      abort.abort()
      observer.disconnect()
      cancelAnimationFrame(pending)
      window.clearTimeout(delayedSave)
      save()
      release()
      setSpace(false)
    }
  }, [storageKey])

  return { ref, ...view, dragging, space, ...actions }
}
