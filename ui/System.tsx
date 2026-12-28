import { LiveType, useLiveFaces } from './live-type'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  FlaskConical,
  Image as ImageIcon,
  SwatchBook,
  Film,
  CaseSensitive,
  ArrowUpRight,
  ArrowRight,
  Boxes,
  Library,
  PenTool,
  Files,
  FileCode2,
  LayoutTemplate,
  Palette,
  Type,
  SquareDashed,
  Shapes,
  Waypoints,
  BookOpen,
  ScanLine,
  Sun,
  Moon,
  Languages,
  ChevronRight,
} from 'lucide-react'
import { SystemVector } from './system-vector'
import { SystemSample, type StyleSample } from './system-sample'
import { SystemLibraries, SystemAssets } from './SystemLibraries'
import { SystemComponents } from './SystemComponents'
import { DesignLab } from './DesignLab'
import { ArtStudio } from './ArtStudio'
import { BrandStudio } from './BrandStudio'
import { MotionStudio } from './MotionStudio'
import { TypeStudio } from './TypeStudio'
import { IconStudio } from './IconStudio'
import {
  Controls,
  Colors,
  Typography,
  Layout,
  Tokens,
  TokenExport,
  type Reference,
} from './SystemFoundations'
import { color, contrast, summarize } from './system-values'
import { Picture, label, when, type Pick, type Snapshot } from './shared'
import type { Direction } from '../src/types'
import './system.css'

type Props = {
  jump?: { section: Section }
  s: Snapshot
  refresh?: () => void
  present: (arg: Pick) => void
  focus: (key: string) => void
}
export const groups = [
  {
    name: '',
    entries: [
      ['Overview', LayoutTemplate],
      ['Design lab', FlaskConical],
      ['Tokens', FileCode2],
      ['Libraries', Library],
    ],
  },
  {
    name: 'Foundations',
    entries: [
      ['Color', Palette],
      ['Typography', Type],
      ['Spacing & shape', SquareDashed],
      ['Icons & controls', Shapes],
    ],
  },
  {
    name: 'Creative tools',
    entries: [
      ['Brand studio', SwatchBook],
      ['Illustration studio', ImageIcon],
      ['Icon studio', PenTool],
      ['Type studio', CaseSensitive],
      ['Motion studio', Film],
    ],
  },
  {
    name: 'Library',
    entries: [
      ['Components', Boxes],
      ['Assets', Files],
      ['Patterns', Waypoints],
      ['Guidelines', BookOpen],
      ['Checks', ScanLine],
    ],
  },
] as const
export type Section = (typeof groups)[number]['entries'][number][0]
type Go = (section: Section) => void

function amount(n: number, singular: string, plural = singular + 's') {
  return n + ' ' + (n === 1 ? singular : plural)
}

