import { useEffect, useRef, useState } from 'react'
import { Plus, ArrowLeft, ArrowRight, Copy, Check, ChevronRight, Inbox } from 'lucide-react'
import { api, when } from './shared'
import { Loading, Problem } from './Feedback'
import './brief.css'

const programs = {
  new: 'Map the journey and compare three playable approaches with the same recovery task.',
  redesign:
    'Inspect the current experience and preserve the agreed behaviors. Compare alternatives with the baseline.',
  enhance:
    'Prepare one scoped change. Compare the affected states with the baseline and check the rest for regressions.',
}
type Mode = keyof typeof programs
type SavedBrief = {
  id: string
  name: string
  at: string
  role: string
  task: string
  platforms: string[]
  mode: Mode
}
type Ticket = Pick<SavedBrief, 'id' | 'name' | 'mode'>
const platforms = ['Web', 'iOS', 'Android', 'macOS']

function CodexPrompt({ ticket, back }: { ticket: Ticket; back: () => void }) {
  const request = useRef<HTMLTextAreaElement>(null)
  const [state, setState] = useState<'ready' | 'copying' | 'copied' | 'denied' | 'failed'>('ready')
  const prompt =
    '$forma Start the saved local brief ' +
    ticket.id +
    ' using the Forma inbox. ' +
    programs[ticket.mode] +
    ' Check the result in Forma.'
  async function copy() {
    setState('copying')
    try {
      await navigator.clipboard.writeText(prompt)
      setState('copied')
    } catch (error) {
      setState(error instanceof DOMException && error.name === 'NotAllowedError' ? 'denied' : 'failed')
      request.current?.focus()
      request.current?.select()
    }
  }
  return (
    <div className="briefForm">
      <h3 dir="auto">{ticket.name}</h3>
      <p role="status">
        {state === 'copied'
          ? 'Copied. Paste this request into a new Codex chat to start the design.'
          : 'Brief saved locally. Copy this request into a new Codex chat to start the design.'}
      </p>
      <textarea ref={request} readOnly onFocus={(e) => e.target.select()} aria-label="Codex request" value={prompt} />
      <div className="row">
        <button className="primary" disabled={state === 'copying'} onClick={copy}>
          {state === 'copied' ? <Check /> : <Copy />}
          {state === 'copied' ? 'Copied' : state === 'copying' ? 'Copying…' : 'Copy for Codex'}
        </button>
        <button onClick={back}>Back</button>
      </div>
      {(state === 'denied' || state === 'failed') && (
        <small className="briefCopyError" role="alert">
          {state === 'denied' ? 'Clipboard access was denied.' : 'Couldn’t copy automatically.'}
          {' '}Copy the selected request with ⌘C or Ctrl+C.
        </small>
      )}
      <details className="briefSetup">
        <summary>Connecting Forma to Codex on Mac</summary>
        <p>
          In the Forma source folder, run <strong>Connect Forma.command</strong> once. Keep the folder
          in place and start a new Codex chat. Type <strong>$forma</strong> to find the skill.
        </p>
      </details>
    </div>
  )
}

function useBriefList<T>(source: 'briefs' | 'projects', enabled = true) {
  const [list, setList] = useState<T[]>()
  const [failure, setFailure] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!enabled) return
    let current = true
    setFailure('')
    api(source)
      .then((result) => {
        if (current) setList(result!.data)
      })
      .catch((error) => {
        if (current) setFailure(String(error))
      })
    return () => {
      current = false
    }
  }, [source, attempt, enabled])
  return { list, failure, retry: () => setAttempt((value) => value + 1) }
}

type InboxProps = { select: (ticket: Ticket) => void; create?: () => void }

function SavedBriefs({ select, create }: InboxProps) {
  const { list, failure, retry } = useBriefList<SavedBrief>('briefs')
  if (failure) return <Problem error={failure} action="Load saved briefs" retry={retry} />
  if (!list) return <Loading label="Loading briefs" layout="rows" />
  if (!list.length)
    return (
      <div className="briefEmpty">
        <Inbox />
        <strong>No saved briefs yet.</strong>
        <p>Save your idea here to start a project with Codex later.</p>
        {create && <button className="border" onClick={create}><Plus /> Create a brief</button>}
      </div>
    )
  return (
    <div className="briefList">
      {list.map((item) => (
        <button className="listLink" key={item.id} onClick={() => select(item)}>
          <span>
            <strong dir="auto">{item.name}</strong>
            <small dir="auto">{item.task}</small>
            <small>
              {when(item.at)} ·{' '}
              {platforms.filter((p) => item.platforms.includes(p.toLowerCase())).join(' · ')}
            </small>
          </span>
          <ChevronRight />
        </button>
      ))}
    </div>
  )
}

