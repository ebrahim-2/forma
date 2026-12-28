import { useState } from 'react'
import { ArrowUpRight, MessageSquare, ScanEye, Route } from 'lucide-react'
import { api, params, label, Picture } from './shared'
import { StudioExport, type StudioProps } from './studio-tools'
import type { ReviewResult } from '../src/product-review'
import type { journeyLab } from '../src/journey-lab'
import { exploreProduct } from '../src/exploration'
import './design-lab.css'
type Props = StudioProps & { focus: (key: string) => void }
type Trips = Awaited<ReturnType<typeof journeyLab>>
type Shot = ReviewResult['shots'][number]

function Repair({
  s,
  refresh,
  frame,
  body,
}: {
  s: Props['s']
  refresh: Props['refresh']
  frame: string
  body: string
}) {
  const [status, show] = useState('')
  if (s.latest !== s.revision) return null
  async function request() {
    show('Saving…')
    try {
      await api('comment' + params(s.project.id, s.revision), {
        anchor: { key: frame },
        body: (
          'Design lab · Please check and repair if unintended. Reproduce on this version and verify the same target again.\n' +
          body
        ).slice(0, 3400),
      })
      show('Added to comments')
      refresh?.()
    } catch {
      show('Retry request')
    }
  }
  return (
    <button className="border" disabled={!!status && status !== 'Retry request'} onClick={request}>
      <MessageSquare />
      {status || 'Ask Codex to review'}
    </button>
  )
}

