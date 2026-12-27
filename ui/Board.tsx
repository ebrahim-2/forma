import { useMemo, useState } from 'react'
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronRight,
  GitFork,
  Maximize,
  Minus,
  Plus,
  MessageSquare,
} from 'lucide-react'
import { Picture, Layer, label, type Snapshot, type Pick } from './shared'
import { Empty, Filters, SearchBox } from './catalog-filters'
import { arrange, intersects, type BoardItem, type Path } from './board-layout'
import { useBoardView } from './board-view'

type Props = { s: Snapshot; present: (point: Pick) => void }
function Paths({ links, active }: { links: Path[]; active: string }) {
  return (
    <svg className="connections" aria-hidden="true">
      <defs>
        <marker id="pathTip" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto">
          <path d="M0 0 L6 3 L0 6Z" fill="#9299b0" />
        </marker>
        <marker id="pathTipHot" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto">
          <path d="M0 0 L6 3 L0 6Z" fill="#5341db" />
        </marker>
      </defs>
      {links.map(({ from, to, route, reverse }, i) => {
        const hot = from.key === active || to.key === active
        return (
          <path
            key={i}
            d={route}
            className={'wire' + (reverse ? ' returning' : '') + (hot ? ' traced' : active ? ' dim' : '')}
            markerEnd={hot ? 'url(#pathTipHot)' : 'url(#pathTip)'}
          />
        )
      })}
    </svg>
  )
}

function Node({
  s,
  item,
  comments,
  preview,
  activate,
  showPaths,
  present,
  showImage,
}: Props & {
  item: BoardItem
  comments: number
  preview?: string
  activate: (s: string) => void
  showPaths: () => void
  showImage: boolean
}) {
  const { screen, state, key, x, y, width, height } = item
  const count = state.next?.length || 0
  return (
    <div
      className="tile"
      data-state={key}
      onMouseEnter={() => activate(key)}
      onFocus={() => activate(key)}
      onMouseLeave={() => activate('')}
      onBlur={() => activate('')}
      style={{ left: x, top: y, width, height }}
    >
      <button
        className="tileBody"
        onClick={() => present({ key })}
        aria-label={screen.name + ' — ' + state.name}
        title={state.goal}
      >
        <span className="crop">
          {preview && showImage ? (
            <Picture s={s} file={preview} alt={label(s.project, key)} />
          ) : (
            <span className="goal">{state.goal}</span>
          )}
        </span>
        <span className="tileName">
          <strong>{screen.name}</strong>
          <span>{state.name}</span>
        </span>
      </button>
      <button
        className="paths"
        aria-label={'Paths from ' + label(s.project, key)}
        title="See connected screens"
        onClick={showPaths}
      >
        <GitFork />
        {count}
      </button>
      {!!comments && (
        <span className="nodeComments">
          <MessageSquare />
          {comments}
        </span>
      )}
    </div>
  )
}

function Transition({ link, back = false, go }: { link: Path; back?: boolean; go: (n: BoardItem) => void }) {
  const item = back ? link.from : link.to
  return (
    <button className="listLink" onClick={() => go(item)}>
      <span>
        {link.action}
        <small>
          {item.screen.name} · {item.state.name}
        </small>
      </span>
      <ChevronRight />
    </button>
  )
}