function Overview({ r, go, focus }: { r: Reference; go: Go; focus: Props['focus'] }) {
  const { direction: d, s, data, frameKey } = r
  const project = s.project
  const screens = project.screens.filter((screen) => screen.direction === d.id)
  const frames = screens.flatMap((screen) => screen.states.map((st) => screen.id + '/' + st.id))
  const samples = s.report?.cases ?? []
  const shots = new Map<string, string>()
  for (const item of samples)
    if (item.screenshot && !shots.has(item.key)) shots.set(item.key, item.screenshot)
  const previews = [frameKey, ...frames.filter((k) => k !== frameKey)]
    .filter((k) => shots.has(k))
    .slice(0, d.width > 700 ? 1 : 2)
  const accent = color(d.accent) || '#4333AA'
  const fg = contrast(accent, '#FFFFFF') >= 4.5 ? '#FFFFFF' : '#000000'
  const families = [...new Set(data.text.map(({ item }) => item.font))]
  const componentCount = new Set(screens.flatMap((sc) => sc.components ?? [])).size
  const values = [...new Set([accent, ...data.palette])].slice(0, 6)
  const links = (name: Section) => (
    <button className="specLink" aria-label={'Inspect ' + name} onClick={() => go(name)}>
      {name}
      <ArrowRight />
    </button>
  )
  return (
    <>
      <section className="specBanner" style={{ backgroundColor: accent, color: fg }}>
        <div>
          <bdi>{d.name}</bdi>
          <h2 dir="auto">{project.name}</h2>
          <p dir="auto">{d.rationale}</p>
          <button onClick={() => focus(frameKey)}>
            Open in Canvas <ArrowUpRight />
          </button>
        </div>
        <div className={'specSheets' + (d.width > 700 ? ' landscape' : '')}>
          {previews.map((key) => (
            <button key={key} onClick={() => focus(key)} aria-label={'Canvas · ' + label(project, key)}>
              <Picture s={s} file={shots.get(key)} alt={label(project, key)} />
            </button>
          ))}
          {!previews.length && (
            <span>
              {d.width} × {d.height}
            </span>
          )}
        </div>
      </section>
      <div className="specOverview">
        <section>
          {links('Color')}
          <div className="specStrip">
            {values.map((v) => (
              <button
                key={v}
                style={{ backgroundColor: v }}
                title={v}
                aria-label={'Inspect ' + v}
                onClick={() => go('Color')}
              />
            ))}
          </div>
          <small>
            {amount(data.authored.length, 'named color')} · {data.surfaces.length} measured on screen
          </small>
        </section>
        <section>
          {links('Typography')}
          <div className="specTypeOverview" dir="auto">
            {data.text.length ? <LiveType item={data.text[0].item} faces={r.faces} /> : '—'}
          </div>
          <small>
            {families.join(' · ') || 'No type sample'}　{amount(data.text.length, 'style')}
          </small>
        </section>
        <section>
          {links('Spacing & shape')}
          <div className="specUnits">
            {data.space.slice(0, 10).map(({ item }) => (
              <span key={item}>
                <i style={{ width: Math.min(item, 44) }} />
                {item}
              </span>
            ))}
          </div>
          <small>
            {amount(data.space.length, 'spacing value')} ·{' '}
            {amount(data.radii.length, 'corner radius', 'corner radii')}
          </small>
        </section>
        <section>
          {links('Icons & controls')}
          <div className="specControlOverview">
            {data.icons
              .filter((el) => el.vector)
              .slice(0, 7)
              .map((el, i) => (
                <SystemVector key={i} el={el} size={24} />
              ))}
            {!data.icons.some((el) => el.vector) && (
              <small>{data.controls.length ? 'Inspect controls' : 'No icons on this screen'}</small>
            )}
          </div>
          <small>
            {amount(data.icons.length, 'icon')} · {amount(data.controls.length, 'interactive control')}
          </small>
        </section>
      </div>
      <button className="specInventory" onClick={() => go('Components')}>
        <Boxes />
        <strong>Component library</strong>
        <span>
          {amount(componentCount, 'component')} across {amount(screens.length, 'screen')}
        </span>
        <ChevronRight />
      </button>
    </>
  )
}

function Patterns({ s, direction, focus }: { s: Snapshot; direction: Direction; focus: Props['focus'] }) {
  const p = s.project
  const flows = new Map<string, string[]>()
  for (const sc of p.screens.filter((sc) => sc.direction === direction.id)) {
    const keys = flows.get(sc.flow) ?? []
    flows.set(sc.flow, [...keys, ...sc.states.map((st) => sc.id + '/' + st.id)])
  }
  const pattern = (name: string, guide: string, keys: string[], index: number) => (
    <section className="specPattern" key={index}>
      <h2 dir="auto">{name}</h2>
      {guide && <p dir="auto">{guide}</p>}
      <div>
        {keys.map((k) => (
          <button key={k} className="border" onClick={() => focus(k)}>
            <bdi>{label(p, k)}</bdi>
            <ArrowUpRight />
          </button>
        ))}
      </div>
    </section>
  )
  return (
    <>
      {(p.library?.patterns ?? []).map((item, i) => pattern(item.name, item.guidance, item.keys, i))}
      <h2>
        Flows in <bdi>{direction.name}</bdi>
      </h2>
      <p>Related states grouped by the flow recorded on each screen. Open one to see its interactions.</p>
      {Array.from(flows, ([name, keys], i) => pattern(name, '', keys, i))}
    </>
  )
}
function Guidelines({ s, direction, focus }: { s: Snapshot; direction: Direction; focus: Props['focus'] }) {
  const p = s.project
  return (
    <div className="specGuide">
      <h2 dir="auto">{direction.name}</h2>
      <p dir="auto">{direction.rationale}</p>
      {Object.entries(p.system ?? {}).map(([name, value]) => (
        <article key={name}>
          <b dir="auto">{name}</b>
          <p dir="auto">{value}</p>
        </article>
      ))}
      <h2>Design decisions</h2>
      {p.decisions?.map((item, i) => (
        <p dir="auto" key={i}>
          {item}
        </p>
      ))}
      {p.product?.decisions?.map((d) => (
        <section key={d.id}>
          <h3 dir="auto">{d.choice}</h3>
          <p dir="auto">{d.reason}</p>
          {d.rejected && <small>Alternative · {d.rejected}</small>}
          <div>
            {d.targets.map((k) => (
              <button className="border" key={k} onClick={() => focus(k)}>
                <bdi>{label(p, k)}</bdi>
                <ArrowUpRight />
              </button>
            ))}
          </div>
        </section>
      ))}
      {!p.product?.decisions?.length && !p.decisions?.length && <p>No decisions recorded yet.</p>}
      {!!s.approvals.length && (
        <>
          <h2>Reviewer decisions</h2>
          {s.approvals.map((a) => (
            <article key={a.id}>
              <b>
                {a.scope === 'handoff'
                  ? 'Handoff'
                  : (p.directions.find((d) => 'direction:' + d.id === a.scope)?.name ?? a.scope)}
              </b>
              <p>
                {a.note || 'Approved'} · {when(a.at)}
              </p>
            </article>
          ))}
        </>
      )}
    </div>
  )
}

