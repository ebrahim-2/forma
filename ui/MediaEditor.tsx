import { useEffect, useRef, useState } from 'react'
import {
  ChevronLeft,
  Circle,
  Compass,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileImage,
  FolderOpen,
  History,
  ImagePlus,
  Monitor,
  PenTool,
  Redo2,
  Settings2,
  Square,
  Type,
  Undo2,
  X,
} from 'lucide-react'
import { mediaLayer, parseMedia, type MediaDoc, type MediaLayer } from '../src/media-model'
import { prepareMedia, exportPNG, exportSVG } from '../src/media-render'
import { Layer, label, params, type Snapshot } from './shared'
import { desktop, picture } from './transport'
import { MediaStage } from './MediaStage'
import { MediaInspector } from './MediaInspector'
import { MediaShare } from './MediaShare'
import { useMedia } from './use-media'
import {
  exportFile,
  readBytes,
  reveal,
  message,
  listMedia,
  readMedia,
  type Entry,
  type Saved,
} from './media-library'

const icons = { image: FileImage, text: Type, ellipse: Circle, rect: Square, path: PenTool }
const codecFile = '/media-video.js'
function CodexPrompt({
  doc,
  version,
  seconds,
  layerId,
  close,
}: Saved & { seconds: number; layerId?: string; close: () => void }) {
  const [intent, write] = useState('')
  const [status, set] = useState('')
  const prompt = [
    '$forma Work on local composition ' + doc.id + ' at version ' + version + '.',
    'Read media-read ' + doc.id + ' before editing. Stop if the saved version has changed.',
    layerId ? 'Focus on layer ' + layerId + '. Keep other layers intact.' : 'Work on the whole composition.',
    doc.duration ? 'The playhead is at ' + seconds.toFixed(3) + ' seconds.' : '',
    intent.trim(),
    'Keep the notes. Use media-edit or media-save with --base ' +
      version +
      ' and check the result with media-export. Do not share the file.',
  ]
    .filter(Boolean)
    .join('\n')
  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt)
      set('Copied. Paste this into Codex.')
    } catch {
      set('Clipboard unavailable. Select the prompt below and copy it manually.')
    }
  }
  return (
    <Layer title="Edit with Codex" close={close}>
      <div className="mediaDialog">
        <p>
          Describe a change. The prompt points to this saved version on your Mac. Nothing is sent until you
          paste it into Codex.
        </p>
        <textarea
          rows={3}
          aria-label="Design changes"
          placeholder="Make the headline arrive half a second later…"
          value={intent}
          onChange={(e) => {
            write(e.target.value)
            set('')
          }}
        />
        <textarea
          readOnly
          aria-label="Prompt for Codex"
          value={prompt}
          rows={8}
          onFocus={(e) => e.currentTarget.select()}
        />
        {status && <p role="status">{status}</p>}
        <button className="primary" disabled={!intent.trim()} onClick={copy}>
          <Copy />
          Copy for Codex
        </button>
      </div>
    </Layer>
  )
}
function Output({ doc, seconds, close }: { doc: MediaDoc; seconds: number; close: () => void }) {
  const [progress, update] = useState<number>()
  const [path, save] = useState('')
  const [error, fail] = useState('')
  const [real, warn] = useState(false)
  const cancel = useRef<AbortController | undefined>(undefined)
  const busy = progress !== undefined
  async function render(format: 'png' | 'svg' | 'video') {
    const c = new AbortController()
    cancel.current = c
    update(0)
    save('')
    fail('')
    warn(false)
    try {
      const images = await prepareMedia(doc)
      let blob: Blob
      if (format === 'video') {
        const encoder: typeof import('../src/media-video') = await import(codecFile)
        blob = await encoder.exportVideo(doc, images, {
          signal: c.signal,
          onProgress: update,
          onRealtime: () => warn(true),
        })
      } else if (format === 'svg') blob = new Blob([exportSVG(doc, seconds)], { type: 'image/svg+xml' })
      else blob = await exportPNG(doc, seconds, images)
      if (c.signal.aborted) return
      const extension = format === 'video' ? (blob.type.includes('mp4') ? 'mp4' : 'webm') : format
      save(await exportFile(doc.id + '.' + extension, blob))
    } catch (e) {
      fail(c.signal.aborted ? 'Export cancelled.' : message(e))
    } finally {
      update(undefined)
    }
  }
  return (
    <Layer
      title="Export design"
      close={() => {
        if (busy) cancel.current?.abort()
        else close()
      }}
    >
      <div className="mediaDialog">
        <strong>{doc.title}</strong>
        <p>
          {doc.width} × {doc.height} {doc.duration > 0 ? ' · Frame at ' + seconds.toFixed(2) + ' s' : ''}
        </p>
        <div className="row">
          <button className="border" disabled={busy} onClick={() => render('png')}>
            Save PNG
          </button>
          <button className="border" disabled={busy} onClick={() => render('svg')}>
            Save SVG
          </button>
          {doc.duration > 0 && (
            <button className="primary" disabled={busy} onClick={() => render('video')}>
              Export movie
            </button>
          )}
        </div>
        {doc.duration > 0 && (
          <p>
            Silent movie · {doc.duration} s at {doc.fps} fps. Forma uses MP4 when available and WebM
            otherwise.
          </p>
        )}
        {busy && (
          <>
            <progress value={progress} max={1} />
            <div className="row" role="status">
              {real ? 'Recording. Keep Forma visible.' : 'Rendering locally…'} {Math.round(progress * 100)}%{' '}
              <button onClick={() => cancel.current?.abort()}>Cancel</button>
            </div>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        {path && (
          <>
            <p role="status">{path}</p>
            {desktop && (
              <button onClick={() => reveal(path).catch((e) => fail(message(e)))}>
                <FolderOpen />
                Show in Finder
              </button>
            )}
          </>
        )}
      </div>
    </Layer>
  )
}
function HistoryPanel({
  doc,
  version,
  restore,
  close,
}: {
  doc: MediaDoc
  version: number
  restore: (d: MediaDoc) => void
  close: () => void
}) {
  const [items, set] = useState<Entry[]>()
  const [error, fail] = useState('')
  const [chosen, show] = useState<Saved>()
  useEffect(() => {
    listMedia(doc.id)
      .then(set)
      .catch((e) => fail(message(e)))
  }, [doc.id])
  return (
    <Layer title="Local history" close={close}>
      <div className="mediaDialog">
        <p>Restoring adds a version. Later edits and notes stay in history.</p>
        {error && <p role="alert">{error}</p>}
        {chosen ? (
          <>
            <strong>
              {chosen.doc.title} · v{chosen.version}
            </strong>
            <p>
              {chosen.doc.layers.length} layers · {chosen.doc.notes.length} notes
            </p>
            <div className="row">
              <button onClick={() => show(undefined)}>Back</button>
              <button className="primary" onClick={() => restore(chosen.doc)}>
                Restore version
              </button>
            </div>
          </>
        ) : (
          items?.map((i) => (
            <button
              key={i.version}
              disabled={i.version === version}
              onClick={() =>
                readMedia(doc.id, i.version)
                  .then(show)
                  .catch((e) => fail(message(e)))
              }
            >
              v{i.version} · {new Date(i.updated).toLocaleString()} {i.version === version && ' · Current'}
            </button>
          ))
        )}
      </div>
    </Layer>
  )
}

export function MediaEditor({
  initial,
  project,
  back,
}: {
  initial: Saved
  project?: Snapshot
  back: () => void
}) {
  const m = useMedia(initial)
  const { doc, saved } = m
  const [active, select] = useState<string>()
  const [at, seek] = useState(doc.duration ? Math.min(1.2, doc.duration / 2) : 0)
  const t = Math.min(at, doc.duration)
  const [playing, run] = useState(false)
  const [panel, show] = useState<'codex' | 'screens' | 'export' | 'history' | 'discard'>()
  const [pending, wait] = useState(false)
  const [leaving, leave] = useState(false)
  useEffect(() => {
    if (!leaving) return
    if (m.problem || m.changed) {
      leave(false)
      return
    }
    if (!m.modified && !m.busy) back()
  }, [leaving, m.problem, m.changed, m.modified, m.busy, back])
  const file = useRef<HTMLInputElement>(null)
  const l = doc.layers.find((l) => l.id === active)
  const locked = m.modified || m.busy || m.changed || pending
  const jump = (v: number) => {
    run(false)
    seek(Math.max(0, Math.min(doc.duration, v)))
  }
  const change = (d: MediaDoc) => {
    run(false)
    m.edit(d)
  }
  const patch = (props: Partial<MediaLayer>) =>
    change({ ...doc, layers: doc.layers.map((a) => (a.id === active ? { ...a, ...props } : a)) })
  const play = (yes: boolean) => {
    if (yes && t >= doc.duration) seek(0)
    run(yes)
  }
  useEffect(() => {
    if (!playing) return
    const start = performance.now() - t * 1000
    let id = 0
    const loop = (now: number) => {
      const value = Math.max(0, (now - start) / 1000)
      seek(value >= doc.duration ? doc.duration : Math.floor(value * doc.fps) / doc.fps)
      if (value >= doc.duration) run(false)
      else id = requestAnimationFrame(loop)
    }
    id = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(id)
  }, [playing, doc.duration])
  useEffect(() => {
    const listen = (e: KeyboardEvent) => {
      if (
        document.querySelector('dialog[open]') ||
        (e.target as HTMLElement)?.matches('input,textarea,select,button,[contenteditable]')
      )
        return
      if (e.code === 'Space' && doc.duration) {
        e.preventDefault()
        play(!playing)
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        run(false)
        if (e.shiftKey) m.redo()
        else m.undo()
      }
      if (e.key === 'Escape') select(undefined)
    }
    window.addEventListener('keydown', listen)
    return () => window.removeEventListener('keydown', listen)
  })
  function add(next: MediaLayer) {
    change({ ...doc, layers: [...doc.layers, next] })
    select(next.id)
  }
  function draw(kind: 'text' | 'rect' | 'ellipse') {
    const n = Math.min(doc.width, doc.height)
    const width = Math.round(kind === 'text' ? doc.width * 0.66 : n * 0.32)
    const height = Math.round(kind === 'text' ? n * 0.14 : n * 0.32)
    const name = { text: 'Headline', rect: 'Rectangle', ellipse: 'Ellipse' }[kind]
    add(
      mediaLayer({
        kind,
        id: crypto.randomUUID(),
        name,
        x: (doc.width - width) / 2,
        y: (doc.height - height) / 2,
        width,
        height,
        fill: kind === 'text' ? '#151534' : '#6450f4',
        text: kind === 'text' ? name : '',
        size: Math.round(n * 0.105),
        align: 'center',
      }),
    )
  }
  async function insert(blob: Promise<Blob>, name: string) {
    wait(true)
    run(false)
    try {
      const b = await blob
      if (b.size > 6_500_000) throw Error('Use a PNG, JPEG or WebP under 6.5 MB.')
      const layer = mediaLayer({
        kind: 'image',
        name: name.slice(0, 150) || 'Image',
        id: crypto.randomUUID(),
        src: await readBytes(b),
      })
      parseMedia({ ...doc, layers: [...doc.layers, layer] })
      const img = new Image()
      img.src = layer.src
      await img.decode()
      const k = 0.8 * Math.min(doc.width / img.width, doc.height / img.height)
      const width = Math.round(img.width * k) || 1,
        height = Math.round(img.height * k) || 1
      add({ ...layer, width, height, x: (doc.width - width) / 2, y: (doc.height - height) / 2 })
      show(undefined)
    } catch (e) {
      show(undefined)
      m.warn(message(e))
    } finally {
      wait(false)
    }
  }
  const screens = project?.report?.cases.filter((c) => c.screenshot) ?? []
  return (
    <div className="mediaSpace" data-type={doc.duration ? "motion" : "graphic"}>
      <header className="row mediaBar">
        <button
          disabled={leaving || pending}
          aria-label={project ? "Back to graphics and motion" : "Home"}
          onClick={() => {
            if (m.modified && (m.problem || m.changed)) show('discard')
            else leave(true)
          }}
        >
          <ChevronLeft />
          {project ? "Graphics & motion" : "Home"}
        </button>
        <span className="slash" />
        <input
          key={doc.id + doc.title}
          className="mediaTitle"
          aria-label="Design title"
          dir="auto"
          defaultValue={doc.title}
          maxLength={180}
          onBlur={(e) => {
            const title = e.target.value.trim()
            if (title && title !== doc.title) change({ ...doc, title })
            else e.target.value = doc.title
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
        />
        <span className="mediaSaved" role="status">
          {m.problem
            ? 'Save failed'
            : m.changed
              ? 'Newer version available'
              : m.busy || m.modified
                ? 'Saving…'
                : 'Saved locally · v' + saved.version}
        </span>
        <div className="row mediaActions" onClick={() => run(false)}>
          <button className="icon" title="Undo" aria-label="Undo" disabled={!m.canUndo} onClick={m.undo}>
            <Undo2 />
          </button>
          <button className="icon" title="Redo" aria-label="Redo" disabled={!m.canRedo} onClick={m.redo}>
            <Redo2 />
          </button>
          <button
            className="icon"
            title="Local history"
            aria-label="Local history"
            disabled={locked}
            onClick={() => show('history')}
          >
            <History />
          </button>
          <span className="divider" />
          <button disabled={locked} onClick={() => show('codex')}>
            <Compass />
            Codex
          </button>
          <MediaShare
            doc={doc}
            version={saved.version}
            disabled={locked}
            seconds={t}
            layerId={l?.id}
            onChange={change}
            onJump={(time, id) => {
              jump(time)
              select(id)
            }}
            onExport={exportFile}
          />
          <button className="primary" disabled={pending} onClick={() => show('export')}>
            <Download />
            Export
          </button>
        </div>
      </header>
      {(m.problem || m.changed) && (
        <div role="alert" className="row mediaWarning">
          {m.problem || 'A newer version was saved by Codex or another window.'}
          <button disabled={m.busy} onClick={() => m.recover(true)}>
            Save a copy
          </button>
          <button disabled={m.busy} onClick={() => (m.modified ? show('discard') : m.recover(false))}>
            Load latest
          </button>
          {m.problem && !m.problem.includes('conflict') && <button onClick={m.retry}>Retry</button>}
        </div>
      )}
      {m.validation && (
        <div role="alert" className="row mediaWarning">
          {m.validation}
          <button aria-label="Dismiss" onClick={() => m.warn('')}>
            <X />
          </button>
        </div>
      )}
      <main className="mediaDesk" inert={pending || leaving}>
        <aside className="mediaLayers">
          <div className="row mediaTools">
            <button title="Add text" aria-label="Add text" onClick={() => draw('text')}>
              <Type />
            </button>
            <button title="Add rectangle" aria-label="Add rectangle" onClick={() => draw('rect')}>
              <Square />
            </button>
            <button title="Add ellipse" aria-label="Add ellipse" onClick={() => draw('ellipse')}>
              <Circle />
            </button>
            <button title="Add image" aria-label="Add image" onClick={() => file.current?.click()}>
              <ImagePlus />
            </button>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              ref={file}
              onChange={(e) => {
                const image = e.target.files?.[0]
                if (image) void insert(Promise.resolve(image), image.name)
                e.target.value = ''
              }}
            />
          </div>
          {project && (
            <button
              disabled={!screens.length}
              onClick={() => {
                run(false)
                show('screens')
              }}
            >
              <Monitor />
              Add app screen
            </button>
          )}
          <button aria-pressed={!l} onClick={() => select(undefined)}>
            <Settings2 />
            Canvas settings
          </button>
          <h2>
            Layers <span>{doc.layers.length}</span>
          </h2>
          {!doc.layers.length && <p>Add text, shapes or an image with the tools above.</p>}
          {[...doc.layers].reverse().map((a) => {
            const Icon = icons[a.kind]
            return (
              <div className="mediaLayer" key={a.id} data-selected={a === l}>
                <button
                  aria-pressed={a === l}
                  onClick={() => {
                    select(a.id)
                    run(false)
                  }}
                >
                  <Icon />
                  <bdi>{a.name}</bdi>
                </button>
                <button
                  className="icon"
                  aria-label={(a.hidden ? 'Show ' : 'Hide ') + a.name}
                  onClick={() =>
                    change({
                      ...doc,
                      layers: doc.layers.map((v) => (v.id === a.id ? { ...v, hidden: !v.hidden } : v)),
                    })
                  }
                >
                  {a.hidden ? <EyeOff /> : <Eye />}
                </button>
              </div>
            )
          })}
        </aside>
        <MediaStage
          doc={doc}
          layer={l}
          seconds={t}
          select={select}
          change={change}
          playing={playing}
          play={play}
          jump={jump}
        />
        <MediaInspector
          key={l?.id ?? 'canvas'}
          doc={doc}
          layer={l}
          patch={patch}
          seconds={t}
          change={change}
          select={select}
          jump={jump}
        />
      </main>
      {panel === 'codex' && (
        <CodexPrompt {...saved} seconds={t} layerId={l?.id} close={() => show(undefined)} />
      )}
      {panel === 'export' && <Output doc={doc} seconds={t} close={() => show(undefined)} />}
      {panel === 'history' && (
        <HistoryPanel
          doc={doc}
          version={saved.version}
          close={() => show(undefined)}
          restore={(value) => {
            change(value)
            jump(0)
            select(undefined)
            show(undefined)
          }}
        />
      )}
      {panel === 'discard' && (
        <Layer title="Discard unsaved changes?" close={() => show(undefined)}>
          <div className="mediaDialog">
            <p>This will load the last saved version. Save a separate copy to keep your changes.</p>
            <div className="row">
              <button onClick={() => show(undefined)}>Cancel</button>
              <button
                onClick={() => {
                  show(undefined)
                  m.recover(false)
                }}
              >
                Discard edits
              </button>
              <button
                className="primary"
                onClick={() => {
                  show(undefined)
                  m.recover(true)
                }}
              >
                Save a copy
              </button>
            </div>
          </div>
        </Layer>
      )}
      {panel === 'screens' && project && (
        <Layer title="Add app screen" close={() => show(undefined)}>
          <div className="mediaDialog">
            <p>The selected screenshot becomes part of this file and any copies you share.</p>
            {screens.map((c, i) => (
              <button
                key={i}
                disabled={pending}
                onClick={() =>
                  insert(
                    picture(
                      'png' +
                        params(project.project.id, project.revision) +
                        '&file=' +
                        encodeURIComponent(c.screenshot!),
                    ),
                    label(project.project, c.target.key),
                  )
                }
              >
                {label(project.project, c.target.key)} · {c.target.locale} · {c.target.theme} ·{' '}
                {c.target.width} × {c.target.height}
              </button>
            ))}
          </div>
        </Layer>
      )}
    </div>
  )
}
