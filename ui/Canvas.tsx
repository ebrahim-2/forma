import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Check,
  FilePlus2,
  GripVertical,
  Layers,
  MessageSquare,
  PanelLeftOpen,
  MousePointer2,
  Play,
  X,
} from 'lucide-react'
import type { Anchor, Direction } from '../src/types'
import { layoutFor, workspacePages, type LayoutDraft } from '../src/review-pages'
import type { CanvasPage } from '../src/canvas-pages'
import { api, params, type Snapshot, type Pick } from './shared'
import { CanvasSidebar, CanvasFind, PageDialog, type PageAction } from './CanvasSidebar'
import { CanvasTools, type CanvasTool } from './CanvasTools'
import { useCanvasCamera } from './use-canvas-camera'
import { compose, extent, visible, type Artboard } from './canvas-layout'
import { layoutHistory, recordLayout } from './canvas-history'
import { CanvasOverview } from './CanvasOverview'
import { CanvasImage } from './CanvasImage'
import { FramePanel } from './FramePanel'
import './canvas.css'

type Route = { page?: string; key?: string; nonce?: string }
type Props = {
  s: Snapshot
  target?: Route
  present: (point: Pick) => void
  begin: (a: Anchor) => void
  ask: (page: string, anchor: Anchor, keys: string[]) => void
  comments: () => void
  refresh: () => Promise<void>
  canChoose: boolean
  approve: (dir: Direction) => void
  requestPin: number
}
type Move = {
  head: string
  key: string
  left: number
  top: number
  x: number
  y: number
  pointer: number
  moved: boolean
}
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
  const all = useMemo(() => compose(p, pages[0], s.report?.cases), [p, pages, s.report])
  const draft = useMemo(() => layoutFor(pages, s.layout), [pages, s.layout])
  const [route, go] = useState<Route>(() => (target?.page ? target : { page: readPage(p.id) }))
  const lastTarget = useRef(target)
  useLayoutEffect(() => {
    if (target && target !== lastTarget.current && (target.nonce || target.page || target.key))
      go({ ...target, page: target.page ?? 'all' })
    lastTarget.current = target
  }, [target])
  const [edit, editor] = useState<{ action: PageAction; head: string }>()
  const [saving, busy] = useState(false)
  const [error, issue] = useState('')
  const [sidebar, setSidebar] = useState(true)
  const page = pages.find((v) => v.id === route.page) ?? pages[0]
  const readonly = s.revision !== s.latest
  const savingRef = useRef(false)
  useEffect(() => remember(p.id, page.id), [p.id, page.id])
  const head = s.revision + ':' + (s.layout?.id ?? '')
  const history = layoutHistory(p.id, head)
  const stale =
    'This canvas changed since you started editing. Close this dialog and review the latest layout.'
  function open(action: PageAction) {
    issue('')
    editor({ action, head })
  }
  async function save(
    next: LayoutDraft,
    id?: string,
    expected = head,
    op: 'edit' | 'undo' | 'redo' = 'edit',
  ) {
    if (head !== expected) {
      issue('Another edit changed this canvas. Review the latest layout before trying again.')
      return
    }
    if (readonly || savingRef.current) return
    savingRef.current = true
    busy(true)
    issue('')
    try {
      const saved = await api('layout' + params(p.id, s.revision), { ...next, base: s.layout?.id ?? null })
      if (saved?.data?.id)
        recordLayout(p.id, history, { draft, page: page.id }, s.revision + ':' + saved.data.id, op)
      await props.refresh()
      editor(undefined)
      if (id && id !== page.id) go({ page: id })
    } catch (err) {
      issue(err instanceof Error ? err.message : 'Could not save page.')
      await props.refresh()
    } finally {
      busy(false)
      savingRef.current = false
    }
  }
  function replay(op: 'undo' | 'redo') {
    const step = history?.[op].at(-1)
    if (step) void save(step.draft, step.page, head, op)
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
        all={all}
        head={head}
        undo={history?.undo.length ? () => replay('undo') : undefined}
        redo={history?.redo.length ? () => replay('redo') : undefined}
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
          action={edit.action}
          all={all}
          draft={draft}
          save={(next, id) => save(next, id, edit.head)}
          close={() => {
            if (!saving) {
              editor(undefined)
              issue('')
            }
          }}
          saving={saving}
          stale={edit.head !== head}
          error={edit.head !== head ? stale : error}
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
  all: ReturnType<typeof compose>
  page: CanvasPage
  draft: LayoutDraft
  readonly: boolean
  saving: boolean
  go: (route: Route) => void
  edit: (action: PageAction) => void
  head: string
  undo?: () => void
  redo?: () => void
  save: (next: LayoutDraft, id?: string, expected?: string) => Promise<void>
  reorder: (id: string, by: number) => void
  sidebar: boolean
  toggle: () => void
}
function Workspace({
  s,
  pages,
  all,
  page,
  draft,
  head,
  undo,
  redo,
  ask,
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
  const drawing = useMemo(
    () => (page.kind === 'all' ? all : compose(p, page, s.report?.cases)),
    [all, p, page, s.report],
  )
  const [finding, find] = useState(false)
  const [exploring, explore] = useState(false)
  const [keys, setKeys] = useState<string[]>(target?.key ? [target.key] : [])
  const selected = keys[0] ?? ''
  const select = (key: string, additive = false) => {
    if (!additive) setKeys(key ? [key] : [])
    else setKeys((current) => (current.includes(key) ? current.filter((k) => k !== key) : [key, ...current]))
  }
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
    navigate('')
    explore(false)
    setTool('select')
  }
  const view = useCanvasCamera({
    bounds: drawing.bounds,
    initial: drawing.initial,
    storageKey: p.id + ':' + page.id,
    hand: tool === 'hand',
    frames: drawing.frames,
    onBlank: () => (playing ? explore(false) : clear()),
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
    explore(false)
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
    explore(false)
    select(item.key)
    point('')
    play(item.key)
    navigate(item.key)
    view.fit(framed(item))
  }
  const fitSelection = () => {
    if (keys.length > 1) view.fit(extent(keys.map((k) => framed(drawing.byKey.get(k)!))))
    else if (selectedFrame) view.fit(framed(selectedFrame))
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
  const askElement = (a: Anchor) => {
    setTool('select')
    // Never include text excerpts from a running prototype. A stable anchor
    // and a clean rendered state identify the element without form values.
    const { excerpt: _text, ...anchor } = a
    ask(drawing.byKey.has(a.key) ? page.id : 'all', anchor, [a.key])
  }
  const handlePin = useRef(requestPin)
  useEffect(() => {
    if (handlePin.current !== requestPin) {
      setTool('comment')
      handlePin.current = requestPin
    }
  }, [requestPin])
  useLayoutEffect(() => {
    const f = target?.key && drawing.byKey.get(target.key)
    if (playing && (target?.key === current || !target?.key)) return
    if (f) {
      stop()
      select(f.key)
      view.fit(framed(f))
    } else if (target?.nonce) {
      clear()
      view.fit(drawing.initial)
    }
  }, [target])
  const wasEmpty = useRef(!drawing.frames.length)
  useEffect(() => {
    if (wasEmpty.current && drawing.frames.length) view.fit(drawing.initial)
    wasEmpty.current = !drawing.frames.length
    if (selected && !selectedFrame) clear()
    else if (keys.some((k) => !drawing.byKey.has(k))) setKeys(keys.filter((k) => drawing.byKey.has(k)))
  }, [drawing])
  function applyPosition({ key, x, y, head }: Move) {
    const positions = draft.positions.filter((v) => v.page !== page.id || v.key !== key)
    positions.push({ page: page.id, key, x, y })
    void save({ ...draft, positions }, undefined, head).finally(() => move(undefined))
  }
  function startMove(e: React.PointerEvent<HTMLButtonElement>, f: Artboard) {
    if (e.button !== 0 || !canEdit || tool !== 'select' || view.space || playing) return
    e.currentTarget.setPointerCapture(e.pointerId)
    moving.current = {
      head,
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
    if (m.moved) applyPosition(m)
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
      if (mod && e.key.toLowerCase() === 'k') {
        find(true)
      } else if (mod && e.key.toLowerCase() === 'z') {
        if (canEdit && !playing) (e.shiftKey ? redo : undo)?.()
      } else if (mod && e.key.toLowerCase() === 'y') {
        if (canEdit && !playing) redo?.()
      } else if (e.key === 'Escape') {
        if (activePin) point('')
        else if (tool !== 'select') setTool('select')
        else if (exploring) explore(false)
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
  const overview =
    drawing.frames.length >= 48 &&
    !playing &&
    !drag &&
    Math.min(drawing.frames[0].width, drawing.frames[0].height) * z < 48
  const previewing = !!playing
  const focusFrame = playing
    ? exploring
      ? all.byKey.get(current)
      : undefined
    : waitForDoubleClick || keys.length > 1
      ? undefined
      : selectedFrame
  const targetFrame = drawing.byKey.get(playing || target?.key || '')
  const visited = target?.key
    ? (playing ? current === target.key : selected === target.key) &&
      targetFrame &&
      visible(targetFrame, camera, size)
    : !drawing.frames.length || drawing.frames.some((frame) => visible(frame, camera, size))
  const locate = (next: Route) => {
    find(false)
    if (next.page === page.id) {
      if (next.key) jump(next.key)
      else {
        clear()
        view.fit(drawing.initial)
      }
    } else go(next)
  }
  const askFrame = (frame: Artboard, scope: string[]) => {
    const { x: _x, y: _y, ...anchor } = pinned(frame, 0, 0)
    ask(drawing.byKey.has(frame.key) ? page.id : 'all', anchor, scope)
  }
  const empty = drawing.frames.length === 0
  const pin = s.comments.find((c) => c.id === activePin && !c.resolved)
  return (
    <>
      {finding && <CanvasFind pages={pages} all={all} go={locate} close={() => find(false)} />}
      {sidebar && (
        <CanvasSidebar
          {...{ pages, page, drawing, selected, counts, jump, edit, reorder, readonly, reset }}
          initial={keys}
          undo={canEdit && !playing ? undo : undefined}
          redo={canEdit && !playing ? redo : undefined}
          find={() => find(true)}
          choose={(page) => locate({ page })}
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
          data-key={playing ? current : selected}
          data-nonce={visited && target?.page === page.id ? target.nonce : undefined}
          tabIndex={0}
          aria-label={'Canvas · ' + page.name}
          style={{
            backgroundSize: Math.max(9, 24 * z) + 'px ' + Math.max(9, 24 * z) + 'px',
            backgroundPosition: camera.x + 'px ' + camera.y + 'px',
          }}
        >
          {overview && (
            <CanvasOverview
              {...{ s, drawing, camera, size, counts }}
              open={(section) => {
                // An extremely wide group may span multiple viewports. Enter at
                // its first row if fitting the whole group would keep it collapsed.
                const tooWide = section.width / Math.max(1, size.width - 108) > section.frames[0].width / 52
                const tooTall = section.height / Math.max(1, size.height - 108) > section.frames[0].width / 52
                if (tooWide || tooTall) view.fit(extent(section.frames.slice(0, 4).map(framed)))
                else view.fit(section)
              }}
            />
          )}
          {!overview &&
            drawing.sections.map((section) => {
              const width = section.width * z
              const top = camera.y + section.y * z - (z >= 0.26 ? Math.min(77, 218 * z) : 26)
              if (width < 130 || top < -50 || top > size.height || playing) return null
              return (
                <div
                  key={section.id}
                  className={'sectionTitle' + (z < 0.26 ? ' compactSection' : '')}
                  style={{ left: camera.x + section.x * z, top, width }}
                >
                  {section.dir && (
                    <span className="sectionColor" style={{ background: section.dir.accent }} />
                  )}
                  <b dir="auto">{section.name}</b>
                  {section.dir && s.selected === section.dir.id && <Check />}
                  <small>
                    {section.frames.length} {section.frames.length === 1 ? 'artboard' : 'artboards'}
                  </small>
                  <i />
                  {section.dir && width > 300 && drawing.sections.length > 1 && p.directions.length > 1 && (
                    <button
                      aria-label={'Open ' + section.name + ' page'}
                      onClick={() => go({ page: 'direction:' + section.dir!.id })}
                    >
                      Open page <ArrowUpRight />
                    </button>
                  )}
                </div>
              )
            })}
          {!overview &&
            drawing.frames.map((f) => {
              const isLive = playing === f.key
              const movingFrame = drag?.key === f.key
              if (!isLive && !movingFrame && !visible(f, camera, size, 140)) return null
              const x = camera.x + (movingFrame ? drag.x : f.x) * z
              const y = camera.y + (movingFrame ? drag.y : f.y) * z
              const width = f.width * z,
                height = f.height * z
              const aim = keys.includes(f.key)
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
                        tabIndex={aim ? 0 : -1}
                        title={readonly ? f.name : f.name + ' · Drag to move'}
                        aria-label={'Select ' + f.name}
                        onPointerDown={(e) => startMove(e, f)}
                        onPointerMove={(e) => onMove(e, f)}
                        onPointerUp={endMove}
                        onPointerCancel={() => {
                          moving.current = undefined
                          move(undefined)
                        }}
                        onClick={(e) => {
                          if (suppress.current) {
                            suppress.current = false
                            return
                          }
                          stop()
                          select(f.key, e.shiftKey || e.metaKey || e.ctrlKey)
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
                          tabIndex={aim ? 0 : -1}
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
                          tabIndex={aim ? 0 : -1}
                          title="Explore design and specifications"
                          aria-label={'Explore ' + f.name}
                          onClick={() => present({ key: f.key })}
                        >
                          <ArrowUpRight />
                        </button>
                      )}
                    </div>
                  )}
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
                      onPick={
                        isLive && tool === 'comment'
                          ? comment
                          : isLive && tool === 'ask'
                            ? askElement
                            : undefined
                      }
                      onCancel={() => setTool('select')}
                    />
                  </div>
                  {z < 0.26 && !isLive && width > 38 && (
                    <span className="compactTitle" dir="auto">
                      {f.name}
                    </span>
                  )}
                  {!isLive && (
                    <button
                      className="frameFace"
                      title={f.name + ' · Shift-click to add to selection'}
                      aria-label={'Artboard ' + f.name}
                      tabIndex={(selected ? selected === f.key : f.number === 1) ? 0 : -1}
                      aria-pressed={aim}
                      onDoubleClick={() => {
                        if (tool === 'select' && keys.length < 2 && !document.querySelector('dialog[open]'))
                          start(f)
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
                          select(f.key, e.shiftKey || e.metaKey || e.ctrlKey)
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
        {playing && current && tool === 'select' && (
          <div className="liveActions">
            <button className="liveTarget" onClick={() => explore(!exploring)}>
              {exploring ? 'Back to preview' : 'Explore current screen'} <ArrowUpRight />
            </button>
            {!readonly && (
              <button onClick={() => switchTool('ask')}>
                <MousePointer2 /> Ask about an element
              </button>
            )}
          </div>
        )}
        {tool === 'ask' && (
          <div className="canvasHint">
            Click an element to ask Codex about it <kbd>Esc</kbd>
          </div>
        )}
        {keys.length > 1 && selectedFrame && tool === 'select' && !playing && (
          <div className="liveActions">
            <b>{keys.length} selected</b>
            {canEdit && (
              <>
                <button onClick={() => askFrame(selectedFrame, keys)}>Ask Codex</button>
                <button onClick={() => edit({ kind: 'new', initial: keys })}>Create page</button>
              </>
            )}
            <button onClick={fitSelection}>Fit</button>
            <button onClick={clear} aria-label="Clear selection">
              <X />
            </button>
          </div>
        )}
        {page.description && !playing && tool === 'select' && keys.length < 2 && (
          <div className="pageDescription">{page.description}</div>
        )}
        {saving && <small className="savingLayout">Saving…</small>}
      </section>
      {focusFrame && (
        <FramePanel
          key={focusFrame.key}
          {...{ s, page, comments, canChoose, jump }}
          frame={focusFrame}
          live={previewing}
          ask={() => askFrame(focusFrame, [focusFrame.key])}
          close={previewing ? () => explore(false) : clear}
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
