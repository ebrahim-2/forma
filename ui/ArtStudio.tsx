import { useRef, useState } from 'react'
import { CodeXml, Moon, RotateCcw, Sun, Upload, X } from 'lucide-react'
import {
  artSpec,
  artStyles,
  drawSubject,
  renderArt,
  subjects,
  type ArtSpec,
  type Theme,
} from '../src/illustration'
import { StudioExport, type StudioProps } from './studio-tools'
import { readPalette } from './BrandStudio'
import './art-studio.css'

const titles = {
  finance: 'Finance',
  learning: 'Learning',
  travel: 'Travel',
  health: 'Health',
  football: 'Football',
  inbox: 'Inbox',
  delivery: 'Delivery',
  calendar: 'Calendar',
  custom: 'Custom',
}
const maxBytes = 1024 * 1024
function parse(text: string) {
  if (new TextEncoder().encode(text).length > maxBytes) throw Error('Use a recipe under 1 MB.')
  const value = artSpec.safeParse(JSON.parse(text))
  if (!value.success) {
    const issue = value.error.issues[0]
    throw Error((issue.path.join('.') || 'Recipe') + ' — ' + issue.message)
  }
  return value.data
}
function saved(key: string, fallback: ArtSpec, brand: ReturnType<typeof readPalette>) {
  try {
    const draft = JSON.parse(localStorage.getItem(key) ?? 'null')
    const recipe = artSpec.parse(draft.recipe)
    // Preserve local overrides until a new palette is sent by Brand studio.
    return draft.brand?.primary === brand.primary && draft.brand?.accent === brand.accent
      ? recipe
      : { ...recipe, ...brand }
  } catch {
    return fallback
  }
}
function image(spec: ArtSpec, theme: Theme) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(renderArt(spec, theme))
}
function editable(spec: ArtSpec) {
  if (spec.subject === 'custom') return spec
  return {
    ...spec,
    subject: 'custom',
    description: spec.description ?? titles[spec.subject],
    source: spec.source ?? 'Adapted from Forma · ' + spec.subject,
    license: spec.license ?? (spec.layers.length ? undefined : 'Apache-2.0'),
    layers: [...drawSubject(spec.subject), ...spec.layers],
  }
}

function LayersEditor({
  spec,
  apply,
  close,
}: {
  spec: ArtSpec
  apply: (value: ArtSpec) => void
  close: () => void
}) {
  const [text, edit] = useState(() => JSON.stringify(editable(spec), null, 2))
  const [error, show] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const fail = (e: unknown) => show(e instanceof Error ? e.message : 'Check your recipe.')
  async function read(file: File) {
    try {
      if (file.size > maxBytes) throw Error('Use a recipe under 1 MB.')
      edit(await file.text())
      show('')
    } catch (e) {
      fail(e)
    }
  }
  return (
    <section className="artEditor" aria-label="Illustration editor">
      <div>
        <h2>Editable layers</h2>
        <input
          ref={input}
          hidden
          type="file"
          aria-label="Choose illustration JSON"
          accept="application/json,.json"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void read(file)
            e.target.value = ''
          }}
        />
        <button className="border" onClick={() => input.current?.click()}>
          <Upload />
          Import recipe
        </button>
        <button aria-label="Close layer editor" onClick={close}>
          <X />
        </button>
      </div>
      <small>
        Draw back to front on a 360 × 244 artboard. Use absolute M L H V Q C Z paths and include the artwork
        source.
      </small>
      <textarea
        autoFocus
        spellCheck={false}
        maxLength={maxBytes}
        value={text}
        aria-label="Illustration JSON"
        onChange={(e) => {
          edit(e.target.value)
          show('')
        }}
      />
      {error && <small role="alert">{error}</small>}
      <div>
        <small>Applying replaces the current draft.</small>
        <button
          className="primary"
          onClick={() => {
            try {
              apply(parse(text))
            } catch (e) {
              fail(e)
            }
          }}
        >
          Apply recipe
        </button>
      </div>
    </section>
  )
}