function Review({ r, focus, go }: { r: Reference; focus: Props['focus']; go: Go }) {
  const { s, direction } = r
  const project = s.project
  const screens = project.screens.filter((sc) => sc.direction === direction.id)
  const keys = new Set(screens.flatMap((sc) => sc.states.map((st) => sc.id + '/' + st.id)))
  const components = [...new Set(screens.flatMap((sc) => sc.components ?? []))]
  const missing = components.filter((id) => !project.library?.components?.[id])
  const cases = s.report?.cases.filter((item) => keys.has(item.key)) ?? []
  const findings = cases.flatMap((item) => item.findings.map((f) => ({ ...f, key: item.key })))
  const checked = new Set(cases.map((c) => c.key))
  return (
    <div className="specGuide">
      <h2>Documentation coverage</h2>
      <article>
        <b>Components</b>
        <div>
          <p>
            {components.length - missing.length} of {components.length} have a published usage guide.
          </p>
          {missing.length > 0 && (
            <details>
              <summary>Missing guidance</summary>
              {missing.map((id) => (
                <code key={id}>{id} </code>
              ))}
            </details>
          )}
        </div>
      </article>
      <article>
        <b>Tokens</b>
        <p>
          {Object.keys(direction.tokens).filter((k) => project.library?.tokens?.[k]).length} of{' '}
          {Object.keys(direction.tokens).length} have a documented purpose.
        </p>
      </article>
      <h2>Preview checks</h2>
      <p>
        {checked.size} of {keys.size} states have results in the current report. {findings.length} findings
        across {cases.length} preview cases. A passing preview does not establish accessibility or
        implementation.
      </p>
      {findings.map((f, i) => (
        <button key={i} className="specInventory" onClick={() => focus(f.key)}>
          <b>{f.code}</b>
          <span>{f.message}</span>
          <ChevronRight />
        </button>
      ))}
      <button className="border" onClick={() => go('Color')}>
        Check color contrast <ArrowRight />
      </button>
    </div>
  )
}