function BriefForm({
  saved,
  cancel,
  standalone,
  changeType,
}: {
  saved: (ticket: Ticket) => void
  cancel: () => void
  standalone?: boolean
  changeType?: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState<Mode>('new')
  const sources = useBriefList<{ name: string; id: string; revision: string }>('projects', mode !== 'new')
  const [failure, setFailure] = useState('')
  const [error, setError] = useState('')
  const saveFailure = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (failure || error) saveFailure.current?.scrollIntoView({ block: 'nearest' })
  }, [failure, error])
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const form = new FormData(e.currentTarget)
    for (const key of ['baseline', 'focus', 'preserve']) {
      if (!String(form.get(key) ?? '').trim()) form.delete(key)
    }
    const values = { ...Object.fromEntries(form), platforms: form.getAll('platforms') }
    if (['name', 'role', 'task'].some((k) => !String(form.get(k)).trim()))
      return setError('Enter a product name, audience and task.')
    if (!values.platforms.length) return setError('Choose at least one platform.')
    setBusy(true)
    setFailure('')
    setError('')
    try {
      const result = await api('intake', values)
      saved(result!.data)
    } catch (error) {
      setBusy(false)
      setFailure(String(error))
    }
  }
  return (
    <form
      className="briefForm"
      onSubmit={save}
      aria-busy={busy}
      onChange={() => {
        setError('')
        setFailure('')
      }}
    >
      {!standalone && <h3>New project brief</h3>}
      {changeType && (
        <div className="projectRoute">
          <button type="button" aria-label="Back to project types" disabled={busy} onClick={changeType}>
            <ArrowLeft /> Project types
          </button>
          App design
        </div>
      )}
      <label className="briefHalf">
        Product name
        <input name="name" dir="auto" required maxLength={100} placeholder="Field notes" />
      </label>
      <label className="briefHalf">
        What are we designing?
        <select name="mode" value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
          <option value="new">New product</option>
          <option value="redesign">Redesign</option>
          <option value="enhance">Focused improvement</option>
        </select>
      </label>
      <small className="briefRoute">
        {
          {
            new: 'Codex will explore three ways to design the product.',
            redesign: 'Codex will compare new designs with the current one.',
            enhance: 'Codex will focus on one change and check the rest of the design.',
          }[mode]
        }
      </small>
      <label>
        Who will use it?
        <input name="role" dir="auto" required maxLength={240} placeholder="Birdwatchers on a trail" />
      </label>
      <label>
        What should they be able to do?
        <textarea
          name="task"
          dir="auto"
          required
          maxLength={6000}
          placeholder="Capture sightings quickly, even without a signal…"
        />
      </label>
      {mode === 'enhance' && (
        <label>
          Change only
          <input
            name="focus"
            dir="auto"
            maxLength={500}
            placeholder="Booking recovery · list of available tables"
          />
        </label>
      )}
      <label>
        {mode === 'new' ? 'Reference or inspiration' : 'Current experience'}
        <input
          name="baseline"
          dir="auto"
          maxLength={1000}
          list="briefSources"
          placeholder={
            mode === 'new' ? 'Optional reference for Codex' : 'Existing project, build or source reference'
          }
        />
        {mode !== 'new' && (
          <datalist id="briefSources">
            {sources.list?.map((p) => (
              <option key={p.id} value={p.id + ' @ ' + p.revision}>
                {p.name}
              </option>
            ))}
          </datalist>
        )}
      </label>
      {mode !== 'new' && sources.failure && (
        <>
          <Problem error={sources.failure} action="Load project suggestions" retry={sources.retry} />
          <small>You can still type a project name or link above.</small>
        </>
      )}
      {mode !== 'new' && (
        <label>
          What must stay intact?
          <textarea
            className="briefConstraints"
            name="preserve"
            maxLength={2000}
            dir="auto"
            placeholder="One per line, such as guest details or keyboard navigation"
          />
        </label>
      )}
      <fieldset>
        <legend>Platforms</legend>
        {platforms.map((v) => (
          <label key={v}>
            <input type="checkbox" name="platforms" value={v.toLowerCase()} defaultChecked={v === 'Web'} />
            {v}
          </label>
        ))}
      </fieldset>
      {(error || failure) && (
        <div className="saveFailure" ref={saveFailure}>
          {error ? <p className="problem" role="alert">{error}</p> : <Problem error={failure} action="Save brief" />}
        </div>
      )}
      <div className="row saveBrief">
        <button className="primary" disabled={busy}>
          {busy ? 'Saving…' : <>Save brief <ArrowRight /></>}
        </button>
        <button type="button" disabled={busy} onClick={cancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}

type Props = { start?: 'create' | 'saved'; close?: () => void; create?: () => void; changeType?: () => void }

export function NewBrief({ start, close, create, changeType }: Props = {}) {
  const [creating, setCreating] = useState(start === 'create')
  const [ticket, setTicket] = useState<Ticket>()
  const [expanded, setExpanded] = useState(false)
  if (ticket)
    return (
      <CodexPrompt ticket={ticket} back={start === 'create' && close ? close : () => setTicket(undefined)} />
    )
  if (start === 'saved') return <SavedBriefs select={setTicket} create={create} />
  if (creating)
    return (
      <BriefForm
        standalone={start === 'create'}
        changeType={changeType}
        cancel={close ?? (() => setCreating(false))}
        saved={(item) => {
          setCreating(false)
          setTicket(item)
        }}
      />
    )
  return (
    <div className="briefActions">
      <button className="border" onClick={() => setCreating(true)}>
        <Plus />
        New app brief
      </button>
      <details open={expanded} onToggle={(e) => setExpanded(e.currentTarget.open)}>
        <summary>
          <Inbox />
          Saved briefs
          <ChevronRight />
        </summary>
        {expanded && <SavedBriefs select={setTicket} />}
      </details>
    </div>
  )
}
