import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Board, BoardItem, Viewport } from './board-layout'

const clamp = (v: number) => Math.min(2, Math.max(0.35, v))
const empty = { x: 0, y: 0, width: 1150, height: 700 }
function bounds(el: HTMLElement): Viewport {
  return { x: el.scrollLeft, y: el.scrollTop, width: el.clientWidth, height: el.clientHeight }
}
function inset(box: Viewport, board: Board, scale: number) {
  return Math.max(0, (box.width - board.width * scale) / 2)
}
/** Viewport coordinates are in CSS pixels. Layout stays in design units.
 * Preserve the design point under the cursor through each zoom operation. */
export function useBoardView(board: Board) {
  const ref = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<Viewport>(empty)
  const [scale, setScale] = useState(1)
  const next = useRef<{ left: number; top: number } | undefined>(undefined)
  const drag = useRef<{ x: number; y: number; left: number; top: number } | undefined>(undefined)
  const left = inset(box, board, scale)
  useLayoutEffect(() => {
    const el = ref.current!
    const resize = new ResizeObserver(() => setBox(bounds(el)))
    resize.observe(el)
    return () => resize.disconnect()
  }, [])
  useLayoutEffect(() => {
    const el = ref.current!
    next.current = undefined
    el.scrollTo(0, 0)
    setBox(bounds(el))
  }, [board])
  useLayoutEffect(() => {
    const el = ref.current!
    if (!next.current) return
    el.scrollTo(next.current.left, next.current.top)
    next.current = undefined
    setBox(bounds(el))
  }, [scale])
  const zoom = (to: number, x = box.width / 2, y = box.height / 2) => {
    const value = clamp(to)
    if (value === scale) return
    const el = ref.current!
    next.current = {
      left: ((el.scrollLeft + x - left) / scale) * value + inset(box, board, value) - x,
      top: ((el.scrollTop + y) / scale) * value - y,
    }
    setScale(value)
  }
  const fit = () => {
    zoom(box.width / board.width)
    if (next.current) next.current.left = 0
  }
  useEffect(() => {
    const el = ref.current!
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      zoom(scale * Math.exp(-e.deltaY * 0.007), e.clientX - r.left, e.clientY - r.top)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [scale, box.width, board])
  const go = (node: BoardItem) => {
    const el = ref.current!
    el.scrollTo({
      left: left + (node.x + node.width / 2) * scale - box.width / 2,
      top: (node.y + node.height / 2) * scale - box.height / 2,
    })
    setBox(bounds(el))
    requestAnimationFrame(() => {
      const tile = el.querySelector<HTMLButtonElement>('[data-state="' + node.key + '"] .tileBody')
      tile?.focus({ preventScroll: true })
    })
  }
  const handlers = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === 'touch' || !e.isPrimary || e.button > 1) return
      if (e.button === 0 && (e.target as Element).closest('button, select, input')) return
      const el = e.currentTarget
      el.setPointerCapture(e.pointerId)
      el.dataset.panning = 'true'
      drag.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop }
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      if (!drag.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return
      const { x, y, left, top } = drag.current
      e.currentTarget.scrollTo(left + x - e.clientX, top + y - e.clientY)
    },
    onLostPointerCapture: (e: React.PointerEvent<HTMLDivElement>) => {
      drag.current = undefined
      delete e.currentTarget.dataset.panning
    },
    onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === '=' || e.key === '+') zoom(scale * 1.2)
      else if (e.key === '-') zoom(scale / 1.2)
      else if (e.key === '0') fit()
      else if (e.key === '1') zoom(1)
      else return
      e.preventDefault()
    },
    onScroll: (e: React.UIEvent<HTMLDivElement>) => setBox(bounds(e.currentTarget)),
  }
  // Overscan images modestly. At the overview scale switch to small named nodes.
  const viewport = {
    x: (box.x - left) / scale,
    y: box.y / scale,
    width: box.width / scale,
    height: box.height / scale,
  }
  return { ref, viewport, left, scale, zoom, go, fit, handlers }
}
