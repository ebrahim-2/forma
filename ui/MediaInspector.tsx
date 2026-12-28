import { useState } from 'react'
import { ArrowDown, ArrowUp, Copy, Diamond, Trash2 } from 'lucide-react'
import { type MediaDoc, type MediaLayer, type MediaKeyframe } from '../src/media-model'
import { sampleLayer } from '../src/media-render'

type FieldProps = {
  label: string
  value: number
  change: (n: number) => void
  min?: number
  max?: number
  step?: number
}
function Field({ label, value, change, min = -100000, max = 100000, step = 0.01 }: FieldProps) {
  const [draft, write] = useState<string>()
  return (
    <label>
      {label}
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={draft ?? +value.toFixed(3)}
        onFocus={(e) => e.target.select()}
        onChange={(e) => write(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') write(undefined)
        }}
        onBlur={() => {
          if (draft && isFinite(+draft) && +draft !== value) change(Math.max(min, Math.min(max, +draft)))
          write(undefined)
        }}
      />
    </label>
  )
}
function Color({ label, value, change }: { label: string; value: string; change: (s: string) => void }) {
  return (
    <label>
      {label}
      <span className="mediaColor">
        <input type="color" value={value.slice(0, 7)} onChange={(e) => change(e.target.value)} />
        {value.toUpperCase()}
      </span>
    </label>
  )
}

export function resizeDoc(doc: MediaDoc, width: number, height: number): MediaDoc {
  // Keep proportions and centre the artwork when the destination aspect ratio changes.
  const k = Math.min(width / doc.width, height / doc.height)
  const dx = (width - doc.width * k) / 2,
    dy = (height - doc.height * k) / 2
  return {
    ...doc,
    width,
    height,
    layers: doc.layers.map((l) => ({
      ...l,
      x: l.x * k + dx,
      y: l.y * k + dy,
      width: l.width * k,
      height: l.height * k,
      size: l.size * k,
      radius: l.radius * k,
      strokeWidth: l.strokeWidth * k,
      keyframes: l.keyframes.map((f) => ({
        ...f,
        ...(f.x === undefined ? {} : { x: f.x * k + dx }),
        ...(f.y === undefined ? {} : { y: f.y * k + dy }),
      })),
    })),
  }
}
export function withKey(l: MediaLayer, key: MediaKeyframe) {
  return {
    ...l,
    keyframes: [...l.keyframes.filter((k) => k.time !== key.time), key].sort((a, b) => a.time - b.time),
  }
}
function retime(doc: MediaDoc, duration: number) {
  const t = (s: number) => (doc.duration ? (s * duration) / doc.duration : s)
  return {
    ...doc,
    duration,
    layers: doc.layers.map((l) => ({
      ...l,
      start: t(l.start),
      end: t(l.end),
      keyframes: l.keyframes.map((k) => ({ ...k, time: t(k.time) })),
    })),
    notes: doc.notes.map((n) => ({ ...n, time: t(n.time) })),
  }
}

