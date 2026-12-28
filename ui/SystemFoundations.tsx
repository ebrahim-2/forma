import { ManualCopy } from './Feedback'
import { GoogleFontPicker, useFontTrial, TrialBar, Substitution } from './GoogleFonts'
import { LiveType, type LiveFaces } from './live-type'
import { useEffect, useState } from 'react'
import { ArrowUpRight, Check, Copy, Type, ArrowLeftRight, ChevronRight } from 'lucide-react'
import type { Snapshot, Pick } from './shared'
import type { Direction } from '../src/types'
import type { ElementSample } from './system-sample'
import { color, contrast, cssTokens, type Values } from './system-values'
import { Layer } from './shared'
import { SystemVector, vectorMarkup } from './system-vector'

export type Reference = {
  s: Snapshot
  direction: Direction
  frameKey: string
  locale: string
  theme: 'light' | 'dark'
  data: Values
  present: (point: Pick) => void
  faces?: LiveFaces
  refresh?: () => void
}

function CopyValue({ text, title }: { text: string; title: string }) {
  const [status, set] = useState<'ready' | 'ok' | 'manual'>('ready')
  useEffect(() => {
    set('ready')
  }, [text])
  return status === 'manual' ? (
    <ManualCopy title={title} value={text} />
  ) : (
    <button
      className="border"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          set('ok')
        } catch {
          set('manual')
        }
      }}
    >
      {status === 'ok' ? <Check /> : <Copy />}
      {status === 'ok' ? 'Copied' : title}
    </button>
  )
}
export function TokenExport({ direction, close }: { direction: Direction; close: () => void }) {
  const [format, choose] = useState('JSON')
  const css = cssTokens(direction)
  const text = format === 'CSS' ? css.text : JSON.stringify(direction.tokens, null, 2)
  return (
    <Layer title="Export tokens" close={close}>
      <div className="specExport">
        <p>
          Published values for <bdi>{direction.name}</bdi>. Measured styles stay separate.
        </p>
        <div className="row">
          {['JSON', 'CSS'].map((f) => (
            <button key={f} aria-pressed={format === f} onClick={() => choose(f)}>
              {f}
            </button>
          ))}
        </div>
        <pre dir="ltr">{text}</pre>
        {format === 'CSS' && css.omitted > 0 && (
          <p>{css.omitted} values need manual conversion. JSON includes all tokens.</p>
        )}
        <CopyValue text={text} title={'Copy ' + format} />
      </div>
    </Layer>
  )
}
export function Tokens({ s, direction }: Reference) {
  const [term, search] = useState('')
  const all = s.project.directions
  const library = s.project.library?.tokens
  const names = Object.keys(direction.tokens).filter((key) =>
    [key, direction.tokens[key], library?.[key]?.group, library?.[key]?.description]
      .join(' ')
      .toLowerCase()
      .includes(term.toLowerCase()),
  )
  return (
    <>
      <input
        className="specFilter"
        type="search"
        aria-label="Search tokens"
        value={term}
        placeholder="Search by name, value or purpose"
        onChange={(e) => search(e.target.value)}
      />
      <table className="specTable">
        <thead>
          <tr>
            <th>Token</th>
            <th>Purpose</th>
            <th>Value</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {names.map((key) => {
            const token = library?.[key],
              value = direction.tokens[key]
            const other = all.filter((d) => d.id !== direction.id && Object.hasOwn(d.tokens, key))
            return (
              <tr key={key}>
                <td>
                  <code>{key}</code>
                  <small>{token?.group}</small>
                </td>
                <td>
                  {token?.description || 'No usage note'}
                  {token?.alias && <small>Alias of {token.alias}</small>}
                  {other.length > 0 && (
                    <details>
                      <summary>Compare directions</summary>
                      {other.map((d) => (
                        <small key={d.id}>
                          <bdi>{d.name}</bdi> · {d.tokens[key]}
                        </small>
                      ))}
                    </details>
                  )}
                </td>
                <td>
                  <span className="specInline">
                    {color(value) && <i style={{ backgroundColor: color(value) }} />}
                    <code>{value}</code>
                  </span>
                </td>
                <td>
                  <CopyValue text={value} title="Copy value" />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {!names.length && (
        <p className="specBlank">{term ? 'No matching tokens.' : 'No named tokens in this direction.'}</p>
      )}
    </>
  )
}
function ColorPair({ palette, initial }: { palette: string[]; initial: string[] }) {
  const [[a, b], pair] = useState(initial)
  const ratio = contrast(a, b)
  const choices = [...new Set([...palette, ...initial, '#FFFFFF', '#000000'])]
  return (
    <div className="contrastPair">
      <div style={{ color: a, backgroundColor: b }}>
        <b>Aa</b>
        <span>Sample text</span>
      </div>
      <section>
        <div className="row">
          {['Text', 'Background'].map((name, i) => (
            <label key={name}>
              {name}
              <select
                aria-label={name + ' color'}
                value={i ? b : a}
                onChange={(e) => pair(i ? [a, e.target.value] : [e.target.value, b])}
              >
                {choices.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          ))}
          <button aria-label="Swap colors" onClick={() => pair([b, a])}>
            <ArrowLeftRight />
          </button>
        </div>
        <strong>{ratio.toFixed(2)} ∶ 1</strong>
        <p>
          AA text · {ratio >= 4.5 ? 'Pass' : 'Below 4.5'}　 Large text · {ratio >= 3 ? 'Pass' : 'Below 3'}
        </p>
        <small>
          WCAG 2.2 contrast for this opaque pair. Check size, weight and the actual background on the
          artboard.
        </small>
      </section>
    </div>
  )
}
export function Colors({ direction, data, s }: Reference) {
  const [selected, choose] = useState<string>()
  const values = data.palette
  const surface =
    data.authored.find((v) => /^(paper|canvas|surface|page|background)$/i.test(v.key))?.hex ??
    values[1] ??
    '#FFFFFF'
  const accent =
    selected ?? data.authored.find((v) => /^(ink|text)$/i.test(v.key))?.hex ?? values[0] ?? '#000000'
  return (
    <>
      <h2>Contrast</h2>
      <ColorPair key={accent + surface} initial={[accent, surface]} palette={values} />
      <h2>Color tokens</h2>
      <div className="specSwatches">
        {data.authored.map(({ key, hex }) => (
          <button key={key} aria-pressed={accent === hex} onClick={() => choose(hex)}>
            <i style={{ backgroundColor: hex }} />
            <b>{key}</b>
            <code>{direction.tokens[key]}</code>
            <small>{s.project.library?.tokens?.[key]?.description}</small>
          </button>
        ))}
      </div>
      {!data.authored.length && <p>No opaque color tokens in this direction.</p>}
      <h2>Rendered colors</h2>
      <p>
        Choose a color to test it as text. Counts include opaque fills and text colors on the inspected
        screen.
      </p>
      <div className="specSwatches">
        {data.surfaces.map(({ item, count }) => (
          <button key={item} aria-pressed={accent === item} onClick={() => choose(item)}>
            <i style={{ backgroundColor: item }} />
            <code>{item}</code>
            <small>{count} occurrences</small>
          </button>
        ))}
      </div>
    </>
  )
}

function explore(r: Reference, el: ElementSample) {
  const {
    present,
    frameKey: key,
    locale,
    theme,
    direction: { width, height },
  } = r
  const fraction = (v: number) => Math.max(0, Math.min(1, v))
  present({
    key,
    anchor: {
      key,
      locale,
      theme,
      width,
      height,
      fontScale: 1,
      element: el.id || undefined,
      x: fraction((el.x + el.width / 2) / width),
      y: fraction((el.y + el.height / 2) / height),
    },
  })
}
export function Typography(r: Reference & { picking: boolean; pick: (v: boolean) => void }) {
  const trial = useFontTrial(r)
  const chosen = trial.shown
  const [family, set] = useState('')
  const [custom, write] = useState('')
  const families = [...new Set(r.data.text.map(({ item }) => item.font))]
  const filtered = family && families.includes(family) ? family : ''
  return (
    <>
      <div className="specFilters">
        {families.length > 1 &&
          ['', ...families].map((f) => (
            <button key={f} onClick={() => set(f)} aria-pressed={filtered === f}>
              {f || 'All families'}
            </button>
          ))}
      </div>
      <div className="specTry">
        <input
          aria-label="Try text in project fonts"
          dir="auto"
          placeholder="Try your own text in every style"
          maxLength={200}
          value={custom}
          onChange={(e) => write(e.target.value)}
        />
        {custom && (
          <button className="border" onClick={() => write('')}>
            Reset sample
          </button>
        )}
        <button className="border" onClick={() => r.pick(true)}>
          <Type />
          Google Fonts
        </button>
      </div>
      <TrialBar r={r} trial={trial} />
      {r.picking && (
        <GoogleFontPicker
          r={r}
          current={trial.choice}
          custom={custom}
          close={() => r.pick(false)}
          save={(choice, text) => {
            trial.save(choice)
            if (text !== undefined) write(text)
            r.pick(false)
          }}
        />
      )}
      <table className="specTable">
        <thead>
          <tr>
            <th>{chosen ? 'Preview' : 'Example'}</th>
            <th>Family</th>
            <th>Weight</th>
            <th>Size</th>
            <th>Line height</th>
            <th>Uses</th>
          </tr>
        </thead>
        <tbody>
          {r.data.text
            .filter(({ item }) => !filtered || item.font === filtered)
            .map(({ item, count }, i) => (
              <tr key={i}>
                <td>
                  <div className="specTypeset">
                    <LiveType item={item} custom={custom} faces={r.faces} preview={chosen?.info} />
                    <button
                      aria-label={'Locate ' + item.specimen}
                      title="Locate text on screen"
                      onClick={() => explore(r, item)}
                    >
                      <ArrowUpRight />
                    </button>
                  </div>
                </td>
                <td>
                  {chosen?.family ?? item.font}
                  <small style={{ display: 'block' }}>
                    {chosen
                      ? 'From ' + item.font
                      : (r.faces?.get(item.font)?.status ?? (r.faces ? 'Fallback' : 'Loading'))}
                  </small>
                  {chosen && (
                    <Substitution
                      proof={chosen}
                      text={custom || item.specimen}
                      weight={item.weight}
                      style={item.style}
                    />
                  )}
                </td>
                <td>{item.weight}</td>
                <td>{item.size}px</td>
                <td>{item.line}</td>
                <td>{count}</td>
              </tr>
            ))}
        </tbody>
      </table>
      {!r.data.text.length && <p className="specBlank">No rendered text samples on this screen.</p>}
    </>
  )
}
export function Layout({ data, direction }: Reference) {
  const max = Math.max(1, ...data.space.map((row) => row.item))
  return (
    <>
      <p>
        Measured in a {direction.width} × {direction.height} viewport. Counts include gaps and each nonzero
        side of an element’s padding.
      </p>
      <div className="specGeometry">
        <section>
          <h2>Spacing</h2>
          {data.space.map(({ item, count }) => (
            <div className="specRuler" key={item}>
              <code>{item}px</code>
              <i style={{ width: Math.max(1, (item / max) * 100) + '%' }} />
              <small>{count}</small>
            </div>
          ))}
          {!data.space.length && <p>No spacing values measured.</p>}
        </section>
        <section>
          <h2>Corner radii</h2>
          <div className="specShapes">
            {data.radii.map(({ item, count }) => (
              <div key={item}>
                <i style={{ borderRadius: item }} />
                <code>{item}px</code>
                <small>{count} uses</small>
              </div>
            ))}
          </div>
          {!data.radii.length && <p>No rounded corners measured.</p>}
          <h2>Elevation</h2>
          {data.shadows.map(({ item, count }) => (
            <div className="specShadow" key={item}>
              <i style={{ boxShadow: item }} />
              <code>{item}</code>
              <small>{count}</small>
            </div>
          ))}
          {!data.shadows.length && <p>No box shadows measured.</p>}
        </section>
      </div>
    </>
  )
}
// The inspector renders the symbol itself. Source colours are offered separately
// because a white glyph used on a dark canvas would disappear in a light panel.
function sourceBackdrop(el: ElementSample) {
  const ink = el.vector && color(el.vector.ink)
  return ink && contrast(ink, '#ffffff') < 3 ? '#252936' : '#ffffff'
}
function IconTile({
  r,
  el,
  index,
  original,
  size,
}: {
  r: Reference
  el: ElementSample
  index: number
  original: boolean
  size: number
}) {
  const title = el.iconName || el.label || el.id || 'Icon ' + (index + 1)
  const svg = el.vector && vectorMarkup(el)
  return (
    <div className="specIcon">
      <button
        className="vectorSample"
        title={'Locate ' + title}
        aria-label={'Locate ' + title}
        onClick={() => explore(r, el)}
      >
        <span
          className="vectorStage"
          style={{ background: original || !el.vector?.monochrome ? sourceBackdrop(el) : undefined }}
        >
          {svg ? (
            <SystemVector
              el={el}
              size={size || Math.min(64, Math.max(el.width, el.height))}
              original={original}
            />
          ) : (
            <small>Preview unavailable</small>
          )}
        </span>
        <bdi>{title}</bdi>
        <small>
          {Math.round(el.width)} × {Math.round(el.height)}
        </small>
      </button>
      {svg ? <CopyValue text={svg} title="Copy SVG" /> : <small>Unsupported SVG</small>}
    </div>
  )
}

function ControlSample({ r, el }: { r: Reference; el: ElementSample }) {
  const text = el.specimen || el.controlText || (!el.vector ? el.label : '')
  return (
    <span className="specControlParts">
      {el.vector && <SystemVector el={el} size={Math.min(36, Math.max(el.vector.width, el.vector.height))} />}
      {text ? (
        <bdi
          style={{
            fontFamily: r.faces?.get(el.font)?.name,
            fontSize: Math.min(21, el.size) || 14,
            fontWeight: el.weight,
            fontStyle: el.style,
            letterSpacing: el.spacing,
            fontSynthesis: 'none',
          }}
        >
          {text}
        </bdi>
      ) : (
        !el.vector && <small>{el.role || el.tag}</small>
      )}
    </span>
  )
}

export function Controls(r: Reference) {
  const { icons, controls } = r.data
  const [original, setOriginal] = useState(false)
  const [size, resize] = useState(0)
  return (
    <>
      <div className="specIconHeading">
        <h2>Icons · {icons.length}</h2>
        {icons.length > 0 && (
          <>
            <label>
              Preview size{' '}
              <select value={size} onChange={(e) => resize(Number(e.target.value))}>
                <option value={0}>Original</option>
                {[16, 24, 32, 48, 64].map((s) => (
                  <option value={s} key={s}>
                    {s} px
                  </option>
                ))}
              </select>
            </label>
            <button className="border" aria-pressed={original} onClick={() => setOriginal(!original)}>
              {original && <Check />}Original colors
            </button>
          </>
        )}
      </div>
      {icons.length > 0 ? (
        <div className="specIcons">
          {icons.map((el, i) => (
            <IconTile key={i} el={el} r={r} index={i} size={size} original={original} />
          ))}
        </div>
      ) : (
        <p>No SVG icons measured on this screen.</p>
      )}
      <h2>Controls · {controls.length}</h2>
      {controls.map((el, i) => (
        <button key={i} className="specControl" onClick={() => explore(r, el)}>
          <ControlSample r={r} el={el} />
          <b dir="auto">
            {el.component || el.id || el.label || el.tag}
            <small>
              {el.role || el.tag} · {el.disabled ? 'disabled' : el.variant}
            </small>
          </b>
          <code>
            {el.width} × {el.height}
          </code>
          <small>Radius {el.radius}px</small>
          <ChevronRight />
        </button>
      ))}
      {!controls.length && <p>No interactive controls measured.</p>}
    </>
  )
}
