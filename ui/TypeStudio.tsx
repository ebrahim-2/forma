import { useEffect, useState } from 'react'
import { Check, Moon, RotateCcw, Sun } from 'lucide-react'
import {
  faces,
  familyAllowed,
  lineHeight,
  missingGlyphs,
  proof,
  proofText,
  readCoverage,
  roles,
  typeDefaults,
  variation,
  type RoleName,
  type Typeface,
  type TypeRecipe,
  type TypeRole,
} from '../src/font-samples'
import { StudioExport, type StudioProps } from './studio-tools'
import './type-studio.css'

type FontState = { face: Typeface; family: string; coverage: ReturnType<typeof readCoverage> }
function useMaster(face: Typeface) {
  const [font, update] = useState<FontState>()
  const [failed, fail] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    const abort = new AbortController()
    let registered: FontFace | undefined
    update(undefined)
    fail(false)
    async function load() {
      const response = await fetch('/type-' + face + '.ttf', { signal: abort.signal })
      if (!response.ok) throw Error('Font unavailable')
      const bytes = await response.arrayBuffer()
      const coverage = readCoverage(new DataView(bytes))
      const family = 'FormaProof-' + face
      const master = await new FontFace(family, bytes, { weight: '100 900' }).load()
      if (abort.signal.aborted) return
      document.fonts.add(master)
      registered = master
      update({ face, family, coverage })
    }
    load().catch(() => {
      if (!abort.signal.aborted) fail(true)
    })
    return () => {
      abort.abort()
      if (registered) document.fonts.delete(registered)
    }
  }, [face, attempt])
  return { master: font?.face === face ? font : undefined, failed, retry: () => retry((v) => v + 1) }
}

const labels = { title: 'Title', body: 'Body', label: 'Label' }
const axes = [
  { key: 'size', title: 'Size', min: 11, max: 96, unit: ' px' },
  { key: 'weight', title: 'Weight', min: 100, max: 900, unit: '' },
  { key: 'width', title: 'Width', min: 63, max: 100, unit: '%' },
] as const

