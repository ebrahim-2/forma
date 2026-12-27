import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, Component, Play, Search, SquareMousePointer, X } from 'lucide-react'
import type { Direction, LibraryComponent, LibraryVariant, Project, Screen } from '../src/types'
import { ReactBinding } from './SystemLibraries'
import { CanvasImage } from './CanvasImage'
import { Device, type Pick, type Snapshot } from './shared'
import { SystemSample, type StyleSample } from './system-sample'
import './system-components.css'

type Props = {
  s: Snapshot
  refresh?: () => void
  direction: Direction
  theme?: 'light' | 'dark'
  locale?: string
  present: (pick: Pick) => void
  focus: (key: string) => void
}
type Entry = { id: string; screens: Screen[]; docs?: LibraryComponent }
type Example = { key: string; screen: Screen; direction: Direction; state: Screen['states'][number] }
const nameOf = (id: string) => id.replaceAll('-', ' ')
const searchable = (value: string) => nameOf(value).trim().toLowerCase()
const count = (n: number) => (n === 1 ? '1 screen' : n + ' screens')

// Screen declarations establish usage. A variant points at one state of a
// screen, and never increases the usage count.
function catalog(p: Project, filter?: string) {
  const entries = new Map<string, Entry>()
  for (const screen of p.screens) {
    if (filter && screen.direction !== filter) continue
    for (const id of new Set(screen.components)) {
      const entry: Entry = entries.get(id) ?? { id, docs: p.library?.components?.[id], screens: [] }
      entry.screens.push(screen)
      entries.set(id, entry)
    }
  }
  if (!filter) {
    for (const id of Object.keys(p.library?.bindings ?? {}))
      if (!entries.has(id)) entries.set(id, { id, docs: p.library?.components?.[id], screens: [] })
  }
  return [...entries.values()].sort(
    (a, b) =>
      Number(!!b.docs) - Number(!!a.docs) || b.screens.length - a.screens.length || a.id.localeCompare(b.id),
  )
}

export function SystemComponents(props: Props) {
  const {
    s: { project },
    direction,
  } = props
  const [all, setAll] = useState(false)
  const [term, search] = useState('')
  const [selected, choose] = useState('')
  const rail = useRef<HTMLDivElement>(null)
  const filter = !all && project.directions.length > 1 ? direction.id : undefined
  const items = useMemo(() => catalog(project, filter), [project, filter])
  const query = searchable(term)
  const matches = items.filter(
    (e) =>
      !query ||
      searchable(e.id).includes(query) ||
      e.docs?.variants?.some(
        (v) =>
          searchable(v.name).includes(query) && e.screens.some((screen) => v.key.startsWith(screen.id + '/')),
      ),
  )
  const active = matches.find((e) => e.id === selected) ?? matches[0]
  // The sticky index stays visible while reading a long guide. Bring the
  // new component's heading back into view when switching from that position.
  useLayoutEffect(() => {
    const el = rail.current!
    const body = el.parentElement!
    if (body.getBoundingClientRect().top + 1 < el.getBoundingClientRect().top)
      body.scrollIntoView({ block: 'start' })
  }, [active?.id, filter])

  return (
    <div className="sysComponents">
      <div className="scRail" ref={rail}>
        {project.directions.length > 1 && (
          <div role="group" aria-label="Component scope" className="scScope">
            <button title={direction.name} aria-pressed={!all} onClick={() => setAll(false)}>
              Current
            </button>
            <button aria-pressed={all} onClick={() => setAll(true)}>
              All directions
            </button>
          </div>
        )}
        <div className="scSearch">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search components"
            placeholder="Search components"
            value={term}
            onChange={(e) => search(e.target.value)}
          />
          {term && (
            <button aria-label="Clear component search" onClick={() => search('')}>
              <X />
            </button>
          )}
        </div>
        <div className="scLegend">
          <span>
            {matches.length} {matches.length === 1 ? 'component' : 'components'}
          </span>
          <span>Screens</span>
        </div>
        <div className="scIndex" role="group" aria-label="Component list">
          {matches.map(({ id, screens }) => (
            <button key={id} data-component={id} aria-pressed={id === active?.id} onClick={() => choose(id)}>
              <Component aria-hidden="true" />
              <span dir="auto">{nameOf(id)}</span>
              <small>{screens.length}</small>
            </button>
          ))}
        </div>
      </div>
      {active ? (
        <ComponentDetail key={JSON.stringify([project.id, filter, active.id])} entry={active} {...props} />
      ) : (
        <div className="scEmpty" role="status">
          <Component aria-hidden="true" />
          <strong>{query ? 'No matching components' : 'No components listed'}</strong>
          <p>
            {query
              ? 'Try a component or variant name.'
              : filter && project.screens.some((screen) => screen.components?.length)
                ? 'Check all directions for components used elsewhere.'
                : 'Ask Codex to list the shared components used on each screen.'}
          </p>
        </div>
      )}
    </div>
  )
}

