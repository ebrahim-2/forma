import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

// One tab stop per long list. Arrow and boundary keys can reach unmounted rows.
export function CanvasList<T>({
  items,
  render,
  rowHeight,
  className,
  selected = -1,
  name,
  empty,
  version,
}: {
  items: T[]
  render: (item: T, index: number, tabIndex: number) => ReactNode
  rowHeight: number
  className: string
  selected?: number
  name: string
  empty: string
  version?: string
}) {
  const list = useRef<HTMLDivElement>(null)
  const [height, resize] = useState(330)
  const [offset, scroll] = useState(0)
  const [cursor, point] = useState(0)
  const focus = useRef(false)
  const long = items.length > 32
  const start = long ? Math.max(0, Math.min(items.length - 1, Math.floor(offset / rowHeight) - 4)) : 0
  const end = long ? Math.min(items.length, start + Math.ceil(height / rowHeight) + 8) : items.length
  const active = Math.max(start, Math.min(end - 1, cursor))
  function reveal(index: number) {
    const el = list.current
    if (!el) return
    const y = index * rowHeight
    if (y < el.scrollTop) el.scrollTop = y
    else if (y + rowHeight > el.scrollTop + el.clientHeight) el.scrollTop = y + rowHeight - el.clientHeight
    scroll(el.scrollTop)
    point(index)
  }
  useLayoutEffect(() => {
    const el = list.current!
    const observer = new ResizeObserver(() => resize(el.clientHeight))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => reveal(Math.max(0, selected)), [version, selected])
  useLayoutEffect(() => {
    if (!focus.current) return
    focus.current = false
    list.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true })
  }, [active, start])
  return (
    <div
      aria-label={name}
      ref={list}
      className={className}
      onScroll={(e) => scroll(e.currentTarget.scrollTop)}
      onFocus={(e) => {
        const row = e.target.closest<HTMLElement>('[data-row]')?.dataset.row
        if (row !== undefined) point(Number(row))
      }}
      onKeyDown={(e) => {
        if (!items.length || e.metaKey || e.ctrlKey || e.altKey) return
        const step = Math.max(1, Math.floor(height / rowHeight) - 1)
        const next = {
          ArrowDown: active + 1,
          ArrowUp: active - 1,
          Home: 0,
          End: items.length - 1,
          PageDown: active + step,
          PageUp: active - step,
        }[e.key]
        if (next === undefined) return
        e.preventDefault()
        e.stopPropagation()
        const index = Math.max(0, Math.min(items.length - 1, next))
        if (index !== active) {
          focus.current = true
          reveal(index)
        }
      }}
    >
      {!items.length ? (
        <p className="railEmpty">{empty}</p>
      ) : (
        <div style={{ paddingTop: start * rowHeight, paddingBottom: (items.length - end) * rowHeight }}>
          {items.slice(start, end).map((item, n) => {
            const i = start + n
            return (
              <div key={i} data-row={i} style={{ height: rowHeight }}>
                {render(item, i, active === i ? 0 : -1)}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
