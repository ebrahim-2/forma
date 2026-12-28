import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Diamond, Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import { drawFrame, prepareMedia, sampleLayer, visibleAt, type MediaImages } from '../src/media-render'
import type { MediaDoc, MediaLayer } from '../src/media-model'
import { message } from './media-library'
import { withKey } from './MediaInspector'

function contains(l: MediaLayer, t: number, x: number, y: number) {
  if (!visibleAt(l, t)) return false
  const p = sampleLayer(l, t)
  if (!p.scale || !p.opacity) return false
  const a = (-p.rotation * Math.PI) / 180
  const dx = (x - p.x - l.width / 2) / p.scale,
    dy = (y - p.y - l.height / 2) / p.scale
  const u = dx * Math.cos(a) - dy * Math.sin(a),
    v = dy * Math.cos(a) + dx * Math.sin(a)
  if (l.kind === 'ellipse') return Math.hypot(u / l.width, v / l.height) <= 0.5
  if (l.kind === 'path') {
    const c = document.createElement('canvas').getContext('2d')!
    return c.isPointInPath(
      new Path2D(l.path),
      (u / l.width + 0.5) * (l.pathWidth ?? l.width),
      (v / l.height + 0.5) * (l.pathHeight ?? l.height),
    )
  }
  return Math.abs(u) <= l.width / 2 && Math.abs(v) <= l.height / 2
}

export function MediaStage({
  doc,
  layer,
  seconds,
  select,
  change,
  play,
  playing,
  jump,
}: {
  doc: MediaDoc
  layer?: MediaLayer
  seconds: number
  select: (id?: string) => void
  change: (d: MediaDoc) => void
  playing: boolean
  play: (yes: boolean) => void
  jump: (s: number) => void
}) {
  const holder = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [zoom, fit] = useState(0)
  const [images, ready] = useState<MediaImages>(new Map())
  const [error, fail] = useState('')
  const [drag, move] = useState<{ from: MediaLayer; sx: number; sy: number; preview?: MediaLayer }>()
  const selected = drag?.preview ?? layer
  const pose = selected && sampleLayer(selected, seconds)
  const width = doc.width * zoom,
    height = doc.height * zoom
  useLayoutEffect(() => {
    const el = holder.current!
    const resize = () =>
      fit(Math.max(0.02, Math.min((el.clientWidth - 96) / doc.width, (el.clientHeight - 98) / doc.height)))
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()
    return () => observer.disconnect()
  }, [doc.width, doc.height])
  useEffect(() => {
    let live = true
    prepareMedia(doc, images)
      .then((map) => {
        if (live) {
          ready(map)
          fail('')
        }
      })
      .catch((e) => {
        if (live) fail(message(e))
      })
    return () => {
      live = false
    }
  }, [doc])
  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx || !zoom) return
    const float = drag?.preview
    const shown = float ? { ...doc, layers: doc.layers.map((l) => (l.id === float.id ? float : l)) } : doc
    drawFrame(ctx, shown, seconds, images)
  }, [doc, seconds, zoom, images, drag])
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const visible = !playing && selected && pose && visibleAt(selected, seconds)
  const skip = (n: number) => jump(Math.max(0, Math.min(doc.duration, seconds + n / doc.fps)))
  return (
    <section className="mediaStage" aria-label="Design preview">
      <div
        ref={holder}
        className="mediaMat"
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) select()
        }}
      >
        <div className="mediaArt" style={{ width, height }}>
          <div className="mediaDims">
            {doc.width} × {doc.height} <span>Fit · {Math.round(zoom * 100)}%</span>
          </div>
          <canvas
            ref={canvas}
            aria-label={doc.title}
            width={Math.round(width * dpr)}
            height={Math.round(height * dpr)}
            onPointerDown={(e) => {
              if (e.button !== 0) return
              play(false)
              const r = e.currentTarget.getBoundingClientRect()
              const x = (e.clientX - r.left) / zoom,
                y = (e.clientY - r.top) / zoom
              const from = [...doc.layers].reverse().find((l) => contains(l, seconds, x, y))
              select(from?.id)
              if (from) {
                e.currentTarget.setPointerCapture(e.pointerId)
                move({ from, sx: e.clientX, sy: e.clientY })
              }
            }}
            onPointerMove={(e) => {
              if (!drag || !e.currentTarget.hasPointerCapture(e.pointerId)) return
              const l = drag.from,
                p = sampleLayer(l, seconds)
              const x = Math.round(p.x + (e.clientX - drag.sx) / zoom),
                y = Math.round(p.y + (e.clientY - drag.sy) / zoom)
              const existing = l.keyframes.find((k) => Math.abs(k.time - seconds) < 0.00001)
              const preview = l.keyframes.length
                ? withKey(l, { ...existing, time: existing?.time ?? seconds, x, y })
                : { ...l, x, y }
              move({ ...drag, preview })
            }}
            onPointerCancel={() => move(undefined)}
            onPointerUp={() => {
              const p = drag?.preview
              if (p) change({ ...doc, layers: doc.layers.map((l) => (l.id === p.id ? p : l)) })
              move(undefined)
            }}
          />
          {visible && (
            <i
              className="mediaOutline"
              style={{
                left: pose.x * zoom,
                top: pose.y * zoom,
                width: selected.width * zoom,
                height: selected.height * zoom,
                transform: 'rotate(' + pose.rotation + 'deg) scale(' + pose.scale + ')',
              }}
            />
          )}
        </div>
        {error && <p role="alert">{error}</p>}
      </div>
      {doc.duration > 0 && (
        <div className="mediaTimeline">
          <div className="row">
            <button aria-label="Previous frame" onClick={() => skip(-1)}>
              <SkipBack />
            </button>
            <button
              className="primary"
              aria-label={playing ? 'Pause movie' : 'Play movie'}
              onClick={() => play(!playing)}
            >
              {playing ? <Pause /> : <Play />}
            </button>
            <button aria-label="Next frame" onClick={() => skip(1)}>
              <SkipForward />
            </button>
            <time>
              {seconds.toFixed(2)} / {doc.duration.toFixed(2)} s
            </time>
            <span>{doc.fps} fps</span>
          </div>
          <input
            aria-label="Playhead"
            type="range"
            min={0}
            max={doc.duration}
            step="any"
            value={seconds}
            onChange={(e) => jump(+e.target.value)}
          />
          <div className="mediaTrack">
            {layer ? (
              <>
                <div
                  className="mediaClip"
                  style={{
                    left: (100 * layer.start) / doc.duration + '%',
                    width: (100 * ((layer.end || doc.duration) - layer.start)) / doc.duration + '%',
                  }}
                />
                {layer.keyframes.map((k, i) => (
                  <button
                    key={i}
                    title={'Go to ' + k.time + ' s'}
                    aria-label={'Keyframe at ' + k.time + ' seconds'}
                    style={{ left: (100 * k.time) / doc.duration + '%' }}
                    onClick={() => jump(k.time)}
                  >
                    <Diamond fill="currentColor" />
                  </button>
                ))}
              </>
            ) : (
              <span>Select a layer to see its keyframes</span>
            )}
            <i style={{ left: (100 * seconds) / doc.duration + '%' }} />
          </div>
        </div>
      )}
    </section>
  )
}