function Review({ data, props }: { data: ReviewResult; props: Props }) {
  const { s, focus, direction } = props
  const d = data.brand.directions.find((v) => v.direction === direction.id)!
  const [filter, choose] = useState('Original')
  const [expanded, expand] = useState(false)
  const [group, select] = useState(data.shots[0].group)
  const shots = data.shots.filter((shot) => shot.group === group)
  const pairs = data.pairs.filter((pair) => pair.group === group)
  const groups = [...new Set(data.shots.map((shot) => shot.group))]
  const findings = (shot: Shot) => shot.findings.map((f) => f.code + ' · ' + f.message).join('\n')
  const keys = shots.map((shot) => shot.key)
  const name = (key: string) => label(s.project, key)
  const ctrl = (frame: string, body: string) => (
    <Repair key={frame + body} s={s} frame={frame} body={body} refresh={props.refresh} />
  )
  return (
    <>
      <div className="labRow">
        <h2>Screen comparison</h2>
        <select aria-label="Compare state" value={group} onChange={(e) => select(e.target.value)}>
          {groups.map((g) => (
            <option key={g} value={g}>
              {g === 'start' ? 'Starting screens' : name(data.shots.find((v) => v.group === g)!.key)}
            </option>
          ))}
        </select>
        <div className="labSwitch">
          {['Original', 'Grayscale', 'Blur'].map((v) => (
            <button key={v} aria-pressed={filter === v} onClick={() => choose(v)}>
              {v}
            </button>
          ))}
        </div>
        <button className="border" aria-pressed={expanded} onClick={() => expand(!expanded)}>
          {expanded ? 'Fit' : 'Actual size'}
        </button>
      </div>
      <p>
        {data.shots.length} of {data.available} states sampled.{' '}
        {data.status !== 'available'
          ? 'Ask Codex to run a screen check for this version.'
          : 'Inspect the first decision, legibility and recovery.'}{' '}
        {data.baseline && data.baselineStatus !== 'available' && 'The earlier version has no readable check.'}
      </p>
      <div className="labGallery" data-mode={filter} data-expanded={expanded}>
        {shots.flatMap((shot) => {
          const picture = (earlier: boolean) => (
            <article key={shot.key + (earlier ? 'old' : 'new')}>
              <strong dir="auto">
                {earlier ? 'Earlier · ' : ''}
                {s.project.directions.find((d) => d.id === shot.direction)?.name}
              </strong>
              <div className="labPhoto">
                <Picture
                  s={s}
                  revision={earlier ? data.baseline : s.revision}
                  file={earlier ? shot.delta?.original : shot.screenshot}
                  alt={name(shot.key)}
                />
              </div>
              {!earlier && (
                <>
                  <button className="labLink" onClick={() => focus(shot.key)}>
                    <bdi>{name(shot.key)}</bdi>
                    <ArrowUpRight />
                  </button>
                  <small>
                    {shot.target?.split('/').slice(0, 4).join(' · ')} {shot.status && '· ' + shot.status}
                  </small>
                  {data.baseline && (
                    <p>
                      {shot.delta?.changed === undefined
                        ? 'No matching pair of images.'
                        : shot.delta.changed + '% of pixels changed.'}{' '}
                      {shot.delta &&
                        shot.delta.cleared.length +
                          ' findings cleared · ' +
                          shot.delta.introduced.length +
                          ' new'}
                    </p>
                  )}
                  {!!shot.findings.length && (
                    <details>
                      <summary>{shot.findings.length} findings</summary>
                      <p>{findings(shot)}</p>
                      {ctrl(shot.key, shot.target + '\n' + findings(shot))}
                    </details>
                  )}
                </>
              )}
            </article>
          )
          return shot.delta?.original ? [picture(true), picture(false)] : [picture(false)]
        })}
      </div>
      {pairs.map((pair) => (
        <div className="labNote" key={pair.a + pair.b}>
          <div>
            <b>
              {pair.a} · {pair.b}
            </b>
            <p>
              {pair.edges !== null && pair.edges + '% edge overlap. '}
              {pair.observation}
            </p>
          </div>
          {(pair.samePixels || ((pair.edges ?? 0) >= 94 && pair.sameActions)) &&
            ctrl(pair.a, keys.join(' vs ') + '\n' + pair.observation)}
        </div>
      ))}
      <small>{data.scope}</small>
      <section className="labInventory">
        <h2>Project assets</h2>
        <div className="labRow">
          {Object.entries(data.brand.counts).map(([name, n]) => (
            <span key={name}>
              <b>{n}</b> {name}
            </span>
          ))}
          {!data.brand.total && 'No catalogued assets yet.'}
        </div>
        <p>
          {data.brand.unverified} files need a source or license check. {data.brand.issues.join(' ')}
        </p>
        {!!data.brand.examples.length && (
          <details>
            <summary>Inspect files</summary>
            {data.brand.examples.map((f) => (
              <p key={f}>{f}</p>
            ))}
          </details>
        )}
        <h3 dir="auto">{direction.name}</h3>
        <div className="labRow">
          <span className="labColor" style={{ background: d.accent }} />
          {d.accent} {[...Object.values(d.families), ...Object.values(d.motion)].slice(0, 5).join(' · ')}
        </div>
        {d.inspect.map((t) => (
          <p key={t}>{t}</p>
        ))}
      </section>
    </>
  )
}

function Recovery({ trips, props }: { trips: Trips; props: Props }) {
  const { summary: t } = trips
  return (
    <section>
      <h2>Recovery results</h2>
      <p>
        {t.scanned} of {t.available} states · {t.tested} attempts · {t.changed} changed · {t.preserved}{' '}
        preserved · {t.inconclusive} inconclusive{t.timedOut && ' · Time limit reached'}
      </p>
      {trips.observations.map((row) => (
        <div className="labReport" key={row.key}>
          <button className="labLink" onClick={() => props.focus(row.key)}>
            {label(props.s.project, row.key)}
            <ArrowUpRight />
          </button>
          {!row.branches.length && <p>{row.note || 'No suitable controls found.'}</p>}
          {row.branches.map((branch, i) => (
            <div key={i} className="labNote">
              <div>
                <b>
                  {branch.mode} · {branch.outcome}
                </b>
                <p>{branch.path.join(' → ')}</p>
                <p>{branch.note}</p>
                {branch.evidence.slice(0, 5).map((diff, j) => (
                  <small key={j}>
                    {diff.selector} · {diff.change}
                    <br />
                  </small>
                ))}
              </div>
              {branch.outcome === 'changed' && (
                <Repair
                  frame={row.key}
                  s={props.s}
                  refresh={props.refresh}
                  body={
                    'Run journey-lab --key ' +
                    row.key +
                    ' · ' +
                    branch.mode +
                    ' · ' +
                    branch.path.join(' → ') +
                    '\n' +
                    branch.note
                  }
                />
              )}
            </div>
          ))}
        </div>
      ))}
      <small>{trips.scope}</small>
    </section>
  )
}

