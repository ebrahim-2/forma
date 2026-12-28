import './schema-policy'
import { AppearanceNotice } from './appearance'
import { Problem, Loading } from './Feedback'
import { QuickActions } from './QuickActions'
import type { Section } from './System'
import { permissions } from '../src/pipeline'
import React, { useEffect, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ChevronDown,
  Check,
  MessageSquare,
  MessageSquarePlus,
  History,
  Columns2,
  Play,
  ArrowLeft,
  RotateCcw,
  ArrowUpRight,
  Sun,
  Moon,
  Languages,
  PanelsTopLeft,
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
  CheckCircle2,
  Boxes,
  Compass,
  Maximize2,
  ArrowRight,
  EyeOff,
  Eye,
} from 'lucide-react'
import { api, params, locate, label, Device, Badge, type Snapshot, type Viewer, type Pick } from './shared'
import { CodexStudio, type StudioPanel } from './CodexStudio'
import { useFollow } from './use-follow'
import type { Focus } from '../src/bridge-store'
import { Canvas } from './Canvas'
import { Catalog } from './Board'
import { MediaWorkspace } from './MediaWorkspace'
import { Home } from './Home'
import type { HomeProject } from '../src/home'
import { ProjectMenu, titleFor } from './ProjectMenu'
import { Coverage, Checks } from './panels'
import { System } from './System'
import type { Anchor, Direction } from '../src/types'
import { ReviewSheet, type Panel, type ReviewDialog } from './ReviewSheet'
import { Product, Why } from './Product'
import { sharedTasks } from './comparison'
import '@fontsource-variable/geist/index.css'
import '@fontsource-variable/outfit/index.css'
import './style.css'
import './feedback.css'
import './board.css'
import { Activity } from './Activity'

