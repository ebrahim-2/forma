import { useState } from 'react'
import { drawMark, drawIcon, illustration } from '../src/assets-draw'
import { creative } from '../src/creative'
import type { KitSpec } from '../src/assets'
import { StudioExport, type StudioProps } from './studio-tools'
import './brand-studio.css'

const colors = (v: unknown): v is string => typeof v === 'string' && /^#[a-f0-9]{6}$/i.test(v)
type Palette = { primary: string; accent: string }
type Project = StudioProps['s']
type Direction = StudioProps['direction']
const paletteKey = (s: Project, d: Direction) => ['forma.palette', s.project.id, s.revision, d.id].join('/')
export function readPalette(s: Project, d: Direction): Palette {
  try {
    const item = JSON.parse(localStorage.getItem(paletteKey(s, d)) ?? 'null')
    if (colors(item?.primary) && colors(item?.accent)) return { primary: item.primary, accent: item.accent }
  } catch {
    /* Storage may be unavailable in a private WebView. */
  }
  const primary = [d.tokens.brand, d.accent].find(colors) ?? '#4338ac'
  const accent =
    [
      d.tokens.highlight,
      d.tokens.secondary,
      ...Object.values(d.tokens).filter((v) => v !== primary && v !== d.accent && !/^#(.)\1{5}$/i.test(v)),
    ].find((v) => colors(v) && v !== primary) ?? '#ed8247'
  return { primary, accent }
}

const svg = (value: string) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(value)
type Values = Required<Pick<KitSpec, 'style' | 'mark' | 'ink' | 'corners' | 'stroke'>>
const options = {
  mark: ['bloom', 'orbit', 'fan'],
  style: ['balanced', 'expressive', 'compact'],
  ink: ['duotone', 'text', 'accent'],
  corners: ['round', 'square'],
} as const

export function BrandStudio(props: StudioProps) {
  const { s, direction } = props
  const [palette, set] = useState(() => readPalette(s, direction))
  const [name, setName] = useState(s.project.name.slice(0, 180))
  const [recipe, adjust] = useState<Values>({
    style: 'balanced',
    mark: 'bloom',
    ink: 'duotone',
    corners: 'round',
    stroke: 1.8,
  })
  const [saved, remember] = useState('')
  const [font, letter] = useState<'bar' | 'dot' | 'tile'>('bar')
  const [scene, select] = useState<'discovery' | 'growth' | 'service'>('growth')
  const spec = {
    ...recipe,
    name: name.trim(),
    color: palette.primary,
    highlight: palette.accent,
    font: { style: font },
  }
  const preview = creative({ kind: 'type', variant: recipe.style })
  const motion = creative({ kind: 'motion', variant: recipe.style })
  const controls = (key: keyof typeof options, label: string) => (
    <label>
      {label}
      <select value={recipe[key]} onChange={(e) => adjust({ ...recipe, [key]: e.target.value })}>
        {options[key].map((value) => (
          <option key={value}>{value}</option>
        ))}
      </select>
    </label>
  )
  return (
    <div className="brandDesk">
      <div>
        <div className="brandProof">
          {(['light', 'dark'] as const).map((theme) => {
            const result = creative({ kind: 'palette', color: palette.primary, theme })
            if (result.kind !== 'palette') return null
            const c = result.tokens
            return (
              <section key={theme} style={{ background: c.canvas, color: c.text }}>
                <div
                  className="brandWord"
                  style={{ fontSize: { compact: 19, balanced: 23, expressive: 30 }[recipe.style] }}
                >
                  <img alt={recipe.mark} src={svg(drawMark(recipe.mark, c.accent))} />
                  <bdi>{name}</bdi>
                </div>
                <img className="brandScene" alt={scene} src={svg(illustration(scene, c, palette.accent))} />
                <div className="brandGlyphs">
                  {(['home', 'search', 'bag', 'calendar', 'heart', 'user'] as const).map((k) => (
                    <img key={k} alt={k} src={svg(drawIcon(k, recipe, c))} />
                  ))}
                </div>
                <div className="brandSwatches">
                  {Object.entries({ ...c, highlight: palette.accent }).map(([k, color]) => (
                    <i key={k} style={{ background: color }} title={k + ' ' + color} />
                  ))}
                </div>
                <small style={{ color: c.muted }}>
                  {theme === 'light' ? 'Light' : 'Dark'} · Text contrast {result.ratios.textOnCanvas}∶1
                </small>
              </section>
            )
          })}
        </div>
        <div className="brandFoot">
          <label>
            Preview{' '}
            <select value={scene} onChange={(e) => select(e.target.value as typeof scene)}>
              {['growth', 'discovery', 'service'].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          {preview.kind === 'type' && motion.kind === 'motion' && (
            <span>
              Type scale ×{preview.ratio} · Motion {motion.tokens.duration}
            </span>
          )}
        </div>
        <p>
          The kit includes both themes, a mark, 24 icons, six illustrations, a Latin display font, CSS and
          design tokens. Use Type studio for Arabic and multilingual text.
        </p>
      </div>
      <section className="brandFields">
        <label>
          Brand name
          <input dir="auto" value={name} maxLength={180} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="brandPair">
          {(['primary', 'accent'] as const).map((key) => (
            <label key={key}>
              {key === 'primary' ? 'Brand' : 'Highlight'}
              <span>
                <input
                  aria-label={key === 'primary' ? 'Brand color' : 'Highlight color'}
                  type="color"
                  value={palette[key]}
                  onChange={(e) => {
                    set({ ...palette, [key]: e.target.value })
                    remember('')
                  }}
                />
                {palette[key]}
              </span>
            </label>
          ))}
        </div>
        <button
          className="border"
          onClick={() => {
            try {
              localStorage.setItem(paletteKey(s, direction), JSON.stringify(palette))
              remember('Palette saved for this direction and version.')
            } catch {
              remember('Local storage is unavailable.')
            }
          }}
        >
          Use colors in art &amp; motion
        </button>
        {saved && <small role="status">{saved}</small>}
        <div className="brandPair">
          {controls('mark', 'Mark')}
          {controls('style', 'Rhythm')}
          {controls('ink', 'Icon ink')}
          {controls('corners', 'Line caps')}
        </div>
        <label>
          Icon stroke · {recipe.stroke} px
          <input
            type="range"
            min="1"
            max="3"
            step=".1"
            value={recipe.stroke}
            onChange={(e) => adjust({ ...recipe, stroke: +e.target.value })}
          />
        </label>
        <label>
          Display lettering
          <select value={font} onChange={(e) => letter(e.target.value as typeof font)}>
            {['bar', 'dot', 'tile'].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <StudioExport {...props} tool="brand" spec={spec} label="Export brand kit" disabled={!name.trim()} />
      </section>
    </div>
  )
}
