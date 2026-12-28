import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Clapperboard,
  LayoutGrid,
  PanelsTopLeft,
  Shapes,
  ArrowUpRight,
  ChevronDown,
  CircleHelp,
  FileText,
  Inbox,
  Plus,
  Search,
  SearchX,
  Star,
  X,
} from 'lucide-react'
import type { HomeProject } from '../src/home'
import { Layer, params } from './shared'
import { picture } from './transport'
import { NewProject } from './NewProject'
import { MediaReel } from './MediaReel'
import { HomeMediaCover } from './HomeMediaCover'
import { saveMedia } from './media-library'
import {
  filterCards,
  projectCards,
  typeLabels,
  useHomeMedia,
  type Filter,
  type ProjectCard,
} from './home-library'
import type { Snapshot } from './shared'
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

function modified(value: number) {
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

const kinds = [
  ['all', 'All', LayoutGrid],
  ['app', 'Apps', PanelsTopLeft],
  ['graphic', 'Graphics', Shapes],
  ['motion', 'Motion', Clapperboard],
] as const

function detail(item: ProjectCard) {
  if (item.type !== 'app') {
    const { width, height, duration } = item.media
    return (duration ? duration + ' s · ' : '') + width + ' × ' + height
  }
  const { screens, briefOnly } = item.app
  return briefOnly ? 'Brief' : screens + (screens === 1 ? ' screen' : ' screens')
}

type GalleryProps = {
  items: ProjectCard[]
  choose: (project: ProjectCard) => void
  favorites?: Pick<ReturnType<typeof useHomePreferences>, 'starred' | 'toggleStar'>
}

function Gallery({ items, choose, favorites }: GalleryProps) {
  return (
    <div className="homeGrid">
      {items.map((item) => {
        const starred = favorites?.starred.has(item.key)
        const action = (starred ? 'Unstar ' : 'Star ') + item.name
        const secondary =
          item.example && item.type === 'app'
            ? item.app.platforms.map((p) => platforms.get(p) ?? p).join(', ')
            : modified(item.updated)
        return (
          <div className="projectTile" key={item.key}>
            <button
              className="homeProject"
              data-project={item.id}
              data-type={item.type}
              aria-label={'Open ' + item.name}
              aria-describedby={'project-info-' + item.key}
              title={item.name + ' · ' + typeLabels[item.type]}
              onClick={() => choose(item)}
            >
              {item.type === 'app' ? (
                <Cover key={item.app.revision} project={item.app} />
              ) : (
                <HomeMediaCover key={item.media.version} entry={item.media} />
              )}
              <span className="projectLabel">
                <bdi>{item.name}</bdi>
              </span>
            </button>
            <span className="projectInfo" id={'project-info-' + item.key}>
              {[typeLabels[item.type], detail(item), secondary].filter(Boolean).join(' · ')}
            </span>
            {favorites && (
              <button
                className="projectStar icon"
                aria-label={action}
                title={action}
                data-starred={starred}
                onClick={() => favorites.toggleStar(item.key)}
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
  openMedia: (id: string) => void
  projects?: HomeProject[]
  source?: Snapshot
  choose: (id: string) => void
  notice: React.ReactNode
  error: string
  retry: () => void
}

export function Home({ openMedia, projects, source, choose, notice, error, retry }: Props) {
  const [modal, open] = useState<'create' | 'app' | 'graphic' | 'motion' | 'saved'>()
  const [kind, setKind] = useState<Filter>('all')
  const media = useHomeMedia()
  const items = useMemo(() => projectCards(projects ?? [], media.items ?? []), [projects, media.items])
  const [search, filter] = useState('')
  const preferences = useHomePreferences()
  const [starredOnly, showStarred] = useState(false)
  const [guide, showGuide] = useState<boolean>()
  const library = useRef<HTMLElement>(null)
  const help = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    function focus(e: KeyboardEvent) {
      if (
        (e.metaKey || e.ctrlKey) &&
        ['k', 'f'].includes(e.key.toLowerCase()) &&
        !document.querySelector('dialog[open]')
      ) {
        e.preventDefault()
        input.current?.select()
      }
    }
    window.addEventListener('keydown', focus)
    return () => window.removeEventListener('keydown', focus)
  }, [])
  const query = search.trim().toLocaleLowerCase()
  const loading = (!projects && !error) || (!media.items && !media.error)
  const hasProjects = items.some((p) => !p.example)
  const sample =
    projects?.find((p) => p.example && p.id === 'meridian') ??
    projects?.find((p) => p.example && p.id === 'service') ??
    projects?.find((p) => p.example)
  const guideOpen =
    !source && !loading && (guide ?? (!hasProjects && !preferences.dismissGuide && !query && kind === 'all'))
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
  const { own, examples, first } = filterCards(
    items,
    kind,
    query,
    starredOnly ? preferences.starred : undefined,
    preferences.sort,
  )
  function visit(item: ProjectCard) {
    if (item.type === 'app') choose(item.id)
    else openMedia(item.id)
  }
  const newType = kind === 'all' ? undefined : kind
  const createLabel = newType ? 'New ' + typeLabels[newType].toLowerCase() : 'Choose a project type'
  const filteredEmpty = newType
    ? { app: 'No app designs yet', graphic: 'No graphics yet', motion: 'No motion videos yet' }[newType]
    : 'Start your first project'
  return (
    <div className="studio home">
      <header className="top">
        {source ? (
          <button className="backToProject" onClick={() => choose(source.project.id)}>
            <ArrowLeft /> Back to <bdi>{source.project.name}</bdi>
          </button>
        ) : (
          <div className="brand">
            <img src="/mark.svg" alt="" />
            Forma
          </div>
        )}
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
              if (e.key === 'Enter' && first) visit(first)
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
          {!source && (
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
          )}
          <Appearance />
          <span className="divider" />
          {!source && (
            <button onClick={() => open('saved')}>
              <Inbox />
              Saved briefs
            </button>
          )}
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
            <h1>{query ? 'Search results' : source ? 'Graphics & motion' : 'Projects'}</h1>
            <div className="row">
              <div role="group" aria-label="Project type" className="projectTypes">
                {kinds.map(([id, title, Icon]) =>
                  source && id === 'app' ? null : (
                    <button key={id} aria-pressed={kind === id} onClick={() => setKind(id)}>
                      <Icon /> {title}
                    </button>
                  ),
                )}
              </div>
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
                    onChange={(e) =>
                      preferences.change({ sort: e.target.value === 'name' ? 'name' : 'recent' })
                    }
                  >
                    <option value="recent">Recently edited</option>
                    <option value="name">Name</option>
                  </select>
                  <ChevronDown size={15} />
                </label>
              )}
            </div>
          </div>
          {source && (
            <MediaReel
              project={source}
              create={async (doc) => {
                const saved = await saveMedia(doc, 0)
                openMedia(saved.doc.id)
              }}
            />
          )}
          {error && <Problem error={error} action="Load apps" retry={retry} />}
          {media.error && (
            <Problem error={media.error} action="Load graphics and motion" retry={media.retry} />
          )}
          {loading && !first && <Loading label="Loading projects" layout="cards" />}
          {guideOpen && (
            <HomeGuide
              firstProject={!hasProjects}
              sample={sample}
              create={() => open('create')}
              choose={choose}
              dismiss={toggleGuide}
            />
          )}
          {!loading && !first && (query || starredOnly || !guideOpen) && !error && !media.error && (
            <div className="libraryEmpty" role="status">
              {query ? <SearchX /> : starredOnly ? <Star /> : <FileText />}
              <h2>
                {query ? 'No matching projects' : starredOnly ? 'No starred projects yet' : filteredEmpty}
              </h2>
              {query ? (
                <>
                  <p>Try a different project name or ID.</p>
                  <button className="border" onClick={clearSearch}>
                    Reset search
                  </button>
                </>
              ) : starredOnly ? (
                <>
                  <p>Use the star beside a project name to keep it here.</p>
                  <button
                    className="border"
                    onClick={() => {
                      showStarred(false)
                      setKind('all')
                    }}
                  >
                    Show all projects
                  </button>
                </>
              ) : (
                <>
                  <p>
                    {kind === 'app'
                      ? 'Save a brief and take it to Codex.'
                      : kind === 'all'
                        ? 'Choose what to design with Codex.'
                        : 'Start with a template or a blank canvas.'}
                  </p>
                  <button className="border" onClick={() => open(newType ?? 'create')}>
                    {createLabel}
                  </button>
                </>
              )}
            </div>
          )}
          {own.length > 0 && <Gallery items={own} choose={visit} favorites={preferences} />}
          {examples.length > 0 && (
            <section className="homeExamples">
              <h2>Examples</h2>
              <Gallery items={examples} choose={visit} />
            </section>
          )}
        </div>
      </main>
      {modal && (
        <Layer title={modal === 'saved' ? 'Saved briefs' : 'New project'} close={() => open(undefined)}>
          {modal === 'saved' ? (
            <NewBrief start="saved" close={() => open(undefined)} create={() => open('app')} />
          ) : (
            <NewProject
              close={() => open(undefined)}
              initialKind={modal === 'create' ? undefined : modal}
              openMedia={openMedia}
            />
          )}
        </Layer>
      )}
    </div>
  )
}
