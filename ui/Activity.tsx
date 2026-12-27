import { useState } from 'react'
import {
  ArrowRight,
  Check,
  ChevronRight,
  Copy,
  GitBranch,
  MessageSquareText,
  Microscope,
  Route,
  ScanEye,
  SwatchBook,
  Wand2,
} from 'lucide-react'
import type { WorkEntry } from '../src/work-journal'
import { progress } from '../src/pipeline'
import { when, locate, label, type Snapshot, type Pick } from './shared'
import './activity.css'

const labels = {
  research: ['Reference research', Microscope],
  journey: ['User journey', Route],
  concepts: ['Art direction', SwatchBook],
  verification: ['Design audit', ScanEye],
  assessment: ['Visual critique', MessageSquareText],
  expansion: ['Selected journey', GitBranch],
} as const
type Props = { s: Snapshot; present: (p: Pick) => void; go: (tab: string) => void }
function Detail({ entry, s, present }: { entry: WorkEntry } & Omit<Props, 'go'>) {
  const data = entry.data
  function focus(key?: string) {
    if (!key) return null
    return locate(s.project, key).state ? (
      <button className="activityLink" onClick={() => present({ key })}>
        {label(s.project, key)} <ArrowRight />
      </button>
    ) : (
      <small>{key} · earlier version</small>
    )
  }
  const list = (items: string[]) => (
    <ul>
      {items.map((t, i) => (
        <li key={i}>{t}</li>
      ))}
    </ul>
  )
  switch (data.kind) {
    case 'research':
      return (
        <>
          {data.sources.map((a, i) => (
            <section key={i}>
              <b>
                {a.product} · {a.kind}
              </b>
              <p>{a.finding}</p>
              <p>{a.tradeoff}</p>
              <small>{a.source}</small>
            </section>
          ))}
          <h3>Opportunities</h3>
          {list(data.opportunities)}
        </>
      )
    case 'journey':
      return (
        <>
          <b>{data.outcome}</b>
          {list(data.steps)}
          <h3>Risks</h3>
          {list(data.risks)}
          <h3>Acceptance criteria</h3>
          {list(data.acceptance)}
          {data.preserve.length > 0 && (
            <>
              <h3>Keep intact</h3>
              {list(data.preserve)}
            </>
          )}
        </>
      )
    case 'concepts':
      return (
        <>
          {data.alternatives.map((a) => (
            <section key={a.id}>
              <b>{a.approach}</b>
              <p>{a.visual}</p>
              <p>{a.setback}</p>
              {focus(s.project.directions.find((d) => d.id === a.id)?.start)}
            </section>
          ))}
        </>
      )
    case 'verification':
      return (
        <>
          <b>
            {data.counts.error} audit errors · {data.counts.warning} warnings · {data.counts.review} prompts ·{' '}
            {data.counts.excepted} exceptions
          </b>
          {data.issues.map((a, i) => (
            <section key={i}>
              <b>{a.code.replaceAll('-', ' ')}</b>
              <p>{a.detail}</p>
              <p>{a.repair}</p>
              {focus(a.key)}
            </section>
          ))}
          {data.issues.length === 30 && (
            <small>Showing the first 30 findings. Run audit in Codex for details.</small>
          )}
        </>
      )
    case 'assessment':
      return (
        <>
          <b>
            {data.reviewer} · {data.method === 'independent' ? 'Independent pass' : 'Self-review'}
          </b>
          <p>{data.tradeoff}</p>
          {data.findings.map((a, i) => (
            <section key={i}>
              {focus(a.key)}
              <p>{a.evidence}</p>
              <p>{a.action}</p>
            </section>
          ))}
        </>
      )
    case 'expansion':
      return (
        <>
          <b>{data.checked.length} states reviewed</b>
          {data.remaining.length > 0 && (
            <>
              <h3>Remaining</h3>
              {list(data.remaining)}
            </>
          )}
        </>
      )
  }
}
function Continue({ id }: { id: string }) {
  const [state, setState] = useState<'ready' | 'copied' | 'manual'>('ready')
  const text =
    '$forma Resume project ' +
    id +
    ' using run. Read the latest comments, continue the design work and stop at the next human decision.'
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setState('copied')
    } catch {
      setState('manual')
    }
  }
  return (
    <>
      <button type="button" className="border" onClick={copy}>
        {state === 'copied' ? <Check /> : <Copy />}
        {state === 'copied' ? 'Copied for Codex' : 'Copy for Codex'}
      </button>
      {state === 'manual' && (
        <textarea aria-label="Resume prompt" readOnly value={text} onFocus={(e) => e.target.select()} />
      )}
    </>
  )
}

export function Activity({ s, present, go }: Props) {
  const status = progress(s, s.report)
  const p = s.project
  const [limit, setLimit] = useState(10)
  const entries = s.work ?? []
  const picked = p.directions.find((d) => d.id === s.selected)
  return (
    <main className="paper activity">
      <section>
        <header>
          <h1>Codex activity</h1>
          <small>{p.name}</small>
        </header>
        <p className="activityIntro">See what Codex researched, designed and tested for this project.</p>
        <h2>Recent work</h2>
        {entries.length === 0 && (
          <p className="noActivity">
            No updates yet. Continue this project in Codex to see its work here.
          </p>
        )}
        {entries.slice(0, limit).map((entry) => {
          const [title, Icon] = labels[entry.data.kind]
          const n = s.history.length - s.history.findIndex((r) => r.revision === entry.revision)
          return (
            <details key={entry.id} className="workEntry">
              <summary>
                <span className="entryIcon">
                  <Icon size={17} />
                </span>
                <span>
                  <b>{title}</b>
                  <small>
                    v{n} · {when(entry.at)}
                  </small>
                  <span>{entry.data.summary}</span>
                </span>
                <ChevronRight size={16} />
              </summary>
              <div>
                <Detail entry={entry} s={s} present={present} />
              </div>
            </details>
          )
        })}
        {entries.length > limit && <button onClick={() => setLimit(limit + 10)}>Show earlier work</button>}
      </section>
      <aside>
        <div className="nextWork" aria-live="polite">
          <span className="workLabel">
            <Wand2 size={16} />
            {status.waiting ? 'Your decision' : 'Next step'}
          </span>
          <h2>{status.title}</h2>
          <p>{status.description}</p>
          {status.waiting ? (
            <button className="primary" onClick={() => go('Directions')}>
              Review design <ArrowRight />
            </button>
          ) : (
            status.phase !== 'history' && <Continue id={p.id} />
          )}
        </div>
        <h2>Review decisions</h2>
        <div className="workChoice">
          <span>{picked ? <Check /> : '1'}</span>
          <div>
            <b>Design direction</b>
            <p>{picked?.name ?? 'Awaiting selection'}</p>
          </div>
        </div>
        <div className="workChoice">
          <span>{s.handoffApproved ? <Check /> : '2'}</span>
          <div>
            <b>Handoff approval</b>
            <p>{s.handoffApproved ? 'Approved for this version' : 'Pending for this version'}</p>
          </div>
        </div>
        {!status.waiting && status.phase !== 'history' && (
          <small>Paste the copied request into a Codex chat to continue.</small>
        )}
      </aside>
    </main>
  )
}
