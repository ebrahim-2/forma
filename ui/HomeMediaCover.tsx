import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Clapperboard, ImageOff } from 'lucide-react'
import { drawFrame, prepareMedia } from '../src/media-render'
import { readMedia, type Entry } from './media-library'

// Limit simultaneous image decoding when opening a library of large screen reels.
const queue = new Set<() => Promise<void>>()
let running = 0
function pump() {
  while (running < 2 && queue.size) {
    const job = queue.values().next().value!
    queue.delete(job)
    running++
    void job().finally(() => {
      running--
      pump()
    })
  }
}

export function HomeMediaCover({ entry }: { entry: Entry }) {
  const root = useRef<HTMLSpanElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const { id, version, duration } = entry
  useEffect(() => {
    const tile = root.current!
    const target = canvas.current!
    let release: (() => void) | undefined
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) {
          release?.()
          release = undefined
          return
        }
        if (release) return
        let live = true
        let frame = 0
        let draw: ((time: number) => void) | undefined
        const poster = Math.min(duration / 2, 1.2)
        function scrub(e: PointerEvent) {
          if (!draw || !duration || frame) return
          frame = requestAnimationFrame(() => {
            frame = 0
            const rect = tile.getBoundingClientRect()
            const fraction = Math.max(0, Math.min(0.999, (e.clientX - rect.left) / rect.width))
            draw?.(fraction * duration)
            tile.style.setProperty('--position', 100 * fraction + '%')
          })
        }
        function reset() {
          cancelAnimationFrame(frame)
          frame = 0
          draw?.(poster)
        }
        async function load() {
          try {
            const { doc } = await readMedia(id, version)
            if (!live) return
            const images = await prepareMedia(doc)
            if (!live) return
            const scale = Math.min(840 / doc.width, 540 / doc.height, 1)
            target.width = Math.max(1, Math.round(doc.width * scale))
            target.height = Math.max(1, Math.round(doc.height * scale))
            const ctx = target.getContext('2d')
            if (!ctx) throw Error('Canvas unavailable')
            draw = (seconds) => drawFrame(ctx, doc, seconds, images)
            draw(poster)
            tile.style.setProperty('--paper', doc.background)
            setStatus('ready')
            if (duration && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
              tile.addEventListener('pointermove', scrub)
              tile.addEventListener('pointerleave', reset)
            } else draw = undefined
          } catch {
            if (live) setStatus('error')
          }
        }
        release = () => {
          live = false
          queue.delete(load)
          tile.removeEventListener('pointermove', scrub)
          tile.removeEventListener('pointerleave', reset)
          cancelAnimationFrame(frame)
          draw = undefined
          target.width = target.height = 1
        }
        setStatus('loading')
        queue.add(load)
        pump()
      },
      { rootMargin: '180px' },
    )
    watch.observe(tile)
    return () => {
      watch.disconnect()
      release?.()
    }
  }, [id, version, duration])
  return (
    <span ref={root} aria-hidden className="projectCover designCover" data-status={status}>
      <canvas ref={canvas} hidden={status !== 'ready'} />
      {status === 'loading' && <span className="coverPending shimmer" />}
      {status === 'error' && (
        <span className="coverBrief" title="Preview unavailable">
          <ImageOff />
        </span>
      )}
      {duration > 0 && <span className="coverProgress" />}
      <span className="coverOpen">{duration ? <Clapperboard /> : <ArrowUpRight />}</span>
    </span>
  )
}
