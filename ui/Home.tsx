import { useEffect, useRef, useState } from 'react'
import { Clapperboard, ArrowUpRight, ChevronDown, CircleHelp, FileText, Inbox, Plus, Search, SearchX, Star, X } from 'lucide-react'
import type { HomeProject } from '../src/home'
import { Layer, params } from './shared'
import { picture } from './transport'
import { NewBrief } from './NewBrief'
import { Appearance } from './appearance'
import { Loading, Problem } from './Feedback'
import { HomeGuide } from './HomeGuide'
import { useHomePreferences } from './home-preferences'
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
  const [images, setImages] = useState<string[]>()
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
      data-images={images?.length ?? 0}
    >
      {files && !images ? (
        <span className="coverPending shimmer" />
      ) : images?.length ? (
        images.map((url) => (
          <img
            alt=""
            key={url}
            src={url}
            decoding="async"
            onError={() => setImages((previous) => previous?.filter((src) => src !== url))}
          />
        ))
      ) : project.briefOnly ? (
        <span className="coverBrief">
          <FileText />
        </span>
      ) : (
        <span className="coverMark" data-initial={Array.from(project.name.trim())[0]?.toUpperCase()} />
      )}
      <span className="coverOpen">
        <ArrowUpRight />
      </span>
    </span>
  )
}

type GalleryProps = {
  items: HomeProject[]
  choose: (id: string) => void
  favorites?: Pick<ReturnType<typeof useHomePreferences>, 'starred' | 'toggleStar'>
}

