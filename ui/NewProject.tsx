import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Plus } from 'lucide-react'
import { drawFrame, prepareMedia } from '../src/media-render'
import { templateDoc, type Template } from '../src/media-templates'
import type { MediaDoc } from '../src/media-model'
import { NewBrief } from './NewBrief'
import { Problem } from './Feedback'
import { MediaImport } from './MediaShare'
import { resizeDoc } from './MediaInspector'
import { saveMedia } from './media-library'
import { typeLabels as names, type ProjectType as Kind } from './home-library'
import './new-project.css'

type Props = { close: () => void; openMedia: (id: string) => void; initialKind?: Kind }
const descriptions = {
  app: 'Describe a product for Codex to prototype.',
  graphic: 'Design a poster, social post or illustration.',
  motion: 'Animate a title or build a product video.',
}
const formats = [
  ['1080x1080', 'Square'],
  ['1200x1500', 'Poster'],
  ['1080x1920', 'Story'],
  ['1920x1080', 'Landscape'],
  ['1280x720', 'HD'],
  ['3840x2160', '4K'],
]
const starters: Record<Exclude<Kind, 'app'>, Template[]> = {
  graphic: ['blank', 'afterglow', 'print'],
  motion: ['movie', 'phase'],
}

function AppArt() {
  return (
    <svg viewBox="0 0 200 140" aria-hidden="true">
      <g transform="rotate(-9 79 78)">
        <rect x="42" y="19" width="74" height="142" rx="11" fill="#005048" />
        <path d="M52 34h18m-18 7h32" stroke="#fff" strokeLinecap="round" strokeWidth="3" />
        <rect x="51" y="52" width="56" height="45" rx="4" fill="#efecaa" />
        <circle cx="65" cy="68" r="8" fill="#f87137" />
        <path d="M51 92v-6l17-11 6 2 15-16 18 21v15H56q-5 0-5-5Z" fill="#548369" />
        <path d="M54 108h20m-20 7h38" stroke="#afd4ba" strokeLinecap="round" strokeWidth="3" />
      </g>
      <g transform="rotate(10 127 85)">
        <rect x="88" y="34" width="74" height="140" rx="11" fill="#fffef4" />
        <rect x="98" y="45" width="54" height="42" rx="5" fill="#d7ebc7" />
        <path d="M98 75l15-11 11 4 14-14 14 18v10q0 5-5 5h-44q-5 0-5-5Z" fill="#508767" />
        <path d="M99 84l14-11 15 3 24-13v19q0 5-5 5h-44q-4 0-4-3Z" fill="#005048" />
        <path d="M100 98h29m-29 8h42" stroke="#27716a" strokeWidth="3" strokeLinecap="round" />
        <rect x="98" y="119" width="54" height="13" rx="6.5" fill="#005048" />
      </g>
    </svg>
  )
}

// Draw real starter artwork with the editor renderer. Blank documents show their aspect ratio.
function Artwork({ doc }: { doc: MediaDoc }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [failed, fail] = useState(false)
  useEffect(() => {
    if (!doc.layers.length) return
    let active = true
    prepareMedia(doc)
      .then((images) => {
        const ctx = canvas.current?.getContext('2d')
        if (active && ctx) drawFrame(ctx, doc, Math.min(doc.duration, 1.2), images)
      })
      .catch(() => {
        if (active) fail(true)
      })
    return () => {
      active = false
    }
  }, [doc])
  if (failed) return <small>Preview unavailable</small>
  if (!doc.layers.length)
    return (
      <span className="blankArt" style={{ aspectRatio: doc.width / doc.height }}>
        <Plus />
      </span>
    )
  return <canvas ref={canvas} aria-hidden width={480} height={Math.round((480 * doc.height) / doc.width)} />
}

type PickerProps = { pick: (kind: Kind) => void; create: (doc: MediaDoc) => Promise<void> }

function TypePicker({ pick, create }: PickerProps) {
  const [art] = useState(() => ({
    app: <AppArt />,
    graphic: <Artwork doc={templateDoc('afterglow', 'poster')} />,
    motion: <Artwork doc={templateDoc('phase', 'movie')} />,
  }))
  return (
    <>
      <div className="projectChoices">
        {(['app', 'graphic', 'motion'] as const).map((kind) => (
          <div key={kind}>
            <button data-kind={kind} aria-describedby={'describe-' + kind} onClick={() => pick(kind)}>
              <span className={'projectArt ' + kind} aria-hidden>
                {art[kind]}
              </span>
              <strong>{names[kind]}</strong>
            </button>
            <span id={'describe-' + kind}>{descriptions[kind]}</span>
          </div>
        ))}
      </div>
      <div className="row projectOpenCopy">
        <span>Have a shared graphic or video?</span>
        <MediaImport onImport={create} />
      </div>
    </>
  )
}