export function ArtStudio(props: StudioProps) {
  const brand = readPalette(props.s, props.direction)
  const key = ['forma.art.v1', props.s.project.id, props.s.revision, props.direction.id].join('/')
  const [spec, set] = useState(() => saved(key, artSpec.parse({ subject: 'finance', ...brand }), brand))
  const [theme, view] = useState<Theme>('light')
  const [editing, open] = useState(false)
  const [unsaved, warn] = useState(false)
  const [custom, remember] = useState<ArtSpec | undefined>(() => saved(key + '/layers', spec, brand))
  const hasCustom = (s: ArtSpec | undefined) => s?.subject === 'custom' || !!s?.layers.length
  function apply(value: ArtSpec) {
    set(value)
    open(false)
    if (hasCustom(value)) remember(value)
    try {
      const draft = JSON.stringify({ brand, recipe: value })
      localStorage.setItem(key, draft)
      if (hasCustom(value)) localStorage.setItem(key + '/layers', draft)
      warn(false)
    } catch {
      warn(true)
    }
  }
  const layers = (spec.subject === 'custom' ? 0 : drawSubject(spec.subject).length) + spec.layers.length
  const light = theme === 'light'
  const name = spec.description ?? titles[spec.subject]
  return (
    <div className="artStudio">
      <div>
        <section className="artPreview" aria-label="Illustration preview" data-theme={theme}>
          <div className="artTop">
            <bdi>{name}</bdi>
            <div role="group" aria-label="View theme">
              <button aria-pressed={light} onClick={() => view('light')}>
                <Sun />
                Light
              </button>
              <button aria-pressed={!light} onClick={() => view('dark')}>
                <Moon />
                Dark
              </button>
            </div>
          </div>
          <img src={image(spec, theme)} alt={name + ' illustration'} />
          <small>
            360 × 244 · {layers} {layers === 1 ? 'layer' : 'layers'}
          </small>
        </section>
        {editing ? (
          <LayersEditor spec={spec} apply={apply} close={() => open(false)} />
        ) : (
          <>
            <div className="artTop">
              <h2>Subjects</h2>
              {custom && hasCustom(custom) && (
                <button className="border" aria-pressed={hasCustom(spec)} onClick={() => apply(custom)}>
                  Custom draft
                </button>
              )}
            </div>
            <div className="artGallery">
              {subjects.map((subject) => {
                const variant = artSpec.parse({
                  subject,
                  style: spec.style,
                  background: spec.background,
                  primary: spec.primary,
                  accent: spec.accent,
                })
                return (
                  <button
                    key={subject}
                    aria-pressed={spec.subject === subject && !hasCustom(spec)}
                    onClick={() => apply(variant)}
                  >
                    <img src={image(variant, 'light')} alt="" />
                    {titles[subject]}
                  </button>
                )
              })}
            </div>
          </>
        )}
      </div>
      <aside aria-label="Illustration settings">
        <div className="artTop">
          <h2>Artwork</h2>
          <button className="border" aria-expanded={editing} onClick={() => open(!editing)}>
            <CodeXml />
            {editing ? 'Close layers' : 'Edit layers'}
          </button>
        </div>
        <fieldset disabled={editing}>
          <label>
            Style
            <select
              value={spec.style}
              aria-label="Illustration style"
              onChange={(e) => apply({ ...spec, style: e.target.value as ArtSpec['style'] })}
            >
              {artStyles.map((value) => (
                <option value={value} key={value}>
                  {{ paper: 'Cut paper', outline: 'Ink outline', duotone: 'Duotone' }[value]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Background
            <select
              value={spec.background}
              aria-label="Illustration background"
              onChange={(e) => apply({ ...spec, background: e.target.value as ArtSpec['background'] })}
            >
              <option value="transparent">Transparent</option>
              <option value="solid">Solid</option>
            </select>
          </label>
          <div className="artTop">
            <h2>Palette</h2>
            <button
              disabled={spec.primary === brand.primary && spec.accent === brand.accent}
              onClick={() => apply({ ...spec, ...brand })}
            >
              <RotateCcw />
              Use brand
            </button>
          </div>
          <div className="artColors">
            {(['primary', 'accent'] as const).map((field) => (
              <label key={field}>
                {field === 'primary' ? 'Brand' : 'Highlight'}
                <span>
                  <input
                    aria-label={'Illustration ' + field}
                    type="color"
                    value={spec[field]}
                    onChange={(e) => apply({ ...spec, [field]: e.target.value })}
                  />
                  {spec[field].toUpperCase()}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {unsaved && <small role="alert">Unable to save locally. Export to keep this recipe.</small>}
        <section className="artFiles">
          <h2>Illustration files</h2>
          <p>Export light and dark SVGs, an editable recipe and an asset manifest with source details.</p>
          <StudioExport
            {...props}
            tool="illustration"
            spec={spec}
            label="Export illustrations"
            disabled={editing}
          />
        </section>
      </aside>
    </div>
  )
}