const tabs = [
  ['Canvas', 'Canvas', PanelsTopLeft],
  ['Directions', 'Compare', Columns2],
  ['System', 'System', Boxes],
] as const
const defaults = { locale: 'en', theme: 'light', reset: 0 }
const projectID = new URLSearchParams(location.search).get('id')
type Ref = { id: string; name: string; revision: string }
function Main() {
  const [media, showMedia] = useState(new URLSearchParams(location.search).get('media'))
  function openMedia(id: string) {
    const query = new URLSearchParams(project ? params(project) : '')
    query.set('media', id)
    window.history.replaceState(null, '', '?' + query)
    showMedia(id)
  }
  const [projects, setProjects] = useState<Ref[]>([]),
    [project, select] = useState(projectID || ''),
    [past, setPast] = useState(''),
    [snap, set] = useState<Snapshot>()
  const [error, fail] = useState('')
  const [gallery, setGallery] = useState<HomeProject[]>()
  const [attempt, retry] = useState(0)
  const [visit, setVisit] = useState<Focus>()
  const current = useRef<Snapshot | undefined>(undefined)
  const [newer, waiting] = useState(false)
  const choose = (id: string, target?: Focus) => {
    showMedia(null)
    if (id !== project) {
      set(undefined)
      current.current = undefined
      waiting(false)
    }
    fail('')
    setVisit(target)
    setPast('')
    select(id)
    window.history.replaceState(null, '', id ? params(id) : location.pathname)
  }
  const incoming = useFollow(projects, (item) => choose(item.id, item))
  const refresh = useRef<() => Promise<void>>(async () => {})
  useEffect(() => {
    let keep = true
    let pending = false
    const load = async () => {
      if (pending) return
      pending = true
      try {
        const list = (await api(project ? 'projects' : 'home'))!.data
        if (!keep) return
        setProjects(list)
        if (!project) {
          setGallery(list)
          fail('')
        }
      } catch (e: any) {
        if (keep) fail(e.message)
      } finally {
        pending = false
      }
    }
    load()
    window.addEventListener('focus', load)
    const t = setInterval(() => {
      if (!document.hidden) load()
    }, 10000)
    return () => {
      keep = false
      window.removeEventListener('focus', load)
      clearInterval(t)
    }
  }, [project, attempt])
  useEffect(() => {
    if (!project) return
    let keep = true,
      tag = '',
      seq = 0
    let pending = false
    const load = async (explicit = false) => {
      // A slow disk read can outlive several polling intervals. Only an
      // explicit refresh after an edit should supersede an in-flight read.
      if (pending && !explicit) return
      pending = true
      const turn = ++seq
      try {
        const result = await api('project' + params(project, past), undefined, tag)
        if (keep && turn === seq) {
          if (result) {
            const previous = current.current
            if (
              !explicit &&
              !past &&
              previous &&
              previous.project.id === project &&
              previous.revision === previous.latest &&
              previous.revision !== result.data.revision &&
              document.querySelector('.playingBoard,.desk iframe,.agentSheet,.draftPanel')
            ) {
              waiting(true)
              return
            }
            waiting(false)
            current.current = result.data
            set(result.data)
            tag = result.etag
          }
          fail('')
        }
      } catch (e: any) {
        if (keep && turn === seq) fail(e.message)
      } finally {
        if (turn === seq) pending = false
      }
    }
    refresh.current = () => load(true)
    const regular = () => load()
    load()
    window.addEventListener('focus', regular)
    const t = setInterval(() => {
      if (!document.hidden) load()
    }, 3000)
    return () => {
      keep = false
      window.removeEventListener('focus', regular)
      clearInterval(t)
    }
  }, [project, past, attempt])
  if (media)
    return (
      <MediaWorkspace
        id={media}
        project={snap}
        close={() => project ? openMedia('') : choose('')}
      />
    )
  const fromApp = !!project && media === '' && snap?.project.id === project
  if (!project || fromApp)
    return (
      <Home
        key={project}
        openMedia={openMedia}
        source={fromApp ? snap : undefined}
        projects={fromApp ? [] : gallery}
        choose={choose}
        error={error}
        retry={() => retry((n) => n + 1)}
        notice={<Incoming incoming={incoming} />}
      />
    )
  if (!snap || snap.project.id !== project)
    return (
      <main className="projectWait">
        {error ? (
          <>
            <Problem
              action="Open project"
              error={error}
              retry={() => {
                fail('')
                retry((n) => n + 1)
              }}
            />
            <button className="border" onClick={() => choose('')}>
              Home
            </button>
          </>
        ) : (
          <Loading label="Opening project…" layout="cards" />
        )}
      </main>
    )
  return (
    <Studio
      openMedia={() => openMedia('')}
      s={snap}
      key={project}
      {...{ incoming, newer }}
      target={visit}
      {...{ projects, choose, past, setPast, error }}
      refresh={() => refresh.current()}
    />
  )
}
function Incoming({ incoming }: { incoming: ReturnType<typeof useFollow> }) {
  return (
    <>
      {incoming.pending && (
        <div className="notice" role="status">
          Codex has {incoming.pending.proposal ? 'a proposal' : 'a canvas view'} ready.
          <button onClick={incoming.view}>Open {incoming.pending.proposal ? 'proposal' : 'view'}</button>
          <button onClick={incoming.dismiss}>Dismiss</button>
        </div>
      )}
      {incoming.error && (
        <div className="notice" role="alert">
          {incoming.error}
          <button onClick={incoming.clear}>Dismiss</button>
        </div>
      )}
    </>
  )
}
function Studio({
  openMedia,
  s,
  target,
  incoming,
  newer,
  projects,
  choose,
  past,
  setPast,
  error,
  refresh,
}: {
  openMedia: () => void
  s: Snapshot
  target?: Focus
  incoming: ReturnType<typeof useFollow>
  newer: boolean
  projects: Ref[]
  choose: (v: string) => void
  past: string
  setPast: (r: string) => void
  error: string
  refresh: () => Promise<void>
}) {
  const p = s.project
  const discovery = p.directions.length === 1 && p.directions[0].id === 'discovery'
  const [jump, inspect] = useState<{ section: Section }>()
  const [agent, panel] = useState<StudioPanel>()
  const [dialog, setDialog] = useState<ReviewDialog>()
  const show = (kind: Panel) => setDialog({ kind })
  const [canvasPin, requestPin] = useState(0)
  const [canvasTarget, aim] = useState<{ page?: string; key?: string; nonce?: string } | undefined>(target)
  const [tab, openTab] = useState(discovery ? 'Product' : 'Canvas'),
    [pick, focus] = useState<Pick>(),
    [compare, against] = useState<Snapshot>(),
    [comparisonKey, setComparisonKey] = useState('')
  const [view, display] = useState<Viewer>(defaults),
    [zoom, setZoom] = useState(false),
    [pinning, pin] = useState(false)
  useEffect(() => {
    if (!target?.nonce) return
    if (target.proposal) panel({ kind: 'draft', proposal: target.proposal })
    else {
      changeTab('Canvas')
      aim(target)
    }
  }, [target])
  const [msg, say] = useState('')
  const [active, track] = useState<Record<string, string>>({})
  const [taskId, chooseTask] = useState('')
  const [featured, setFeatured] = useState('')
  const [order, setOrder] = useState<string[]>([])
  const blind = order.length > 0
  const [offset, turn] = useState(0)
  const resumeFrame = useRef<{ page: string; key: string } | undefined>(undefined)
  const [previousLive, previousTrack] = useState('')
  const review = s.reviews.find((r) => r.revision === s.revision)
  const allowed = React.useMemo(() => permissions(s, s.report), [s])
  const old = s.latest !== s.revision
  const open = s.comments.filter((c) => !c.resolved)
  const revisionNo = s.history.length - s.history.findIndex((h) => h.revision === s.revision)
  const single = pick && locate(p, pick.key).state ? locate(p, pick.key).dir : undefined
  const available = single ? [single] : p.directions.slice(offset, offset + 3)
  const directionList = blind
    ? [...available].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
    : available
  const spotlight = directionList.find((d) => d.id === featured) ?? directionList[0]
  const landscape = !single && directionList.some((d) => d.width > d.height)
  const changeMask = () => {
    if (blind) setOrder([])
    else {
      const shuffled = available.map((d) => d.id)
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
      }
      setOrder(shuffled)
    }
    display((v) => ({ ...v, reset: v.reset + 1 }))
    track({})
    pin(false)
    setFeatured('')
  }
  const hide = () => setDialog(undefined)
  const reset = () => {
    chooseTask('')
    display((v) => ({ ...v, reset: v.reset + 1 }))
    track({})
    pin(false)
  }
  function changeTab(name: string) {
    resumeFrame.current = undefined
    track({})
    if (name !== 'Canvas') aim(undefined)
    if (name !== 'System') inspect(undefined)
    openTab(name)
    chooseTask('')
    setOrder([])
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
      if (e.key === 'Escape' && !dialog && !document.querySelector('dialog[open]')) {
        if (pinning) pin(false)
        else if (compare) against(undefined)
        else if (single && resumeFrame.current) {
          const last = resumeFrame.current
          changeTab('Canvas')
          aim(last)
        } else if (single) changeTab('Directions')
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
  const begin = (anchor: Anchor) => {
    pin(false)
    const option = directionList.findIndex((d) => d.id === locate(p, anchor.key).dir?.id)
    const mask = blind && option >= 0 ? 'Option ' + String.fromCharCode(65 + option + offset) : undefined
    setDialog({ kind: 'write', revision: s.revision, anchor, mask })
  }
  const approve = (dir?: Direction) =>
    setDialog({ kind: 'approve', revision: s.revision, scope: dir ? 'direction:' + dir.id : 'handoff' })
  const shared = sharedTasks(p, directionList)
  const task = shared.find((t) => t.id === taskId)
  const keyFor = (d: Direction) => (single && pick ? pick.key : (task?.routes[d.id] ?? d.start))
  const currentKey = (d: Direction) =>
    active[d.id] && locate(p, active[d.id]).state ? active[d.id] : keyFor(d)
  const retrieve = async (rev: string) => {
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
  const cta = (d: Direction) => {
    if (discovery || blind) return null
    const picked = d.id === s.selected
    return (
      <button
        disabled={!allowed.direction || picked}
        title={!allowed.direction ? 'See More → Codex activity for progress' : undefined}
        className={picked ? 'chosen' : 'selectDir'}
        onClick={() => approve(d)}
      >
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
  return (
    <div className="studio">
      <header className="top">
        <div className="row identity">
          <button className="brand homeLink" title="Home" aria-label="Home" onClick={() => choose('')}>
            <img src="/mark.svg" alt="" />
            Home
          </button>
          <i className="slash" />
          <button
            className="project"
            title={p.name}
            onClick={() => show('projects')}
            aria-label={'Project ' + p.name}
          >
            <bdi>{p.name}</bdi>
            <ChevronDown />
          </button>
        </div>
        <nav aria-label="Workspace">
          {tabs.map(([name, title, Icon]) => (
            <button
              key={name}
              aria-current={name === tab ? 'page' : undefined}
              onClick={() => changeTab(name)}
            >
              {name === 'Directions' && p.directions.length === 1 ? (
                <>
                  <Play />
                  Preview
                </>
              ) : (
                <>
                  <Icon />
                  {title}
                </>
              )}
            </button>
          ))}
        </nav>
        <div className="row actions">
          <QuickActions
            single={p.directions.length === 1}
            navigate={changeTab}
            inspect={(section) => {
              inspect({ section })
              changeTab('System')
            }}
            comments={() => show('comments')}
            history={() => show('history')}
            codex={() => panel({ kind: 'connection' })}
            home={() => choose('')}
          />
          <button className="agentButton" onClick={() => panel({ kind: 'connection' })}>
            <Compass />
            Codex
          </button>
          <button title="Version history" onClick={() => show('history')} aria-label="Version history">
            <History />
            <span>v{revisionNo}</span>
          </button>
          <button className="border" onClick={() => show('comments')} title="Comments" aria-label="Comments">
            <MessageSquare />
            <span>Comments</span>
            {open.length > 0 && <b>{open.length}</b>}
          </button>
          <ProjectMenu media={openMedia}
            tab={tab}
            changeTab={changeTab}
            following={incoming.following}
            follow={incoming.follow}
          />
        </div>
      </header>
      {newer && (
        <div className="notice">
          A newer version is ready. Loading it will restart the prototype.
          <button onClick={refresh}>Load version</button>
        </div>
      )}
      <Incoming incoming={incoming} />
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
      {error && <Problem error={error} action="Refresh the project" retry={refresh} />}
      {tab === 'Canvas' ? (
        <Canvas
          s={s}
          target={canvasTarget}
          ask={(page, anchor, keys) => panel({ kind: 'ask', target: { page, anchor, keys } })}
          present={(point) => {
            const page = document.querySelector<HTMLElement>('.canvasWindow')?.dataset.page || 'all'
            present(point)
            resumeFrame.current = { page, key: point.key }
          }}
          {...{ begin, refresh, approve }}
          comments={() => show('comments')}
          canChoose={!discovery && allowed.direction}
          requestPin={canvasPin}
        />
      ) : tab === 'Directions' ? (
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
              {!blind && (
                <button className="quiet" onClick={() => show('brief')}>
                  <BookOpen />
                  Brief
                </button>
              )}
              {!single && p.directions.length > 3 && (
                <select
                  aria-label="Directions group"
                  value={offset}
                  onChange={(e) => {
                    turn(+e.target.value)
                    chooseTask('')
                    setOrder([])
                  }}
                >
                  {Array.from({ length: Math.ceil(p.directions.length / 3) }, (_, i) => (
                    <option key={i} value={i * 3}>
                      {i * 3 + 1}–{Math.min(i * 3 + 3, p.directions.length)}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="tools">
              {!single && directionList.length > 1 && (
                <button
                  aria-label="Blind comparison"
                  title={
                    blind
                      ? 'Reveal names and reset the prototypes'
                      : 'Shuffle and restart without recommendations'
                  }
                  aria-pressed={blind}
                  onClick={changeMask}
                  className={blind ? 'blindOn' : ''}
                >
                  {blind ? (
                    <>
                      <Eye />
                      Reveal
                    </>
                  ) : (
                    <EyeOff />
                  )}
                </button>
              )}
              {!single && shared.length > 0 && (
                <select
                  className="sharedStage"
                  aria-label="Compare the same task"
                  title="Start every direction at the same task"
                  value={task?.id ?? ''}
                  onChange={(e) => {
                    reset()
                    chooseTask(e.target.value)
                  }}
                >
                  <option value="">Compare a task</option>
                  {shared.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              )}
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
                aria-label={pinning ? 'Cancel' : 'Pin comment'}
                className={pinning ? 'primary' : 'border'}
                onClick={() => pin(!pinning)}
              >
                <MessageSquarePlus />
                <span className="pinLabel">{pinning ? 'Cancel' : 'Pin comment'}</span>
              </button>
            </div>
          </div>
          {pinning && (
            <div className="notice floating">Select an element by clicking it or pressing Enter.</div>
          )}
          <div
            className={
              'canvas' +
              (single ? ' focused' : '') +
              (compare ? ' comparing' : '') +
              (landscape ? ' landscape' : '')
            }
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
              <div className={'design' + (spotlight === d ? ' heroPreview' : '')} key={d.id}>
                <div className="designHead">
                  {!single ? (
                    <>
                      {!blind && <span className="letter">{String.fromCharCode(65 + i + offset)}</span>}
                      <h2>{blind ? 'Option ' + String.fromCharCode(65 + i + offset) : d.name}</h2>
                      {!blind && d.recommended && (
                        <span className="recommend" title="Recommended">
                          <Star size={12} fill="currentColor" />
                          <span>Recommended</span>
                        </span>
                      )}
                      {landscape && d !== spotlight && (
                        <button className="switchHero" onClick={() => setFeatured(d.id)}>
                          Enlarge
                        </button>
                      )}
                      {!blind && (
                        <button
                          className="icon end"
                          aria-label={'Expand ' + d.name}
                          title="Expand preview"
                          onClick={() => present({ key: currentKey(d) })}
                        >
                          <Maximize2 />
                        </button>
                      )}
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
                  dir={blind ? { ...d, name: 'Option ' + String.fromCharCode(65 + i + offset) } : d}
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
                  {blind ? (
                    <button
                      onClick={() =>
                        begin({
                          key: currentKey(d),
                          locale: view.locale,
                          theme: view.theme,
                          width: d.width,
                          height: d.height,
                        })
                      }
                    >
                      <MessageSquarePlus />
                      Comment
                    </button>
                  ) : single ? (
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
                {single.rationale !== now.state?.goal && <p>{single.rationale}</p>}
                <h3>Current task</h3>
                <p>{now.state?.goal}</p>
                <Why s={s} live={live} present={present} comment={begin} />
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
      ) : tab === 'Process' ? (
        <Activity s={s} present={present} go={changeTab} />
      ) : tab === 'Product' ? (
        <Product s={s} present={present} comment={begin} />
      ) : tab === 'Flow map' ? (
        <Catalog s={s} present={present} />
      ) : tab === 'System' ? (
        <System
          jump={jump}
          key={s.project.id}
          s={s}
          refresh={refresh}
          present={present}
          focus={(key) => {
            changeTab('Canvas')
            aim({ page: 'all', key })
          }}
        />
      ) : tab === 'Coverage' ? (
        <Coverage s={s} present={present} />
      ) : (
        <Checks s={s} present={present} />
      )}
      <footer className="status">
        <span>
          <i className="liveDot" />
          {blind ? 'Blind comparison' : tab === 'Directions' ? 'Interactive preview' : p.name}
          <span className="muted">
            {blind
              ? 'Recommendations hidden'
              : tab === 'Directions'
                ? ' · Sample data'
                : ' · ' + titleFor(tab)}
          </span>
        </span>
        {!blind && review && !old && !s.handoffApproved && (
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
        {!blind && s.selected && (
          <button
            className="textAction"
            disabled={!allowed.handoff || s.handoffApproved}
            title={!allowed.handoff ? 'See More → Codex activity for progress' : undefined}
            onClick={() => approve()}
          >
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
      {agent && <CodexStudio {...{ s, choose, say, refresh }} panel={agent} set={panel} />}
      {dialog && (
        <ReviewSheet
          {...{ s, projects, choose, hide, present, retrieve, refresh, say }}
          pane={dialog}
          startPin={() => {
            if (tab === 'Canvas') {
              hide()
              requestPin((n) => n + 1)
            } else {
              changeTab('Directions')
              pin(true)
            }
          }}
          loadRevision={(rev) => {
            changeTab(tab === 'Canvas' ? 'Canvas' : 'Directions')
            setPast(rev === s.latest ? '' : rev)
          }}
        />
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(
  <>
    <Main />
    <AppearanceNotice />
  </>,
)