// Persist only project-local settings. Never use stored strings as font paths.
function restore(key: string, initial: TypeRecipe): TypeRecipe {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (
      !saved ||
      !['sans', 'kufi'].includes(saved.face) ||
      typeof saved.family !== 'string' ||
      saved.family.length > 38 ||
      typeof saved.sample !== 'string' ||
      saved.sample.length > 200 ||
      !['tabular', 'proportional'].includes(saved.numerals)
    )
      return initial
    const clean = {
      ...initial,
      face: saved.face,
      family: saved.family,
      sample: saved.sample,
      numerals: saved.numerals,
    }
    for (const role of roles) {
      const style: TypeRole = { ...initial[role] }
      for (const axis of axes) {
        const v = saved[role]?.[axis.key]
        if (!Number.isInteger(v) || v < axis.min || v > axis.max) return initial
        style[axis.key] = v
      }
      if (clean.face === 'kufi') style.width = 100
      clean[role] = style
    }
    return clean
  } catch {
    return initial
  }
}
function Studio(props: StudioProps & { storageKey: string }) {
  const { s, storageKey } = props
  const initial = typeDefaults(s.project.name)
  const [recipe, set] = useState(() => restore(storageKey, initial))
  const [dark, toggle] = useState(false)
  const [role, select] = useState<RoleName>('title')
  const [unsaved, warn] = useState(false)
  const { face, family, numerals, sample } = recipe
  const { master, failed, retry } = useMaster(face)
  const missing = master ? missingGlyphs(proofText(recipe), master.coverage) : []
  const validName = familyAllowed(family)
  const current = recipe[role]
  const settings = { ...recipe, family: family.trim(), sample: sample.trim() }
  function patch(next: Partial<TypeRecipe>) {
    const value = { ...recipe, ...next }
    set(value)
    try {
      localStorage.setItem(storageKey, JSON.stringify(value))
      warn(false)
    } catch {
      warn(true)
    }
  }
  function changeFace(next: Typeface) {
    if (next === face) return
    if (faces[next].width) return patch({ face: next })
    patch({
      face: next,
      title: { ...recipe.title, width: 100 },
      body: { ...recipe.body, width: 100 },
      label: { ...recipe.label, width: 100 },
    })
  }
  const sampleStyle = (r: RoleName) => ({
    fontFamily: master?.family ?? 'system-ui',
    fontSize: recipe[r].size,
    fontWeight: recipe[r].weight,
    fontVariationSettings: variation(face, recipe[r]),
    fontVariantNumeric: numerals + '-nums',
    lineHeight: lineHeight[r],
  })
  return (
    <div className="typeStudio">
      <section className="typeSpecimen" aria-label="Type proof">
        <div className="typeTop">
          <div className="typeSegment" role="group" aria-label="Font master">
            {(['sans', 'kufi'] as const).map((option) => (
              <button key={option} aria-pressed={face === option} onClick={() => changeFace(option)}>
                {faces[option].name}
              </button>
            ))}
          </div>
          <button
            className="border"
            aria-label="Dark proof"
            aria-pressed={dark}
            onClick={() => toggle((d) => !d)}
          >
            {dark ? <Sun /> : <Moon />}
            {dark ? 'Light' : 'Dark'}
          </button>
        </div>
        <div className="typeSheet" data-dark={dark}>
          {master ? (
            <>
              {roles.map((name) => (
                <button
                  key={name}
                  className="typeRow"
                  aria-pressed={role === name}
                  aria-label={'Edit ' + labels[name] + ' sample'}
                  onClick={() => select(name)}
                >
                  <span className="typeMeta">
                    <strong>{labels[name]}</strong>
                    <span>
                      {recipe[name].size} px · {recipe[name].weight} weight
                    </span>
                  </span>
                  <span className="typeWords" style={sampleStyle(name)}>
                    {name === 'title' ? (
                      <>
                        <bdi dir="auto">{family || '…'}</bdi>
                        <bdi dir="auto">{sample || '…'}</bdi>
                      </>
                    ) : name === 'body' ? (
                      <>
                        <bdi dir="rtl" lang="ar">
                          {proof.arabic}
                        </bdi>
                        <bdi dir="ltr">{proof.latin}</bdi>
                      </>
                    ) : (
                      <>
                        <bdi dir="ltr">{proof.numbers}</bdi>
                        <bdi dir="rtl" lang="ar">
                          الاثنين، ٢٤ مارس
                        </bdi>
                      </>
                    )}
                  </span>
                </button>
              ))}
            </>
          ) : failed ? (
            <div className="typeLoading" role="alert">
              Could not open the bundled font.
              <button className="border" onClick={retry}>
                Retry
              </button>
            </div>
          ) : (
            <div className="typeLoading">Loading local type…</div>
          )}
        </div>
        <label className="typeField">
          Proof text
          <input
            value={sample}
            maxLength={200}
            dir="auto"
            onChange={(e) => patch({ sample: e.target.value })}
          />
        </label>
        {master && (
          <small className="typeMapping" data-warning={!!missing.length} role="status">
            {missing.length ? (
              <>
                Fallback needed for <bdi>{missing.slice(0, 12).join(' ')}</bdi>
                {missing.length > 12 ? ' and ' + (missing.length - 12) + ' more' : ''}.
              </>
            ) : (
              <>
                <Check size={14} />
                All sample characters mapped · Arabic and Latin
              </>
            )}
          </small>
        )}
      </section>
      <aside className="typeInspector" aria-label="Type settings">
        <label className="typeField">
          Family name
          <input
            value={family}
            maxLength={38}
            dir="auto"
            aria-invalid={!validName}
            onChange={(e) => patch({ family: e.target.value })}
          />
        </label>
        {!validName && (
          <small role="alert">
            Use a new name starting with a letter. Arabic and Latin letters, spaces and digits are supported.
          </small>
        )}
        <div className="typeSegment" role="group" aria-label="Text role">
          {roles.map((name) => (
            <button key={name} aria-pressed={role === name} onClick={() => select(name)}>
              {labels[name]}
            </button>
          ))}
        </div>
        {axes.map((axis) => {
          if (axis.key === 'width' && !faces[face].width)
            return <small key="width">Kufi uses a fixed width. Select Sans for width adjustments.</small>
          return (
            <label className="typeAxis" key={axis.key}>
              <span>
                {axis.title}
                <output>
                  {current[axis.key]}
                  {axis.unit}
                </output>
              </span>
              <input
                aria-label={labels[role] + ' ' + axis.title.toLowerCase()}
                type="range"
                min={axis.min}
                max={axis.max}
                value={current[axis.key]}
                onChange={(e) => patch({ [role]: { ...current, [axis.key]: Number(e.target.value) } })}
              />
            </label>
          )
        })}
        <label className="typeNumbers">
          Numerals
          <select
            value={numerals}
            onChange={(e) => patch({ numerals: e.target.value as TypeRecipe['numerals'] })}
          >
            <option value="tabular">Tabular</option>
            <option value="proportional">Proportional</option>
          </select>
        </label>
        <div className="typeDestination">
          <div>
            <strong>Variable TTF</strong>
            <button onClick={() => patch(initial)}>
              <RotateCcw size={14} />
              Reset
            </button>
          </div>
          <small>
            {faces[face].name} · SIL OFL 1.1
            <br />
            Includes CSS, role tokens and a proof page.
          </small>
        </div>
        {unsaved && <small role="alert">Device storage unavailable. Export to keep these settings.</small>}
        {!settings.sample && <small role="alert">Enter a sample before exporting.</small>}
        <StudioExport
          {...props}
          tool="type"
          label="Export type"
          spec={settings}
          disabled={!master || !validName || !settings.sample}
        />
      </aside>
    </div>
  )
}
export function TypeStudio(props: StudioProps) {
  const key = 'forma.type.v1.' + props.s.project.id + '.' + props.direction.id
  return <Studio key={key} storageKey={key} {...props} />
}
