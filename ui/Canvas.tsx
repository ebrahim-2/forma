import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Check,
  FilePlus2,
  GripVertical,
  Layers,
  MessageSquare,
  PanelLeftOpen,
  Play,
  X,
} from 'lucide-react'
import type { Anchor, Direction } from '../src/types'
import { layoutFor, workspacePages, type LayoutDraft } from '../src/review-pages'
import type { CanvasPage } from '../src/canvas-pages'
import { api, params, type Snapshot, type Pick } from './shared'
import { CanvasSidebar, PageDialog, type PageAction } from './CanvasSidebar'
import { CanvasTools, type CanvasTool } from './CanvasTools'
import { useCanvasCamera } from './use-canvas-camera'
import { compose, visible, type Artboard } from './canvas-layout'
import { CanvasImage } from './CanvasImage'
import { FramePanel } from './FramePanel'
import './canvas.css'

type Route = { page?: string; key?: string }
type Props = {
  s: Snapshot
  target?: Route
  present: (point: Pick) => void
  begin: (a: Anchor) => void
  comments: () => void
  refresh: () => Promise<void>
  canChoose: boolean
  approve: (dir: Direction) => void
  requestPin: number
}
type Move = { key: string; left: number; top: number; x: number; y: number; pointer: number; moved: boolean }
function readPage(project: string) {
  try {
    return localStorage.getItem('forma.page.' + project) ?? 'all'
  } catch {
    return 'all'
  }
}
function remember(project: string, page: string) {
  try {
    localStorage.setItem('forma.page.' + project, page)
  } catch {
    /* optional navigation preference */
  }
}
function pinned(f: Artboard, x: number, y: number): Anchor {
  const t = f.item?.target
  const limit = (n: number) => Math.max(0, Math.min(1, n))
  return {
    key: f.key,
    x: limit(x),
    y: limit(y),
    width: f.width,
    height: f.height,
    theme: t?.theme ?? 'light',
    locale: t?.locale ?? 'en',
    fontScale: t?.fontScale ?? 1,
  }
}
function pad(n: number) {
  return String(n).padStart(2, '0')
}
function framed(f: Artboard) {
  return { ...f, y: f.y - 60, height: f.height + 156 }
}

export function Canvas({ s, target, ...props }: Props) {
  const p = s.project
  const pages = useMemo(() => workspacePages(p, s.layout), [p, s.layout])
  const draft = useMemo(() => layoutFor(pages, s.layout), [pages, s.layout])
  const [route, go] = useState<Route>(() => (target?.page ? target : { page: readPage(p.id) }))
  const [edit, editor] = useState<PageAction>()
  const [saving, busy] = useState(false)
  const [error, issue] = useState('')
  const [sidebar, setSidebar] = useState(true)
  const page = pages.find((v) => v.id === route.page) ?? pages[0]
  const readonly = s.revision !== s.latest
  const savingRef = useRef(false)
  useEffect(() => remember(p.id, page.id), [p.id, page.id])
  function open(action: PageAction) {
    issue('')
    editor(action)
  }
  async function save(next: LayoutDraft, id?: string) {
    if (readonly || savingRef.current) return
    savingRef.current = true
    busy(true)
    issue('')
    try {
      await api('layout' + params(p.id, s.revision), { ...next, base: s.layout?.id ?? null })
      await props.refresh()
      editor(undefined)
      if (id) go({ page: id })
    } catch (err) {
      issue(err instanceof Error ? err.message : 'Could not save page.')
      await props.refresh()
    } finally {
      busy(false)
      savingRef.current = false
    }
  }
  function reorder(id: string, by: number) {
    const pages = [...draft.pages],
      i = pages.findIndex((p) => p.id === id)
    if (i < 0 || !pages[i + by]) return
    const [item] = pages.splice(i, 1)
    pages.splice(i + by, 0, item)
    void save({ ...draft, pages })
  }
  return (
    <main className="designCanvas" aria-label="Design canvas">
      <Workspace
        key={page.id + '@' + s.revision}
        {...props}
        s={s}
        target={route}
        pages={pages}
        page={page}
        draft={draft}
        saving={saving}
        readonly={readonly}
        go={go}
        edit={open}
        save={save}
        reorder={reorder}
        sidebar={sidebar}
        toggle={() => setSidebar((b) => !b)}
      />
      {edit && (
        <PageDialog
          action={edit}
          all={pages[0]}
          draft={draft}
          save={save}
          close={() => {
            if (!saving) {
              editor(undefined)
              issue('')
            }
          }}
          saving={saving}
          error={error}
        />
      )}
      {!edit && error && (
        <div className="canvasWarning" role="alert">
          {error}
          <button onClick={() => issue('')} aria-label="Dismiss">
            <X />
          </button>
        </div>
      )}
    </main>
  )
}

