import { ManualCopy } from './Feedback'
import { StudioExport } from './studio-tools'
import { useEffect, useMemo, useState } from 'react'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  MessageSquare,
  PenTool,
  Plus,
  Search,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import { creditedSvg, families, iconSvg, searchIcons } from '../src/icon-catalog'
import type { IconFamily, IconPack, IconPick, IconRecipe } from '../src/icon-catalog'
import type { Direction } from '../src/types'
import { api, params, type Snapshot } from './shared'
import { loadIconPack } from './icon-data'
import './icon-studio.css'

type Props = { s: Snapshot; direction: Direction; frameKey: string; refresh?: () => void }
type Custom = Extract<IconPick, { path: string }>
type Source = IconFamily | 'custom'
type Packs = Partial<Record<IconFamily, IconPack>>
type Settings = Omit<IconRecipe, 'icons'>

const labels = { hugeicons: 'Hugeicons', lucide: 'Lucide', tabler: 'Tabler', custom: 'Custom' }
const credits = {
  hugeicons: 'Hugeicons Free · MIT',
  lucide: 'Lucide · ISC & MIT (Feather)',
  tabler: 'Tabler · MIT',
}
const validId = /^[a-z0-9][a-z0-9-]{0,79}$/
const reserved = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9]|constructor|prototype)$/
const pageSize = 40
const maxIcons = 64
const initial: IconRecipe = { icons: [], size: 24, color: '#20212a' }
const blank: Custom = { id: 'custom-icon', path: '', source: 'Custom path in Forma' }
const dataUrl = (svg: string) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)

function familyOf(pick: IconPick): Source {
  return 'icon' in pick ? (pick.icon.split(':')[0] as IconFamily) : 'custom'
}

function readSet(key: string): IconRecipe {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null')
    if (!Array.isArray(saved?.icons) || saved.icons.length > maxIcons) return initial
    const ids = new Set<string>()
    const icons: IconPick[] = []
    for (const pick of saved.icons) {
      const id = pick?.id
      if (typeof id !== 'string' || !validId.test(id) || reserved.test(id) || ids.has(id)) continue
      if (typeof pick.icon === 'string' && /^[a-z]+:[a-z0-9][a-z0-9-]*$/.test(pick.icon)) {
        if (!families.includes(familyOf(pick) as IconFamily)) continue
        icons.push({ icon: pick.icon, id })
      } else {
        if (
          typeof pick.path !== 'string' ||
          typeof pick.source !== 'string' ||
          !pick.source.trim() ||
          pick.path.length > 3000 ||
          pick.source.length > 180
        )
          continue
        const license = typeof pick.license === 'string' ? pick.license.trim().slice(0, 180) : ''
        icons.push({ id, path: pick.path, source: pick.source, license: license || undefined })
      }
      ids.add(id)
    }
    return {
      icons,
      size: Number.isInteger(saved.size) && saved.size >= 12 && saved.size <= 96 ? saved.size : initial.size,
      color:
        typeof saved.color === 'string' && /^#[\da-f]{6}$/i.test(saved.color) ? saved.color : initial.color,
      stroke:
        typeof saved.stroke === 'number' && saved.stroke >= 1 && saved.stroke <= 3 ? saved.stroke : undefined,
    }
  } catch {
    return initial
  }
}

function renderPick(pick: IconPick, packs: Packs, settings: Settings) {
  const family = familyOf(pick)
  const pack = family === 'custom' ? undefined : packs[family]
  if (family !== 'custom' && !pack) return {}
  try {
    const svg = iconSvg(pick, pack, settings)
    return { svg, src: dataUrl(svg) }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Invalid icon' }
  }
}

function CopyButton({ text, label }: { text?: string; label: string }) {
  const [result, set] = useState<'ok' | 'manual'>()
  useEffect(() => set(undefined), [text])
  if (result === 'manual' && text) return <ManualCopy title={label} value={text} />
  return (
    <button
      className="border"
      disabled={!text}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text!)
          set('ok')
        } catch {
          set('manual')
        }
      }}
    >
      {result === 'ok' ? (
        <>
          <Check />
          Copied
        </>
      ) : (
        <>
          <Copy />
          {label}
        </>
      )}
    </button>
  )
}

