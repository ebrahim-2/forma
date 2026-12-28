import { useState } from 'react'
import { Film } from 'lucide-react'
import { reelColors, screenReel } from '../src/media-reel'
import type { MediaDoc } from '../src/media-model'
import { Layer, label, params, Picture, type Snapshot } from './shared'
import { picture } from './transport'
import { message, readBytes } from './media-library'

export function MediaReel({
  project,
  create,
}: {
  project: Snapshot
  create: (doc: MediaDoc) => Promise<void>
}) {
  const items = project.report?.cases.filter((c) => c.screenshot) ?? []
  const [open, show] = useState(false)
  const [shots, set] = useState<{ index: number; caption: string }[]>([])
  const [palette, pick] = useState<keyof typeof reelColors>('Evergreen')
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const [limit, more] = useState(12)
  const title = project.project.name
  function toggle(index: number) {
    if (shots.find((s) => s.index === index)) set(shots.filter((s) => s.index !== index))
    else
      set([
        ...shots,
        { index, caption: label(project.project, items[index].target.key).split(' · ').pop()!.slice(0, 55) },
      ])
  }
  async function generate() {
    wait(true)
    fail('')
    try {
      const frames = []
      let bytes = 0
      for (const { index, caption } of shots) {
        const image = await picture(
          'png' +
            params(project.project.id, project.revision) +
            '&file=' +
            encodeURIComponent(items[index].screenshot!),
        )
        bytes += image.size
        if (bytes > 7_700_000) throw Error('This selection is too large. Choose fewer screens.')
        const src = await readBytes(image)
        const img = new Image()
        img.src = src
        await img.decode()
        frames.push({ caption, src, width: img.naturalWidth, height: img.naturalHeight })
      }
      await create(screenReel(crypto.randomUUID(), title, frames, palette))
    } catch (e) {
      fail(message(e))
      wait(false)
    }
  }
  if (items.length < 2) return <p>Open a composition to add a checked screen from {title}.</p>
  return (
    <>
      <div className="mediaReelInvite row">
        <button className="border" onClick={() => show(true)}>
          <Film />
          Make a screen reel
        </button>
        Use checked screens from <bdi>{title}</bdi>
      </div>
      {open && (
        <Layer
          wide
          title="Make a screen reel"
          close={() => {
            if (!busy) show(false)
          }}
        >
          <div className="mediaReel">
            <section>
              <p>Pick two to six screens in playback order. Select again to remove.</p>
              <div className="mediaReelGrid">
                {items.slice(0, limit).map((c, i) => {
                  const at = shots.findIndex((s) => s.index === i)
                  return (
                    <button
                      key={i}
                      disabled={busy || (shots.length === 6 && at < 0)}
                      aria-pressed={at >= 0}
                      onClick={() => toggle(i)}
                    >
                      <Picture s={project} file={c.screenshot} alt="" />
                      <strong>
                        {at >= 0 ? at + 1 + '. ' : ''}
                        {label(project.project, c.target.key)}
                      </strong>
                      <small>
                        {[c.target.locale, c.target.theme, c.target.width, c.target.height]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                    </button>
                  )
                })}
              </div>
              {items.length > limit && <button onClick={() => more(limit + 12)}>More screens</button>}
            </section>
            <aside>
              <h3>Captions</h3>
              {shots.map((s, i) => (
                <label key={s.index}>
                  {i * 3}–{i * 3 + 3} s
                  <textarea
                    aria-label={'Caption ' + (i + 1)}
                    maxLength={55}
                    rows={2}
                    value={s.caption}
                    onChange={(e) => set(shots.map((a) => (a === s ? { ...a, caption: e.target.value } : a)))}
                  />
                </label>
              ))}
              <label>
                Palette
                <select value={palette} onChange={(e) => pick(e.target.value as keyof typeof reelColors)}>
                  {Object.keys(reelColors).map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              <p>Selected images become part of the design and any editable copies you export.</p>
              {error && <p role="alert">{error}</p>}
              <button className="primary" disabled={shots.length < 2 || busy} onClick={generate}>
                {busy ? 'Preparing screens…' : 'Create reel'}
              </button>
            </aside>
          </div>
        </Layer>
      )}
    </>
  )
}
