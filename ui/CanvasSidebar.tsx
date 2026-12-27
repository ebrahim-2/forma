import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  File,
  FilePlus2,
  Frame,
  LayoutGrid,
  MoreHorizontal,
  PanelLeftClose,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import type { CanvasPage } from '../src/canvas-pages'
import type { LayoutDraft, ReviewPage } from '../src/review-pages'
import type { Drawing } from './canvas-layout'
import { Layer } from './shared'

export type PageAction = {
  kind: 'new' | 'duplicate' | 'edit' | 'delete'
  page?: CanvasPage
  initial?: string[]
}
export function PageDialog({
  action,
  all,
  draft,
  save,
  close,
  saving,
  error,
}: {
  action: PageAction
  all: CanvasPage
  draft: LayoutDraft
  save: (next: LayoutDraft, id: string) => void
  close: () => void
  saving: boolean
  error: string
}) {
  const { kind, page } = action
  const [name, setName] = useState(
    kind === 'duplicate' ? page!.name + ' copy' : kind === 'edit' ? page!.name : '',
  )
  const [term, search] = useState('')
  const [keys, setKeys] = useState(() => new Set(action.initial ?? page?.frames.map((f) => f.key) ?? []))
  const remove = kind === 'delete'
  const title = remove
    ? 'Delete review page'
    : kind === 'edit'
      ? 'Edit review page'
      : kind === 'duplicate'
        ? 'Duplicate page'
        : 'New page'
  const options = all.frames.filter((f) => matches(term, f.name, f.key))
  function submit() {
    if (remove)
      return save(
        {
          pages: draft.pages.filter((p) => p.id !== page!.id),
          positions: draft.positions.filter((pos) => pos.page !== page!.id),
        },
        'all',
      )
    const edit = kind === 'edit'
    const id = edit ? page!.id : 'review:' + crypto.randomUUID()
    const item: ReviewPage = { id, name: name.trim(), keys: [...keys] }
    const pages = edit ? draft.pages.map((p) => (p.id === id ? item : p)) : [...draft.pages, item]
    const positions = draft.positions.filter((a) => a.page !== id || keys.has(a.key))
    if (kind === 'duplicate')
      for (const f of page!.frames) {
        if (f.x !== undefined && f.y !== undefined && keys.has(f.key))
          positions.push({ page: id, key: f.key, x: f.x, y: f.y })
      }
    save({ pages, positions }, id)
  }
  return (
    <Layer title={title} close={close}>
      <form
        className="pageForm"
        onSubmit={(e) => {
          e.preventDefault()
          if (!saving && (remove || name.trim())) submit()
        }}
      >
        {remove ? (
          <p>
            Delete “{page!.name}” from review? The original screens and their comments will stay in this
            project.
          </p>
        ) : (
          <>
            <label>
              Page name
              <input
                autoFocus
                maxLength={120}
                placeholder="e.g. Booking review"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <div className="pageAddCount">
              <b>Artboards · {keys.size} selected</b>
              <button
                type="button"
                onClick={() =>
                  setKeys(
                    new Set(
                      options.every((f) => keys.has(f.key))
                        ? [...keys].filter((k) => !options.some((f) => f.key === k))
                        : [...keys, ...options.map((f) => f.key)],
                    ),
                  )
                }
              >
                {options.length && options.every((f) => keys.has(f.key)) ? 'Clear selection' : 'Select all'}
              </button>
            </div>
            <input
              type="search"
              aria-label="Filter artboards"
              placeholder="Find an artboard"
              value={term}
              onChange={(e) => search(e.target.value)}
            />
            <div className="pagePicker">
              {options.map((f) => (
                <label key={f.key}>
                  <input
                    type="checkbox"
                    checked={keys.has(f.key)}
                    onChange={() => {
                      const next = new Set(keys)
                      if (!next.delete(f.key)) next.add(f.key)
                      setKeys(next)
                    }}
                  />
                  <span dir="auto">
                    {f.name}
                    <small dir="ltr">{f.key}</small>
                  </span>
                </label>
              ))}
              {!options.length && <p>No matching artboards</p>}
            </div>
            <p className="pageExplain">
              This page groups existing artboards for review. Codex can read it and create new designs.
            </p>
          </>
        )}
        {error && (
          <p role="alert" className="problem">
            {error}
          </p>
        )}
        <div className="pageFormActions">
          <button type="button" disabled={saving} onClick={close}>
            Cancel
          </button>
          <button
            type="submit"
            className={remove ? 'danger' : 'primary'}
            disabled={saving || (!remove && !name.trim())}
          >
            {remove ? 'Delete page' : kind === 'edit' ? 'Save changes' : 'Create page'}
          </button>
        </div>
      </form>
    </Layer>
  )
}

