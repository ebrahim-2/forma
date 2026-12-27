import { useState } from 'react'
import { ClientReview } from './ClientReview'
import { ArrowUpRight, ChevronRight, Scan } from 'lucide-react'
import { Badge, Layer, Picture, label, when, type Pick, type Snapshot, type Case } from './shared'
import type { Coverage as Row } from '../src/store-types'
type Props = { s: Snapshot; present: (arg: Pick) => void }
const stateRows = (s: Snapshot) =>
  s.project.screens.flatMap((screen) =>
    screen.states.map((st) => ({ screen, st, k: screen.id + '/' + st.id }))
  )
import { Empty, Filters, SearchBox } from './catalog-filters'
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
    ])
  )
  const scope = s.coverage.filter(
    (c) => (!platform || c.platform === platform) && (!dir || map.get(c.key)?.direction === dir)
  )
  const rows = scope.filter(
    (c) =>
      (!filter || c.status === filter) &&
      (c.key + ' ' + map.get(c.key)?.title).toLowerCase().includes(q.toLowerCase())
  )
  const statuses = {
    unknown: 'Unchecked',
    linked: 'Linked',
    passed: 'Verified',
    failed: 'Failed',
    missing: 'Missing',
    stale: 'Out of date',
    excluded: 'Excluded',
  } satisfies Record<Row['status'], string>
  return (
    <main className="paper">
      <header>
        <h1>Implementation status</h1>
        <p>
          {s.evidence.length ? (
            <>
              {scope.filter((c) => c.status === 'passed').length} of{' '}
              {scope.filter((c) => c.status !== 'excluded').length} screen states passed all required checks
              in the built app.
            </>
          ) : (
            'No app checks yet. Ask Codex to link the built app and record test results here.'
          )}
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
        <Filters label="All results" values={Object.entries(statuses)} value={filter} on={by} />
      </div>
      <div className="rows">
        <div className="record appEvidence heading">
          <span>Screen and state</span>
          <span>Platform</span>
          <span>Overall</span>
          <span>Behavior</span>
          <span>Visual</span>
          <span>Release</span>
          <i />
        </div>
        {rows.slice(0, limit).map((c) => (
          <button className="record appEvidence" key={c.key + c.platform} onClick={() => inspect(c)}>
            <span>
              {map.get(c.key)?.title}
              <small>{c.key}</small>
            </span>
            <span>{c.platform}</span>
            <span className={'result ' + c.status}>{statuses[c.status]}</span>
            {(['behavior', 'visual', 'release'] as const).map((kind) => {
              const e = c[kind]
              const status = e ? (e.stale ? 'stale' : e.status) : undefined
              return (
                <span key={kind} className={'result ' + (status ?? '')}>
                  {status ? statuses[status] : c.required?.includes(kind) ? 'Pending' : '—'}
                </span>
              )
            })}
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
        <Layer title="App checks" close={() => inspect(undefined)}>
          <small>
            {detail.platform} · {detail.key}
          </small>
          <h3>{label(p, detail.key)}</h3>
          <p>Required checks include {detail.required?.join(', ') ?? 'behavior'}.</p>
          {s.evidence
            .filter((e) => e.key === detail.key && e.platform === detail.platform)
            .map((e) => (
              <article key={e.id}>
                <b>
                  {e.kind} · {statuses[e.stale ? 'stale' : e.status]}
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
            <p>There is no app evidence for this state yet. Playing the prototype checks the design only.</p>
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
  const extra = (report.regressions ?? []).filter(
    (item) =>
      !report.cases.some(
        (c) => c.status === 'failed' && JSON.stringify(item.target) === JSON.stringify(c.target)
      )
  )
  const known = new Set(report.cases.map((c) => c.screenshot))
  const additional = (report.supplemental ?? []).filter((c) => !known.has(c.screenshot))
  const cases = [...extra, ...report.cases, ...additional].filter((c) => {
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
          {report.cases.length} previews{additional.length ? ' + ' + additional.length + ' targeted' : ''} ·{' '}
          {report.findings.length} findings · {when(report.at)} · {report.scope}
        </p>
        <ClientReview s={s} key={s.project.id + s.revision + (report.runs?.[0]?.run ?? report.at)} />
      </header>
      {!!report.regressions?.length && (
        <p role="alert" className="failed">
          {report.regressions.length} targeted checks still need repair. Recheck the same settings before
          approval.
        </p>
      )}
      {!!report.runs?.length && report.runs.length > 1 && (
        <details>
          <summary>Check history · {report.runs.length} runs</summary>
          {report.runs.map((item) => (
            <p key={item.run}>
              {when(item.at)} · {item.scope} · {item.count} previews · {item.ok ? 'Passed' : 'Failed'}{' '}
              <code>{item.run}</code>
            </p>
          ))}
        </details>
      )}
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