function ComponentDetail({
  s,
  entry,
  refresh,
  focus,
  present,
  theme = 'light',
  locale = 'en',
}: Props & { entry: Entry }) {
  const { docs, screens, id } = entry
  const directions = useMemo(() => new Map(s.project.directions.map((d) => [d.id, d])), [s.project])
  const examples = useMemo(() => {
    const result = new Map<string, Example>()
    for (const screen of screens) {
      const direction = directions.get(screen.direction)
      if (!direction) continue
      for (const state of screen.states) {
        const key = screen.id + '/' + state.id
        result.set(key, { key, direction, screen, state })
      }
    }
    return result
  }, [screens, directions])
  const variants = docs?.variants?.filter((v) => examples.has(v.key)) ?? []
  const [selection, select] = useState<{ key: string; variant?: LibraryVariant }>()
  const variant = selection ? selection.variant : variants[0]
  const current = examples.get(variant?.key ?? selection?.key ?? '') ?? examples.values().next().value
  const hasGuidance = docs?.usage || docs?.avoid || docs?.accessibility
  return (
    <div className="scDetail">
      <div className="scTitle">
        <h3 dir="auto">{nameOf(id)}</h3>
        <span>Used on {count(screens.length)}</span>
        {current && (
          <div className="scActions">
            <button onClick={() => focus(current.key)}>
              <ArrowUpRight />
              Open in Canvas
            </button>
            <button
              onClick={() =>
                present({
                  key: current.key,
                  anchor: { key: current.key, element: variant?.anchor, theme, locale },
                })
              }
            >
              <Play />
              Try prototype
            </button>
          </div>
        )}
      </div>
      {docs?.summary && (
        <p className="scSummary" dir="auto">
          {docs.summary}
        </p>
      )}
      {current && (
        <div className={'scExample' + (current.direction.width > current.direction.height ? ' scWide' : '')}>
          <Artboard
            key={JSON.stringify([s.revision, current.key, theme, locale])}
            s={s}
            example={current}
            component={id}
            variant={variant}
            theme={theme}
            locale={locale}
          />
          <div className="scContext">
            {!!variants.length && (
              <div className="scVariants">
                <h4>Variants</h4>
                <div role="group" aria-label="Component variants">
                  {variants.map((v) => (
                    <button
                      key={v.name}
                      aria-pressed={v.name === variant?.name}
                      onClick={() => select({ key: v.key, variant: v })}
                      dir="auto"
                    >
                      {v.name}
                    </button>
                  ))}
                </div>
                {variant && <p dir="auto">{variant.description}</p>}
              </div>
            )}
            <div>
              <h4>Screen example</h4>
              <select
                aria-label="Screen example"
                value={current.key}
                onChange={(e) => {
                  const key = e.target.value
                  select({ key, variant: variants.find((v) => v.key === key) })
                }}
              >
                {[...examples.values()].map(({ key, screen, state, direction }) => (
                  <option key={key} value={key}>
                    {[...new Set([direction.name, screen.name, state.name])].join(' · ')}
                  </option>
                ))}
              </select>
              <p dir="auto">{current.state.goal}</p>
              <div className="scMeta">
                <SquareMousePointer aria-hidden="true" size={15} />
                <span dir="auto">
                  {current.direction.name} · {current.screen.flow}
                </span>
              </div>
            </div>
            {docs?.anatomy?.length ? (
              <div>
                <h4>Anatomy</h4>
                <ol>
                  {docs.anatomy.map((part, i) => (
                    <li key={i} dir="auto">
                      {part}
                    </li>
                  ))}
                </ol>
              </div>
            ) : current.state.next?.length ? (
              <div className="scNext">
                <h4>From this screen</h4>
                {current.state.next.map((next, i) => (
                  <button key={i} title={'Open ' + next.to + ' in Canvas'} onClick={() => focus(next.to)}>
                    <span dir="auto">
                      {next.action}
                      {next.when && <small>{next.when}</small>}
                    </span>
                    <ArrowUpRight aria-hidden="true" />
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      )}
      {!!hasGuidance && (
        <dl className="scGuidance">
          {docs?.usage && (
            <div>
              <dt>When to use</dt>
              <dd dir="auto">{docs.usage}</dd>
            </div>
          )}
          {docs?.avoid && (
            <div>
              <dt>When to avoid</dt>
              <dd dir="auto">{docs.avoid}</dd>
            </div>
          )}
          {docs?.accessibility && (
            <div>
              <dt>Accessibility</dt>
              <dd dir="auto">{docs.accessibility}</dd>
            </div>
          )}
        </dl>
      )}
      <ReactBinding key={s.revision} {...{ s, focus, refresh }} component={id} />
      {docs?.code && (
        <details className="scCode">
          <summary>Code example</summary>
          <pre>
            <code>{docs.code}</code>
          </pre>
        </details>
      )}
      {!!screens.length && (
        <div className="scUsage">
          <h4>Screen usage</h4>
          <div>
            {screens.map((screen) => (
              <button
                key={screen.id}
                data-component-usage={screen.id}
                onClick={() =>
                  focus(
                    screen.id === current?.screen.id ? current.key : screen.id + '/' + screen.states[0].id,
                  )
                }
              >
                <span dir="auto">
                  {screen.name}
                  <small dir="auto">
                    {directions.get(screen.direction)?.name} · {screen.flow}
                  </small>
                </span>
                <ArrowUpRight aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

type ArtboardProps = {
  s: Snapshot
  example: Example
  component: string
  variant?: LibraryVariant
  theme: 'light' | 'dark'
  locale: string
}
const ignore = () => {}

function measuredControl(
  sample: StyleSample | null | undefined,
  component: string,
  variant?: LibraryVariant,
) {
  if (!sample) return
  const { elements } = sample
  // A documented anchor identifies one exact element. A missing or
  // ambiguous anchor should leave the whole artboard visible.
  if (variant?.anchor) {
    const hits = elements.filter((e) => e.id === variant.anchor)
    return hits.length === 1 ? hits[0] : undefined
  }
  const hits = elements.filter((e) => e.component === component)
  if (!hits.length) return elements.find((e) => !e.component && e.id === component)
  if (!variant || hits.length === 1) return hits[0]
  return hits.find((e) => searchable(e.variant) === searchable(variant.name))
}

function Artboard({ s, example, component, variant, theme, locale }: ArtboardProps) {
  const { key, screen, state, direction } = example
  const { width, height } = direction
  const [sample, setSample] = useState<StyleSample | null>()
  const [context, showContext] = useState(false)
  const [area, measure] = useState({ width: 0, height: 0 })
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current!
    function resize() {
      measure({ width: el.clientWidth, height: el.clientHeight })
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const node = measuredControl(sample, component, variant)
  const isolated = node && !context
  const box = isolated ? node : { x: 0, y: 0, width, height }
  const scale = Math.min(isolated ? 2 : 1, area.width / box.width, area.height / box.height)
  const item = s.report?.cases.find(
    ({ key: id, target, screenshot }) =>
      id === key &&
      screenshot &&
      (target.width ?? width) === width &&
      (target.height ?? height) === height &&
      (target.theme ?? 'light') === theme &&
      (target.locale ?? 'en') === locale &&
      (target.fontScale ?? 1) === 1,
  )
  const name = screen.name + ' · ' + state.name
  return (
    <div className="scPreview" data-measured={!!node}>
      <SystemSample s={s} frameKey={key} theme={theme} locale={locale} onSample={setSample} />
      {node && (
        <div role="group" className="scScope" aria-label="Preview mode">
          <button aria-pressed={!!isolated} onClick={() => showContext(false)}>
            Component
          </button>
          <button aria-pressed={context} onClick={() => showContext(true)}>
            In context
          </button>
        </div>
      )}
      <div className="scViewport" role="img" aria-label={isolated ? nameOf(component) + ' in ' + name : name}>
        <div ref={ref} inert>
          <div
            className="scFrame"
            style={{
              width: box.width,
              height: box.height,
              borderRadius: isolated ? node.radius : 8,
              transform: 'translate(-50%, -50%) scale(' + scale + ')',
            }}
          >
            <div style={{ position: 'absolute', width, height, left: -box.x, top: -box.y }}>
              {item ? (
                <CanvasImage
                  s={s}
                  frameKey={key}
                  item={item}
                  name={screen.name}
                  width={width}
                  height={height}
                  priority
                />
              ) : (
                <Device
                  s={s}
                  dir={direction}
                  route={key}
                  view={{ locale, theme, reset: 0 }}
                  zoom
                  choosing={false}
                  pick={ignore}
                  navigate={ignore}
                />
              )}
              {node && context && (
                <div
                  className="scBounds"
                  style={{
                    left: node.x,
                    top: node.y,
                    width: node.width,
                    height: node.height,
                    borderRadius: node.radius,
                  }}
                />
              )}
            </div>
          </div>
        </div>
      </div>
      {node && (
        <small>
          {Math.round(node.width)} × {Math.round(node.height)} px · {node.role || node.tag}
          {node.disabled ? ' · disabled' : ''}
        </small>
      )}
    </div>
  )
}
