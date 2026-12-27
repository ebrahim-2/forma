import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, ChevronDown, FileText, Inbox, LoaderCircle, Plus, Search, X } from 'lucide-react'
import type { HomeProject } from '../src/home'
import { Layer, params } from './shared'
import { picture } from './transport'
import { NewBrief } from './NewBrief'
import './home.css'

const platforms = new Map([
  ['web', 'Web'],
  ['ios', 'iOS'],
  ['android', 'Android'],
  ['macos', 'macOS'],
])
const date = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

function modified(value: string) {
  const when = new Date(value)
  if (!Number.isFinite(when.getTime())) return ''
  const today = new Date()
  if (today.toDateString() === when.toDateString()) return 'Edited today'
  today.setDate(today.getDate() - 1)
  if (today.toDateString() === when.toDateString()) return 'Edited yesterday'
  return 'Edited ' + date.format(when)
}

// The gallery uses only saved pixels. No live prototypes run on Home.
function Cover({ project }: { project: HomeProject }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [visible, show] = useState(false)
  const [images, setImages] = useState<string[]>([])
  const { id, revision, covers } = project
  const wide = covers[0] && covers[0].width >= covers[0].height
  const files = covers
    .slice(0, wide ? 1 : 3)
    .map((c) => c.file)
    .join('/')
  useEffect(() => {
    if (!ref.current || !files) return
    const watch = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          show(true)
          watch.disconnect()
        }
      },
      { rootMargin: '180px' },
    )
    watch.observe(ref.current)
    return () => watch.disconnect()
  }, [files])
  useEffect(() => {
    if (!visible || !files) return
    let active = true
    const urls: string[] = []
    const controller = new AbortController()
    Promise.all(
      files.split('/').map(async (file) => {
        try {
          const blob = await picture(
            'png' + params(id, revision) + '&file=' + encodeURIComponent(file),
            controller.signal,
          )
          if (!active) return ''
          const src = URL.createObjectURL(blob)
          urls.push(src)
          return src
        } catch {
          return ''
        }
      }),
    ).then((result) => {
      if (active) setImages(result.filter(Boolean))
    })
    return () => {
      active = false
      controller.abort()
      urls.forEach((src) => URL.revokeObjectURL(src))
    }
  }, [id, revision, visible, files])
  return (
    <span
      ref={ref}
      aria-hidden="true"
      className={'projectCover' + (wide ? ' coverWide' : '')}
      data-images={images.length}
    >
      {images.length ? (
        images.map((url) => (
          <img
            alt=""
            key={url}
            src={url}
            decoding="async"
            onError={() => setImages((previous) => previous.filter((src) => src !== url))}
          />
        ))
      ) : project.briefOnly ? (
        <span className="coverBrief">
          <FileText />
          Design brief
        </span>
      ) : (
        <span className="coverMark" dir="auto">
          {Array.from(project.name.trim())[0]?.toUpperCase()}
        </span>
      )}
      <span className="coverOpen">
        <ArrowUpRight />
      </span>
    </span>
  )
}

function Gallery({ items, choose }: { items: HomeProject[]; choose: (id: string) => void }) {
  return (
    <div className="homeGrid">
      {items.map((project) => {
        const devices = project.platforms.map((p) => platforms.get(p) ?? p).join(', ')
        const detail = project.briefOnly
          ? 'Brief'
          : project.screens + (project.screens === 1 ? ' screen' : ' screens')
        return (
          <button
            key={project.id}
            className="homeProject"
            data-project={project.id}
            aria-label={'Open ' + project.name}
            title={project.name}
            onClick={() => choose(project.id)}
          >
            <Cover key={project.revision} project={project} />
            <span className="projectLabel">
              <bdi>{project.name}</bdi>
            </span>
            <span className="projectInfo">
              {[detail, project.example ? devices : modified(project.updated)].filter(Boolean).join(' · ')}
            </span>
          </button>
        )
      })}
    </div>
  )
}

