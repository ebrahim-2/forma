import { useMemo, useState } from 'react'
import {
  ArrowUpRight,
  ArrowRight,
  Check,
  ChevronRight,
  ClipboardCheck,
  MessageSquarePlus,
  Scan,
  TriangleAlert,
} from 'lucide-react'
import { readiness, explain, indexProduct } from '../src/intelligence'
import { label, locate, Layer, type Snapshot, type Pick } from './shared'
import type { Project, Anchor } from '../src/types'
import './product.css'

type Props = { s: Snapshot; present: (point: Pick) => void; comment: (anchor: Anchor) => void }
const modes = { new: 'New product', redesign: 'Redesign', enhance: 'Focused improvement' }

function Targets({ p, keys, present }: { p: Project; keys: string[]; present: Props['present'] }) {
  return (
    <div className="scopeLinks">
      {keys.map((k) => {
        const { dir, state } = locate(p, k)
        return state ? (
          <button key={k} onClick={() => present({ key: k })}>
            {dir?.name} / {state.name}
            <ArrowUpRight />
          </button>
        ) : (
          <small key={k}>Missing state · {k}</small>
        )
      })}
    </div>
  )
}

function ProjectNotes({ s, present, comment }: Props) {
  const p = s.project,
    info = p.product
  const references = info?.references ?? []
  const discovery = p.directions.length === 1 && p.directions[0].id === 'discovery'
  const badge = discovery ? 'Project brief' : info && modes[info.mode]
  return (
    <section className="explanation">
      <header>
        <h1 dir="auto">{discovery ? p.name : 'Project brief'}</h1>
        {badge && <span className="badge">{badge}</span>}
      </header>
      <p className="summary">{p.brief}</p>
      {info && (
        <dl className="productDetails">
          <dt>Audience</dt>
          <dd>{info.audience}</dd>
          <dt>Outcome</dt>
          <dd>{info.outcome}</dd>
          {info.baseline && (
            <>
              <dt>Starting point</dt>
              <dd dir="auto">{info.baseline}</dd>
            </>
          )}
          {info.focus && (
            <>
              <dt>Change only</dt>
              <dd dir="auto">{info.focus}</dd>
            </>
          )}
          <dt>Art direction</dt>
          <dd>{info.thesis}</dd>
        </dl>
      )}
      {info?.preserve?.length ? (
        <>
          <h2>Keep unchanged</h2>
          <ul>
            {info.preserve.map((v) => (
              <li key={v}>{v}</li>
            ))}
          </ul>
        </>
      ) : null}
      {info?.requirements?.length ? (
        <>
          <h2>Requirements</h2>
          {info.requirements.map((r) => (
            <details className="specLine" key={r.id}>
              <summary>
                <ChevronRight />
                <span>{r.statement}</span>
              </summary>
              <div>
                <h3>How to verify</h3>
                <p>{r.acceptance}</p>
                {references
                  .filter((x) => r.sources?.includes(x.id))
                  .map((ref) => (
                    <p key={ref.id}>
                      <b className="refKind">{ref.kind}</b> · {ref.insight}
                    </p>
                  ))}
                <Targets p={p} keys={r.targets} present={present} />
                {r.targets[0] && locate(p, r.targets[0]).state && (
                  <button
                    className="link"
                    onClick={() => comment({ key: r.targets[0], excerpt: r.statement.slice(0, 300) })}
                  >
                    <MessageSquarePlus />
                    Discuss this requirement
                  </button>
                )}
              </div>
            </details>
          ))}
        </>
      ) : null}
      {info?.decisions?.length ? (
        <>
          <h2>Decisions</h2>
          {info.decisions.map((d) => (
            <details className="specLine" key={d.id}>
              <summary>
                <ChevronRight />
                {d.choice}
              </summary>
              <div>
                <p>{d.reason}</p>
                {d.rejected && <p>Alternative considered · {d.rejected}</p>}
                <Targets p={p} keys={d.targets} present={present} />
              </div>
            </details>
          ))}
        </>
      ) : null}
      {p.decisions?.length ? (
        <>
          <h2>Design rules</h2>
          <ul>
            {p.decisions.map((d, i) => (
              <li key={i}>{d}</li>
            ))}
          </ul>
        </>
      ) : null}
      {!!references.length && (
        <>
          <h2>Research and assumptions</h2>
          {references.map((r) => (
            <div className="reference" key={r.id}>
              <span className="refKind">{r.kind}</span>
              <p>{r.insight}</p>
              {r.source && <small>{r.source}</small>}
            </div>
          ))}
        </>
      )}
      {!!info?.platforms && (
        <>
          <h2>Platform guidelines</h2>
          <dl className="productDetails">
            {Object.entries(info.platforms).map(([platform, note]) => (
              <div key={platform}>
                <dt>{platform}</dt>
                <dd>{note}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  )
}

function Readiness({ s, present }: PickProps) {
  const p = s.project
  const audit = useMemo(() => readiness(p), [p])
  const graph = useMemo(() => indexProduct(p), [p])
  const open = s.comments.filter((c) => !c.resolved)
  const checked = new Set(s.report?.cases.map((c) => c.key))
  const previewProblems = s.report?.findings ?? []
  return (
    <aside className="reviewNotes">
      <h2>
        <ClipboardCheck />
        Design review
      </h2>
      <div className="evidenceSummary">
        <span>
          <b>{p.screens.length}</b> screens
        </span>
        <span>
          <b>{graph.nodes.size}</b> states
        </span>
        <span>
          <b>{open.length}</b> open comments
        </span>
      </div>
      <h3>Brief review</h3>
      {audit.ready && (
        <p className="finished">
          <Check />
          Key decisions are recorded
        </p>
      )}
      {audit.findings.map((finding, i) => {
        const key = finding.key
        return (
          <div key={i} className="finding">
            {finding.level === 'gap' ? <TriangleAlert /> : <Scan />}
            <div>
              <p>{finding.message}</p>
              {key && graph.nodes.has(key) && (
                <button className="link" onClick={() => present({ key })}>
                  {label(p, key)}
                  <ArrowUpRight />
                </button>
              )}
            </div>
          </div>
        )
      })}
      <h3>Preview checks</h3>
      <p>
        {checked.size} of {graph.nodes.size} states checked.{' '}
        {previewProblems.length ? previewProblems.length + ' findings.' : ''}
      </p>
      {previewProblems.slice(0, 5).map((f, i) => (
        <div key={i} className="finding">
          <TriangleAlert />
          <div>
            <p>{f.message}</p>
            {f.key && graph.nodes.has(f.key) && (
              <button className="link" onClick={() => present({ key: f.key! })}>
                Inspect
                <ArrowUpRight />
              </button>
            )}
          </div>
        </div>
      ))}
      {p.scenarios?.length ? (
        <>
          <h3>Try these tasks</h3>
          <ol>
            {p.scenarios.map((task, i) => (
              <li key={i}>{task}</li>
            ))}
          </ol>
        </>
      ) : null}
      {p.directions.length > 0 && (
        <>
          <h3>Explore the alternatives</h3>
          {p.directions.map((d) => (
            <button className="listLink" key={d.id} onClick={() => present({ key: d.start })}>
              <span>
                {d.name}
                <small>{d.rationale}</small>
              </span>
              <ArrowRight />
            </button>
          ))}
        </>
      )}
    </aside>
  )
}
type PickProps = { s: Snapshot; present: Props['present'] }

export function Product(props: Props) {
  return (
    <main className="paper product">
      <ProjectNotes {...props} />
      <Readiness {...props} />
    </main>
  )
}

export function Why({ s, live, present, comment }: Props & { live: string }) {
  const [open, toggle] = useState(false)
  const p = s.project
  const reason = useMemo(() => explain(p, live), [p, live])
  const { dir, state } = locate(p, live)
  return (
    <>
      <button className="listLink link" onClick={() => toggle(true)}>
        Why this state?
        <ChevronRight />
      </button>
      {open && (
        <Layer title={label(p, live)} close={() => toggle(false)}>
          <p>{state?.goal}</p>
          {dir && dir.rationale !== state?.goal && (
            <>
              <h3>{dir.name}</h3>
              <p>{dir.rationale}</p>
            </>
          )}
          {!reason.requirements.length && !reason.decisions.length && (
            <p className="highlight">No requirement or decision is linked directly to this state yet.</p>
          )}
          {reason.requirements.map((r) => (
            <article key={r.id}>
              <b>{r.statement}</b>
              <h3>How to verify</h3>
              <p>{r.acceptance}</p>
            </article>
          ))}
          {reason.decisions.map((d) => (
            <article key={d.id}>
              <b>{d.choice}</b>
              <p>{d.reason}</p>
              {d.rejected && <small>Alternative considered · {d.rejected}</small>}
            </article>
          ))}
          {reason.references.map((r) => (
            <article key={r.id}>
              <b className="refKind">{r.kind}</b>
              <p>{r.insight}</p>
              {r.source && <small>{r.source}</small>}
            </article>
          ))}
          {!!reason.incoming.length && (
            <>
              <h3>Where it comes from</h3>
              {reason.incoming.map((edge, i) => (
                <button
                  className="listLink"
                  key={i}
                  onClick={() => {
                    toggle(false)
                    present({ key: edge.from })
                  }}
                >
                  <span>
                    {edge.action}
                    <small>{label(p, edge.from)}</small>
                  </span>
                  <ArrowUpRight />
                </button>
              ))}
            </>
          )}
          <button
            className="border"
            onClick={() => {
              toggle(false)
              comment({ key: live })
            }}
          >
            <MessageSquarePlus />
            Comment on state
          </button>
        </Layer>
      )}
    </>
  )
}