function Handoff({ recipe, s, direction, frameKey, refresh }: Props & { recipe: IconRecipe }) {
  const body = 'Forma icons · ' + direction.id + '\n' + JSON.stringify(recipe)
  const old = s.latest !== s.revision
  const over = body.length > 6000
  const [busy, pending] = useState(false)
  const [error, report] = useState('')
  const [sent, remember] = useState('')
  const handoff = s.revision + '\n' + body
  const done =
    sent === handoff || s.comments.some((c) => !c.resolved && c.revision === s.revision && c.body === body)
  useEffect(() => report(''), [body, s.revision])
  async function share() {
    pending(true)
    report('')
    try {
      await api('comment' + params(s.project.id, s.revision), { anchor: { key: frameKey }, body })
      remember(handoff)
      refresh?.()
    } catch (e) {
      report(e instanceof Error ? e.message : 'Could not save the comment.')
    } finally {
      pending(false)
    }
  }
  return (
    <>
      <div className="isPair">
        <CopyButton label="Copy recipe" text={JSON.stringify(recipe, null, 2)} />
        <button className="border" onClick={share} disabled={busy || done || old || over}>
          {done ? (
            <>
              <Check />
              Shared
            </>
          ) : (
            <>
              <MessageSquare />
              {busy ? 'Saving…' : 'Share with Codex'}
            </>
          )}
        </button>
      </div>
      <small role="status">
        {error ||
          (done
            ? 'Comment saved for the next Codex project check.'
            : old
              ? 'Open the latest revision to share with Codex.'
              : over
                ? 'This set exceeds the comment limit. Copy the recipe into Codex.'
                : 'Sharing adds a local comment for Codex. Your screens stay unchanged.')}
      </small>
    </>
  )
}

type Point = { x: number; y: number }
const clamp = (n: number) => Math.max(2, Math.min(22, Math.round(n)))

function Draw({ design, update, src }: { design: Custom; update: (next: Custom) => void; src?: string }) {
  const [move, start] = useState(false)
  const [cursor, point] = useState<Point>({ x: 12, y: 12 })
  const { path } = design
  const edit = (value: string) => {
    start(false)
    update({ ...design, path: value })
  }
  const end = path.match(/[ML]\s*([\d.]+)[,\s]+([\d.]+)\s*$/)
  const add = (p: Point) => {
    point(p)
    edit((path.trim() + (!path.trim() || move ? ' M' : ' L') + p.x + ' ' + p.y).trim())
  }
  const moves: Record<string, [number, number]> = {
    ArrowLeft: [-1, 0],
    ArrowUp: [0, -1],
    ArrowRight: [1, 0],
    ArrowDown: [0, 1],
  }
  function position(e: React.MouseEvent<HTMLButtonElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    return {
      x: clamp(((e.clientX - box.left) * 24) / box.width),
      y: clamp(((e.clientY - box.top) * 24) / box.height),
    }
  }
  return (
    <div className="isDraw">
      <div className="isTools">
        <button className="border" aria-pressed={move} disabled={!path} onClick={() => start(!move)}>
          <Plus />
          New stroke
        </button>
        <button disabled={!path} onClick={() => edit(path.replace(/[MLHVQCZ][^MLHVQCZ]*$/, '').trim())}>
          <Undo2 />
          Undo
        </button>
        <button disabled={!path} onClick={() => edit('')}>
          <Trash2 />
          Clear
        </button>
        <code>
          {cursor.x}, {cursor.y}
        </code>
      </div>
      <button
        className="isBoard"
        aria-label="Draw on the 24 by 24 grid"
        aria-describedby="is-help"
        onMouseMove={(e) => point(position(e))}
        onClick={(e) => add(e.detail ? position(e) : cursor)}
        onKeyDown={(e) => {
          const delta = moves[e.key]
          if (!delta) return
          e.preventDefault()
          point({ x: clamp(cursor.x + delta[0]), y: clamp(cursor.y + delta[1]) })
        }}
      >
        {src && <img src={src} alt="" />}
        <svg aria-hidden="true" viewBox="0 0 24 24">
          <rect x="2" y="2" width="20" height="20" rx="3" />
          <path d="M12 0V24M0 12H24" />
          {end && <circle cx={Number(end[1])} cy={Number(end[2])} r=".3" />}
          <circle className="isPointer" cx={cursor.x} cy={cursor.y} r=".32" />
        </svg>
      </button>
      <small id="is-help">
        Click points to draw, or use the arrow keys and Enter. Keep points between 2 and 22.
      </small>
      <label>
        Path data
        <textarea
          value={path}
          maxLength={3000}
          placeholder="M4 12 L10 18 L20 6"
          spellCheck={false}
          onChange={(e) => edit(e.target.value.replace(/\s+/g, ' ').trimStart())}
        />
      </label>
      <small>Use absolute M, L, H, V, Q, C and Z commands. Repeat each command.</small>
      <details>
        <summary>Source and license</summary>
        <label>
          Source
          <input
            value={design.source}
            maxLength={180}
            onChange={(e) => update({ ...design, source: e.target.value })}
          />
        </label>
        <label>
          License (optional)
          <input
            value={design.license ?? ''}
            maxLength={180}
            onChange={(e) =>
              update({ ...design, license: e.target.value.trim() ? e.target.value : undefined })
            }
          />
        </label>
      </details>
    </div>
  )
}

