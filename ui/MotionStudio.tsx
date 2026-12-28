import { useMemo, useRef, useState } from 'react'
import { CodeXml, RotateCcw, Upload, X } from 'lucide-react'
import { frames, sceneSchema, validateScene, type Scene } from '../src/motion-scene'
import { motionPresets, presetScene, type MotionPreset } from '../src/motion-presets'
import { StudioExport, type StudioProps } from './studio-tools'
import { readPalette } from './BrandStudio'
import { MotionPlayer } from './MotionPlayer'
import './motion-studio.css'

const titles = {
  player: 'Audio controls',
  steps: 'Progress',
  favorite: 'Favorite',
  switch: 'Day & night',
  bookmark: 'Bookmark',
  confirm: 'Confirm',
  menu: 'Menu',
  custom: 'Custom scene',
}
type Slot = MotionPreset | 'custom'
type Draft = { chosen: Slot; scenes: Partial<Record<Slot, Scene>> }
const empty: Draft = { chosen: 'player', scenes: {} }
const maxBytes = 512 * 1024

function getDraft(key: string) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (!saved || !Object.hasOwn(titles, saved.chosen)) return empty
    const scenes: Draft['scenes'] = {}
    for (const slot of [...motionPresets, 'custom'] as Slot[]) {
      if (saved.scenes?.[slot]) scenes[slot] = validateScene(sceneSchema.parse(saved.scenes[slot]))
    }
    if (saved.chosen === 'custom' && !scenes.custom) return empty
    return { chosen: saved.chosen as Slot, scenes }
  } catch {
    return empty
  }
}

function parse(text: string) {
  if (new TextEncoder().encode(text).length > maxBytes) throw Error('Choose a scene under 512 KB.')
  const parsed = sceneSchema.safeParse(JSON.parse(text))
  if (!parsed.success) {
    const problem = parsed.error.issues[0]
    throw Error((problem.path.join('.') || 'Scene') + ' — ' + problem.message)
  }
  return validateScene(parsed.data)
}

function editorError(error: unknown) {
  return error instanceof Error ? error.message : 'Check the scene and try again.'
}

function palette(scene: Scene) {
  const colors = new Set<string>()
  for (const layer of scene.layers) {
    colors.add(layer.fill.toLowerCase())
    for (const key of layer.keys ?? []) if (key.fill) colors.add(key.fill.toLowerCase())
  }
  return [...colors]
}

function recolor(scene: Scene, before: string, after: string) {
  const fill = (color: string) => (color.toLowerCase() === before ? after : color)
  return {
    ...scene,
    layers: scene.layers.map((layer) => ({
      ...layer,
      fill: fill(layer.fill),
      keys: layer.keys?.map((key) => (key.fill ? { ...key, fill: fill(key.fill) } : key)),
    })),
  }
}

function Editor({ scene, apply, close }: { scene: Scene; apply: (scene: Scene) => void; close: () => void }) {
  const [text, edit] = useState(() => JSON.stringify(scene, null, 2))
  const [error, show] = useState('')
  const input = useRef<HTMLInputElement>(null)
  async function read(file: File) {
    try {
      if (file.size > maxBytes) throw Error('Choose a scene under 512 KB.')
      const raw = await file.text()
      edit(raw)
      show('')
    } catch (e) {
      show(editorError(e))
    }
  }
  return (
    <section className="msEditor" aria-label="Scene editor">
      <div>
        <h2>Scene JSON</h2>
        <input
          hidden
          type="file"
          ref={input}
          accept="application/json,.json"
          aria-label="Choose scene JSON"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void read(file)
            e.target.value = ''
          }}
        />
        <button className="border" onClick={() => input.current?.click()}>
          <Upload />
          Import JSON
        </button>
        <button aria-label="Close scene editor" onClick={close}>
          <X />
        </button>
      </div>
      <small>
        Paste a Forma scene or import scene.json. Set an input on any animated layer to control it separately.
      </small>
      <textarea
        aria-label="Scene JSON"
        value={text}
        spellCheck={false}
        maxLength={maxBytes}
        onChange={(e) => {
          edit(e.target.value)
          show('')
        }}
      />
      {error && <small role="alert">{error}</small>}
      <div>
        <small>Apply replaces this direction’s custom scene.</small>
        <button
          className="primary"
          onClick={() => {
            try {
              apply(parse(text))
            } catch (e) {
              show(editorError(e))
            }
          }}
        >
          Apply scene
        </button>
      </div>
    </section>
  )
}

