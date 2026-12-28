import { useEffect, useRef, useState } from 'react'
import { Clapperboard, Copy, Plus, FileImage, RefreshCw } from 'lucide-react'
import { prepareMedia, drawFrame } from '../src/media-render'
import { type MediaDoc } from '../src/media-model'
import { templateDoc, type Template } from '../src/media-templates'
import { listMedia, readMedia, saveMedia, message, type Entry, type Saved } from './media-library'
import { MediaReel } from './MediaReel'
import { MediaEditor } from './MediaEditor'
import { MediaImport } from './MediaShare'
import { Appearance } from './appearance'
import { type Snapshot } from './shared'
import './media.css'

const starters = ['phase', 'afterglow', 'print'] as const

function Cover({ doc }: { doc: MediaDoc }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let live = true
    prepareMedia(doc)
      .then((images) => {
        const ctx = ref.current?.getContext('2d')
        if (live && ctx) drawFrame(ctx, doc, 1.2, images)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [doc])
  return <canvas ref={ref} width={760} height={Math.round((760 * doc.height) / doc.width)} aria-hidden />
}
function Library({
  open,
  create,
  back,
  project,
  error,
  busy,
}: {
  open: (id: string) => void
  create: (doc: MediaDoc) => Promise<void>
  back: () => void
  project?: Snapshot
  error: string
  busy: boolean
}) {
  const [sample] = useState(() => starters.map((key) => templateDoc(key, key)))
  const [items, setItems] = useState<Entry[]>()
  const [failed, setFailed] = useState('')
  const [search, filter] = useState('')
  const load = () => {
    setFailed('')
    listMedia()
      .then(setItems)
      .catch((e) => setFailed(message(e)))
  }
  useEffect(() => {
    load()
    window.addEventListener('focus', load)
    return () => window.removeEventListener('focus', load)
  }, [])
  const make = (type: Template) => create(templateDoc(type, crypto.randomUUID())).catch(() => {})
  const found = items?.filter((d) => d.title.toLowerCase().includes(search.toLowerCase()))
  return (
    <div className="mediaSpace">
      <header className="row mediaBar">
        <button className="brand" onClick={back}>
          <img src="/mark.svg" alt="" /> {project ? 'Back to project' : 'Home'}
        </button>
        <span className="slash" />
        <strong>Graphics &amp; motion</strong>
        <div className="row mediaActions">
          <Appearance />
          <MediaImport onImport={create} />
          <button className="border" disabled={busy} onClick={() => make('blank')}>
            <Plus />
            New graphic
          </button>
          <button className="primary" disabled={busy} onClick={() => make('movie')}>
            <Clapperboard />
            New movie
          </button>
        </div>
      </header>
      <main className="mediaLibrary">
        <div className="mediaContent">
          <h1>Graphics &amp; motion</h1>
          <p>Start with a design or a blank canvas. Your work stays on this device until you share a copy.</p>
          {project && <MediaReel project={project} create={create} />}
          {(error || failed) && (
            <p role="alert">
              {error || failed} {failed && <button onClick={load}>Retry</button>}
            </p>
          )}
          <div className="mediaSamples">
            {sample.map((d, i) => (
              <button
                key={d.id}
                onClick={() => make(starters[i])}
                disabled={busy}
                aria-label={'Use ' + d.title}
              >
                <div className={'mediaPoster ' + d.id}>
                  <Cover doc={d} />
                </div>
                <div className="row">
                  <strong>{d.title}</strong>
                  <span>{d.duration ? 'Motion · 6 s' : i === 1 ? 'Poster · 4:5' : 'Post · 1:1'}</span>
                </div>
              </button>
            ))}
          </div>
          <div className="row mediaSubtitle">
            <h2>Your library</h2>
            {!!items?.length && (
              <input
                aria-label="Search designs"
                placeholder="Search designs"
                value={search}
                onChange={(e) => filter(e.target.value)}
              />
            )}
            <button onClick={load} title="Refresh library" aria-label="Refresh library">
              <RefreshCw />
            </button>
          </div>
          {busy && <p role="status">Opening design…</p>}
          {!items && !failed && <p role="status">Loading designs…</p>}
          {items?.length === 0 && (
            <div className="mediaEmpty">
              <FileImage />
              <strong>Save your first design</strong>
              <p>Pick a starter above to edit a private copy. Changes save automatically.</p>
            </div>
          )}
          {!!items?.length && !found?.length && (
            <p>
              No designs match. <button onClick={() => filter('')}>Clear search</button>
            </p>
          )}
          {found?.map((d) => (
            <button key={d.id} className="mediaEntry" onClick={() => open(d.id)} disabled={busy}>
              <Copy />
              <bdi>{d.title}</bdi>
              <span>Version {d.version}</span>
              <time>{new Date(d.updated).toLocaleString()}</time>
            </button>
          ))}
        </div>
      </main>
    </div>
  )
}

export function MediaWorkspace({
  initial,
  close,
  project,
}: {
  initial: string
  close: () => void
  project?: Snapshot
}) {
  const [item, set] = useState<Saved>()
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  async function show(result: Promise<Saved>) {
    wait(true)
    fail('')
    try {
      set(await result)
    } catch (e) {
      fail(message(e))
      throw e
    } finally {
      wait(false)
    }
  }
  const open = (id: string) => show(readMedia(id)).catch(() => {})
  useEffect(() => {
    if (initial) void open(initial)
  }, [initial])
  useEffect(() => {
    const q = new URLSearchParams(location.search)
    q.set('media', item?.doc.id ?? '')
    window.history.replaceState(null, '', '?' + q)
  }, [item?.doc.id])
  if (!item)
    return (
      <Library
        project={project}
        error={error}
        busy={busy}
        open={open}
        back={close}
        create={(doc) => show(saveMedia(doc, 0))}
      />
    )
  return (
    <MediaEditor
      key={item.doc.id}
      initial={item}
      project={project}
      back={() => {
        fail('')
        set(undefined)
      }}
    />
  )
}