function ComparePeople(props: Props) {
  const { s } = props
  const p = s.project
  const [task, edit] = useState('')
  const [keys, change] = useState(p.directions.slice(0, 6).map((d) => d.start))
  const [count, adjust] = useState(Math.max(2, keys.length))
  return (
    <section className="labBlind">
      <h2>Blind comparison</h2>
      <p>
        Choose two to six checked screens with the same task and viewport. Each reviewer gets a separate
        offline page with a shuffled order and no creator names. Check the artwork itself for identifying text
        before sharing.
      </p>
      <label>
        Shared task
        <textarea
          maxLength={1200}
          dir="auto"
          value={task}
          placeholder="Describe one goal without suggesting where to start."
          onChange={(e) => edit(e.target.value)}
        />
      </label>
      {p.directions.map((d) => {
        const states = p.screens
          .filter((sc) => sc.direction === d.id)
          .flatMap((sc) => sc.states.map((st) => sc.id + '/' + st.id))
        const active = keys.find((key) => states.includes(key))
        return (
          <label className="labRow" key={d.id}>
            <input
              type="checkbox"
              checked={!!active}
              disabled={!active && keys.length >= 6}
              onChange={() => change(active ? keys.filter((k) => k !== active) : [...keys, d.start])}
            />
            <bdi>{d.name}</bdi>
            <select
              aria-label={'Candidate ' + d.name}
              disabled={!active}
              value={active ?? d.start}
              onChange={(e) => change(keys.map((k) => (k === active ? e.target.value : k)))}
            >
              {states.map((k) => (
                <option key={k} value={k}>
                  {label(p, k)}
                </option>
              ))}
            </select>
          </label>
        )
      })}
      <label className="labRow">
        Reviewers
        <input
          type="number"
          min="1"
          max="36"
          value={count || ''}
          onChange={(e) => adjust(Number(e.target.value))}
        />
      </label>
      <StudioExport
        {...props}
        tool="benchmark"
        label="Export anonymous reviews"
        spec={{ keys, task: task.trim(), participants: count }}
        disabled={!task.trim() || keys.length < 2 || !Number.isInteger(count) || count < 1 || count > 36}
      />
      <p>
        For external candidates, give Codex a matching PNG and ask for a blind comparison. Give Codex the
        completed response files to decode with the private key.
      </p>
    </section>
  )
}

