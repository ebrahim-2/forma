import { useEffect, useState } from 'react'
import { MediaEditor } from './MediaEditor'
import { Loading, Problem } from './Feedback'
import { message, readMedia, type Saved } from './media-library'
import type { Snapshot } from './shared'
import './media.css'

// A media link opens the saved document directly. The current duration controls
// whether the editor displays the timeline, even after an external Codex edit.
export function MediaWorkspace({
  id,
  close,
  project,
}: {
  id: string
  close: () => void
  project?: Snapshot
}) {
  const [item, set] = useState<Saved>()
  const [error, fail] = useState('')
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let active = true
    fail('')
    readMedia(id).then(
      (saved) => {
        if (active) set(saved)
      },
      (error) => {
        if (active) fail(message(error))
      },
    )
    return () => {
      active = false
    }
  }, [id, attempt])
  if (!item || item.doc.id !== id)
    return (
      <main className="projectWait">
        {error ? (
          <Problem action="Open design" error={error} retry={() => retry((x) => x + 1)} />
        ) : (
          <Loading label="Opening design…" layout="cards" />
        )}
        <button className="border" onClick={close}>
          Home
        </button>
      </main>
    )
  return <MediaEditor key={id} initial={item} project={project} back={close} />
}