function Gallery({ items, choose, favorites }: GalleryProps) {
  return (
    <div className="homeGrid">
      {items.map((project) => {
        const devices = project.platforms.map((p) => platforms.get(p) ?? p).join(', ')
        const detail = project.briefOnly
          ? 'Design brief'
          : project.screens + (project.screens === 1 ? ' screen' : ' screens')
        const starred = favorites?.starred.has(project.id)
        const action = (starred ? 'Unstar ' : 'Star ') + project.name
        return (
          <div className="projectTile" key={project.id}>
            <button
              className="homeProject"
              data-project={project.id}
              aria-label={'Open ' + project.name}
              aria-describedby={'project-info-' + project.id}
              title={project.name}
              onClick={() => choose(project.id)}
            >
              <Cover key={project.revision} project={project} />
              <span className="projectLabel">
                <bdi>{project.name}</bdi>
              </span>
            </button>
            <span className="projectInfo" id={'project-info-' + project.id}>
              {[detail, project.example ? devices : modified(project.updated)].filter(Boolean).join(' · ')}
            </span>
            {favorites && (
              <button
                className="projectStar icon"
                aria-label={action}
                title={action}
                data-starred={starred}
                onClick={() => favorites.toggleStar(project.id)}
              >
                <Star fill={starred ? 'currentColor' : 'none'} />
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}

type Props = {
  openMedia: () => void
  projects?: HomeProject[]
  choose: (id: string) => void
  notice: React.ReactNode
  error: string
  retry: () => void
}

export function Home({ openMedia, projects, choose, notice, error, retry }: Props) {
  const [modal, open] = useState<'create' | 'saved'>()
  const [search, filter] = useState('')
  const preferences = useHomePreferences()
  const [starredOnly, showStarred] = useState(false)
  const [guide, showGuide] = useState<boolean>()
  const library = useRef<HTMLElement>(null)
  const help = useRef<HTMLButtonElement>(null)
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
  const hasProjects = projects?.some((p) => !p.example)
  const sample =
    projects?.find((p) => p.example && p.id === 'meridian') ??
    projects?.find((p) => p.example && p.id === 'service') ??
    projects?.find((p) => p.example)
  const guideOpen = !!projects && (guide ?? (!hasProjects && !preferences.dismissGuide && !query))
  function toggleGuide() {
    if (guideOpen) {
      preferences.change({ dismissGuide: true })
      help.current?.focus()
    }
    showGuide(!guideOpen)
    library.current?.scrollTo(0, 0)
  }
  function clearSearch() {
    filter('')
    input.current?.focus()
  }
  const results = (projects ?? []).filter((p) => {
    if (starredOnly && (p.example || !preferences.starred.has(p.id))) return false
    return p.name.toLocaleLowerCase().includes(query) || p.id.toLocaleLowerCase().includes(query)
  })
  const byName = (a: HomeProject, b: HomeProject) =>
    a.name.localeCompare(b.name, undefined, { numeric: true })
  const own = results
    .filter((p) => !p.example)
    .sort((a, b) =>
      preferences.sort === 'name'
        ? byName(a, b)
        : Date.parse(b.updated) - Date.parse(a.updated) || byName(a, b),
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
            placeholder={starredOnly ? 'Search starred projects' : 'Search projects'}
            dir="auto"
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
            <button aria-label="Clear search" onClick={clearSearch}>
              <X />
            </button>
          ) : (
            <kbd>⌘ K</kbd>
          )}
        </div>
        <div className="row actions">
          <button
            className="icon"
            ref={help}
            aria-label="Getting started"
            title="Getting started"
            aria-expanded={guideOpen}
            disabled={!projects}
            onClick={toggleGuide}
          >
            <CircleHelp />
          </button>
          <Appearance />
          <span className="divider" />
          <button onClick={openMedia}><Clapperboard />Graphics &amp; motion</button>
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
      {preferences.unsaved && (
        <div className="notice" role="status">
          Device storage is unavailable. Your Home preferences will reset when you leave.
        </div>
      )}
      <main className="projectLibrary" ref={library}>
        <div className="homeInner">
          <div className="libraryTitle">
            <h1>{query ? 'Search results' : 'Projects'}</h1>
            <div className="row">
              {(hasProjects || starredOnly) && (
                <button
                  aria-pressed={starredOnly}
                  className="projectFilter"
                  onClick={() => showStarred(!starredOnly)}
                >
                  <Star fill={starredOnly ? 'currentColor' : 'none'} /> Starred
                </button>
              )}
              {own.length > 1 && (
                <label className="projectSort">
                  <select
                    aria-label="Sort projects"
                    value={preferences.sort}
                    onChange={(e) => preferences.change({ sort: e.target.value === 'name' ? 'name' : 'recent' })}
                  >
                    <option value="recent">Recently edited</option>
                    <option value="name">Name</option>
                  </select>
                  <ChevronDown size={15} />
                </label>
              )}
            </div>
          </div>
          {error && <Problem error={error} action="Load projects" retry={retry} />}
          {!projects && !error && <Loading label="Loading projects" layout="cards" />}
          {guideOpen && (
            <HomeGuide
              firstProject={!hasProjects}
              sample={sample}
              create={() => open('create')}
              choose={choose}
              dismiss={toggleGuide}
            />
          )}
          {projects && !first && (query || starredOnly || !guideOpen) && (
            <div className="libraryEmpty" role="status">
              {query ? <SearchX /> : starredOnly ? <Star /> : <FileText />}
              <h2>
                {query ? 'No matching projects' : starredOnly ? 'No starred projects yet' : 'Start your first project'}
              </h2>
              {query && (
                <>
                  <p>Try a different project name or ID.</p>
                  <button className="border" onClick={clearSearch}>Reset search</button>
                </>
              )}
              {!query && starredOnly && (
                <>
                  <p>Use the star beside a project name to keep it here.</p>
                  <button className="border" onClick={() => showStarred(false)}>Show all projects</button>
                </>
              )}
              {!query && !starredOnly && (
                <>
                  <p>Save a brief, then paste the request into Codex to begin.</p>
                  <button className="border" onClick={() => open('create')}>Create a brief</button>
                </>
              )}
            </div>
          )}
          {own.length > 0 && <Gallery items={own} choose={choose} favorites={preferences} />}
          {examples.length > 0 && (
            <section className="homeExamples">
              <h2>Examples</h2>
              <Gallery items={examples} choose={choose} />
            </section>
          )}
        </div>
      </main>
      {modal && (
        <Layer title={modal === 'create' ? 'New project' : 'Saved briefs'} close={() => open(undefined)}>
          <NewBrief start={modal} close={() => open(undefined)} create={() => open('create')} key={modal} />
        </Layer>
      )}
    </div>
  )
}
