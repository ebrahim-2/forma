import { useState } from 'react'
import { Download, FolderOpen } from 'lucide-react'
import { api, label, Layer, params, type Case, type Snapshot } from './shared'
import { desktop, picture } from './transport'
import template from '../src/client-template.json'
import './client-review.css'

function targetId({ target: t }: Case) {
  return JSON.stringify([t.key, t.locale, t.theme, t.width, t.height, t.fontScale ?? 1])
}

type Slide = { file: string; png: string }

// Re-encode pixels to strip metadata. Neither runtime accepts authored labels,
// HTML, source paths or project text in the document.
async function prepare(s: Snapshot, selected: Case[]): Promise<Slide[]> {
  const slides: Slide[] = []
  let bytes = 0
  for (const item of selected) {
    const file = item.screenshot!
    const blob = await picture('png' + params(s.project.id, s.revision) + '&file=' + encodeURIComponent(file))
    const url = URL.createObjectURL(blob)
    try {
      const image = new Image()
      image.src = url
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d')
      if (!context || canvas.width > 2400 || canvas.height > 2600) throw Error('Invalid preview image.')
      context.drawImage(image, 0, 0)
      const png = canvas.toDataURL('image/png').split(',')[1]
      canvas.width = canvas.height = 0
      if (!png?.startsWith('iVBORw0KGgo')) throw Error('Could not prepare this image.')
      bytes += png.length
      if (bytes > 32 * 1024 * 1024) throw Error('Choose fewer images. One review can be up to 32 MB.')
      slides.push({ file, png })
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  return slides
}

function download(slides: Slide[]) {
  const pages = slides.map(({ png }, i) =>
    template.frame.replaceAll('{number}', String(i + 1)).replace('{png}', png)
  )
  const url = URL.createObjectURL(
    new Blob([...template.start, ...pages, template.end], { type: 'text/html' })
  )
  const link = document.createElement('a')
  link.href = url
  link.download = 'Design review.html'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export function ClientReview({ s }: { s: Snapshot }) {
  const [open, setOpen] = useState(false)
  const [selection, setSelection] = useState<number[]>([])
  const [slides, setSlides] = useState<Slide[]>([])
  const [saved, setSaved] = useState<{ path: string; id: string }>()
  const [query, search] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const report = s.report
  if (!report) return null
  const latest = new Map(
    [...report.cases, ...(report.supplemental ?? []), ...(report.regressions ?? [])].map((item) => [
      targetId(item),
      item,
    ])
  )
  const cases = [...latest.values()]
  const choices = cases
    .map((item, i) => ({
      i,
      name: label(s.project, item.key),
      settings: [
        item.target.locale,
        item.target.theme,
        item.target.width + ' × ' + item.target.height,
        (item.target.fontScale ?? 1) + '× type',
      ].join(' · '),
      allowed: !!item.screenshot && item.status === 'passed',
    }))
    .filter(
      (item) => item.allowed && (item.name + ' ' + item.settings).toLowerCase().includes(query.toLowerCase())
    )
  const close = () => {
    if (busy) return
    setOpen(false)
    setSelection([])
    setSlides([])
    search('')
    setSaved(undefined)
    setError('')
  }
  const run = async (action: 'preview' | 'save' | 'reveal') => {
    setBusy(true)
    setError('')
    try {
      if (action === 'preview') {
        setSlides(
          await prepare(
            s,
            selection.map((index) => cases[index])
          )
        )
      } else if (action === 'reveal') {
        await api('reveal-review' + params(s.project.id, s.revision), { id: saved?.id })
      } else if (desktop) {
        const result = await api('export-review' + params(s.project.id, s.revision), {
          at: report.at,
          slides,
        })
        setSaved(result?.data)
      } else {
        download(slides)
        setSaved({ path: 'Download started', id: '' })
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <button className="border" onClick={() => setOpen(true)}>
        <Download /> Client review
      </button>
      {open && (
        <Layer title="Client review" close={close} wide>
          {saved ? (
            <>
              <h3>One offline HTML file</h3>
              <p>{saved.path}</p>
              <div className="row buttons">
                {desktop && (
                  <button className="border" disabled={busy} onClick={() => run('reveal')}>
                    <FolderOpen /> Show in Finder
                  </button>
                )}
                <button className="primary" onClick={close}>
                  Done
                </button>
              </div>
            </>
          ) : slides.length ? (
            <>
              <p>
                Only these numbered screenshots will appear in the file. Check for personal or private details
                in the images before sharing.
              </p>
              <div className="clientSlides">
                {slides.map(({ png }, i) => (
                  <figure key={i}>
                    <figcaption>Screen {i + 1}</figcaption>
                    <img src={'data:image/png;base64,' + png} alt={'Screen ' + (i + 1)} />
                  </figure>
                ))}
              </div>
              <div className="row buttons">
                <button className="border" disabled={busy} onClick={() => setSlides([])}>
                  Edit selection
                </button>
                <button className="primary" disabled={busy} onClick={() => run('save')}>
                  Save HTML
                </button>
              </div>
            </>
          ) : (
            <>
              <p>
                Select up to 24 checked previews in the order you want them to appear. The file excludes code,
                comments, the brief and unselected images. It stays on this computer until you share it.
              </p>
              <input
                className="search"
                type="search"
                placeholder="Find a screen or language"
                aria-label="Find a screen or language"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              <div className="clientChoices">
                {choices.map(({ i, name, settings }) => {
                  const selected = selection.indexOf(i)
                  return (
                    <label key={i}>
                      <input
                        type="checkbox"
                        checked={selected >= 0}
                        disabled={busy || (selection.length >= 24 && selected < 0)}
                        onChange={() =>
                          setSelection(
                            selected < 0 ? [...selection, i] : selection.filter((index) => index !== i)
                          )
                        }
                      />
                      <span>
                        {name}
                        <small>{settings}</small>
                      </span>
                      {selected >= 0 && <strong>{selected + 1}</strong>}
                    </label>
                  )
                })}
                {!choices.length && <p>No matching passed previews.</p>}
              </div>
              <div className="row buttons">
                <button disabled={busy} onClick={close}>
                  Cancel
                </button>
                <button
                  className="primary"
                  disabled={busy || !selection.length}
                  onClick={() => run('preview')}
                >
                  {busy ? 'Preparing…' : 'Preview selection (' + selection.length + ')'}
                </button>
              </div>
            </>
          )}
          {error && (
            <p className="failed" role="alert">
              {error}
            </p>
          )}
        </Layer>
      )}
    </>
  )
}