type Props = {
  projects?: HomeProject[]
  choose: (id: string) => void
  notice: React.ReactNode
  error: string
  retry: () => void
}

export function Home({ projects, choose, notice, error, retry }: Props) {
  const [modal, open] = useState<'create' | 'saved'>()
  const [search, filter] = useState('')
  const [sort, order] = useState('recent')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    function focus(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && ['k', 'f'].includes(e.key.toLowerCase()) && !modal) {
        e.preventDefault()
        input.current?.select()
      }
    }
    window.addEventListener('keydown', focus)
    return () => window.removeEventListener('keydown', focus)
  }, [modal])
  const query = search.trim().toLocaleLowerCase()
  const results = (projects ?? []).filter(
    (p) => p.name.toLocaleLowerCase().includes(query) || p.id.includes(query),
  )
  const byName = (a: HomeProject, b: HomeProject) =>
    a.name.localeCompare(b.name, undefined, { numeric: true })
  const own = results
    .filter((p) => !p.example)
    .sort((a, b) =>
      sort === 'name' ? byName(a, b) : Date.parse(b.updated) - Date.parse(a.updated) || byName(a, b),
    )
  const examples = results.filter((p) => p.example).sort(byName)
  const first = own[0] ?? examples[0]
  return (
    <div className="studio home">
      <header className="top">
        <div className="brand">
          <img src="/mark.svg" alt="" />
          Forma
        </div>
        <div className="projectSearch">
          <Search size={17} />
          <input
            aria-label="Search projects"
            placeholder="Search projects"
            ref={input}
            value={search}
            onChange={(e) => filter(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Escape') {
                filter('')
                input.current?.blur()
              }
              if (e.key === 'Enter' && first) choose(first.id)
            }}
          />
          {search ? (
            <button
              aria-label="Clear search"
              onClick={() => {
                filter('')
                input.current?.focus()
              }}
            >
              <X />
            </button>
          ) : (
            <kbd>⌘ K</kbd>
          )}
        </div>
        <div className="row actions">
          <button onClick={() => open('saved')}>
            <Inbox />
            Saved briefs
          </button>
          <button className="primary" onClick={() => open('create')}>
            <Plus />
            New project
          </button>
        </div>
      </header>
      {notice}
      {error && (
        <div className="notice" role="alert">
          {error}
          <button onClick={retry}>Retry</button>
        </div>
      )}
      <main className="projectLibrary">
        <div className="homeInner">
          <div className="libraryTitle">
            <h1>{query ? 'Search results' : 'Projects'}</h1>
            {own.length > 1 && (
              <label className="projectSort">
                <select aria-label="Sort projects" value={sort} onChange={(e) => order(e.target.value)}>
                  <option value="recent">Recently edited</option>
                  <option value="name">Name</option>
                </select>
                <ChevronDown size={15} />
              </label>
            )}
          </div>
          {!projects ? (
            !error && <LoaderCircle className="spin" aria-label="Loading projects" />
          ) : !first ? (
            <div className="libraryEmpty">
              <h2>{query ? 'No matching projects' : 'Start your first project'}</h2>
              {query ? (
                <button
                  className="border"
                  onClick={() => {
                    filter('')
                    input.current?.focus()
                  }}
                >
                  Clear search
                </button>
              ) : (
                <p>
                  Choose New project to save a brief, or start a design with <strong>$forma</strong> in Codex.
                </p>
              )}
            </div>
          ) : (
            <>
              {own.length > 0 && <Gallery items={own} choose={choose} />}
              {examples.length > 0 && (
                <section className="homeExamples">
                  <h2>Examples</h2>
                  <Gallery items={examples} choose={choose} />
                </section>
              )}
            </>
          )}
        </div>
      </main>
      {modal && (
        <Layer title={modal === 'create' ? 'New project' : 'Saved briefs'} close={() => open(undefined)}>
          <NewBrief start={modal} close={() => open(undefined)} />
        </Layer>
      )}
    </div>
  )
}
