import { useLayoutEffect, useEffect, useMemo, useRef, useState } from 'react'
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
  Undo2,
  Redo2,
  ScanSearch,
  Trash2,
  X,
} from 'lucide-react'
import type { CanvasPage } from '../src/canvas-pages'
import type { LayoutDraft, ReviewPage } from '../src/review-pages'
import type { Artboard, Drawing } from './canvas-layout'
import { CanvasList } from './CanvasList'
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
  stale,
}: {
  action: PageAction
  all: Drawing
  stale: boolean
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
  const options = useMemo(
    () => all.frames.filter((f) => matches(term, frameName(f), f.key, f.dir.name, f.screen.flow)),
    [all, term],
  )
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
          if (!saving && !stale && (remove || name.trim())) submit()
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
            <CanvasList
              items={options}
              version={term}
              rowHeight={48}
              className="pagePicker"
              name="Choose artboards"
              empty="No matching artboards"
              render={(f, _, tabIndex) => (
                <label key={f.key} title={frameName(f) + ' · ' + f.dir.name}>
                  <input
                    type="checkbox"
                    tabIndex={tabIndex}
                    checked={keys.has(f.key)}
                    onChange={() => {
                      const next = new Set(keys)
                      if (!next.delete(f.key)) next.add(f.key)
                      setKeys(next)
                    }}
                  />
                  <span dir="auto">
                    <bdi>{frameName(f)}</bdi>
                    <small dir="ltr">
                      {f.dir.name} · {f.key}
                    </small>
                  </span>
                </label>
              )}
            />
            <p className="pageExplain">
              Review pages arrange existing screens. Codex can read them. Your source files stay unchanged.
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
            disabled={saving || stale || (!remove && !name.trim())}
          >
            {remove ? 'Delete page' : kind === 'edit' ? 'Save changes' : 'Create page'}
          </button>
        </div>
      </form>
    </Layer>
  )
}

