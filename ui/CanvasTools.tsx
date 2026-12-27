import { useState } from 'react'
import {
  Check,
  ChevronDown,
  Hand,
  Map as MapIcon,
  Maximize,
  MessageSquarePlus,
  Minus,
  MousePointer2,
  Play,
  Plus,
  RotateCcw,
  Square,
} from 'lucide-react'
import type { Drawing } from './canvas-layout'
import type { useCanvasCamera } from './use-canvas-camera'

export type CanvasTool = 'select' | 'hand' | 'comment' | 'ask'
type View = ReturnType<typeof useCanvasCamera>

function Navigator({ drawing, view }: { drawing: Drawing; view: View }) {
  const { bounds, frames } = drawing
  const { camera: c, size } = view
  const scale = Math.min(156 / bounds.width, 104 / bounds.height)
  const w = bounds.width * scale,
    h = bounds.height * scale
  return (
    <div className="canvasMini">
      <svg
        width={w}
        height={h}
        role="img"
        aria-label="Canvas overview"
        onPointerDown={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          view.moveTo(bounds.x + (e.clientX - r.left) / scale, bounds.y + (e.clientY - r.top) / scale)
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
          const r = e.currentTarget.getBoundingClientRect()
          view.moveTo(bounds.x + (e.clientX - r.left) / scale, bounds.y + (e.clientY - r.top) / scale)
        }}
      >
        {frames.slice(0, 4000).map((f) => (
          <rect
            key={f.key}
            fill="#c9cbd3"
            x={(f.x - bounds.x) * scale}
            y={(f.y - bounds.y) * scale}
            width={Math.max(0.5, f.width * scale)}
            height={Math.max(0.5, f.height * scale)}
            rx={1}
          />
        ))}
        <rect
          x={(-c.x / c.zoom - bounds.x) * scale}
          y={(-c.y / c.zoom - bounds.y) * scale}
          width={(size.width / c.zoom) * scale}
          height={(size.height / c.zoom) * scale}
          rx={2}
          strokeWidth="1.5"
          fill="#6552e818"
          stroke="#5841e4"
        />
      </svg>
    </div>
  )
}
type Props = {
  tool: CanvasTool
  setTool: (v: CanvasTool) => void
  view: View
  drawing: Drawing
  live: boolean
  play: () => void
  stop: () => void
  reset: () => void
  fitSelection: () => void
  canFit: boolean
}
export function CanvasTools({
  tool,
  setTool,
  view,
  drawing,
  live,
  play,
  stop,
  reset,
  fitSelection,
  canFit,
}: Props) {
  const [map, toggleMap] = useState(false)
  const [menu, toggleMenu] = useState(false)
  const pct = view.camera.zoom * 100
  return (
    <>
      <div className="boardDock" role="toolbar" aria-label="Canvas tools">
        {live ? (
          <>
            <i className="liveDot" />
            <b>Live preview</b>
            <button onClick={reset} title="Restart preview" aria-label="Restart preview">
              <RotateCcw />
            </button>
            <span />
            <button
              onClick={() => setTool(tool === 'comment' ? 'select' : 'comment')}
              aria-label="Comment"
              aria-pressed={tool === 'comment'}
              title="Pin comment"
            >
              <MessageSquarePlus />
            </button>
            <button className="endPreview" onClick={stop} aria-label="Stop preview">
              <Square />
              Stop
            </button>
          </>
        ) : (
          <>
            {(
              [
                ['select', 'Select', 'V', MousePointer2],
                ['hand', 'Hand', 'H', Hand],
                ['comment', 'Comment', 'C', MessageSquarePlus],
              ] as const
            ).map(([value, name, key, Icon]) => (
              <button
                key={value}
                aria-label={name}
                title={name + ' · ' + key}
                aria-pressed={(view.space ? 'hand' : tool) === value}
                onClick={() => setTool(value)}
              >
                <Icon />
              </button>
            ))}
            <span />
            <button
              title="Play prototype · P"
              className="startPreview"
              aria-label="Play prototype"
              onClick={play}
            >
              <Play fill="currentColor" />
              Play
            </button>
          </>
        )}
      </div>
      <div className="canvasZoomBar">
        {map && <Navigator drawing={drawing} view={view} />}
        <button
          title="Toggle minimap"
          aria-pressed={map}
          aria-label="Minimap"
          onClick={() => toggleMap(!map)}
        >
          <MapIcon />
        </button>
        <span />
        <button title="Zoom out · −" aria-label="Zoom out" onClick={() => view.zoom(1 / 1.22)}>
          <Minus />
        </button>
        <button
          className="zoomPercent"
          title="Zoom options"
          aria-label="Zoom options"
          aria-expanded={menu}
          onClick={() => toggleMenu(!menu)}
        >
          {Number(pct.toFixed(pct < 10 ? 1 : 0))}%<ChevronDown />
        </button>
        <button title="Zoom in · +" aria-label="Zoom in" onClick={() => view.zoom(1.22)}>
          <Plus />
        </button>
        <span />
        <button title="Fit page · ⌘0" aria-label="Fit page" onClick={() => view.fit()}>
          <Maximize />
        </button>
        {menu && (
          <>
            <button className="closeZoom" aria-label="Close zoom options" onClick={() => toggleMenu(false)} />
            <div className="canvasZoomMenu" onClick={() => toggleMenu(false)}>
              <button onClick={() => view.fit()}>
                Fit page<kbd>⌘0</kbd>
              </button>
              <button onClick={fitSelection} disabled={!canFit}>
                Fit selection<kbd>⇧2</kbd>
              </button>
              <button onClick={() => view.fit(drawing.initial)}>Start of page</button>
              {[25, 50, 75, 100, 150, 200].map((n) => (
                <button key={n} onClick={() => view.zoom(n / pct)}>
                  {n}%{Math.round(pct) === n && <Check />}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </>
  )
}
