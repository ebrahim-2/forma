import { useEffect, useState } from 'react'
import { Plus, ArrowRight, Copy, Check, ChevronRight, Inbox } from 'lucide-react'
import { api, when } from './shared'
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
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState(false)
  const prompt =
    '$forma Start the saved local brief ' +
    ticket.id +
    ' using the Forma inbox. ' +
    programs[ticket.mode] +
    ' Check the result in Forma.'
  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt)
      setCopied(true)
      setError(false)
    } catch {
      setError(true)
    }
  }
  return (
    <div className="briefForm">
      <h3 dir="auto">{ticket.name}</h3>
      <p>This brief is saved on this Mac. Send the prompt to Codex to start the design.</p>
      <textarea readOnly onFocus={(e) => e.target.select()} aria-label="Codex request" value={prompt} />
      <div className="row">
        <button className="primary" onClick={copy}>
          {copied ? <Check /> : <Copy />}
          {copied ? 'Copied' : 'Copy for Codex'}
        </button>
        <button onClick={back}>Back</button>
      </div>
      {error && <small role="alert">Select the prompt above and copy it with ⌘C.</small>}
    </div>
  )
}

function SavedBriefs({ select }: { select: (ticket: Ticket) => void }) {
  const [list, setList] = useState<SavedBrief[]>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let current = true
    api('briefs')
      .then((result) => {
        if (current) setList(result!.data)
      })
      .catch(() => {
        if (current) setFailed(true)
      })
    return () => {
      current = false
    }
  }, [])
  if (failed)
    return (
      <p className="problem" role="alert">
        Couldn’t open the inbox. Close and reopen Saved briefs to retry.
      </p>
    )
  if (!list) return <p role="status">Loading briefs…</p>
  if (!list.length) return <p>No saved briefs yet.</p>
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
}: {
  saved: (ticket: Ticket) => void
  cancel: () => void
  standalone?: boolean
}) {
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState<Mode>('new')
  const [sources, list] = useState<{ name: string; id: string; revision: string }[]>([])
  useEffect(() => {
    if (mode === 'new') return
    let active = true
    api('projects')
      .then((result) => {
        if (active && result) list(result.data)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [mode])
  const [error, setError] = useState('')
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
    setError('')
    try {
      const result = await api('intake', values)
      saved(result!.data)
    } catch {
      setBusy(false)
      setError('Couldn’t save this brief. Check your entries and try again.')
    }
  }
  return (
    <form className="briefForm" onSubmit={save} onChange={() => setError('')}>
      {!standalone && <h3>New project brief</h3>}
      <label className="briefHalf">
        Product name
        <input name="name" required maxLength={100} placeholder="Field notes" />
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
        <input name="role" required maxLength={240} placeholder="Birdwatchers on a trail" />
      </label>
      <label>
        What should they be able to do?
        <textarea
          name="task"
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
            {sources.map((p) => (
              <option key={p.id} value={p.id + ' @ ' + p.revision}>
                {p.name}
              </option>
            ))}
          </datalist>
        )}
      </label>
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
      {error && (
        <p className="problem" role="alert">
          {error}
        </p>
      )}
      <div className="row saveBrief">
        <button className="primary" disabled={busy}>
          Save brief <ArrowRight />
        </button>
        <button type="button" disabled={busy} onClick={cancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}

export function NewBrief({ start, close }: { start?: 'create' | 'saved'; close?: () => void } = {}) {
  const [creating, setCreating] = useState(start === 'create')
  const [ticket, setTicket] = useState<Ticket>()
  const [expanded, setExpanded] = useState(false)
  if (ticket)
    return (
      <CodexPrompt ticket={ticket} back={start === 'create' && close ? close : () => setTicket(undefined)} />
    )
  if (start === 'saved') return <SavedBriefs select={setTicket} />
  if (creating)
    return (
      <BriefForm
        standalone={start === 'create'}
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
        New project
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
