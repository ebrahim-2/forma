import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronRight, Download, LoaderCircle, Search, X } from 'lucide-react'
import type { GoogleFamily } from '../src/google-font-catalog'
import { Layer } from './shared'
import { StudioExport } from './studio-tools'
import {
  fontCatalog,
  fontWarnings,
  readPreference,
  useGoogleFamily,
  type Choice,
  type FamilyProof,
} from './google-family'
import type { Reference } from './SystemFoundations'
import './google-fonts.css'

const label = (s: string) => s.replaceAll('-', ' ').replace(/\b\w/g, (c) => c.toUpperCase())
const norm = (s: string) => s.toLowerCase().replace(/[ -]/g, '')
const fallback = 'Noto Sans Arabic'
function availableWeights(r: Reference) {
  const requested = r.data.text.map((v) => Math.round(+v.item.weight)).filter((w) => w >= 1 && w <= 1000)
  return [...new Set([...requested, 400, 600, 700])].slice(0, 12).sort((a, b) => a - b)
}

function FamilyList({
  rows,
  choose,
  active,
}: {
  rows: GoogleFamily[]
  choose: (font: GoogleFamily) => void
  active: string
}) {
  const [count, more] = useState(60)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    more(60)
    list.current?.scrollTo(0, 0)
  }, [rows])
  return (
    <div
      ref={list}
      className="gfList"
      aria-label="Font families"
      onScroll={(e) => {
        const el = e.currentTarget
        if (el.scrollTop + el.clientHeight + 60 >= el.scrollHeight && count < rows.length) more((n) => n + 60)
      }}
    >
      {rows.slice(0, count).map((f) => (
        <button
          type="button"
          key={f.family}
          aria-pressed={active === f.family}
          aria-label={f.family}
          onClick={() => choose(f)}
        >
          <span>
            <b>{f.family}</b>
            <small>
              {f.category} ·{' '}
              {f.variable ? 'Variable' : f.weights.length + ' weight' + (f.weights.length === 1 ? '' : 's')}
              {f.bundled ? ' · Offline' : ''}
            </small>
          </span>
          {active === f.family ? <Check /> : <ChevronRight />}
        </button>
      ))}
      {count < rows.length && <button onClick={() => more((n) => n + 60)}>Show more</button>}
      {!rows.length && <p>No families match these filters.</p>}
    </div>
  )
}
type PickerProps = {
  r: Reference
  current?: Choice
  custom: string
  save: (choice: Choice, text?: string) => void
  close: () => void
}
export function GoogleFontPicker({ r, current, custom, save, close }: PickerProps) {
  const [fonts, setFonts] = useState<GoogleFamily[]>([])
  const [failed, fail] = useState(false)
  const [attempt, tryAgain] = useState(0)
  const [query, search] = useState('')
  const [script, filter] = useState('')
  const [category, setCategory] = useState('')
  const [selected, select] = useState(current?.family ?? fallback)
  const [draft, edit] = useState<string>()
  const [weight, setWeight] = useState(400)
  const [size, resize] = useState(38)
  const [italics, italicize] = useState(false)
  const searchBox = useRef<HTMLInputElement>(null)
  const samples = r.data.text.map((v) => v.item)
  const sample = custom || samples[0]?.specimen || r.s.project.name
  const text = draft ?? sample
  const arabic = /\p{Script=Arabic}/u.test(sample)
  const active = fonts.find((v) => v.family === selected)
  const baseWeights = availableWeights(r)
  const weights =
    active?.variable || baseWeights.includes(weight)
      ? baseWeights
      : [...baseWeights.slice(0, 11), weight].sort((a, b) => a - b)
  const wantsItalic = italics || samples.some((el) => el.style === 'italic')
  const choice: Choice = { family: selected, weights, italic: wantsItalic && !!active?.italic }
  const face = useGoogleFamily(r, active ? choice : undefined)
  const proof = face.proof
  const style = italics && active?.italic ? 'italic' : 'normal'
  const supported = proof && fontWarnings(proof, text, weight, style)
  useEffect(() => {
    let alive = true
    fontCatalog().then(
      (rows) => {
        if (alive) setFonts(rows)
      },
      () => {
        if (alive) fail(true)
      },
    )
    return () => {
      alive = false
    }
  }, [attempt])
  const scripts = useMemo(() => [...new Set(fonts.flatMap((f) => f.subsets))].sort(), [fonts])
  const categories = useMemo(() => [...new Set(fonts.map((f) => f.category))].sort(), [fonts])
  const rows = useMemo(() => {
    const q = norm(query)
    const rank = (f: GoogleFamily) =>
      q && norm(f.family) === q
        ? -2
        : f.bundled
          ? -1
          : f.popularity + (!q && arabic && !f.subsets.includes('arabic') ? 10000 : 0)
    return fonts
      .filter(
        (f) =>
          (!script || f.subsets.includes(script)) &&
          (!category || f.category === category) &&
          norm(f.family).includes(q),
      )
      .sort((a, b) => rank(a) - rank(b) || a.family.localeCompare(b.family))
  }, [fonts, query, script, category, arabic])
  const pick = (f: GoogleFamily) => {
    select(f.family)
    italicize(false)
    setWeight(400)
  }
  const loadedWeights = proof
    ? [
        ...new Set(
          proof.faces
            .filter((f) => f.font.style === style)
            .flatMap(({ font }) => {
              const [min, max = min] = font.weight.split(' ').map(Number)
              return min === max
                ? [min]
                : [min, ...(active?.weights ?? []).filter((w) => w >= min && w <= max), max]
            }),
        ),
      ].sort((a, b) => a - b)
    : []
  const previewWeight = loadedWeights.includes(weight) ? weight : (loadedWeights[0] ?? weight)
  const applied = active && proof?.family === selected && rows.includes(active)
  const options =
    active && !active.variable
      ? [...new Set([...active.weights, ...loadedWeights])].sort((a, b) => a - b)
      : loadedWeights
  return (
    <Layer title="Google Fonts" wide close={close}>
      <div className="gfPicker">
        <div className="gfNavigation">
          <label className="gfSearch">
            <Search />
            <input
              ref={searchBox}
              aria-label="Search Google Fonts"
              placeholder="Search Google Fonts"
              autoFocus
              value={query}
              maxLength={100}
              onChange={(e) => search(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && rows[0]) {
                  e.preventDefault()
                  pick(rows[0])
                }
              }}
            />
            {query && (
              <button
                aria-label="Clear font search"
                onClick={() => {
                  search('')
                  searchBox.current?.focus()
                }}
              >
                <X />
              </button>
            )}
          </label>
          <div className="gfFilters">
            <select aria-label="Writing system" value={script} onChange={(e) => filter(e.target.value)}>
              <option value="">All scripts</option>
              {['arabic', 'latin', ...scripts.filter((s) => s !== 'arabic' && s !== 'latin')].map((k) => (
                <option key={k} value={k}>
                  {label(k)}
                </option>
              ))}
            </select>
            <select aria-label="Font category" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">All categories</option>
              {categories.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </div>
          {failed ? (
            <button
              onClick={() => {
                fail(false)
                tryAgain((v) => v + 1)
              }}
            >
              Retry catalogue
            </button>
          ) : fonts.length ? (
            <>
              <small aria-live="polite">
                {rows.length.toLocaleString('en')} {rows.length === 1 ? 'family' : 'families'}
              </small>
              <FamilyList rows={rows} active={selected} choose={pick} />
            </>
          ) : (
            <p>Opening catalogue…</p>
          )}
        </div>
        <div className="gfPreview">
          <div>
            <h3>{selected}</h3>
            <small>
              {active &&
                [
                  active.category,
                  active.variable ? 'Variable' : active.weights.length + ' weights',
                  active.license,
                  active.bundled ? 'Bundled' : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
            </small>
          </div>
          {face.error ? (
            <div role="alert" className="gfError">
              <p>{face.error}</p>
              <button className="border" onClick={face.retry}>
                Retry font
              </button>
              <button
                className="border"
                onClick={() => {
                  select(fallback)
                  italicize(false)
                  search('')
                  filter('')
                  setCategory('')
                }}
              >
                Use an offline font
              </button>
            </div>
          ) : !proof ? (
            <div className="gfPending" role="status">
              <LoaderCircle className="spin" />
              Loading font…
            </div>
          ) : (
            <>
              <div className="gfPreviewSettings">
                <select
                  aria-label="Preview weight"
                  value={previewWeight}
                  onChange={(e) => setWeight(+e.target.value)}
                >
                  {(options.length ? options : [previewWeight]).map((w) => (
                    <option value={w} key={w}>
                      {w}
                    </option>
                  ))}
                </select>
                {active?.italic && (
                  <button className="border" aria-pressed={italics} onClick={() => italicize(!italics)}>
                    Italic
                  </button>
                )}
                <label>
                  {size} px
                  <input
                    aria-label="Preview text size"
                    type="range"
                    min={16}
                    max={72}
                    value={size}
                    onChange={(e) => resize(+e.target.value)}
                  />
                </label>
              </div>
              <div className="gfPaper">
                <textarea
                  dir="auto"
                  maxLength={200}
                  aria-label="Google Fonts sample"
                  value={text}
                  onChange={(e) => edit(e.target.value)}
                  style={{
                    fontFamily: proof.info.name,
                    fontStyle: style,
                    fontWeight: previewWeight,
                    fontSize: size,
                  }}
                />
                <div style={{ fontFamily: proof.info.name, fontWeight: previewWeight, fontStyle: style }}>
                  Aa Bb Cc &nbsp; 0123456789{' '}
                  {active?.subsets.includes('arabic') && <bdi>أ ب ت &nbsp; ٠١٢٣٤٥٦٧٨٩</bdi>}
                </div>
              </div>
              <div className="gfHint" role="status">
                {supported?.missing.length ? (
                  <p className="gfWarning">
                    Fallback for {supported.missing.length} characters ·{' '}
                    <bdi>{supported.missing.slice(0, 20).join(' ')}</bdi>
                  </p>
                ) : (
                  <p>Type in the preview to try your own words.</p>
                )}
                {active?.large && (
                  <p className="gfWarning">Large font. Check the project file limit before importing.</p>
                )}
              </div>
            </>
          )}
          <div className="gfActions">
            <small>
              {rows.length && !rows.includes(active!)
                ? 'Select a matching family to preview it.'
                : 'Font files download on selection. Your text stays on this device.'}
            </small>
            <button className="primary" disabled={!applied} onClick={() => save(choice, draft)}>
              Use font
            </button>
          </div>
        </div>
      </div>
    </Layer>
  )
}

export function useFontTrial(r: Reference) {
  const key = ['forma.gfont.v1', r.s.project.id, r.s.revision, r.direction.id].join('/')
  const [choice, set] = useState(() => readPreference(key))
  const [preview, toggle] = useState(true)
  const [unsaved, warn] = useState(false)
  const face = useGoogleFamily(r, choice)
  function save(next?: Choice) {
    set(next)
    toggle(true)
    try {
      if (next) localStorage.setItem(key, JSON.stringify(next))
      else localStorage.removeItem(key)
      warn(false)
    } catch {
      warn(true)
    }
  }
  return { choice, save, preview, toggle, unsaved, ...face, shown: preview ? face.proof : undefined }
}

export function TrialBar({ r, trial }: { r: Reference; trial: ReturnType<typeof useFontTrial> }) {
  const { choice, preview, toggle, proof, error, retry, save, unsaved } = trial
  if (!choice) return null
  return (
    <div className="gfTrial">
      <div className="gfTrialRow">
        <div className="gfSwitch" role="group" aria-label="Typography preview">
          <button aria-pressed={!preview} onClick={() => toggle(false)}>
            Project fonts
          </button>
          <button aria-pressed={preview} onClick={() => toggle(true)}>
            {choice.family}
          </button>
        </div>
        <button className="gfClear" onClick={() => save()}>
          Clear choice
        </button>
        {proof && <StudioExport {...r} tool="google-font" spec={choice} label="Export font" />}
      </div>
      {error ? (
        <div className="row" role="alert">
          {error}
          <button className="border" onClick={retry}>
            Retry font
          </button>
        </div>
      ) : proof ? (
        <small>
          {unsaved ? 'Could not save on this device.' : 'Local preview for this direction and version.'} Share
          with Codex to request a design change.
        </small>
      ) : (
        <small role="status">Loading {choice.family}…</small>
      )}
    </div>
  )
}

export function Substitution({
  proof,
  text,
  weight,
  style,
}: {
  proof: FamilyProof
  text: string
  weight: string
  style: string
}) {
  const { missing, nearest, style: actual } = fontWarnings(proof, text, +weight, style)
  const warnings = [
    nearest && 'Using ' + nearest,
    actual && 'Using ' + actual,
    missing.length ? 'Fallback for ' + missing.slice(0, 8).join(' ') : '',
  ].filter(Boolean)
  if (!warnings.length) return null
  return (
    <small className="gfWarning" dir="auto">
      {warnings.join(' · ')}
    </small>
  )
}