type MediaProps = {
  kind: Exclude<Kind, 'app'>
  back: () => void
  close: () => void
  create: (doc: MediaDoc) => Promise<void>
}

function MediaForm({ kind, back, close, create }: MediaProps) {
  const [template, select] = useState(0)
  const [name, rename] = useState<string>()
  const [size, resize] = useState<string>()
  const [busy, wait] = useState(false)
  const [error, fail] = useState<unknown>()
  const samples = useMemo(
    () =>
      starters[kind].map((key) => {
        const doc = templateDoc(key, key)
        if (!size) return doc
        const [width, height] = size.split('x').map(Number)
        return resizeDoc(doc, width, height)
      }),
    [kind, size],
  )
  const selected = samples[template]
  const title = name ?? selected.title
  const format = selected.width + 'x' + selected.height
  const submit = kind === 'graphic' ? 'Create graphic' : 'Create video'

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    if (!title.trim()) return fail('Enter a project name.')
    wait(true)
    fail(undefined)
    try {
      await create({ ...selected, id: crypto.randomUUID(), title: title.trim() })
    } catch (e) {
      fail(e)
      wait(false)
    }
  }

  return (
    <form className="projectSetup" aria-busy={busy} onSubmit={save} onChange={() => fail(undefined)}>
      <div className="projectRoute">
        <button type="button" aria-label="Back to project types" disabled={busy} onClick={back}>
          <ArrowLeft /> Project types
        </button>
        {names[kind]}
      </div>
      <div className="projectFields">
        <label>
          Project name
          <input
            name="title"
            dir="auto"
            required
            maxLength={180}
            disabled={busy}
            value={title}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => rename(e.target.value)}
          />
        </label>
        <label>
          Canvas size
          <select value={format} disabled={busy} onChange={(e) => resize(e.target.value)}>
            {formats.map(([value, label]) => (
              <option key={value} value={value}>
                {label} · {value.replace('x', ' × ')}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="starterGrid" role="group" aria-label="Starting point">
        {samples.map((doc, index) => (
          <button
            key={doc.id}
            type="button"
            disabled={busy}
            aria-pressed={selected === doc}
            onClick={() => {
              select(index)
              fail(undefined)
            }}
          >
            <span className="projectArt" aria-hidden>
              <Artwork doc={doc} />
            </span>
            <span>
              {doc.layers.length ? doc.title : 'Blank'} {selected === doc && <Check />}
            </span>
          </button>
        ))}
      </div>
      <small>
        {kind === 'motion' && 'Starts at 6 seconds, 30 fps. '}
        Open the editor and choose Codex to describe what you want to make.
      </small>
      {!!error && <Problem action={submit} error={error} />}
      <div className="row buttons">
        <button type="button" disabled={busy} onClick={close}>
          Cancel
        </button>
        <button className="primary" disabled={busy}>
          {busy ? 'Creating…' : submit} <ArrowRight />
        </button>
      </div>
    </form>
  )
}

export function NewProject({ close, openMedia, initialKind }: Props) {
  const [kind, pick] = useState(initialKind)
  const container = useRef<HTMLDivElement>(null)
  const previous = useRef<Kind>('app')
  function back() {
    if (kind) previous.current = kind
    pick(undefined)
  }
  async function create(doc: MediaDoc) {
    const saved = await saveMedia(doc, 0)
    if (container.current) openMedia(saved.doc.id)
  }
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const target = kind
        ? 'input[name="name"], input[name="title"]'
        : 'button[data-kind="' + previous.current + '"]'
      container.current?.querySelector<HTMLElement>(target)?.focus()
    })
    return () => cancelAnimationFrame(id)
  }, [kind])
  return (
    <div ref={container} className="newProject">
      {!kind ? (
        <TypePicker pick={pick} create={create} />
      ) : kind === 'app' ? (
        <NewBrief start="create" close={close} changeType={back} />
      ) : (
        <MediaForm kind={kind} create={create} close={close} back={back} />
      )}
    </div>
  )
}
