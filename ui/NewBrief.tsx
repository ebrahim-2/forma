import { useEffect, useState } from 'react'
import { Plus, ArrowRight, Copy, Check, ChevronRight, Inbox } from 'lucide-react'
import { api, when } from './shared'
import './brief.css'

type SavedBrief = {
  id: string
  name: string
  at: string
  role: string
  task: string
  platforms: string[]
  mode: string
}
type Ticket = Pick<SavedBrief, 'id' | 'name'>
const platforms = ['Web', 'iOS', 'Android', 'macOS']

function CodexPrompt({ ticket, back }: { ticket: Ticket; back: () => void }) {
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState(false)
  const prompt =
    '$forma Start the saved local brief ' +
    ticket.id +
    ' using the Forma inbox. Read the task, develop the requirements and design directions, then check them in Forma.'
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

function BriefForm({ saved, cancel }: { saved: (ticket: Ticket) => void; cancel: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const form = new FormData(e.currentTarget)
    const values = { ...Object.fromEntries(form), platforms: form.getAll('platforms') }
    if (['name', 'role', 'task'].some((k) => !String(form.get(k)).trim()))
      return setError('Enter a product name, audience and task.')
    if (!values.platforms.length) return setError('Choose at least one platform.')
    setBusy(true)
    setError('')
    try {
      const result = await api('intake', values)
      saved({ id: result!.data.id, name: String(form.get('name')).trim() })
    } catch {
      setBusy(false)
      setError('Couldn’t save this brief. Check your entries and try again.')
    }
  }
  return (
    <form className="briefForm" onSubmit={save} onChange={() => setError('')}>
      <h3>New project brief</h3>
      <label>
        Product name
        <input name="name" required maxLength={100} placeholder="Field notes" />
      </label>
      <label>
        What are we designing?
        <select name="mode">
          <option value="new">New product</option>
          <option value="redesign">Redesign</option>
          <option value="enhance">Focused improvement</option>
        </select>
      </label>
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
      <div className="row">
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

export function NewBrief() {
  const [creating, setCreating] = useState(false)
  const [ticket, setTicket] = useState<Ticket>()
  const [expanded, setExpanded] = useState(false)
  if (ticket) return <CodexPrompt ticket={ticket} back={() => setTicket(undefined)} />
  if (creating)
    return (
      <BriefForm
        cancel={() => setCreating(false)}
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
