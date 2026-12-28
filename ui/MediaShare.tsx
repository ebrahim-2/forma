import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, FileDown, FileUp, MessageSquare, UsersRound } from 'lucide-react'
import { Layer } from './shared'
import { readMedia, reveal, message } from './media-library'
import { desktop } from './transport'
import { parseMedia, type MediaDoc } from '../src/media-model'
import { drawFrame, prepareMedia } from '../src/media-render'
import {
  localBranch,
  decodeShare,
  encodeShare,
  maxShareBytes,
  planShare,
  type ShareChoice,
  type SharePlan,
} from '../src/media-share'
import './media-share.css'

type Props = {
  doc: MediaDoc
  version: number
  disabled?: boolean
  seconds: number
  layerId?: string
  onJump: (seconds: number, layerId?: string) => void
  onChange: (doc: MediaDoc) => void
  onExport: (name: string, blob: Blob) => Promise<string>
}

function timestamp(seconds: number) {
  const ticks = Math.round(seconds * 100)
  return Math.floor(ticks / 6000) + ':' + ((ticks % 6000) / 100).toFixed(2).padStart(5, '0')
}
const count = (n: number, word: string) => n + ' ' + word + (n === 1 ? '' : 's')

function PickFile({
  children,
  disabled,
  choose,
}: {
  children: ReactNode
  disabled?: boolean
  choose: (file: File) => void
}) {
  const file = useRef<HTMLInputElement>(null)
  return (
    <>
      <input
        hidden
        type="file"
        ref={file}
        accept=".json,application/json"
        onChange={(event) => {
          const chosen = event.target.files?.[0]
          event.target.value = ''
          if (chosen) choose(chosen)
        }}
      />
      <button className="border" disabled={disabled} onClick={() => file.current?.click()}>
        <FileUp /> {children}
      </button>
    </>
  )
}

async function readFile(file: File) {
  if (file.size > maxShareBytes) throw Error('Choose a Forma copy up to 10 MB.')
  return file.text()
}