function frameName(frame: Artboard) {
  return frame.screen.states.length === 1 || frame.name === frame.screen.name
    ? frame.name
    : frame.screen.name + ' · ' + frame.name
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
  initial: string[]
  undo?: () => void
  redo?: () => void
  find: () => void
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
  initial,
  undo,
  redo,
  find,
  choose,
  jump,
  hide,
  edit,
  reorder,
  readonly,
  reset,
}: Props) {
  const [term, search] = useState('')
  const [expanded, setExpanded] = useState(true)
  const [menu, setMenu] = useState<{ id: string; top: number; left: number; trigger: HTMLButtonElement }>()
  const popup = useRef<HTMLDivElement>(null)
  const [collapsed, setCollapsed] = useState(new Set<string>())
  const input = useRef<HTMLInputElement>(null)
  const pageList = useRef<HTMLDivElement>(null)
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
  type Row = { heading: string; id: string; shut: boolean } | { frame: Artboard }
  const rows = useMemo(() => {
    const result: Row[] = []
    for (const group of groups) {
      const shut = collapsed.has(group.id) && !term
      if (drawing.sections.length > 1) result.push({ heading: group.name, id: group.id, shut })
      if (!shut) for (const frame of group.frames) result.push({ frame })
    }
    return result
  }, [groups, collapsed, drawing])
  const index = useMemo(
    () => rows.findIndex((row) => 'frame' in row && row.frame.key === selected),
    [rows, selected],
  )
  useLayoutEffect(() => {
    pageList.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' })
  }, [page.id, expanded])
  useLayoutEffect(() => {
    const el = popup.current
    if (!el || !menu) return
    el.style.top = Math.max(8, Math.min(menu.top, window.innerHeight - el.offsetHeight - 8)) + 'px'
    el.querySelector('button')?.focus({ preventScroll: true })
  }, [menu])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && menu) {
        e.preventDefault()
        menu.trigger.focus({ preventScroll: true })
        setMenu(undefined)
      }
      if (!document.querySelector('dialog[open]') && (e.metaKey || e.ctrlKey) && e.key === 'f') {
        e.preventDefault()
        input.current?.focus()
        input.current?.select()
      }
    }
    const dismiss = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest('.pageOptions')) setMenu(undefined)
    }
    const dismissMenu = () => setMenu(undefined)
    window.addEventListener('resize', dismissMenu)
    document.addEventListener('keydown', key)
    document.addEventListener('pointerdown', dismiss)
    return () => {
      window.removeEventListener('resize', dismissMenu)
      document.removeEventListener('keydown', key)
      document.removeEventListener('pointerdown', dismiss)
    }
  }, [menu])
  return (
    <aside className="canvasRail" aria-label="Design navigator">
      <div className="railHeading">
        <button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? <ChevronDown /> : <ChevronRight />}Pages
        </button>
        <div />
        <button aria-label="Find across pages" title="Find across pages · ⌘K" onClick={find}>
          <ScanSearch />
        </button>
        {!readonly && (
          <button
            title="Create a review page"
            aria-label="New page"
            onClick={() => edit({ kind: 'new', initial })}
          >
            <Plus />
          </button>
        )}
        <button title="Hide sidebar" aria-label="Hide sidebar" onClick={hide}>
          <PanelLeftClose />
        </button>
      </div>
      {expanded && (
        <div
          className="pageList"
          ref={pageList}
          aria-label="Design pages"
          onScroll={() => setMenu(undefined)}
        >
          {pages.map((p) => {
            const isReview = p.kind === 'review'
            const index = reviews.findIndex((v) => v.id === p.id)
            return (
              <div key={p.id} className={'pageRow' + (p.id === page.id ? ' currentPage' : '')}>
                <button
                  className="pageSelect"
                  aria-label={'Page ' + p.name}
                  title={
                    p.name +
                    ' · ' +
                    (isReview
                      ? 'Review page'
                      : p.kind === 'authored'
                        ? 'Defined in source'
                        : 'Generated from screens')
                  }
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
                      aria-expanded={menu?.id === p.id}
                      onClick={(e) => {
                        const trigger = e.currentTarget
                        const { top, right } = trigger.getBoundingClientRect()
                        setMenu(menu?.id === p.id ? undefined : { id: p.id, top, left: right + 8, trigger })
                      }}
                    >
                      <MoreHorizontal />
                    </button>
                    {menu?.id === p.id && (
                      <div
                        ref={popup}
                        className="pageMenu"
                        style={{ left: menu.left }}
                        onClick={() => setMenu(undefined)}
                        onKeyDown={(e) => {
                          if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return
                          const options = [...e.currentTarget.querySelectorAll('button')]
                          const at = options.indexOf(e.target as HTMLButtonElement)
                          options[
                            (options.length + at + (e.key === 'ArrowUp' ? -1 : 1)) % options.length
                          ]?.focus()
                          e.preventDefault()
                        }}
                      >
                        <small>
                          {isReview
                            ? 'Review page'
                            : p.kind === 'authored'
                              ? 'Source page'
                              : 'Generated page'}
                        </small>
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
      <CanvasList
        className="frameTree"
        name="Artboards on page"
        selected={index}
        rowHeight={31}
        items={rows}
        version={term}
        empty={term ? 'No matching artboards' : 'This page is empty.'}
        render={(row, _, tabIndex) => {
          if ('heading' in row)
            return (
              <button
                className="treeHeading"
                tabIndex={tabIndex}
                aria-expanded={!row.shut}
                onClick={() => {
                  const c = new Set(collapsed)
                  if (!c.delete(row.id)) c.add(row.id)
                  setCollapsed(c)
                }}
              >
                {row.shut ? <ChevronRight /> : <ChevronDown />}
                <span dir="auto">{row.heading}</span>
              </button>
            )
          const f = row.frame
          return (
            <button
              className="treeEntry"
              tabIndex={tabIndex}
              aria-current={selected === f.key ? 'true' : undefined}
              onClick={() => jump(f.key)}
              title={frameName(f) + ' · ' + f.key}
              aria-label={'Locate ' + frameName(f)}
            >
              <Frame />
              <span dir="auto">{frameName(f)}</span>
              {counts.has(f.key) ? <i>{counts.get(f.key)}</i> : selected === f.key ? <Check /> : null}
            </button>
          )
        }}
      />
      {!readonly && (
        <div className="layoutHistory">
          <button onClick={undo} disabled={!undo} title="Undo layout · ⌘Z" aria-label="Undo layout">
            <Undo2 />
            Undo
          </button>
          <button onClick={redo} disabled={!redo} title="Redo layout · ⇧⌘Z" aria-label="Redo layout">
            <Redo2 />
            Redo
          </button>
        </div>
      )}
    </aside>
  )
}

// One hit per page or design state. Search every direction even when the
// current review collection contains only a few states.
export function CanvasFind({
  pages,
  all,
  go,
  close,
}: {
  pages: CanvasPage[]
  all: Drawing
  go: (target: { page: string; key?: string }) => void
  close: () => void
}) {
  const [term, search] = useState('')
  const [index, select] = useState(0)
  const results = useMemo(
    () => [
      ...pages.map((p) => ({
        name: p.name,
        description: 'Page · ' + p.frames.length + ' artboards',
        target: { page: p.id, key: undefined },
        text: [p.name, p.id, p.description ?? ''],
      })),
      ...all.frames.map((f) => ({
        name: frameName(f),
        description: f.dir.name + ' · ' + f.screen.flow + ' · ' + f.key,
        target: { page: pages.find((p) => p.id === 'direction:' + f.dir.id)?.id ?? 'all', key: f.key },
        text: [
          f.key,
          f.name,
          f.screen.flow,
          f.screen.name,
          f.state.name,
          f.dir.name,
          ...(f.screen.components ?? []),
        ],
      })),
    ],
    [all, pages],
  )
  const found = useMemo(
    () =>
      results.filter((row) =>
        term
          .trim()
          .split(/\s+/)
          .every((token) => matches(token, ...row.text)),
      ),
    [results, term],
  )
  return (
    <Layer title="Find across pages" close={close}>
      <div className="canvasFind">
        <input
          autoFocus
          type="search"
          placeholder="Page, flow, screen, state or component"
          aria-label="Search project"
          value={term}
          onChange={(e) => {
            search(e.target.value)
            select(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && found[index]) go(found[index].target)
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              select(
                Math.min(
                  Math.max(0, found.length - 1),
                  Math.max(0, index + (e.key === 'ArrowDown' ? 1 : -1)),
                ),
              )
            }
          }}
        />
        <CanvasList
          items={found}
          selected={index}
          version={term}
          rowHeight={50}
          name="Search results"
          className="canvasResults"
          empty="No matches in this project"
          render={(row, i, tabIndex) => (
            <button aria-current={i === index} tabIndex={tabIndex} onClick={() => go(row.target)}>
              {row.target.key ? <Frame /> : <File />}
              <span>
                <bdi>{row.name}</bdi>
                <small>{row.description}</small>
              </span>
            </button>
          )}
        />
        <small aria-live="polite">{found.length} matches · ↑ ↓ to browse · Enter to open</small>
      </div>
    </Layer>
  )
}