export function MediaInspector({
  doc,
  layer,
  seconds,
  change,
  select,
  jump,
  patch,
}: {
  doc: MediaDoc
  layer?: MediaLayer
  seconds: number
  change: (d: MediaDoc) => void
  select: (id?: string) => void
  jump: (s: number) => void
  patch: (props: Partial<MediaLayer>) => void
}) {
  if (!layer)
    return (
      <aside className="mediaInspector">
        <h2>Canvas</h2>
        <label>
          Format
          <select
            value={doc.width + 'x' + doc.height}
            onChange={(e) => {
              const [w, h] = e.target.value.split('x').map(Number)
              change(resizeDoc(doc, w, h))
            }}
          >
            {!['1920x1080', '1080x1080', '1080x1920', '1200x1500', '1280x720', '3840x2160'].includes(
              doc.width + 'x' + doc.height,
            ) && <option value={doc.width + 'x' + doc.height}>Custom</option>}
            <option value="1920x1080">Landscape · 16:9</option>
            <option value="1080x1080">Square · 1:1</option>
            <option value="1080x1920">Story · 9:16</option>
            <option value="1200x1500">Poster · 4:5</option>
            <option value="1280x720">HD · 720p</option>
            <option value="3840x2160">4K · UHD</option>
          </select>
        </label>
        <div className="mediaFields">
          <Field
            label="Width"
            min={32}
            max={4096}
            step={1}
            value={doc.width}
            change={(width) => change({ ...doc, width: Math.round(width) })}
          />
          <Field
            label="Height"
            min={32}
            max={4096}
            step={1}
            value={doc.height}
            change={(height) => change({ ...doc, height: Math.round(height) })}
          />
        </div>
        <Color
          label="Background"
          value={doc.background}
          change={(background) => change({ ...doc, background })}
        />
        <h3>Motion</h3>
        {doc.duration ? (
          <>
            <div className="mediaFields">
              <Field
                label="Seconds"
                value={doc.duration}
                min={0.1}
                max={120}
                change={(v) => {
                  change(retime(doc, v))
                  jump(0)
                }}
              />
              <label>
                Frame rate
                <select
                  value={doc.fps}
                  onChange={(e) => change({ ...doc, fps: +e.target.value as MediaDoc['fps'] })}
                >
                  {[24, 30, 60].map((v) => (
                    <option key={v} value={v}>
                      {v} fps
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p>Adjusting duration retimes the whole movie. Select a layer to animate it.</p>
          </>
        ) : (
          <>
            <button className="border" onClick={() => change({ ...doc, duration: 6 })}>
              <Diamond />
              Animate design
            </button>
            <p>
              Add a timeline to turn this design into a movie. You can still export any frame as a graphic.
            </p>
          </>
        )}
        <h3>Work with Codex</h3>
        <p>Use this ID to ask Codex to edit the design in your local library.</p>
        <code>{doc.id}</code>
      </aside>
    )
  const l = layer
  const i = doc.layers.indexOf(l)
  const frame = l.keyframes.find((k) => Math.abs(k.time - seconds) < 0.00001)
  const at = sampleLayer(l, seconds)
  const move = (n: number) => {
    const layers = [...doc.layers]
    layers.splice(i, 1)
    layers.splice(i + n, 0, l)
    change({ ...doc, layers })
  }
  const addKey = (p: Partial<MediaKeyframe>) =>
    patch(withKey(l, { ...at, easing: 'ease-in-out', ...frame, ...p, time: frame?.time ?? seconds }))
  const pose = (p: Partial<MediaKeyframe>) => (frame || l.keyframes.length ? addKey(p) : patch(p))
  function trim(start: number, end: number) {
    if (start >= end) return
    const fraction = (time: number) => (time - l.start) / ((l.end || doc.duration) - l.start)
    patch({
      start,
      end,
      keyframes: l.keyframes.map((k) => ({
        ...k,
        time: Math.max(start, Math.min(end, start + (end - start) * fraction(k.time))),
      })),
    })
  }
  const onClip = seconds >= l.start && seconds <= (l.end || doc.duration)
  return (
    <aside className="mediaInspector">
      <div className="row">
        <h2>Layer</h2>
        <button onClick={() => select()}>Canvas</button>
      </div>
      <label>
        Name
        <input
          key={l.name}
          maxLength={180}
          defaultValue={l.name}
          onBlur={(e) => {
            const name = e.target.value.trim()
            if (name && name !== l.name) patch({ name })
            else e.target.value = l.name
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
        />
      </label>
      <div className="row mediaCommands">
        <button
          title="Bring forward"
          aria-label="Bring forward"
          disabled={i === doc.layers.length - 1}
          onClick={() => move(1)}
        >
          <ArrowUp />
        </button>
        <button title="Send backward" aria-label="Send backward" disabled={!i} onClick={() => move(-1)}>
          <ArrowDown />
        </button>
        <button
          title="Duplicate layer"
          aria-label="Duplicate layer"
          onClick={() => {
            const id = crypto.randomUUID()
            change({
              ...doc,
              layers: [
                ...doc.layers,
                {
                  ...l,
                  id,
                  name: l.name.slice(0, 171) + ' copy',
                  x: l.x + 20,
                  y: l.y + 20,
                  keyframes: l.keyframes.map((k) => ({
                    ...k,
                    x: k.x === undefined ? undefined : k.x + 20,
                    y: k.y === undefined ? undefined : k.y + 20,
                  })),
                },
              ],
            })
            select(id)
          }}
        >
          <Copy />
        </button>
        <button
          title="Delete layer"
          aria-label="Delete layer"
          onClick={() => {
            change({ ...doc, layers: doc.layers.filter((a) => a !== l) })
            select()
          }}
        >
          <Trash2 />
        </button>
      </div>
      {l.kind === 'text' && (
        <>
          <label>
            Text
            <textarea
              dir="auto"
              rows={3}
              value={l.text}
              maxLength={5000}
              onChange={(e) => patch({ text: e.target.value })}
            />
          </label>
          <div className="mediaFields">
            <label>
              Typeface
              <select value={l.font} onChange={(e) => patch({ font: e.target.value as MediaLayer['font'] })}>
                {['Outfit', 'Geist', 'serif', 'monospace'].map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </label>
            <Field label="Size" value={l.size} min={1} max={4096} change={(size) => patch({ size })} />
            <Field
              label="Weight"
              value={l.weight}
              min={100}
              max={900}
              step={10}
              change={(n) => patch({ weight: Math.round(n) })}
            />
            <label>
              Align
              <select
                value={l.align}
                onChange={(e) => patch({ align: e.target.value as MediaLayer['align'] })}
              >
                {['left', 'center', 'right'].map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </label>
          </div>
        </>
      )}
      {l.kind !== 'image' && <Color label="Fill" value={l.fill} change={(fill) => patch({ fill })} />}
      <div className="mediaFields">
        <Field label="Width" value={l.width} min={1} change={(width) => patch({ width })} />
        <Field label="Height" value={l.height} min={1} change={(height) => patch({ height })} />
        {l.kind === 'rect' && (
          <Field label="Radius" value={l.radius} min={0} change={(radius) => patch({ radius })} />
        )}
        {l.kind !== 'image' && (
          <Field
            label="Stroke"
            value={l.strokeWidth}
            min={0}
            max={1024}
            change={(strokeWidth) => patch({ strokeWidth })}
          />
        )}
      </div>
      {!!l.strokeWidth && (
        <Color label="Stroke color" value={l.stroke} change={(stroke) => patch({ stroke })} />
      )}
      <h3>{doc.duration ? 'Motion at ' + seconds.toFixed(2) + ' s' : 'Position'}</h3>
      {doc.duration > 0 && (
        <>
          <div className="mediaFields">
            <Field
              label="Start (s)"
              value={l.start}
              min={0}
              max={l.end || doc.duration}
              change={(start) => trim(start, l.end || doc.duration)}
            />
            <Field
              label="End (s)"
              value={l.end || doc.duration}
              min={l.start}
              max={doc.duration}
              change={(end) => trim(l.start, end)}
            />
          </div>
          {!onClip ? (
            <button className="border" onClick={() => jump(l.start)}>
              Go to clip
            </button>
          ) : (
            <button
              className="border"
              onClick={() =>
                frame ? patch({ keyframes: l.keyframes.filter((k) => k !== frame) }) : addKey({})
              }
            >
              <Diamond fill={frame ? 'currentColor' : 'none'} />
              {frame ? 'Remove keyframe' : 'Add keyframe'}
            </button>
          )}
          {l.keyframes.length > 0 && (
            <p>Position, rotation, opacity and scale changes set a keyframe at the playhead.</p>
          )}
        </>
      )}
      {onClip && (
        <div className="mediaFields">
          <Field label="X" value={at.x} change={(x) => pose({ x })} />
          <Field label="Y" value={at.y} change={(y) => pose({ y })} />
          <Field label="Rotation °" value={at.rotation} change={(rotation) => pose({ rotation })} />
          <Field
            label="Opacity %"
            value={at.opacity * 100}
            min={0}
            max={100}
            change={(n) => pose({ opacity: n / 100 })}
          />
          {doc.duration > 0 && (
            <>
              <Field
                label="Scale %"
                value={at.scale * 100}
                min={0}
                max={10000}
                change={(n) => addKey({ scale: n / 100 })}
              />
              <label>
                Easing
                <select
                  disabled={!frame}
                  value={frame?.easing ?? 'linear'}
                  onChange={(e) => addKey({ easing: e.target.value as MediaKeyframe['easing'] })}
                >
                  {['linear', 'ease-in', 'ease-out', 'ease-in-out'].map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </select>
              </label>
            </>
          )}
        </div>
      )}
    </aside>
  )
}