export function System(props: Props) {
  const { s, focus, present } = props
  const p = s.project
  const [section, select] = useState<Section>(props.jump?.section ?? 'Overview')
  useEffect(() => {
    if (props.jump) select(props.jump.section)
  }, [props.jump])
  const [id, choose] = useState(s.selected || p.directions[0].id)
  const direction = p.directions.find((d) => d.id === id) ?? p.directions[0]
  const frames = useMemo(
    () =>
      p.screens
        .filter((sc) => sc.direction === direction.id)
        .flatMap((sc) =>
          sc.states.map((st) => ({
            key: sc.id + '/' + st.id,
            name: sc.name === st.name ? sc.name : sc.name + ' · ' + st.name,
          })),
        ),
    [p, direction],
  )
  const [key, inspect] = useState(direction.start)
  const frameKey = frames.some((f) => f.key === key) ? key : direction.start
  const [theme, setTheme] = useState<'light' | 'dark'>('light')
  const [locale, setLocale] = useState('en')
  const [exporting, show] = useState(false)
  const [pickingFont, pickFont] = useState(false)
  // Skip starting a prototype during a quick tab switch.
  const [ready, allow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => allow(true), 80)
    return () => clearTimeout(timer)
  }, [])
  const [sample, receive] = useState<{ id: string; value: StyleSample | null }>()
  const stamp = [s.revision, s.previewVersion, frameKey, theme, locale].join(':')
  const active = sample?.id === stamp ? sample.value : undefined
  const data = useMemo(() => summarize(direction, active?.elements ?? []), [direction, active])
  const faces = useLiveFaces(active)
  const r = { s, direction, frameKey, locale, theme, data, present, faces, refresh: props.refresh }
  const studioProps = { s, direction, frameKey, refresh: props.refresh }
  const studioKey = [p.id, s.revision, direction.id].join('/')
  const measure = ['Overview', 'Color', 'Typography', 'Spacing & shape', 'Icons & controls'].includes(section)
  const body = useRef<HTMLDivElement>(null)
  useEffect(() => {
    body.current?.scrollTo(0, 0)
  }, [section, direction.id])
  return (
    <main className="systemDesk" aria-label="Design system">
      <aside aria-label="System navigation">
        <div className="specName">
          <Boxes />
          Design system
        </div>
        <select
          aria-label="System direction"
          dir="auto"
          value={direction.id}
          onChange={(e) => {
            choose(e.target.value)
            inspect(p.directions.find((d) => d.id === e.target.value)!.start)
          }}
        >
          {p.directions.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        {groups.map((g) => (
          <section key={g.name}>
            {g.name && <strong>{g.name}</strong>}
            {g.entries.map(([name, Icon]) => (
              <button
                key={name}
                aria-current={section === name ? 'page' : undefined}
                onClick={() => select(name)}
              >
                <Icon />
                {name}
              </button>
            ))}
          </section>
        ))}
        <button className="border" onClick={() => show(true)}>
          <FileCode2 />
          Export tokens
        </button>
      </aside>
      <div className="systemBody" ref={body}>
        <div>
          <header className="specHeading">
            <h1>{section}</h1>
            {section === 'Type studio' && (
              <button
                className="border"
                onClick={() => {
                  select('Typography')
                  pickFont(true)
                }}
              >
                <Type />
                Google Fonts
              </button>
            )}
            {measure && (
              <div className="row">
                <label>
                  <select
                    aria-label="Inspect artboard"
                    dir="auto"
                    value={frameKey}
                    onChange={(e) => inspect(e.target.value)}
                  >
                    {frames.map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="border"
                  aria-label="Switch sample language"
                  title="Switch sample language"
                  onClick={() => setLocale(locale === 'en' ? 'ar' : 'en')}
                >
                  <Languages />
                  {locale.toUpperCase()}
                </button>
                <button
                  className="border"
                  aria-label="Toggle sample theme"
                  title="Toggle sample theme"
                  onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
                >
                  {theme === 'light' ? <Sun /> : <Moon />}
                </button>
                <button className="border" onClick={() => focus(frameKey)}>
                  Locate screen
                  <ArrowUpRight />
                </button>
              </div>
            )}
          </header>
          {measure && ready && active === undefined && (
            <SystemSample
              s={s}
              frameKey={frameKey}
              theme={theme}
              locale={locale}
              onSample={(value) => receive({ id: stamp, value })}
            />
          )}
          {measure && (
            <div
              className={'specSource' + (active === undefined ? ' measuring' : '')}
              role="status"
              data-measured={active ? 'true' : undefined}
            >
              {active
                ? 'Sampled ' +
                  amount(active.elements.length, 'visible element') +
                  ' · ' +
                  direction.width +
                  ' × ' +
                  direction.height +
                  ' · ' +
                  theme +
                  ' · ' +
                  locale.toUpperCase()
                : active === null
                  ? 'No measurements available. Ask Codex to refresh the preview.'
                  : 'Measuring this screen…'}
            </div>
          )}
          {section === 'Overview' && <Overview r={r} go={select} focus={focus} />}
          {section === 'Tokens' && <Tokens {...r} />}
          {section === 'Color' && <Colors {...r} />}
          {section === 'Typography' && (
            <Typography key={studioKey} {...r} picking={pickingFont} pick={pickFont} />
          )}
          {section === 'Spacing & shape' && <Layout {...r} />}
          {section === 'Icons & controls' && <Controls {...r} />}
          {section === 'Components' && <SystemComponents {...props} direction={direction} />}
          {section === 'Brand studio' && <BrandStudio key={studioKey} {...studioProps} />}
          {section === 'Illustration studio' && <ArtStudio key={studioKey} {...studioProps} />}
          {section === 'Design lab' && <DesignLab key={studioKey} {...studioProps} focus={focus} />}
          {section === 'Type studio' && <TypeStudio key={studioKey} {...studioProps} />}
          {section === 'Motion studio' && <MotionStudio key={studioKey} {...studioProps} />}
          {section === 'Icon studio' && (
            <IconStudio
              key={p.id + '/' + direction.id}
              s={s}
              direction={direction}
              frameKey={frameKey}
              refresh={props.refresh}
            />
          )}
          {section === 'Libraries' && <SystemLibraries {...props} direction={direction} />}
          {section === 'Assets' && <SystemAssets {...props} />}
          {section === 'Patterns' && <Patterns {...{ s, direction, focus }} />}
          {section === 'Guidelines' && <Guidelines {...{ s, direction, focus }} />}
          {section === 'Checks' && <Review r={r} focus={focus} go={select} />}
        </div>
      </div>
      {exporting && <TokenExport direction={direction} close={() => show(false)} />}
    </main>
  )
}