export function Catalog({ s, present }: Props) {
  const p = s.project
  const [q, set] = useState(''),
    [direction, by] = useState(s.selected || ''),
    [flow, group] = useState('')
  const [hover, activate] = useState(''),
    [selection, select] = useState('')
  const all = useMemo(() => arrange(p, { query: '', direction: '', flow: '' }), [p])
  const board = useMemo(
    () => (q || direction || flow ? arrange(p, { query: q, direction, flow }) : all),
    [p, q, direction, flow, all],
  )
  const previews = useMemo(() => new Map(s.report?.cases.map((c) => [c.key, c.screenshot])), [s.report])
  const counts = useMemo(() => {
    const map = new Map<string, number>()
    for (const c of s.comments) if (!c.resolved) map.set(c.anchor.key, 1 + (map.get(c.anchor.key) || 0))
    return map
  }, [s.comments])
  const { ref, handlers, viewport, left, scale, zoom, fit, go } = useBoardView(board)
  const frame = {
    x: viewport.x - 70,
    y: viewport.y - 70,
    width: viewport.width + 140,
    height: viewport.height + 140,
  }
  const visible = board.items.filter((item) => intersects(item, frame))
  const mounted = new Set(visible.map((i) => i.key))
  const paths = board.links.filter((link) => mounted.has(link.from.key) || mounted.has(link.to.key))
  const selected = all.index.get(selection)
  const active = selection || hover
  const to = (item: BoardItem) => {
    select('')
    const target = board.index.get(item.key)
    if (target) go(target)
    else present({ key: item.key })
  }
  const incoming = all.incoming.get(selection) ?? [],
    outgoing = all.outgoing.get(selection) ?? []
  const showImage = visible.length <= 36
  return (
    <main className="catalog">
      <div className="bar">
        <div className="intro">
          <h1>Screen connections</h1>
          <small data-count={board.items.length}>
            {board.items.length} {board.items.length === 1 ? 'state' : 'states'}
          </small>
        </div>
        <div className="tools">
          <SearchBox {...{ q, set }} />
          <Filters
            label="All directions"
            value={direction}
            on={by}
            values={p.directions.map((d) => [d.id, d.name])}
          />
          <Filters
            label="All flows"
            value={flow}
            on={group}
            values={Array.from(new Set(p.screens.map((x) => x.flow)), (f) => [f, f])}
          />
        </div>
      </div>
      <div className="viewport">
        <div
          className="flowScroll dot"
          ref={ref}
          tabIndex={0}
          role="region"
          aria-label="Screen board"
          aria-describedby="boardHelp"
          {...handlers}
        >
          {!board.items.length ? (
            <Empty />
          ) : (
            <div
              style={{
                position: 'relative',
                width: Math.max(1, board.width * scale + left),
                height: board.height * scale,
                overflow: 'clip',
              }}
            >
              <div
                className="mapWorld"
                style={{ left, width: board.width, height: board.height, transform: 'scale(' + scale + ')' }}
              >
                {board.lanes
                  .filter((l) => l.y >= frame.y - 60 && l.y < frame.y + frame.height)
                  .map((l) => (
                    <div key={l.id} className="lane" style={{ top: l.y }}>
                      <i style={{ backgroundColor: l.accent }} />
                      {l.name}
                    </div>
                  ))}
                <Paths links={paths} active={active} />
                {visible.map((item) => (
                  <Node
                    key={item.key}
                    {...{ s, item, present, activate, showImage }}
                    preview={previews.get(item.key)}
                    comments={counts.get(item.key) || 0}
                    showPaths={() => select(item.key)}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
        {board.items.length > 0 && (
          <div className="boardControls">
            <span id="boardHelp">Arrows show where each action leads. Click a screen to try it.</span>
            <button
              title="Smaller previews"
              aria-label="Smaller previews"
              disabled={scale <= 0.35}
              onClick={() => zoom(scale / 1.2)}
            >
              <Minus />
            </button>
            <button title="Actual size" onClick={() => zoom(1)}>
              {Math.round(scale * 100)}%
            </button>
            <button
              title="Larger previews"
              aria-label="Larger previews"
              disabled={scale >= 2}
              onClick={() => zoom(scale * 1.2)}
            >
              <Plus />
            </button>
            <button title="Fit width" aria-label="Fit width" onClick={fit}>
              <Maximize />
            </button>
          </div>
        )}
      </div>
      {selected && (
        <Layer title={selected.screen.name + ' · ' + selected.state.name} close={() => select('')}>
          <p>{selected.state.goal}</p>
          <button className="link" onClick={() => present({ key: selection })}>
            Open this state
            <ArrowUpRight />
          </button>
          {outgoing.length > 0 && (
            <>
              <h3 className="row">
                <ArrowDownRight />
                Where it leads
              </h3>
              {outgoing.map((link, i) => (
                <Transition key={i} link={link} go={to} />
              ))}
            </>
          )}
          {incoming.length > 0 && (
            <>
              <h3 className="row">
                <GitFork />
                Where it comes from
              </h3>
              {incoming.map((link, i) => (
                <Transition key={i} link={link} go={to} back />
              ))}
            </>
          )}
          {!incoming.length && !outgoing.length && <p>No screens connect here yet.</p>}
        </Layer>
      )}
    </main>
  )
}