type PageProps = Props & {
  pages: CanvasPage[]
  page: CanvasPage
  draft: LayoutDraft
  readonly: boolean
  saving: boolean
  go: (route: Route) => void
  edit: (action: PageAction) => void
  save: (next: LayoutDraft, id?: string) => Promise<void>
  reorder: (id: string, by: number) => void
  sidebar: boolean
  toggle: () => void
}
function Workspace({
  s,
  pages,
  page,
  draft,
  go,
  target,
  edit,
  save,
  reorder,
  saving,
  readonly,
  sidebar,
  toggle,
  present,
  begin,
  comments,
  canChoose,
  approve,
  requestPin,
}: PageProps) {
  const p = s.project
  const drawing = useMemo(() => compose(p, page, s.report?.cases), [p, page, s.report])
  const [term, search] = useState('')
  const [selected, select] = useState(target?.key ?? '')
  // Highlight immediately, but avoid moving the target between two clicks.
  const [waitForDoubleClick, deferPanel] = useState(false)
  useEffect(() => {
    if (!waitForDoubleClick) return
    const timer = window.setTimeout(() => deferPanel(false), 240)
    return () => window.clearTimeout(timer)
  }, [waitForDoubleClick, selected])
  const [playing, play] = useState('')
  const [current, navigate] = useState('')
  const [counter, restart] = useState(0)
  const [tool, setTool] = useState<CanvasTool>('select')
  const [drag, move] = useState<Move>()
  const moving = useRef<Move | undefined>(undefined)
  const suppress = useRef(false)
  const [activePin, point] = useState('')
  const selectedFrame = drawing.byKey.get(selected)
  const canEdit = !readonly && !saving
  const clear = () => {
    select('')
    point('')
    play('')
    setTool('select')
  }
  const view = useCanvasCamera({
    bounds: drawing.bounds,
    initial: drawing.initial,
    storageKey: p.id + ':' + page.id,
    hand: tool === 'hand',
    onBlank: clear,
  })
  const { camera, size } = view
  const z = camera.zoom
  const pins = useMemo(() => {
    const groups = new Map<string, typeof s.comments>()
    for (const c of s.comments)
      if (!c.resolved) {
        if (!groups.has(c.anchor.key)) groups.set(c.anchor.key, [])
        groups.get(c.anchor.key)!.push(c)
      }
    return groups
  }, [s.comments])
  const counts = useMemo(() => new Map([...pins].map(([k, v]) => [k, v.length])), [pins])
  const stop = () => {
    play('')
    navigate('')
    setTool('select')
  }
  const moveFocus = (f: Artboard) => {
    select(f.key)
    point('')
    stop()
    if (f.height * z < 240 || f.width * z < 110) view.fit(framed(f))
    else view.center(framed(f))
  }
  const jump = (key: string) => {
    const f = drawing.byKey.get(key)
    if (f) moveFocus(f)
    else go({ page: 'all', key })
  }
  const start = (f?: Artboard) => {
    const item =
      f ?? selectedFrame ?? drawing.frames.find((f) => visible(f, camera, size)) ?? drawing.frames[0]
    if (!item) return
    setTool('select')
    select(item.key)
    point('')
    play(item.key)
    navigate(item.key)
    view.fit(framed(item))
  }
  const fitSelection = () => {
    if (selectedFrame) view.fit(framed(selectedFrame))
  }
  const switchTool = (next: CanvasTool) => {
    point('')
    setTool(next)
  }
  const comment = useCallback(
    (a: Anchor) => {
      begin(a)
      setTool('select')
    },
    [begin],
  )
  const handlePin = useRef(requestPin)
  useEffect(() => {
    if (handlePin.current !== requestPin) {
      setTool('comment')
      handlePin.current = requestPin
    }
  }, [requestPin])
  useLayoutEffect(() => {
    const f = target?.key && drawing.byKey.get(target.key)
    if (f) {
      select(f.key)
      view.fit(framed(f))
    }
  }, [target])
  const wasEmpty = useRef(!drawing.frames.length)
  useEffect(() => {
    if (wasEmpty.current && drawing.frames.length) view.fit(drawing.initial)
    wasEmpty.current = !drawing.frames.length
    if (selected && !selectedFrame) clear()
  }, [drawing])
  function applyPosition(key: string, x: number, y: number) {
    const positions = draft.positions.filter((v) => v.page !== page.id || v.key !== key)
    positions.push({ page: page.id, key, x, y })
    void save({ ...draft, positions }).finally(() => move(undefined))
  }
  function startMove(e: React.PointerEvent<HTMLButtonElement>, f: Artboard) {
    if (e.button !== 0 || !canEdit || tool !== 'select' || view.space || playing) return
    e.currentTarget.setPointerCapture(e.pointerId)
    moving.current = {
      key: f.key,
      left: e.clientX,
      top: e.clientY,
      x: f.x,
      y: f.y,
      pointer: e.pointerId,
      moved: false,
    }
    suppress.current = false
  }
  function onMove(e: React.PointerEvent<HTMLButtonElement>, f: Artboard) {
    const m = moving.current
    if (!m || m.pointer !== e.pointerId) return
    const dx = e.clientX - m.left,
      dy = e.clientY - m.top
    if (!m.moved && Math.hypot(dx, dy) < 4) return
    const snap = (value: number) => Math.round(value / (e.shiftKey ? 8 : 1)) * (e.shiftKey ? 8 : 1)
    moving.current = { ...m, moved: true, x: snap(f.x + dx / z), y: snap(f.y + dy / z) }
    move(moving.current)
  }
  function endMove(e: React.PointerEvent<HTMLButtonElement>) {
    const m = moving.current
    if (!m || m.pointer !== e.pointerId) return
    moving.current = undefined
    suppress.current = m.moved
    if (m.moved) applyPosition(m.key, m.x, m.y)
  }
  const reset = () => {
    if (!canEdit || !s.layout) return
    const positions = draft.positions.filter((pos) => pos.page !== page.id)
    const restored = workspacePages(p, { ...s.layout, positions }).find((item) => item.id === page.id)
    if (restored) void save({ ...draft, positions }).then(() => view.fit(compose(p, restored).initial))
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        document.querySelector('dialog[open]') ||
        (e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable=true]')
      )
        return
      const mod = e.ctrlKey || e.metaKey
      if (e.key === 'Escape') {
        if (activePin) point('')
        else if (tool !== 'select') setTool('select')
        else if (playing) stop()
        else clear()
      } else if (e.key === '+' || e.key === '=') view.zoom(1.22)
      else if (e.key === '-') view.zoom(1 / 1.22)
      else if (e.key === '0' || (e.shiftKey && e.code === 'Digit1')) view.fit()
      else if (e.shiftKey && e.code === 'Digit2') fitSelection()
      else if (mod && e.key === '1') view.actual()
      else if (mod || e.altKey) return
      else if (e.key === 'v') setTool('select')
      else if (e.key === 'h') setTool('hand')
      else if (e.key === 'c') setTool('comment')
      else if (e.key === 'p') playing ? stop() : start()
      else if (e.key === 'Enter' && selectedFrame && !(e.target as Element)?.closest('button')) start()
      else if (e.key.startsWith('Arrow')) {
        const { x, y, zoom } = camera
        view.moveTo(
          (size.width / 2 - x + (e.key === 'ArrowRight' ? 100 : e.key === 'ArrowLeft' ? -100 : 0)) / zoom,
          (size.height / 2 - y + (e.key === 'ArrowDown' ? 100 : e.key === 'ArrowUp' ? -100 : 0)) / zoom,
        )
      } else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const pinsShown = z > 0.14 && !drag && !playing
  const large = drawing.frames.length > 80
  const previewing = !!playing
  const focusFrame = playing || waitForDoubleClick ? undefined : selectedFrame
  const empty = drawing.frames.length === 0
  const pin = s.comments.find((c) => c.id === activePin && !c.resolved)
  return (
    <>
      {sidebar && (
        <CanvasSidebar
          {...{ pages, page, drawing, selected, counts, term, search, jump, edit, reorder, readonly, reset }}
          choose={(id) => {
            if (page.id === id) {
              clear()
              view.fit(drawing.initial)
            } else go({ page: id })
          }}
          hide={toggle}
        />
      )}
      <section className="canvasStage">
        <div
          ref={view.ref}
          className={
            'canvasWindow ' +
            (view.dragging
              ? 'isPanning'
              : view.space || tool === 'hand'
                ? 'useHand'
                : tool === 'comment'
                  ? 'useComment'
                  : '')
          }
          data-page={page.id}
          tabIndex={0}
          aria-label={'Canvas · ' + page.name}
          style={{
            backgroundSize: Math.max(9, 24 * z) + 'px ' + Math.max(9, 24 * z) + 'px',
            backgroundPosition: camera.x + 'px ' + camera.y + 'px',
          }}
        >
          {drawing.sections.map((section) => {
            const width = section.width * z
            const top = camera.y + section.y * z - (z >= 0.26 ? Math.min(77, 218 * z) : 40)
            if (
              width < 130 ||
              (z < 0.18 && drawing.sections.length > 1 && section.y > drawing.sections[0].y) ||
              top < -50 ||
              top > size.height ||
              playing
            )
              return null
            return (
              <div
                key={section.id}
                className="sectionTitle"
                style={{ left: camera.x + section.x * z, top, width }}
              >
                {section.dir && <span className="sectionColor" style={{ background: section.dir.accent }} />}
                <b dir="auto">{section.name}</b>
                {section.dir && s.selected === section.dir.id && <Check />}
                <small>
                  {section.frames.length} {section.frames.length === 1 ? 'artboard' : 'artboards'}
                </small>
                <i />
                {section.dir && width > 300 && drawing.sections.length > 1 && (
                  <button
                    aria-label={'Open ' + section.name + ' page'}
                    onClick={() => go({ page: 'direction:' + section.id })}
                  >
                    Open page <ArrowUpRight />
                  </button>
                )}
              </div>
            )
          })}
          {drawing.frames.map((f) => {
            const isLive = playing === f.key
            const movingFrame = drag?.key === f.key
            if (!isLive && !movingFrame && !visible(f, camera, size, 140)) return null
            const x = camera.x + (movingFrame ? drag.x : f.x) * z
            const y = camera.y + (movingFrame ? drag.y : f.y) * z
            const width = f.width * z,
              height = f.height * z
            const tiny = width < 28 && large
            const aim = selected === f.key
            const notes = pins.get(f.key) ?? []
            return (
              <div
                className={
                  'artboard' +
                  (aim ? ' activeBoard' : '') +
                  (isLive ? ' playingBoard' : '') +
                  (movingFrame ? ' movingBoard' : '')
                }
                data-frame={f.key}
                key={f.key}
                style={{ width, height, transform: 'translate3d(' + x + 'px,' + y + 'px,0)' }}
              >
                {z >= 0.26 && width >= 78 && (
                  <div className="frameTitle">
                    <button
                      className="frameLabel"
                      title={readonly ? f.name : f.name + ' · Drag to move'}
                      aria-label={'Select ' + f.name}
                      onPointerDown={(e) => startMove(e, f)}
                      onPointerMove={(e) => onMove(e, f)}
                      onPointerUp={endMove}
                      onPointerCancel={() => {
                        moving.current = undefined
                        move(undefined)
                      }}
                      onClick={() => {
                        if (suppress.current) {
                          suppress.current = false
                          return
                        }
                        stop()
                        select(f.key)
                        point('')
                      }}
                    >
                      <span>{pad(f.number)}</span>
                      <bdi>{f.name}</bdi>
                      {canEdit && <GripVertical />}
                    </button>
                    {width >= 140 && !isLive && (
                      <button
                        className="framePlay"
                        title="Play prototype"
                        aria-label={'Play ' + f.name}
                        onClick={() => start(f)}
                      >
                        <Play />
                      </button>
                    )}
                    {width >= 172 && !isLive && (
                      <button
                        className="frameExplore"
                        title="Explore design and specifications"
                        aria-label={'Explore ' + f.name}
                        onClick={() => present({ key: f.key })}
                      >
                        <ArrowUpRight />
                      </button>
                    )}
                  </div>
                )}
                {!tiny && (
                  <div
                    className="frameContent"
                    style={{ width: f.width, height: f.height, transform: 'scale(' + z + ')' }}
                  >
                    <CanvasImage
                      s={s}
                      item={f.item}
                      frameKey={f.key}
                      width={f.width}
                      height={f.height}
                      name={f.name}
                      priority={visible(f, camera, size)}
                      zoom={z}
                      live={isLive}
                      reset={counter}
                      onNavigate={navigate}
                      onPick={isLive && tool === 'comment' ? comment : undefined}
                      onCancel={() => setTool('select')}
                    />
                  </div>
                )}
                {!isLive && (
                  <button
                    className="frameFace"
                    aria-label={'Artboard ' + f.name}
                    aria-pressed={aim}
                    onDoubleClick={() => {
                      if (tool === 'select' && !document.querySelector('dialog[open]')) start(f)
                    }}
                    onClick={(e) => {
                      if (tool === 'comment') {
                        const r = e.currentTarget.getBoundingClientRect()
                        comment(
                          pinned(
                            f,
                            e.detail ? (e.clientX - r.left) / r.width : 0.5,
                            e.detail ? (e.clientY - r.top) / r.height : 0.5,
                          ),
                        )
                      } else if (tool === 'select') {
                        if (!focusFrame && e.detail === 1) deferPanel(true)
                        point('')
                        select(f.key)
                        stop()
                      }
                    }}
                  />
                )}
                {pinsShown &&
                  notes.map((c, i) => (
                    <button
                      key={c.id}
                      className="artPin"
                      style={{
                        left: (c.anchor.x ?? 0.95) * width,
                        top: c.anchor.y === undefined ? 15 + i * 30 : c.anchor.y * height,
                      }}
                      aria-label={'Comment on ' + f.name}
                      title={c.body}
                      onClick={() => point(activePin === c.id ? '' : c.id)}
                    >
                      {i + 1}
                    </button>
                  ))}
              </div>
            )
          })}
        </div>
        {!sidebar && (
          <button className="railOpen" aria-label="Show sidebar" onClick={toggle}>
            <PanelLeftOpen />
          </button>
        )}
        {pin && (
          <div className="canvasNote">
            <header>
              <MessageSquare />
              <b>Comment</b>
              <button className="icon" aria-label="Close comment" onClick={() => point('')}>
                <X />
              </button>
            </header>
            <p dir="auto">{pin.body}</p>
            <button onClick={comments}>
              View thread <ArrowUpRight />
            </button>
          </div>
        )}
        {empty ? (
          <div className="emptyPage">
            <Layers />
            <h2 dir="auto">{page.name}</h2>
            <p>Choose screens for this review page.</p>
            {page.kind === 'review' && canEdit && (
              <button className="primary" onClick={() => edit({ kind: 'edit', page })}>
                <FilePlus2 />
                Add artboards
              </button>
            )}
          </div>
        ) : (
          <CanvasTools
            {...{ tool, view, drawing, stop, fitSelection }}
            canFit={!!selectedFrame}
            setTool={switchTool}
            live={previewing}
            play={() => start()}
            reset={() => restart((n) => n + 1)}
          />
        )}
        {tool === 'comment' && (
          <div className="canvasHint">
            Click {previewing ? 'an element' : 'an artboard'} to pin a comment <kbd>Esc</kbd>
          </div>
        )}
        {playing && current && tool !== 'comment' && (
          <button className="liveTarget" onClick={() => present({ key: current })}>
            Explore current screen <ArrowUpRight />
          </button>
        )}
        {page.description && !playing && tool !== 'comment' && (
          <div className="pageDescription">{page.description}</div>
        )}
        {saving && <small className="savingLayout">Saving…</small>}
      </section>
      {focusFrame && (
        <FramePanel
          key={focusFrame.key}
          {...{ s, page, comments, canChoose, jump }}
          frame={focusFrame}
          close={clear}
          play={() => start(focusFrame)}
          open={() => present({ key: focusFrame.key })}
          choose={() => approve(focusFrame.dir)}
          collect={() => edit({ kind: 'new', initial: [focusFrame.key] })}
          pin={comment}
        />
      )}
    </>
  )
}