export function MotionStudio(props: StudioProps) {
  const storageKey = ['forma.motion.v1', props.s.project.id, props.s.revision, props.direction.id].join('/')
  const [{ chosen, scenes }, update] = useState(() => getDraft(storageKey))
  const [unsaved, warn] = useState(false)
  const [edit, open] = useState(false)
  const [sequence, remount] = useState(0)
  const [error, show] = useState('')
  const [time, setTime] = useState<string>()
  const accent = readPalette(props.s, props.direction).primary
  const scene = useMemo(
    () => scenes[chosen] ?? presetScene(chosen === 'custom' ? 'player' : chosen, accent),
    [scenes, chosen, accent],
  )
  const colors = useMemo(() => palette(scene), [scene])
  function save(draft: Draft) {
    update(draft)
    try {
      localStorage.setItem(storageKey, JSON.stringify(draft))
      warn(false)
    } catch {
      warn(true)
    }
  }
  function replace(chosen: Slot, next = scenes) {
    open(false)
    show('')
    setTime(undefined)
    remount((n) => n + 1)
    save({ chosen, scenes: next })
  }
  function adjust(next: Scene) {
    try {
      validateScene(next)
      show('')
      save({ chosen, scenes: { ...scenes, [chosen]: next } })
    } catch (e) {
      show(editorError(e))
    }
  }
  function retime(raw: string) {
    setTime(raw)
    const value = Number(raw)
    if (!Number.isInteger(value) || value < 80 || value > 3000)
      return show('Use a whole number from 80 to 3,000 ms.')
    adjust({ ...scene, durationMs: value })
  }
  return (
    <div className="motionStudio">
      <div className="msMain">
        <MotionPlayer key={sequence} scene={scene} />
        {edit && (
          <Editor
            scene={scene}
            apply={(value) => replace('custom', { ...scenes, custom: value })}
            close={() => open(false)}
          />
        )}
      </div>
      <aside aria-label="Motion settings">
        <div className="msHeading">
          <h2>Interaction</h2>
          <button className="border" aria-expanded={edit} onClick={() => open((v) => !v)}>
            <CodeXml />
            {edit ? 'Close JSON' : 'Edit JSON'}
          </button>
        </div>
        <fieldset disabled={edit}>
          <label>
            Scene
            <select
              aria-label="Motion scene"
              value={chosen}
              onChange={(e) => replace(e.target.value as Slot)}
            >
              {motionPresets.map((name) => (
                <option value={name} key={name}>
                  {titles[name]}
                </option>
              ))}
              {scenes.custom && <option value="custom">{titles.custom}</option>}
            </select>
          </label>
          <div className="msFields">
            <label>
              Duration (ms)
              <input
                type="number"
                min={80}
                max={3000}
                step={1}
                value={time ?? scene.durationMs}
                onChange={(e) => retime(e.target.value)}
              />
            </label>
            <label>
              Easing
              <select
                disabled={!!error}
                aria-label="Motion easing"
                value={scene.ease ?? 'smooth'}
                onChange={(e) => adjust({ ...scene, ease: e.target.value as Scene['ease'] })}
              >
                <option value="smooth">Smooth</option>
                <option value="out">Ease out</option>
                <option value="linear">Linear</option>
              </select>
            </label>
          </div>
          <small>
            {scene.layers.length} {scene.layers.length === 1 ? 'layer' : 'layers'} · {frames(scene)} frames ·{' '}
            {Math.round((frames(scene) * 1000) / 60)} ms rendered
          </small>
          {error && <small role="alert">{error}</small>}
          <div className="msHeading">
            <h2>Palette</h2>
            {chosen !== 'custom' && (
              <button
                disabled={scenes[chosen] === undefined && !error}
                onClick={() => replace(chosen, { ...scenes, [chosen]: undefined })}
              >
                <RotateCcw />
                Reset preset
              </button>
            )}
          </div>
          <div className="msColors">
            {colors.map((color, index) => (
              <input
                type="color"
                disabled={!!error}
                key={index}
                aria-label={'Motion color ' + (index + 1)}
                title={color}
                value={color}
                onChange={(e) => adjust(recolor(scene, color, e.target.value))}
              />
            ))}
          </div>
        </fieldset>
        {unsaved && (
          <small role="alert">Couldn’t save this draft on the device. Export to keep a copy.</small>
        )}
        <section className="msFiles">
          <h2>Rive files</h2>
          <p>
            Export animated and reduced motion, a React component and the editable scene. Both Rive files are
            tested during export.
          </p>
          <StudioExport
            {...props}
            tool="motion"
            label="Export Rive"
            disabled={!!error || edit}
            spec={{ scene }}
          />
        </section>
      </aside>
    </div>
  )
}