// Start with common interface roles instead of alphabetical variants of one glyph.
const essentials = (
  'home house search calendar clock settings user bell heart star bookmark ' +
  'mail camera shopping-bag map-pin message-circle lock image sun moon pencil menu folder ' +
  'notebook wifi zoom-in chart-bar file music layers globe download upload phone arrow-left ' +
  'arrow-right plus minus check share-2 trash delete edit x filter play pause link'
).split(' ')

function matches(pack: IconPack, query: string) {
  const names = searchIcons(pack, query)
  if (query.trim()) return names
  const visible = new Set(names)
  const first = new Set(
    essentials.flatMap((name) => {
      const match = [name, name + '-01'].find((key) => visible.has(key))
      return match ? [match] : []
    }),
  )
  return [...first, ...names.filter((n) => !first.has(n))]
}

function usePacks(source: Source, icons: IconPick[]) {
  const [packs, set] = useState<Packs>({})
  const [failed, fail] = useState<IconFamily[]>([])
  const required = new Set([source, ...icons.map(familyOf)])
  const key = families.filter((f) => required.has(f) && !packs[f] && !failed.includes(f)).join(',')
  useEffect(() => {
    if (!key) return
    for (const family of key.split(',') as IconFamily[]) {
      loadIconPack(family).then(
        (pack) => set((value) => ({ ...value, [family]: pack })),
        () => fail((value) => [...value, family]),
      )
    }
  }, [key])
  return { packs, failed, retry: () => fail([]) }
}

function lightInk(color: string) {
  const channels = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
  return channels[0] * 0.299 + channels[1] * 0.587 + channels[2] * 0.114 > 155
}

