import React, { useEffect, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ChevronDown,
  Check,
  MessageSquare,
  MessageSquarePlus,
  History,
  ArrowLeft,
  RotateCcw,
  ArrowUpRight,
  Sun,
  Moon,
  Languages,
  LayoutGrid,
  Scan,
  GitFork,
  ShieldCheck,
  ZoomIn,
  ZoomOut,
  BookOpen,
  ChevronRight,
  X,
  Star,
  ChevronLeft,
  CheckCircle2,
  Boxes,
  Maximize2,
  ArrowRight,
  LoaderCircle,
} from 'lucide-react'
import {
  api,
  params,
  when,
  locate,
  label,
  Device,
  Layer,
  Badge,
  Picture,
  type Snapshot,
  type Viewer,
  type Pick,
} from './shared'
import { Catalog, System, Coverage, Checks } from './panels'
import type { Anchor, Direction } from '../src/types'
import type { Comment } from '../src/store-types'
import '@fontsource-variable/dm-sans/index.css'
import './style.css'

const tabs = [
  ['Directions', LayoutGrid],
  ['Flow map', GitFork],
  ['System', Boxes],
  ['Coverage', ShieldCheck],
] as const
const defaults = { locale: 'en', theme: 'light', reset: 0 }
const projectID = new URLSearchParams(location.search).get('id')
type Ref = { id: string; name: string; revision: string }
function Main() {
  const [projects, setProjects] = useState<Ref[]>([]),
    [project, select] = useState(projectID || ''),
    [past, setPast] = useState(''),
    [snap, set] = useState<Snapshot>()
  const [error, fail] = useState(''),
    [empty, showEmpty] = useState(false)
  const refresh = useRef<() => Promise<void>>(async () => {})
  useEffect(() => {
    let keep = true
    const load = async () => {
      try {
        const list: Ref[] = (await api('projects'))!.data
        if (!keep) return
        setProjects(list)
        showEmpty(!list.length)
        if (list.length && !list.some((p) => p.id === project))
          select(list.find((p) => p.id === 'wayfare')?.id || list[0].id)
      } catch (e: any) {
        if (keep) fail(e.message)
      }
    }
    load()
    const t = setInterval(load, 10000)
    return () => {
      keep = false
      clearInterval(t)
    }
  }, [project])
  useEffect(() => {
    if (!project) return
    let keep = true,
      tag = '',
      seq = 0
    const load = async () => {
      const turn = ++seq
      try {
        const result = await api('project' + params(project, past), undefined, tag)
        if (keep && turn === seq) {
          if (result) {
            set(result.data)
            tag = result.etag
          }
          fail('')
        }
      } catch (e: any) {
        if (keep) fail(e.message)
      }
    }
    refresh.current = load
    load()
    const t = setInterval(() => {
      if (!document.hidden) load()
    }, 3000)
    return () => {
      keep = false
      clearInterval(t)
    }
  }, [project, past])
  if (!snap || snap.project.id !== project)
    return (
      <main className="center">
        {error ||
          (empty ? (
            'No projects yet. Ask Codex to start a Forma project.'
          ) : (
            <LoaderCircle className="spin" />
          ))}
      </main>
    )
  const choose = (id: string) => {
    select(id)
    setPast('')
    window.history.replaceState(null, '', params(id))
  }
  return (
    <Studio
      s={snap}
      key={project}
      {...{ projects, choose, past, setPast, error }}
      refresh={() => refresh.current()}
    />
  )
}
function Studio({
  s,
  projects,
  choose,
  past,
  setPast,
  error,
  refresh,
}: {
  s: Snapshot
  projects: Ref[]
  choose: (v: string) => void
  past: string
  setPast: (r: string) => void
  error: string
  refresh: () => Promise<void>
}) {
  const p = s.project
  const [tab, openTab] = useState('Directions'),
    [dialog, show] = useState(''),
    [pick, focus] = useState<Pick>(),
    [compare, against] = useState<Snapshot>(),
    [comparisonKey, setComparisonKey] = useState('')
  const [view, display] = useState<Viewer>(defaults),
    [zoom, setZoom] = useState(false),
    [pinning, pin] = useState(false),
    [anchor, mark] = useState<Anchor>()
  const [msg, say] = useState(''),
    [issue, warn] = useState(''),
    [content, write] = useState(''),
    [waiting, wait] = useState(false)
  const [scope, scopeFor] = useState(''),
    [active, track] = useState<Record<string, string>>({}),
    [thread, replyTo] = useState<Comment>()
  const [offset, turn] = useState(0)
  const canvas = useRef<HTMLDivElement>(null)
  const [slide, highlight] = useState(0)
  const [reviewRevision, reviewAt] = useState(s.revision)
  const [previousLive, previousTrack] = useState('')
  const scrollToSlide = (index: number) => {
    const container = canvas.current
    if (!container) return
    const node = container.children[index] as HTMLElement
    if (node) node.scrollIntoView({ inline: 'center', block: 'nearest' })
  }
  useEffect(() => {
    highlight(0)
    canvas.current?.scrollTo(0, 0)
  }, [offset, !!pick, !!compare])
  const review = s.reviews.find((r) => r.revision === s.revision)
  const old = s.latest !== s.revision
  const open = s.comments.filter((c) => !c.resolved)
  const revisionNo = s.history.length - s.history.findIndex((h) => h.revision === s.revision)
  const single = pick && locate(p, pick.key).state ? locate(p, pick.key).dir : undefined
  const directionList = single ? [single] : p.directions.slice(offset, offset + 3)
  const hide = () => {
    show('')
    write('')
    warn('')
    mark(undefined)
    replyTo(undefined)
  }
  const reset = () => {
    display((v) => ({ ...v, reset: v.reset + 1 }))
    track({})
    pin(false)
  }
  function changeTab(name: string) {
    track({})
    openTab(name)
    focus(undefined)
    against(undefined)
    setZoom(false)
    pin(false)
    display((v) => ({ ...v, width: undefined, height: undefined, fontScale: undefined }))
    hide()
  }
  useEffect(() => {
    if (msg) {
      const t = setTimeout(() => say(''), 3600)
      return () => clearTimeout(t)
    }
  }, [msg])
  useEffect(() => {
    if (pick && !single && !past) changeTab('Directions')
    if (offset >= p.directions.length) turn(0)
  }, [s.revision])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape' && !dialog) {
        if (pinning) pin(false)
        else if (compare) against(undefined)
        else if (single) changeTab('Directions')
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const present = (point: Pick) => {
    if (point.revision !== undefined) setPast(point.revision === s.latest ? '' : point.revision)
    changeTab('Directions')
    focus(point)
    if (point.anchor)
      display((v) => ({
        ...v,
        locale: point.anchor?.locale || 'en',
        theme: point.anchor?.theme || 'light',
        width: point.anchor?.width,
        height: point.anchor?.height,
        fontScale: point.anchor?.fontScale,
      }))
  }
  const submit = async (path: string, values: unknown, success: string) => {
    if (waiting) return
    wait(true)
    warn('')
    try {
      await api(path + params(p.id, reviewRevision), values)
      await refresh()
      hide()
      say(success)
    } catch (e: any) {
      warn(e.message)
    } finally {
      wait(false)
    }
  }
  const begin = (a: Anchor) => {
    reviewAt(s.revision)
    pin(false)
    mark(a)
    show('write')
  }
  const approve = (d?: Direction) => {
    reviewAt(s.revision)
    scopeFor(d ? 'direction:' + d.id : 'handoff')
    show('approve')
  }
  const scopeDir = p.directions.find((d) => 'direction:' + d.id === scope)
  const keyFor = (d: Direction) => (single && pick ? pick.key : d.start)
  const currentKey = (d: Direction) =>
    active[d.id] && locate(p, active[d.id]).state ? active[d.id] : keyFor(d)
  const retrieve = async (rev: string) => {
    try {
      const result: Snapshot = (await api('project' + params(p.id, rev)))!.data
      const preferred = single
        ? currentKey(single)
        : p.directions.find((d) => d.id === s.selected)?.start || p.directions[0].start
      const found = locate(result.project, preferred).state
        ? preferred
        : p.screens
            .flatMap((x) => x.states.map((st) => x.id + '/' + st.id))
            .find((k) => locate(result.project, k).state)
      if (!found) throw Error('These versions have no shared screen states.')
      present({ key: found })
      setComparisonKey(found)
      against(result)
    } catch (e: any) {
      warn(e.message)
    }
  }
  const live = single ? currentKey(single) : ''
  const updateView = (settings: Partial<Viewer>) => {
    if (single && pick && live) focus({ ...pick, key: live, anchor: undefined })
    display((v) => ({ ...v, ...settings }))
    pin(false)
  }
  const oldDir = compare && locate(compare.project, comparisonKey).dir
  const now = single && locate(p, live)
  const isDark = view.theme === 'dark'
  const slides = single ? 2 : directionList.length
  const cta = (d: Direction) => {
    const picked = d.id === s.selected
    return (
      <button disabled={old || picked} className={picked ? 'chosen' : 'selectDir'} onClick={() => approve(d)}>
        {picked ? (
          <>
            <Check />
            Selected
          </>
        ) : (
          <>
            Choose{single ? ' direction' : ''}
            <ArrowRight />
          </>
        )}
      </button>
    )
  }
  const viewInfo = (a: Anchor) => {
    const { width, height, theme, locale, fontScale } = a
    return [
      width && height ? width + ' × ' + height : '',
      locale,
      theme,
      fontScale && fontScale > 1 ? Math.round(fontScale * 100) + '% text' : '',
    ]
      .filter(Boolean)
      .join(' · ')
  }
  return (
    <div className="studio">
      <header className="top">
        <div className="row identity">
          <div className="brand">
            <img src="/mark.svg" alt="" />
            Forma
          </div>
          <i className="slash" />
          <button className="project" onClick={() => show('projects')} aria-label={'Project ' + p.name}>
            {p.name}
            <ChevronDown />
          </button>
        </div>
        <nav aria-label="Workspace">
          {tabs.map(([name, Icon]) => (
            <button
              key={name}
              aria-current={name === tab ? 'page' : undefined}
              onClick={() => changeTab(name)}
            >
              <Icon />
              {name}
            </button>
          ))}
        </nav>
        <div className="row actions">
          <button title="Version history" onClick={() => show('history')} aria-label="Version history">
            <History />
            <span>v{revisionNo}</span>
          </button>
          <button className="border" onClick={() => show('comments')} title="Comments" aria-label="Comments">
            <MessageSquare />
            <span>Comments</span>
            {open.length > 0 && <b>{open.length}</b>}
          </button>
        </div>
      </header>
      {(old || past) && (
        <div className="notice">
          Viewing a saved version{' '}
          <button
            onClick={() => {
              setPast('')
              changeTab('Directions')
            }}
          >
            Return to latest <ArrowRight />
          </button>
        </div>
      )}
      {error && (
        <div className="notice" role="alert">
          {error}
        </div>
      )}
      {tab === 'Directions' ? (
        <main className="desk">
          <div className="bar">
            <div className="intro">
              {single ? (
                <>
                  <button
                    className="border icon"
                    title="All directions"
                    aria-label="All directions"
                    onClick={() => changeTab('Directions')}
                  >
                    <ArrowLeft />
                  </button>
                  <h1>{compare ? 'Compare revisions' : single.name}</h1>
                </>
              ) : (
                <h1>{p.directions.length > 1 ? 'Design directions' : 'Design review'}</h1>
              )}
              {slides > 1 && (
                <div className="slideNav">
                  <button
                    aria-label="Previous preview"
                    disabled={slide === 0}
                    onClick={() => scrollToSlide(slide - 1)}
                  >
                    <ChevronLeft />
                  </button>
                  <span aria-live="polite">
                    {single && !compare ? (slide ? 'Details' : 'Preview') : slide + 1 + ' / ' + slides}
                  </span>
                  <button
                    aria-label="Next preview"
                    disabled={slide >= slides - 1}
                    onClick={() => scrollToSlide(slide + 1)}
                  >
                    <ChevronRight />
                  </button>
                </div>
              )}
              <button className="quiet" onClick={() => show('brief')}>
                <BookOpen />
                Brief
              </button>
              {!single && p.directions.length > 3 && (
                <select aria-label="Directions group" value={offset} onChange={(e) => turn(+e.target.value)}>
                  {Array.from({ length: Math.ceil(p.directions.length / 3) }, (_, i) => (
                    <option key={i} value={i * 3}>
                      {i * 3 + 1}–{Math.min(i * 3 + 3, p.directions.length)}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="tools">
              {single && (
                <button
                  title={zoom ? 'Fit to screen' : 'Actual size'}
                  aria-label="Toggle actual size"
                  onClick={() => setZoom(!zoom)}
                >
                  {zoom ? <ZoomOut /> : <ZoomIn />}
                  {zoom ? 'Fit' : '1:1'}
                </button>
              )}
              <button
                aria-label="Switch preview language"
                title="Toggle Arabic layout"
                onClick={() => updateView({ locale: view.locale === 'ar' ? 'en' : 'ar' })}
              >
                <Languages />
                {view.locale.toUpperCase()}
              </button>
              <button
                title="Toggle preview theme"
                aria-label="Toggle preview theme"
                onClick={() => updateView({ theme: isDark ? 'light' : 'dark' })}
              >
                {isDark ? <Sun /> : <Moon />}
              </button>
              <button title="Reset prototypes" aria-label="Reset prototypes" onClick={reset}>
                <RotateCcw />
              </button>
              <i className="divider" />
              <button
                aria-pressed={pinning}
                className={pinning ? 'primary' : 'border'}
                onClick={() => pin(!pinning)}
              >
                <MessageSquarePlus />
                {pinning ? 'Cancel' : 'Pin comment'}
              </button>
            </div>
          </div>
          {pinning && (
            <div className="notice floating">Select an element by clicking it or pressing Enter.</div>
          )}
          <div
            ref={canvas}
            onScroll={(e) => {
              const el = e.currentTarget
              highlight(
                Math.max(
                  0,
                  Math.min(slides - 1, Math.round(el.scrollLeft / Math.max(1, el.clientWidth - 10))),
                ),
              )
            }}
            className={'canvas' + (single ? ' focused' : '') + (compare ? ' comparing' : '')}
            style={{ '--count': directionList.length } as React.CSSProperties}
          >
            {compare && oldDir && (
              <div className="design">
                <div className="designHead">
                  <h2>
                    v
                    {compare.history.length -
                      compare.history.findIndex((h) => h.revision === compare.revision)}{' '}
                    · {oldDir.name}
                  </h2>
                  <button onClick={() => against(undefined)}>
                    Close comparison <X />
                  </button>
                </div>
                <Device
                  s={compare}
                  dir={oldDir}
                  route={comparisonKey}
                  view={view}
                  choosing={false}
                  zoom={zoom}
                  pick={() => {}}
                  navigate={previousTrack}
                />
                <div className="foot">{label(compare.project, previousLive || comparisonKey)}</div>
              </div>
            )}
            {directionList.map((d, i) => (
              <div className="design" key={d.id}>
                <div className="designHead">
                  {!single ? (
                    <>
                      <span className="letter">{String.fromCharCode(65 + i + offset)}</span>
                      <h2>{d.name}</h2>
                      {d.recommended && (
                        <span className="recommend" title="Recommended">
                          <Star size={12} fill="currentColor" />
                          <span>Recommended</span>
                        </span>
                      )}
                      <button
                        className="icon end"
                        aria-label={'Expand ' + d.name}
                        title="Expand preview"
                        onClick={() => present({ key: currentKey(d) })}
                      >
                        <Maximize2 />
                      </button>
                    </>
                  ) : (
                    <>
                      <select
                        aria-label="Jump to screen"
                        value={live}
                        onChange={(e) => {
                          focus({ key: e.target.value })
                          track({})
                          setComparisonKey(e.target.value)
                        }}
                      >
                        {p.screens
                          .filter((x) => x.direction === d.id)
                          .map((x) => (
                            <optgroup label={x.name} key={x.id}>
                              {x.states.map((st) => (
                                <option
                                  key={st.id}
                                  disabled={!!compare && !locate(compare.project, x.id + '/' + st.id).state}
                                  value={x.id + '/' + st.id}
                                >
                                  {x.name} · {st.name}
                                </option>
                              ))}
                            </optgroup>
                          ))}
                      </select>
                      {compare && <Badge text={'v' + revisionNo} />}
                    </>
                  )}
                </div>
                <Device
                  s={s}
                  dir={d}
                  view={view}
                  route={keyFor(d)}
                  choosing={pinning}
                  pick={begin}
                  cancel={() => pin(false)}
                  zoom={zoom}
                  navigate={(k) => track((last) => ({ ...last, [d.id]: k }))}
                  pin={pick?.anchor?.key === live ? pick.anchor : undefined}
                />
                <div className="foot">
                  {single ? (
                    <>
                      <button
                        onClick={() =>
                          begin({
                            key: live,
                            locale: view.locale,
                            theme: view.theme,
                            width: view.width || d.width,
                            height: view.height || d.height,
                            fontScale: view.fontScale || 1,
                          })
                        }
                      >
                        <MessageSquarePlus />
                        Comment on state
                      </button>
                    </>
                  ) : (
                    <button onClick={() => present({ key: currentKey(d) })}>
                      Explore <ArrowUpRight />
                    </button>
                  )}
                  {cta(d)}
                </div>
              </div>
            ))}
            {single && !compare && now && (
              <aside>
                <h2>{single.name}</h2>
                <p>{single.rationale}</p>
                <h3>Current task</h3>
                <p>{now.state?.goal}</p>
                <h3>Preview size</h3>
                <select
                  aria-label="Preview size"
                  value={view.width ? view.width + 'x' + view.height : ''}
                  onChange={(e) => {
                    const [w, h] = e.target.value.split('x').map(Number)
                    updateView({ width: w || undefined, height: h || undefined })
                    setZoom(false)
                  }}
                >
                  <option value="">
                    Original · {single.width} × {single.height}
                  </option>
                  {['320x640', '390x844', '768x1024', '1280x800', '1440x900'].map((v) => (
                    <option key={v} value={v}>
                      {v.replace('x', ' × ')}
                    </option>
                  ))}
                </select>
                <h3>Text size</h3>
                <select
                  aria-label="Preview text size"
                  value={view.fontScale || 1}
                  onChange={(e) => updateView({ fontScale: +e.target.value })}
                >
                  {[1, 1.25, 1.5, 2].map((n) => (
                    <option key={n} value={n}>
                      {n * 100}%
                    </option>
                  ))}
                </select>
                {!!now.state?.next?.length && (
                  <>
                    <h3>Related states</h3>
                    {now.state.next.map((n, i) => (
                      <button
                        title={[n.when, n.outcome].filter(Boolean).join(' · ') || label(p, n.to)}
                        className="listLink"
                        key={i}
                        onClick={() => {
                          track({})
                          focus({ key: n.to })
                        }}
                      >
                        {n.action}
                        <ChevronRight />
                      </button>
                    ))}
                  </>
                )}
                <h3>Feedback</h3>
                <button className="listLink" onClick={() => show('comments')}>
                  {open.filter((x) => x.anchor.key === live).length} open on this state
                  <ChevronRight />
                </button>
              </aside>
            )}
          </div>
        </main>
      ) : tab === 'Flow map' ? (
        <Catalog s={s} present={present} />
      ) : tab === 'System' ? (
        <System s={s} present={present} />
      ) : tab === 'Coverage' ? (
        <Coverage s={s} present={present} />
      ) : (
        <Checks s={s} present={present} />
      )}
      <footer className="status">
        <span>
          <i className="liveDot" />
          Interactive preview<span className="muted"> · Sample data</span>
        </span>
        {review && !old && !s.handoffApproved && (
          <button className="reviewLink" onClick={() => show('brief')}>
            <BookOpen />
            Review requested
          </button>
        )}
        <button onClick={() => changeTab('Checks')}>
          <Scan />
          {s.report
            ? s.report.ok
              ? s.report.scope === 'subset'
                ? 'Subset passed'
                : 'Checks passed'
              : 'Review findings'
            : 'Preview checks'}
        </button>
        {s.selected && (
          <button className="textAction" disabled={old || s.handoffApproved} onClick={() => approve()}>
            {s.handoffApproved ? (
              <>
                <CheckCircle2 />
                Handoff approved
              </>
            ) : (
              <>
                Approve handoff
                <ArrowRight />
              </>
            )}
          </button>
        )}
      </footer>
      {msg && (
        <div role="status" className="toast">
          <CheckCircle2 />
          {msg}
        </div>
      )}
      {dialog && (
        <Layer
          close={hide}
          title={
            {
              projects: 'Projects',
              history: 'Version history',
              brief: 'Design brief',
              comments: 'Comments',
              write: 'Leave a comment',
              reply: 'Reply to comment',
              approve: scopeDir ? 'Choose ' + scopeDir.name + '?' : 'Approve for handoff?',
            }[dialog] || ''
          }
        >
          {dialog === 'projects' &&
            projects.map((x) => (
              <button
                className="listLink"
                key={x.id}
                onClick={() => {
                  hide()
                  choose(x.id)
                }}
              >
                {x.name}
                {x.id === p.id ? <Check /> : <ChevronRight />}
              </button>
            ))}
          {dialog === 'history' &&
            s.history.map((h, i) => (
              <article key={h.revision}>
                <div className="row">
                  <b>v{s.history.length - i}</b>
                  <small>{when(h.at)}</small>
                  {s.revision === h.revision && <Badge text="Viewing" />}
                </div>
                <h3>{h.message}</h3>
                <small>
                  {h.changed.length} changed · {h.revision.slice(0, 8)}
                </small>
                {h.revision !== s.revision && (
                  <div className="row">
                    <button
                      className="border"
                      onClick={() => {
                        changeTab('Directions')
                        setPast(h.revision === s.latest ? '' : h.revision)
                      }}
                    >
                      View
                    </button>
                    <button className="border" onClick={() => retrieve(h.revision)}>
                      Compare
                    </button>
                  </div>
                )}
              </article>
            ))}
          {dialog === 'brief' && (
            <>
              <h3>{p.name}</h3>
              <p>{p.brief}</p>
              {review && <p className="highlight">{review.note}</p>}
              <h3>What to try</h3>
              <ol>
                {p.scenarios?.map((v, i) => <li key={i}>{v}</li>) || <li>Walk through the main task.</li>}
              </ol>
              {p.directions.map((d) => (
                <article key={d.id}>
                  <b>{d.name}</b> {d.recommended && <Badge text="Recommended" />}
                  <p>{d.rationale}</p>
                </article>
              ))}
            </>
          )}
          {dialog === 'comments' && (
            <>
              {!s.comments.length && (
                <div className="empty">
                  <MessageSquare />
                  <h3>No comments yet</h3>
                  <p>
                    Pin a comment to a specific element or open a direction to comment on its current state.
                  </p>
                  <button
                    className="primary"
                    onClick={() => {
                      changeTab('Directions')
                      pin(true)
                    }}
                  >
                    Pin comment
                  </button>
                </div>
              )}
              {s.comments.map((c) => (
                <article key={c.id}>
                  <div className="row">
                    <Badge
                      text={c.resolved ? 'Resolved' : c.stale ? 'Earlier version' : 'Queued'}
                      positive={c.resolved}
                    />
                    <small>{when(c.at)}</small>
                  </div>
                  <button
                    className="link"
                    onClick={() => present({ key: c.anchor.key, revision: c.revision, anchor: c.anchor })}
                  >
                    {label(p, c.anchor.key)}
                    <ArrowUpRight />
                  </button>
                  {c.anchor.excerpt && <small>{c.anchor.excerpt}</small>}
                  <p className="body">{c.body}</p>
                  {c.anchor.reference && (
                    <details className="commentImage">
                      <summary>Saved state preview</summary>
                      <Picture
                        s={s}
                        revision={c.revision}
                        file={c.anchor.reference}
                        alt={label(p, c.anchor.key)}
                      />
                    </details>
                  )}
                  {c.replies.map((r) => (
                    <p key={r.id} className="reply">
                      {r.body}
                      <small>
                        {when(r.at)} · {r.revision.slice(0, 7)}
                      </small>
                    </p>
                  ))}
                  {!old && (
                    <button
                      className="border"
                      onClick={() => {
                        reviewAt(s.revision)
                        replyTo(c)
                        show('reply')
                      }}
                    >
                      Reply
                    </button>
                  )}
                </article>
              ))}
            </>
          )}
          {dialog === 'approve' && reviewRevision !== s.revision && (
            <p className="problem" role="alert">
              A new version arrived. Close this dialog and review it before approving.
            </p>
          )}
          {dialog === 'approve' && reviewRevision === s.revision && (
            <p>
              {scopeDir
                ? 'Use this direction for the rest of ' + p.name + '. The other designs stay available.'
                : 'Approve version ' +
                  revisionNo +
                  ' of ' +
                  p.name +
                  ' for export. This records a design decision only. It does not change the app.'}
            </p>
          )}
          {dialog === 'write' && anchor && (
            <>
              <b>{label(p, anchor.key)}</b>
              {anchor.excerpt && <p>{anchor.excerpt}</p>}
              <small>{viewInfo(anchor)}</small>
            </>
          )}
          {dialog === 'reply' && thread && <p>{thread.body}</p>}
          {['approve', 'reply', 'write'].includes(dialog) && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (dialog === 'approve') submit('approve', { scope, note: content }, 'Decision saved')
                else if (dialog === 'reply') submit('reply', { id: thread!.id, body: content }, 'Reply saved')
                else submit('comment', { anchor, body: content }, 'Comment queued for Codex')
              }}
            >
              <textarea
                aria-label="Feedback"
                maxLength={6000}
                autoFocus
                placeholder={dialog === 'approve' ? 'Add a note for Codex (optional)' : 'What should change?'}
                value={content}
                onChange={(e) => write(e.target.value)}
              />
              {dialog !== 'approve' && <small>Codex will read this on its next project check.</small>}
              <div className="row buttons">
                <button type="button" onClick={hide}>
                  Cancel
                </button>
                <button
                  className="primary"
                  disabled={
                    waiting || (dialog === 'approve' ? reviewRevision !== s.revision : !content.trim())
                  }
                >
                  {dialog === 'approve'
                    ? scopeDir
                      ? 'Choose direction'
                      : 'Approve handoff'
                    : dialog === 'reply'
                      ? 'Send reply'
                      : 'Save comment'}
                </button>
              </div>
            </form>
          )}
          {issue && (
            <p className="problem" role="alert">
              {issue}
            </p>
          )}
        </Layer>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<Main />)