export function DesignLab(props: Props) {
  const { s, direction } = props
  const p = s.project
  const [tab, select] = useState('Review')
  const [baseline, pick] = useState('')
  const [busy, set] = useState('')
  const [error, warn] = useState('')
  const [review, show] = useState<ReviewResult>()
  const [trips, record] = useState<Trips>()
  const [key, choose] = useState(direction.start)
  const plan = exploreProduct(p, key)
  const frames = p.screens
    .filter((sc) => sc.direction === direction.id)
    .flatMap((sc) => sc.states.map((st) => sc.id + '/' + st.id))
  const history = s.history.slice(1 + s.history.findIndex((h) => h.revision === s.revision))
  async function run(action: string) {
    set(action)
    warn('')
    try {
      const checking = action === 'product-review'
      const result = await api(
        action + params(p.id, s.revision),
        checking ? { key, ...(baseline ? { baseline } : {}) } : { direction: direction.id, limit: 8 },
      )
      if (!result) throw Error('Review unavailable')
      if (checking) show(result.data)
      else record(result.data)
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Review failed.')
    } finally {
      set('')
    }
  }
  return (
    <div className="labDesk">
      <nav className="labTabs">
        {['Review', 'Explore', 'Recovery', 'Blind comparison'].map((k) => (
          <button
            key={k}
            aria-pressed={tab === k}
            disabled={!!busy}
            onClick={() => {
              select(k)
              warn('')
            }}
          >
            {k}
          </button>
        ))}
      </nav>
      {error && <p role="alert">{error}</p>}
      <section hidden={tab !== 'Review' && tab !== 'Explore'}>
        <div className="labRow">
          <select
            aria-label="Task screen"
            value={key}
            disabled={!!busy}
            onChange={(e) => {
              choose(e.target.value)
              show(undefined)
            }}
          >
            {frames.map((k) => (
              <option key={k} value={k}>
                {label(p, k)}
              </option>
            ))}
          </select>
          {tab === 'Review' && (
            <>
              {!!history.length && (
                <select
                  aria-label="Compare with version"
                  value={baseline}
                  disabled={!!busy}
                  onChange={(e) => {
                    pick(e.target.value)
                    show(undefined)
                  }}
                >
                  <option value="">Current version only</option>
                  {history.map((h, i) => (
                    <option key={h.revision} value={h.revision}>
                      Compare with v{history.length - i}
                    </option>
                  ))}
                </select>
              )}
              <button className="primary" disabled={!!busy} onClick={() => run('product-review')}>
                <ScanEye />
                {busy ? 'Reviewing…' : 'Review screens'}
              </button>
            </>
          )}
        </div>
      </section>
      {tab === 'Explore' && (
        <section className="labPlan">
          <h2 dir="auto">{plan.task}</h2>
          <p dir="auto">{plan.success}</p>
          <p>{plan.constraint}</p>
          <div>
            {plan.approaches.map((v, i) => (
              <article key={v.title}>
                <small>0{i + 1}</small>
                <h3>{v.title}</h3>
                <p>{v.instruction}</p>
                <p>{v.cost}</p>
                <Repair
                  s={s}
                  frame={key}
                  refresh={props.refresh}
                  body={
                    'Explore as a separate design direction. ' +
                    plan.task +
                    '\n' +
                    v.instruction +
                    '\n' +
                    v.cost +
                    '\n' +
                    plan.constraint +
                    '\n' +
                    plan.experiment
                  }
                />
              </article>
            ))}
          </div>
          <p>{plan.experiment}</p>
          <h2>Current paths</h2>
          {plan.paths.map((path) => (
            <div className="labNote" key={path.direction}>
              <div>
                <b>{p.directions.find((d) => d.id === path.direction)?.name}</b>
                <p dir="auto">{path.first.join(' · ') || 'No first steps recorded'}</p>
                <p dir="auto">{path.second.slice(0, 3).join(' · ')}</p>
              </div>
              <small>
                {path.reachable} of {path.states} states reachable in the declared flow
              </small>
            </div>
          ))}
        </section>
      )}
      {tab === 'Review' &&
        (review ? (
          <Review data={review} props={props} key={key + baseline + (review.at ?? '')} />
        ) : (
          <p>
            Compare checked screens across directions or versions. Inspect visual hierarchy, repeated layouts
            and the assets behind the design.
          </p>
        ))}
      {tab === 'Recovery' && (
        <>
          <p>
            Try interruptions and return paths on up to eight states of this direction in a local, offline
            browser. Changes can be intentional. Review the evidence before requesting a fix.
          </p>
          <button className="primary" disabled={!!busy} onClick={() => run('journey-lab')}>
            <Route />
            {busy ? 'Testing paths…' : 'Test recovery'}
          </button>
          {trips && <Recovery props={props} trips={trips} />}
        </>
      )}
      <div hidden={tab !== 'Blind comparison'}>
        <ComparePeople {...props} />
      </div>
    </div>
  )
}