export function IconStudio(props: Props) {
  const storageKey = 'forma.icon-set.v1.' + props.s.project.id + '.' + props.direction.id
  const [recipe, setRecipe] = useState(() => readSet(storageKey))
  const [unsaved, warn] = useState(false)
  const [source, setSource] = useState<Source>('hugeicons')
  const [query, search] = useState('')
  const [offset, page] = useState(0)
  const [selection, select] = useState<string>()
  const [custom, draw] = useState(blank)
  const [role, setRole] = useState<string>()
  const [editing, edit] = useState<string>()
  const { icons, ...settings } = recipe
  const { packs, failed, retry } = usePacks(source, icons)
  const pack = source === 'custom' ? undefined : packs[source]
  const names = useMemo(() => (pack ? matches(pack, query) : []), [pack, query])
  const name = selection || names[offset]
  const id = role ?? (source === 'custom' ? custom.id : name || '')
  const pick = source === 'custom' ? { ...custom, id } : name ? { icon: source + ':' + name, id } : undefined
  const preview = pick ? renderPick({ ...pick, id: 'preview' }, packs, settings) : {}
  const existing = icons.find((p) => p.id === id)
  const hasPick =
    existing && (!editing || existing.id === editing) && JSON.stringify(existing) === JSON.stringify(pick)
  const emptyPath = !custom.path.trim() || /^M\s*[\d.]+[,\s]+[\d.]+\s*$/.test(custom.path)
  const invalid = !pick
    ? ''
    : !validId.test(id)
      ? 'Use lowercase letters, numbers and hyphens.'
      : reserved.test(id)
        ? 'This filename is reserved. Choose a different role.'
        : existing && existing.id !== editing && !hasPick
          ? 'That role is in use. Choose another name or edit it in the set.'
          : !editing && icons.length >= maxIcons
            ? 'This set holds up to 64 icons.'
            : source === 'custom' && emptyPath
              ? ''
              : source === 'custom' && !custom.source.trim()
                ? 'Add the source for this path.'
                : preview.error
  function save(next: IconRecipe) {
    setRecipe(next)
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
      warn(false)
    } catch {
      warn(true)
    }
  }
  function browse(next: Source, term: string, start = 0) {
    setSource(next)
    search(term)
    page(start)
    select(undefined)
    if (!editing) setRole(undefined)
  }
  function inspect(item: IconPick) {
    edit(item.id)
    setRole(item.id)
    setSource(familyOf(item))
    page(0)
    if ('icon' in item) {
      const icon = item.icon.split(':')[1]
      search(icon)
      select(icon)
    } else draw(item)
  }
  function cancel() {
    if (source === 'custom') draw(blank)
    setRole(undefined)
    edit(undefined)
  }
  function addIcon() {
    if (!pick || !preview.svg || invalid || hasPick) return
    const item =
      'path' in pick
        ? { ...pick, source: pick.source.trim(), license: pick.license?.trim() || undefined }
        : pick
    if ('path' in item) draw(item)
    save({ ...recipe, icons: editing ? icons.map((i) => (i.id === editing ? item : i)) : [...icons, item] })
    edit(undefined)
  }
  function remove(id: string) {
    if (editing === id) cancel()
    save({ ...recipe, icons: icons.filter((icon) => icon.id !== id) })
  }
  const saved = icons.map((icon) => ({ icon, ...renderPick(icon, packs, settings) }))
  const broken = saved.find((row) => row.error)
  const credit =
    source === 'custom' ? [custom.source, custom.license].filter(Boolean).join('\n') : pack?.notice
  const copy = preview.svg && credit ? creditedSvg(preview.svg, credit) : undefined
  const count = names.length
  const proofSizes = Array.from(new Set([16, 24, 48, recipe.size ?? 24])).sort((a, b) => a - b)
  return (
    <div className="iconStudio" data-inverse={lightInk(recipe.color || '#20212a')}>
      <section className="isLibrary" aria-label="Icon library">
        <div className="isTabs" role="group" aria-label="Icon family">
          {([...families, 'custom'] as Source[]).map((f) => (
            <button key={f} aria-pressed={source === f} onClick={() => browse(f, query)}>
              {f === 'custom' && <PenTool />}
              {labels[f]}
            </button>
          ))}
        </div>
        {failed.length > 0 && (
          <div className="isTools" role="alert">
            Could not load {failed.map((f) => labels[f]).join(', ')}.
            <button className="border" onClick={retry}>
              Retry
            </button>
          </div>
        )}
        {source === 'custom' ? (
          <Draw design={custom} update={draw} src={preview.src} />
        ) : (
          <>
            <div className="isSearch">
              <Search size={17} />
              <input
                aria-label="Search icons"
                value={query}
                maxLength={80}
                placeholder={'Search ' + labels[source] + ' icons'}
                onChange={(e) => browse(source, e.target.value)}
              />
              {query && (
                <button aria-label="Clear search" onClick={() => browse(source, '')}>
                  <X />
                </button>
              )}
            </div>
            <div className="isTools">
              <small role="status">
                {!pack
                  ? failed.includes(source)
                    ? 'Unavailable'
                    : 'Loading icons…'
                  : count
                    ? offset +
                      1 +
                      '–' +
                      Math.min(offset + pageSize, count) +
                      ' of ' +
                      count.toLocaleString('en-US')
                    : 'No matching icons'}
              </small>
              <button
                aria-label="Previous icons"
                disabled={!offset}
                onClick={() => browse(source, query, offset - pageSize)}
              >
                <ChevronLeft />
              </button>
              <button
                aria-label="Next icons"
                disabled={offset + pageSize >= count}
                onClick={() => browse(source, query, offset + pageSize)}
              >
                <ChevronRight />
              </button>
            </div>
            {pack && !count && <p>Try a shorter search or another family.</p>}
            <div className="isGrid" data-sparse={count <= 8}>
              {names.slice(offset, offset + pageSize).map((item) => {
                const glyph = renderPick({ id: item, icon: source + ':' + item }, packs, initial)
                return (
                  <button
                    key={item}
                    title={item}
                    aria-label={item}
                    aria-pressed={item === name}
                    onClick={() => {
                      select(item)
                      if (!editing) setRole(undefined)
                    }}
                  >
                    {glyph.src && <img width={24} height={24} src={glyph.src} alt="" />}
                    <span>{item}</span>
                  </button>
                )
              })}
            </div>
          </>
        )}
      </section>
      <aside className="isInspector" aria-label="Icon details">
        <div className="isProof">
          {preview.src ? (
            proofSizes.map((size) => (
              <div key={size}>
                <img src={preview.src} width={size} height={size} alt="" />
                <small data-selected={size === recipe.size}>{size} px</small>
              </div>
            ))
          ) : (
            <small>{source === 'custom' ? 'Draw a stroke to preview' : 'Select an icon'}</small>
          )}
        </div>
        <div className="isCredit">
          <strong>{source === 'custom' ? 'Custom path' : name || labels[source]}</strong>
          <small>{source === 'custom' ? '24 × 24' : credits[source]}</small>
        </div>
        <label>
          Icon role
          <input
            value={id}
            spellCheck={false}
            maxLength={80}
            placeholder="e.g. book-pitch"
            onChange={(e) => setRole(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') addIcon()
            }}
          />
        </label>
        {invalid && (
          <small className="isError" role="alert">
            {invalid}
          </small>
        )}
        <div className="isPair">
          <button className="primary" disabled={!!invalid || !preview.svg || !!hasPick} onClick={addIcon}>
            {editing ? (
              'Save changes'
            ) : hasPick ? (
              <>
                <Check />
                In set
              </>
            ) : (
              <>
                <Plus />
                Add to set
              </>
            )}
          </button>
          {editing ? (
            <button className="border" onClick={cancel}>
              Cancel
            </button>
          ) : (
            <CopyButton text={copy} label="Copy SVG" />
          )}
        </div>
        <div className="isTitle">
          <h2>Direction set</h2>
          <small>
            {icons.length} / {maxIcons}
          </small>
        </div>
        <div className="isSettings">
          <label>
            Color
            <input
              type="color"
              aria-label="Icon color"
              value={recipe.color}
              onChange={(e) => save({ ...recipe, color: e.target.value })}
            />
          </label>
          <label>
            Size
            <select
              aria-label="Icon size"
              value={recipe.size}
              onChange={(e) => save({ ...recipe, size: Number(e.target.value) })}
            >
              {[16, 20, 24, 32, 40, 48, 64, 96].map((px) => (
                <option key={px} value={px}>
                  {px} px
                </option>
              ))}
            </select>
          </label>
          <label>
            Stroke
            <select
              aria-label="Icon stroke"
              value={recipe.stroke || ''}
              onChange={(e) => save({ ...recipe, stroke: Number(e.target.value) || undefined })}
            >
              <option value="">Original</option>
              {[1, 1.5, 2, 2.5, 3].map((weight) => (
                <option key={weight} value={weight}>
                  {weight}
                </option>
              ))}
            </select>
          </label>
        </div>
        {preview.svg && !preview.svg.includes('stroke=') && (
          <small>Filled shapes keep their original weight.</small>
        )}
        {broken && (
          <small className="isError" role="alert">
            Check {broken.icon.id} before sharing. {broken.error}
          </small>
        )}
        {unsaved && (
          <small className="isError" role="alert">
            Device storage unavailable. Copy the recipe to keep this set.
          </small>
        )}
        {!icons.length && (
          <small>
            Add a library icon or draw your own. Sets stay on this device for each design direction.
          </small>
        )}
        {!!icons.length && (
          <>
            <div className="isSaved">
              {saved.map(({ icon, src, error }) => (
                <div key={icon.id}>
                  <button
                    aria-label={'Edit ' + icon.id}
                    aria-pressed={icon.id === editing}
                    title={error || ('icon' in icon ? icon.icon : icon.source)}
                    onClick={() => inspect(icon)}
                  >
                    <i>{src && <img src={src} width={20} height={20} alt="" />}</i>
                    <span>{icon.id}</span>
                    <small>{error ? 'Unavailable' : labels[familyOf(icon)]}</small>
                  </button>
                  <button aria-label={'Remove ' + icon.id} onClick={() => remove(icon.id)}>
                    <X />
                  </button>
                </div>
              ))}
            </div>
            {saved.every((row) => row.src) && (
              <>
                <Handoff {...props} recipe={recipe} />
                <StudioExport {...props} tool="icons" spec={recipe} label="Export SVG set" />
              </>
            )}
          </>
        )}
      </aside>
    </div>
  )
}
