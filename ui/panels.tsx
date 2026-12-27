import { useState, useRef, useEffect, useMemo } from 'react'
import { ArrowUpRight, ChevronRight, Search, Scan, ArrowRight, Minus, Plus } from 'lucide-react'
import { Badge, Layer, Picture, label, when, type Pick, type Snapshot, type Case } from './shared'
import type { Coverage as Row } from '../src/store-types'
type Props = { s: Snapshot; present: (arg: Pick) => void }
const stateRows = (s: Snapshot) =>
  s.project.screens.flatMap((screen) =>
    screen.states.map((st) => ({ screen, st, k: screen.id + '/' + st.id })),
  )
const counts = (n: number) => n + ' ' + (n === 1 ? 'state' : 'states')
function SearchBox({ q, set }: { q: string; set: (v: string) => void }) {
  return (
    <label className="search">
      <Search />
      <input
        type="search"
        aria-label="Find screen or state"
        value={q}
        onChange={(e) => set(e.target.value)}
        placeholder="Search screens"
      />
    </label>
  )
}
function Filters({
  label,
  values,
  on,
  value,
}: {
  label: string
  values: [string, string][]
  on: (k: string) => void
  value: string
}) {
  return (
    <select aria-label={label} value={value} onChange={(e) => on(e.target.value)}>
      <option value="">{label}</option>
      {values.map(([k, name]) => (
        <option key={k} value={k}>
          {name}
        </option>
      ))}
    </select>
  )
}
function Empty() {
  return (
    <div className="empty">
      <Search />
      <h3>No matches</h3>
      <p>Try a different search or filter.</p>
    </div>
  )
}
export function Catalog({ s, present }: Props) {
  const p = s.project
  const [q, set] = useState(''),
    [dir, by] = useState(s.selected || ''),
    [flow, group] = useState(''),
    [size, resize] = useState(230)
  const [pos, scroll] = useState(0),
    [dims, measure] = useState([1000, 700])
  const ref = useRef<HTMLDivElement>(null)
  const rows = useMemo(() => stateRows(s), [s])
  const visible = rows.filter(
    ({ screen, st, k }) =>
      (!dir || screen.direction === dir) &&
      (!flow || screen.flow === flow) &&
      [k, screen.name, screen.flow, st.name, st.goal].join(' ').toLowerCase().includes(q.toLowerCase()),
  )
  const previews = useMemo(() => new Map(s.report?.cases.map((c) => [c.key, c.screenshot])), [s])
  const cols = Math.max(1, Math.floor((dims[0] - 30) / (size + 16)))
  const height = size + 146
  const start = Math.max(0, Math.floor(pos / height) - 1) * cols
  const end = (Math.ceil((pos + dims[1]) / height) + 1) * cols
  useEffect(() => {
    const el = ref.current!
    const obs = new ResizeObserver(() => measure([el.clientWidth, el.clientHeight]))
    obs.observe(el)
    return () => obs.disconnect()
  }, [])
  useEffect(() => {
    ref.current?.scrollTo(0, 0)
    scroll(0)
  }, [flow, dir, q, size])
  return (
    <main className="catalog">
      <div className="bar">
        <div className="intro">
          <h1>Flow map</h1>
          <small data-count={visible.length}>{counts(visible.length)}</small>
        </div>
        <div className="tools">
          <SearchBox {...{ q, set }} />
          <Filters
            label="All directions"
            value={dir}
            on={by}
            values={p.directions.map((d) => [d.id, d.name])}
          />
          <Filters
            label="All flows"
            value={flow}
            on={group}
            values={[...new Set(p.screens.map((x) => x.flow))].map((f) => [f, f])}
          />
          <button title="Smaller previews" disabled={size <= 150} onClick={() => resize(size - 40)}>
            <Minus />
          </button>
          <button title="Larger previews" disabled={size >= 390} onClick={() => resize(size + 40)}>
            <Plus />
          </button>
        </div>
      </div>
      <div className="flowScroll dot" ref={ref} onScroll={(e) => scroll(e.currentTarget.scrollTop)}>
        {!visible.length && <Empty />}
        <div
          style={{
            height: Math.ceil(visible.length / cols) * height + 36,
            position: 'relative',
            margin: '0 18px',
          }}
        >
          {visible.slice(start, end).map(({ screen, k, st }, i) => {
            const row = i + start,
              comments = s.comments.filter((c) => !c.resolved && c.anchor.key === k).length
            return (
              <div
                className="tile"
                key={k}
                style={{
                  left: ((row % cols) * 100) / cols + '%',
                  width: 100 / cols + '%',
                  top: Math.floor(row / cols) * height + 14,
                  height: height,
                }}
              >
                <button className="tileBody" onClick={() => present({ key: k })}>
                  <span className="crop" style={{ height: size }}>
                    {previews.has(k) ? (
                      <Picture s={s} file={previews.get(k)} alt={label(p, k)} />
                    ) : (
                      <span className="goal">{st.goal}</span>
                    )}
                  </span>
                  <span className="tileName">
                    <small>
                      {p.directions.find((d) => d.id === screen.direction)?.name} / {screen.flow}
                    </small>
                    <strong>{screen.name}</strong>
                    <span>
                      {st.name}
                      {!!comments && ' · ' + comments + ' comments'}
                    </span>
                  </span>
                </button>
                {!!st.next?.length && (
                  <div className="edges">
                    {st.next.length > 1 ? (
                      <select
                        aria-label={'Paths from ' + label(p, k)}
                        value=""
                        onChange={(e) => present({ key: e.target.value })}
                      >
                        <option value="" disabled>
                          {st.next.length} paths
                        </option>
                        {st.next.map((edge, i) => (
                          <option key={i} value={edge.to}>
                            {edge.action} → {label(p, edge.to)}
                          </option>
                        ))}
                      </select>
                    ) : (
                      st.next.map((edge, n) => (
                        <button
                          key={n}
                          title={edge.action + ' → ' + label(p, edge.to)}
                          onClick={() => present({ key: edge.to })}
                        >
                          <ArrowRight />
                          {edge.action}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </main>
  )
}
export function System({ s, present }: Props) {
  const p = s.project
  const [component, choose] = useState('')
  const library = useMemo(() => {
    const index = new Map<string, typeof p.screens>()
    for (const screen of p.screens) {
      for (const id of new Set(screen.components || [])) {
        if (!index.has(id)) index.set(id, [])
        index.get(id)!.push(screen)
      }
    }
    return [...index.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
  }, [p])
  const uses = library.find(([id]) => id === component)?.[1]
  return (
    <main className="paper">
      <header>
        <h1>Design system</h1>
        <p>{p.brief}</p>
      </header>
      <div className="systemGrid">
        {p.directions.map((d) => (
          <section key={d.id}>
            <button className="listLink" onClick={() => present({ key: d.start })}>
              <h2>{d.name}</h2>
              <ArrowUpRight />
            </button>
            {Object.entries(d.tokens).map(([k, v]) => (
              <div className="token" key={k}>
                {CSS.supports('color', v) && <i style={{ backgroundColor: v }} />}
                <span>{k}</span>
                <code>{v}</code>
              </div>
            ))}
          </section>
        ))}
      </div>
      {p.system && (
        <>
          <h2>Foundations</h2>
          {Object.entries(p.system).map(([k, v]) => (
            <article className="guide" key={k}>
              <b>{k}</b>
              <span>{v}</span>
            </article>
          ))}
        </>
      )}
      {!!library.length && (
        <>
          <h2>Components</h2>
          <div className="componentIndex">
            {library.map(([id, screens]) => (
              <button key={id} className="border" onClick={() => choose(id)}>
                {id.replaceAll('-', ' ')}
                <span>{screens.length}</span>
              </button>
            ))}
          </div>
          {uses && (
            <Layer title={component.replaceAll('-', ' ')} close={() => choose('')}>
              <small>
                Used on {uses.length} {uses.length === 1 ? 'screen' : 'screens'}
              </small>
              {uses.map((screen) => (
                <button
                  className="listLink"
                  key={screen.id}
                  onClick={() => present({ key: screen.id + '/' + screen.states[0].id })}
                >
                  <span>
                    {screen.name}
                    <small>
                      {p.directions.find((d) => d.id === screen.direction)?.name} · {screen.flow}
                    </small>
                  </span>
                  <ArrowUpRight />
                </button>
              ))}
            </Layer>
          )}
        </>
      )}
      {!!p.decisions?.length && (
        <>
          <h2>Design decisions</h2>
          <ul>
            {p.decisions.map((v, i) => (
              <li key={i}>{v}</li>
            ))}
          </ul>
        </>
      )}
      {!!s.approvals.length && (
        <>
          <h2>Reviewer decisions</h2>
          {s.approvals.map((item) => (
            <article className="guide" key={item.id}>
              <b>
                {item.scope === 'handoff'
                  ? 'Handoff'
                  : p.directions.find((d) => item.scope === 'direction:' + d.id)?.name || item.scope}
              </b>
              <span>
                {item.note || 'Approved'} · {when(item.at)}
              </span>
            </article>
          ))}
        </>
      )}
    </main>
  )
}
export function Coverage({ s, present }: Props) {
  const p = s.project
  const [q, set] = useState(''),
    [platform, plat] = useState(''),
    [filter, by] = useState(''),
    [dir, select] = useState(s.selected || ''),
    [detail, inspect] = useState<Row>(),
    [limit, show] = useState(60)
  const map = new Map(
    stateRows(s).map(({ k, screen, st }) => [
      k,
      { direction: screen.direction, title: screen.name + ' · ' + st.name },
    ]),
  )
  const scope = s.coverage.filter(
    (c) => (!platform || c.platform === platform) && (!dir || map.get(c.key)?.direction === dir),
  )
  const rows = scope.filter(
    (c) =>
      (!filter || c.status === filter) &&
      (c.key + ' ' + map.get(c.key)?.title).toLowerCase().includes(q.toLowerCase()),
  )
  const statuses = ['unknown', 'linked', 'passed', 'failed', 'missing', 'stale', 'excluded']
  const fmt = (value: string) =>
    value === 'passed'
      ? 'Verified'
      : value === 'linked'
        ? 'Linked'
        : value.charAt(0).toUpperCase() + value.slice(1)
  return (
    <main className="paper">
      <header>
        <h1>Implementation coverage</h1>
        <p>
          {scope.filter((c) => c.status === 'passed').length} of{' '}
          {scope.filter((c) => c.status !== 'excluded').length} required app checks verified. Preview checks
          are tracked separately.
        </p>
      </header>
      <div className="tools">
        <SearchBox {...{ q, set }} />
        <Filters
          label="All directions"
          value={dir}
          on={select}
          values={p.directions.map((d) => [d.id, d.name])}
        />
        <Filters label="All platforms" values={p.platforms.map((k) => [k, k])} value={platform} on={plat} />
        <Filters label="All results" values={statuses.map((k) => [k, fmt(k)])} value={filter} on={by} />
      </div>
      <div className="rows">
        <div className="record heading">
          <span>Screen and state</span>
          <span>Platform</span>
          <span>Behavior</span>
          <span>Visual</span>
          <span>Release</span>
          <i />
        </div>
        {rows.slice(0, limit).map((c) => (
          <button className="record" key={c.key + c.platform} onClick={() => inspect(c)}>
            <span>
              {map.get(c.key)?.title}
              <small>{c.key}</small>
            </span>
            <span>{c.platform}</span>
            <span className={'result ' + c.status}>{fmt(c.status)}</span>
            {[c.visual, c.release].map((e, i) => (
              <span key={i}>{e ? (e.stale ? 'Stale' : fmt(e.status)) : '—'}</span>
            ))}
            <ChevronRight />
          </button>
        ))}
      </div>
      {!rows.length && <Empty />}
      {limit < rows.length && (
        <button className="border" onClick={() => show(limit + 60)}>
          Load more
        </button>
      )}
      {detail && (
        <Layer title="App evidence" close={() => inspect(undefined)}>
          <small>
            {detail.platform} · {detail.key}
          </small>
          <h3>{label(p, detail.key)}</h3>
          {s.evidence
            .filter((e) => e.key === detail.key && e.platform === detail.platform)
            .map((e) => (
              <article key={e.id}>
                <b>
                  {e.kind} · {e.stale ? 'Stale' : e.status}
                </b>
                <p>
                  {e.build} · {when(e.at)}
                  <br />
                  {e.environment} {e.note}
                </p>
                {e.artifact.startsWith('sha256:') ? (
                  <Picture s={s} hash={e.artifact.slice(7)} alt="App screenshot" />
                ) : (
                  <code>{e.artifact}</code>
                )}
              </article>
            ))}
          {![detail.link, detail.behavior, detail.visual, detail.release].some(Boolean) && (
            <p>There is no app evidence for this state yet. A playthrough here checks the design only.</p>
          )}
          <button className="primary" onClick={() => present({ key: detail.key })}>
            Open design <ArrowUpRight />
          </button>
        </Layer>
      )}
    </main>
  )
}
export function Checks({ s, present }: Props) {
  const report = s.report
  const [item, choose] = useState<Case>(),
    [q, set] = useState(''),
    [mode, filter] = useState('')
  if (!report)
    return (
      <main className="paper">
        <div className="empty">
          <Scan />
          <h2>No preview checks yet</h2>
          <p>
            Ask Codex to check the previews for {s.project.name}. Screenshots and findings will appear here.
          </p>
        </div>
      </main>
    )
  const seen = new Set<string>()
  const cases = report.cases.filter((c) => {
    if (!(c.key + ' ' + label(s.project, c.key)).toLowerCase().includes(q.toLowerCase())) return false
    if (mode === 'failed') return c.findings.length
    if (mode === 'changed') return c.pixels
    if (mode === 'grouped' && !c.findings.length) {
      if (!c.group || seen.has(c.group)) return false
      seen.add(c.group)
    }
    return true
  })
  return (
    <main className="paper">
      <header>
        <h1>Preview checks</h1>
        <p>
          {report.cases.length} previews · {report.findings.length} findings · {when(report.at)} ·{' '}
          {report.scope}
        </p>
      </header>
      {report.findings.length > 0 && (
        <details>
          <summary>Review findings</summary>
          {report.findings.map((f, i) => (
            <p key={i}>
              {f.key} · {f.message}
            </p>
          ))}
        </details>
      )}
      <div className="tools">
        <SearchBox {...{ q, set }} />
        <Filters
          label="All results"
          values={[
            ['failed', 'With findings'],
            ['changed', 'Visual changes'],
            ['grouped', 'Groups & exceptions'],
          ]}
          value={mode}
          on={filter}
        />
      </div>
      <div className="rows">
        {cases.map((c, i) => (
          <button key={i} className="listLink" onClick={() => choose(c)}>
            <span>
              {label(s.project, c.key)}
              <small>
                {c.target.width} × {c.target.height} · {c.target.locale} · {c.target.theme}{' '}
                {c.pixels !== undefined ? ' · ' + c.pixels + ' changed pixels' : ''}{' '}
                {c.group && mode === 'grouped'
                  ? ' · ' + report.groups.find((g) => g.id === c.group)?.keys.length + ' in group'
                  : ''}
              </small>
            </span>
            <Badge text={c.status} positive={c.status === 'passed'} />
          </button>
        ))}
      </div>
      {!cases.length && <Empty />}
      {item && (
        <Layer title={label(s.project, item.key)} close={() => choose(undefined)} wide>
          <div className="pictures">
            <Picture s={s} file={item.screenshot} alt="Current design" />
            {item.diff && <Picture s={s} file={item.diff} alt="Changed pixels" />}
          </div>
          {item.findings.map((f, i) => (
            <p key={i}>{f.message}</p>
          ))}
          <button className="border" onClick={() => present({ key: item.key, anchor: item.target })}>
            Open this state <ArrowUpRight />
          </button>
        </Layer>
      )}
    </main>
  )
}