function matches(term: string, ...strings: string[]) {
  return strings.join(' ').toLowerCase().includes(term.toLowerCase().trim())
}
type Props = {
  pages: CanvasPage[]
  page: CanvasPage
  drawing: Drawing
  selected: string
  counts: Map<string, number>
  term: string
  search: (term: string) => void
  choose: (id: string) => void
  jump: (key: string) => void
  hide: () => void
  edit: (action: PageAction) => void
  reorder: (id: string, by: number) => void
  readonly: boolean
  reset: () => void
}
export function CanvasSidebar({
  pages,
  page,
  drawing,
  selected,
  counts,
  term,
  search,
  choose,
  jump,
  hide,
  edit,
  reorder,
  readonly,
  reset,
}: Props) {
  const [expanded, setExpanded] = useState(true)
  const [menu, setMenu] = useState('')
  const [collapsed, setCollapsed] = useState(new Set<string>())
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const reviews = pages.filter((p) => p.kind === 'review')
  const groups = useMemo(
    () =>
      drawing.sections
        .map((g) => ({
          ...g,
          frames: g.frames.filter((f) =>
            matches(term, f.key, f.name, f.screen.flow, f.screen.name, f.state.name, f.dir.name),
          ),
        }))
        .filter((g) => g.frames.length),
    [term, drawing],
  )
  useEffect(() => {
    setCollapsed(new Set())
    list.current?.scrollTo(0, 0)
  }, [page.id])
  useEffect(() => {
    if (selected) list.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [selected])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu('')
      if (!document.querySelector('dialog[open]') && (e.metaKey || e.ctrlKey) && e.key === 'f') {
        e.preventDefault()
        input.current?.focus()
        input.current?.select()
      }
    }
    const dismiss = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest('.pageOptions')) setMenu('')
    }
    document.addEventListener('keydown', key)
    document.addEventListener('pointerdown', dismiss)
    return () => {
      document.removeEventListener('keydown', key)
      document.removeEventListener('pointerdown', dismiss)
    }
  }, [])
  return (
    <aside className="canvasRail" aria-label="Design navigator">
      <div className="railHeading">
        <button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? <ChevronDown /> : <ChevronRight />}Pages
        </button>
        <div />
        {!readonly && (
          <button
            title="Create a review page"
            aria-label="New page"
            onClick={() => edit({ kind: 'new', initial: selected ? [selected] : [] })}
          >
            <Plus />
          </button>
        )}
        <button title="Hide sidebar" aria-label="Hide sidebar" onClick={hide}>
          <PanelLeftClose />
        </button>
      </div>
      {expanded && (
        <div className="pageList" aria-label="Design pages">
          {pages.map((p) => {
            const isReview = p.kind === 'review'
            const index = reviews.findIndex((v) => v.id === p.id)
            return (
              <div key={p.id} className={'pageRow' + (p.id === page.id ? ' currentPage' : '')}>
                <button
                  className="pageSelect"
                  aria-label={'Page ' + p.name}
                  aria-current={p.id === page.id ? 'page' : undefined}
                  onClick={() => choose(p.id)}
                >
                  {p.kind === 'all' ? <LayoutGrid /> : isReview ? <FilePlus2 /> : <File />}
                  <span dir="auto">{p.name}</span>
                  <small>{p.frames.length}</small>
                </button>
                {!readonly && (
                  <div className="pageOptions">
                    <button
                      aria-label={'Page options for ' + p.name}
                      onClick={() => setMenu(menu === p.id ? '' : p.id)}
                    >
                      <MoreHorizontal />
                    </button>
                    {menu === p.id && (
                      <div className="pageMenu" onClick={() => setMenu('')}>
                        {isReview && (
                          <button onClick={() => edit({ kind: 'edit', page: p })}>
                            <Pencil />
                            Edit page
                          </button>
                        )}
                        <button onClick={() => edit({ kind: 'duplicate', page: p })}>
                          <Copy />
                          Duplicate page
                        </button>
                        {isReview && index > 0 && (
                          <button onClick={() => reorder(p.id, -1)}>
                            <ArrowUp />
                            Move up
                          </button>
                        )}
                        {isReview && index < reviews.length - 1 && (
                          <button onClick={() => reorder(p.id, 1)}>
                            <ArrowDown />
                            Move down
                          </button>
                        )}
                        {p.id === page.id && (
                          <button onClick={reset}>
                            <Frame />
                            Reset layout
                          </button>
                        )}
                        {isReview && (
                          <button className="removePage" onClick={() => edit({ kind: 'delete', page: p })}>
                            <Trash2 />
                            Delete page
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
      <div className="railSeparator" />
      <div className="railHeading">
        <b>Artboards</b>
        <small>{drawing.frames.length}</small>
        <div />
        {!readonly && page.kind === 'review' && (
          <button
            aria-label="Edit page"
            title="Add or remove artboards"
            onClick={() => edit({ kind: 'edit', page })}
          >
            <Pencil />
          </button>
        )}
      </div>
      <label className="frameSearch">
        <Search />
        <input
          ref={input}
          type="text"
          value={term}
          onChange={(e) => search(e.target.value)}
          placeholder="Find artboard"
          aria-label="Search artboards"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && groups[0]) jump(groups[0].frames[0].key)
            if (e.key === 'Escape') {
              search('')
              input.current?.blur()
            }
          }}
        />
        {term ? (
          <button aria-label="Clear search" onClick={() => search('')}>
            <X />
          </button>
        ) : (
          <kbd>⌘ F</kbd>
        )}
      </label>
      <div className="frameTree" ref={list}>
        {groups.map((g) => {
          const shut = collapsed.has(g.id) && !term
          return (
            <div key={g.id} className="treeGroup">
              {drawing.sections.length > 1 && (
                <button
                  className="treeHeading"
                  aria-expanded={!shut}
                  onClick={() => {
                    const c = new Set(collapsed)
                    if (!c.delete(g.id)) c.add(g.id)
                    setCollapsed(c)
                  }}
                >
                  {shut ? <ChevronRight /> : <ChevronDown />}
                  <span dir="auto">{g.name}</span>
                </button>
              )}
              {!shut &&
                g.frames.map((f) => (
                  <button
                    className="treeEntry"
                    key={f.key}
                    aria-current={selected === f.key ? 'true' : undefined}
                    onClick={() => jump(f.key)}
                    title={f.name + ' · ' + f.key}
                    aria-label={'Locate ' + f.name}
                  >
                    <Frame />
                    <span dir="auto">{f.name}</span>
                    {counts.has(f.key) ? <i>{counts.get(f.key)}</i> : selected === f.key ? <Check /> : null}
                  </button>
                ))}
            </div>
          )
        })}
        {!groups.length && (
          <p className="railEmpty">{term ? 'No matching artboards' : 'This page is empty.'}</p>
        )}
      </div>
    </aside>
  )
}