function Thumbnail({ doc, seconds }: { doc: MediaDoc; seconds: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [failed, fail] = useState(false)
  useEffect(() => {
    let active = true
    fail(false)
    prepareMedia(doc)
      .then((images) => {
        const ctx = canvas.current?.getContext('2d')
        if (active && ctx) drawFrame(ctx, doc, Math.min(seconds, doc.duration), images)
      })
      .catch(() => {
        if (active) fail(true)
      })
    return () => {
      active = false
    }
  }, [doc, seconds])
  return (
    <div className="msThumb">
      {failed ? (
        <small>Preview unavailable</small>
      ) : (
        <canvas
          ref={canvas}
          aria-label={doc.title}
          width={Math.max(1, Math.round((360 * doc.width) / Math.max(doc.width, doc.height)))}
          height={Math.max(1, Math.round((360 * doc.height) / Math.max(doc.width, doc.height)))}
        />
      )}
    </div>
  )
}

export function MediaImport({ onImport }: { onImport: (doc: MediaDoc) => Promise<void> }) {
  const [candidate, set] = useState<MediaDoc>()
  const [duplicate, fork] = useState(false)
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  function close() {
    if (busy) return
    warn('')
    set(undefined)
    fork(false)
  }
  async function open(file?: File) {
    wait(true)
    warn('')
    try {
      if (file) set(await decodeShare(await readFile(file)))
      else if (candidate) {
        await onImport(duplicate ? localBranch(candidate) : candidate)
        set(undefined)
      }
    } catch (e) {
      if (candidate && /conflict/i.test(message(e))) {
        fork(true)
        warn(
          'This design is already here. Save a local branch to edit independently, or open the original and choose Share, then Review a copy.',
        )
      } else warn(message(e))
    } finally {
      wait(false)
    }
  }

  return (
    <>
      <PickFile choose={open} disabled={busy}>
        Open a copy
      </PickFile>
      {(candidate || error) && (
        <Layer title="Open shared copy" close={close}>
          {candidate && (
            <>
              <Thumbnail doc={candidate} seconds={candidate.duration / 2} />
              <h3 dir="auto">{candidate.title}</h3>
              <small>
                {candidate.width} × {candidate.height} · {count(candidate.layers.length, 'layer')} ·{' '}
                {count(candidate.notes.length, 'note')}
              </small>
              <p>Save an editable copy on this device. Nothing syncs automatically.</p>
            </>
          )}
          {error && (
            <p className="msError" role="alert">
              {error}
            </p>
          )}
          <div className="row buttons">
            <button disabled={busy} onClick={close}>
              Cancel
            </button>
            {candidate ? (
              <button className="primary" disabled={busy} onClick={() => open()}>
                {duplicate ? 'Save a local branch' : 'Save to library'}
              </button>
            ) : (
              <PickFile choose={open} disabled={busy}>
                Choose another file
              </PickFile>
            )}
          </div>
        </Layer>
      )}
    </>
  )
}

type Review = { plan: SharePlan; version: number }

function Comparison({
  review,
  doc,
  seconds,
  version,
  cancel,
  apply,
  disabled,
}: {
  review: Review
  cancel: () => void
  apply: (doc: MediaDoc) => void
} & Pick<Props, 'doc' | 'seconds' | 'version' | 'disabled'>) {
  const [choices, set] = useState<Record<number, ShareChoice>>({})
  const [error, warn] = useState('')
  const [offset, page] = useState(0)
  const pageSize = 30
  const { plan } = review
  const { changes, commonVersion, incoming } = plan
  const stale = review.version !== version
  const pending = changes.filter((row, i) => row.conflict && !choices[i]).length
  const accept = changes.filter(
    (row, i) => choices[i] === 'incoming' || (!choices[i] && !row.conflict),
  ).length

  function merge() {
    try {
      apply(plan.apply(choices))
    } catch (e) {
      warn(
        'Those edits cannot be combined. ' +
          (e instanceof Error && e.name !== 'ZodError'
            ? e.message
            : 'Check layer limits and clip lengths, then adjust your choices.'),
      )
    }
  }

  return (
    <div className="msReview">
      <div className="msCompare">
        <Thumbnail doc={doc} seconds={seconds} />
        <Thumbnail doc={incoming} seconds={seconds} />
        <strong>Your design · v{version}</strong>
        <strong>
          Incoming · <bdi>{incoming.title}</bdi>
        </strong>
      </div>
      <p role="status">
        {!changes.length
          ? 'No new edits in this copy.'
          : (commonVersion
              ? 'Compared with your saved version ' + commonVersion + '. '
              : 'No shared version could be verified. Choose each change manually. ') +
            (pending
              ? count(pending, 'choice') + ' left out of ' + count(changes.length, 'change') + '.'
              : count(accept, 'change') + ' selected.')}
      </p>
      {changes.length > 0 && (
        <div className="msChanges" aria-label="Changes to review" role="region" key={offset}>
          {changes.slice(offset, offset + pageSize).map((row, index) => {
            const i = offset + index
            return (
              <fieldset key={i}>
                <legend>
                  <bdi>{row.label}</bdi>
                  {row.conflict && !choices[i] && <b>Choose one</b>}
                </legend>
                <div>
                  {(['mine', 'incoming'] as const).map((key) => (
                    <label key={key}>
                      <input
                        type="radio"
                        name={'change-' + i}
                        value={key}
                        aria-label={(key === 'mine' ? 'Keep mine' : 'Use incoming') + ' · ' + row.label}
                        checked={(choices[i] ?? (row.conflict ? undefined : 'incoming')) === key}
                        onChange={() => {
                          warn('')
                          set({ ...choices, [i]: key })
                        }}
                      />
                      {/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(row[key]) && (
                        <span aria-hidden className="msSwatch" style={{ backgroundColor: row[key] }} />
                      )}
                      <bdi>{row[key]}</bdi>
                    </label>
                  ))}
                </div>
              </fieldset>
            )
          })}
        </div>
      )}
      {changes.length > pageSize && (
        <div className="row">
          <button disabled={!offset} onClick={() => page(offset - pageSize)}>
            Previous
          </button>
          <small>
            {offset + 1}–{Math.min(offset + pageSize, changes.length)} of {changes.length}
          </small>
          <button disabled={offset + pageSize >= changes.length} onClick={() => page(offset + pageSize)}>
            Next
          </button>
        </div>
      )}
      {(error || stale) && (
        <p className="msError" role="alert">
          {stale ? 'Your design changed. Review the file again.' : error}
        </p>
      )}
      <div className="row buttons">
        <button className="border" onClick={cancel}>
          Back
        </button>
        {!!changes.length && (
          <button className="primary" disabled={disabled || stale || !!pending || !accept} onClick={merge}>
            Apply changes
          </button>
        )}
      </div>
    </div>
  )
}

export function MediaShare({ doc, version, disabled, seconds, layerId, onChange, onExport, onJump }: Props) {
  const [open, show] = useState(false)
  const [review, setReview] = useState<Review>()
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const [saved, report] = useState('')
  const [name, author] = useState('')
  const [draft, edit] = useState('')
  const layer = doc.layers.find((item) => item.id === layerId)
  const unresolved = doc.notes.filter((note) => !note.resolved).length
  const anchor = [doc.duration ? timestamp(seconds) : '', layer ? layer.name : 'Whole design']
    .filter(Boolean)
    .join(' · ')

  function close() {
    if (busy) return
    show(false)
    setReview(undefined)
    report('')
    warn('')
  }
  async function exchange(file?: File) {
    wait(true)
    warn('')
    report('')
    try {
      if (file) {
        const text = await readFile(file)
        const plan = await planShare(doc, text, async (version) => {
          try {
            return (await readMedia(doc.id, version)).doc
          } catch (e) {
            if (/not found/i.test(message(e))) return
            throw e
          }
        })
        setReview({ plan, version })
      } else {
        const data = await encodeShare(doc, version)
        report(await onExport(doc.id + '.forma.json', new Blob([data], { type: 'application/json' })))
      }
    } catch (e) {
      warn(message(e))
    } finally {
      wait(false)
    }
  }

  function add() {
    const note = {
      id: crypto.randomUUID(),
      author: name.trim(),
      text: draft.trim(),
      time: Number(seconds.toFixed(4)),
      layerId: layer?.id,
      created: Date.now(),
      resolved: false,
    }
    try {
      onChange(parseMedia({ ...doc, notes: [...doc.notes, note] }))
      edit('')
      warn('')
      report('')
    } catch {
      warn('Could not add the note. Check the design size and 500-note limit.')
    }
  }

  return (
    <>
      <button
        className="border"
        aria-label="Share"
        aria-description={count(unresolved, 'open note')}
        disabled={disabled}
        onClick={() => show(true)}
      >
        <UsersRound /> Share {unresolved > 0 && <span className="msCount">{unresolved}</span>}
      </button>
      {open && (
        <Layer title={review ? 'Review a copy' : 'Share and review'} close={close} wide>
          {review ? (
            <Comparison
              review={review}
              doc={doc}
              seconds={seconds}
              version={version}
              disabled={disabled}
              cancel={() => setReview(undefined)}
              apply={(value) => {
                onChange(value)
                close()
              }}
            />
          ) : (
            <div className="msColumns">
              <div className="msFile">
                <Thumbnail doc={doc} seconds={seconds} />
                <h3 dir="auto">{doc.title}</h3>
                <small>
                  Version {version} · {count(doc.layers.length, 'layer')} · {count(doc.notes.length, 'note')}
                </small>
                <p>
                  Send a teammate one editable file. It includes images, hidden layers and notes. Earlier
                  versions stay here.
                </p>
                <button className="primary" disabled={busy || disabled} onClick={() => exchange()}>
                  <FileDown /> Export a copy
                </button>
                <PickFile choose={exchange} disabled={busy || disabled}>
                  Review a copy
                </PickFile>
                <p>They can open it in Forma and send their edits back. You choose which changes to keep.</p>
                {busy && <small role="status">Preparing copy…</small>}
                {saved && <small role="status">{desktop ? 'Saved to ' + saved : saved}</small>}
                {saved && desktop && (
                  <button
                    className="link"
                    onClick={() => {
                      reveal(saved).catch((e) => warn(message(e)))
                    }}
                  >
                    Show in Finder
                  </button>
                )}
              </div>
              <div className="msNotes">
                <h3>
                  <MessageSquare /> Notes <small>{unresolved} open</small>
                </h3>
                <input
                  aria-label="Your name"
                  autoComplete="off"
                  placeholder="Your name"
                  dir="auto"
                  maxLength={180}
                  value={name}
                  onChange={(e) => author(e.target.value)}
                />
                <textarea
                  aria-label="Note"
                  placeholder="Leave a note for your teammate"
                  dir="auto"
                  maxLength={4000}
                  value={draft}
                  onChange={(e) => edit(e.target.value)}
                />
                <div className="row">
                  <small dir="auto">{anchor}</small>
                  <button
                    className="border"
                    disabled={!name.trim() || !draft.trim() || disabled || busy}
                    onClick={add}
                  >
                    Add note
                  </button>
                </div>
                <div className="msThread">
                  {!doc.notes.length && <p>Notes stay on this device until you export a copy.</p>}
                  {doc.notes
                    .slice()
                    .reverse()
                    .map((n) => {
                      const target = doc.layers.find((item) => item.id === n.layerId)
                      const location = target?.name ?? (n.layerId ? 'Removed layer' : 'Whole design')
                      return (
                        <article key={n.id}>
                          <div className="row">
                            <strong dir="auto">{n.author}</strong>
                            <button
                              disabled={disabled || busy}
                              onClick={() => {
                                report('')
                                onChange({
                                  ...doc,
                                  notes: doc.notes.map((m) =>
                                    n.id === m.id ? { ...m, resolved: !m.resolved } : m,
                                  ),
                                })
                              }}
                            >
                              {n.resolved ? (
                                <>
                                  <Check /> Reopen
                                </>
                              ) : (
                                'Resolve'
                              )}
                            </button>
                          </div>
                          <p dir="auto">{n.text}</p>
                          <button
                            className="link"
                            disabled={busy}
                            onClick={() => {
                              onJump(Math.min(n.time, doc.duration), target?.id)
                              close()
                            }}
                          >
                            {doc.duration > 0 && timestamp(n.time)} <bdi>{location}</bdi>
                          </button>
                        </article>
                      )
                    })}
                </div>
              </div>
            </div>
          )}
          {error && (
            <p role="alert" className="msError">
              {error}
            </p>
          )}
        </Layer>
      )}
    </>
  )
}
