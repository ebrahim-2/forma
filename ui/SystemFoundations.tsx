import { useEffect, useState } from 'react'
import { ArrowUpRight, Check, Copy, ArrowLeftRight, ChevronRight } from 'lucide-react'
import type { Snapshot, Pick } from './shared'
import type { Direction } from '../src/types'
import type { ElementSample } from './system-sample'
import { color, contrast, cssTokens, type Values } from './system-values'
import { Layer, params } from './shared'
import { picture } from './transport'

export type Reference = {
  s: Snapshot
  direction: Direction
  frameKey: string
  locale: string
  theme: 'light' | 'dark'
  data: Values
  present: (point: Pick) => void
  image?: string
}

export function useSpecimen(s: Snapshot, key: string, theme: string, locale: string) {
  const { width, height } = s.project.directions.find(
    (d) => d.id === s.project.screens.find((screen) => screen.id === key.split('/')[0])?.direction,
  )!
  const shot = s.report?.cases.find(
    (item) =>
      item.screenshot &&
      item.key === key &&
      (item.target.theme || 'light') === theme &&
      (item.target.locale || 'en') === locale &&
      (item.target.width ?? width) === width &&
      (item.target.height ?? height) === height &&
      (item.target.fontScale ?? 1) === 1,
  )
  const src = shot?.screenshot
    ? 'png' + params(s.project.id, s.revision) + '&file=' + encodeURIComponent(shot.screenshot)
    : ''
  const [image, set] = useState<{ src: string; url: string }>()
  useEffect(() => {
    if (!src) return
    let active = true,
      url = ''
    picture(src)
      .then((blob) => {
        if (active) {
          url = URL.createObjectURL(blob)
          set({ src, url })
        }
      })
      .catch(() => {})
    return () => {
      active = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [src])
  return image?.src === src ? image.url : undefined
}

function CopyValue({ text, title }: { text: string; title: string }) {
  const [status, set] = useState<'ready' | 'ok' | 'manual'>('ready')
  useEffect(() => {
    set('ready')
  }, [text])
  return status === 'manual' ? (
    <textarea aria-label={title} readOnly value={text} onFocus={(e) => e.target.select()} />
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

export function Crop({
  el,
  refData,
  maxWidth = 260,
  maxHeight = 48,
}: {
  el: ElementSample
  refData: Reference
  maxWidth?: number
  maxHeight?: number
}) {
  const { direction: d, image } = refData
  const margin = el.tag === 'svg' || el.interactive ? 0 : 3
  const x = Math.max(el.x - margin, 0),
    y = Math.max(el.y - margin, 0)
  const w = Math.min(el.width + margin * 2, d.width - x),
    h = Math.min(el.height + margin * 2, d.height - y)
  if (!image || w < 2 || h < 2 || el.x < 0 || el.y < 0)
    return (
      <span className="specFallback" dir="auto">
        {el.label || el.id || el.role || el.tag}
      </span>
    )
  const scale = Math.min(1, maxWidth / w, maxHeight / h)
  return (
    <span className="specCrop" style={{ width: w * scale, height: h * scale }}>
      <img
        alt={el.label || el.id || el.tag}
        src={image}
        style={{ width: d.width * scale, height: d.height * scale, left: -x * scale, top: -y * scale }}
      />
    </span>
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
export function Typography(r: Reference) {
  const [family, set] = useState('')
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
      <p>
        {r.image
          ? 'Examples are cropped from the checked screen.'
          : 'Examples show the content in the viewer font.'}{' '}
        Select an example to locate the text.
      </p>
      <table className="specTable">
        <thead>
          <tr>
            <th>Example</th>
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
                  <button
                    className="specPreview"
                    aria-label={'Locate ' + (item.label || item.font)}
                    onClick={() => explore(r, item)}
                  >
                    <Crop el={item} refData={r} />
                    <ArrowUpRight />
                  </button>
                </td>
                <td>{item.font}</td>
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
export function Controls(r: Reference) {
  const { icons, controls } = r.data
  return (
    <>
      <h2>Icons · {icons.length}</h2>
      <div className="specIcons">
        {icons.map((el, i) => (
          <button key={i} title={el.id || el.label || 'Locate icon'} onClick={() => explore(r, el)}>
            <Crop el={el} refData={r} maxWidth={50} maxHeight={38} />
            <small>
              {Math.round(el.width)} × {Math.round(el.height)}
            </small>
          </button>
        ))}
      </div>
      {!icons.length && <p>No inline SVG icons measured on this screen.</p>}
      <h2>Controls · {controls.length}</h2>
      {controls.map((el, i) => (
        <button key={i} className="specControl" onClick={() => explore(r, el)}>
          <span>
            <Crop el={el} refData={r} maxWidth={210} />
          </span>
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
