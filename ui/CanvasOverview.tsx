import { useMemo } from 'react'
import type { Snapshot } from './shared'
import type { Drawing, Section } from './canvas-layout'
import { visible } from './canvas-layout'
import type { Camera, Size } from './canvas-camera'
import { CanvasImage } from './CanvasImage'

export function CanvasOverview({
  s,
  drawing,
  camera,
  size,
  counts,
  open,
}: {
  s: Snapshot
  drawing: Drawing
  camera: Camera
  size: Size
  counts: Map<string, number>
  open: (section: Section) => void
}) {
  const failed = useMemo(
    () =>
      new Set([
        ...(s.report?.cases.filter((row) => row.status === 'failed').map((row) => row.key) ?? []),
        ...s.coverage.filter((row) => row.status === 'failed').map((row) => row.key),
      ]),
    [s],
  )
  return drawing.sections.map((section) => {
    if (!visible(section, camera, size)) return null
    const { frames, name, id } = section
    const w = section.width * camera.zoom
    const h = section.height * camera.zoom
    const comments = frames.reduce((sum, f) => sum + (counts.get(f.key) ?? 0), 0)
    const issues = frames.filter((f) => failed.has(f.key)).length
    const flags = [issues && issues + ' failed', comments && comments + ' open'].filter(Boolean).join(' · ')
    const samples = frames.filter((f) => f.item?.screenshot).slice(0, 3)
    const imageHeight = Math.min(h - 70, w * 0.36, 125)
    const compact = w < 100 || h < 72
    const title = name + ' · ' + frames.length + ' artboards' + (flags ? ' · ' + flags : '')
    const style = {
      left: camera.x + section.x * camera.zoom,
      top: camera.y + section.y * camera.zoom,
      width: w,
      height: h,
    }
    return (
      <div className="flowLandmark" key={id} style={style} data-group={id}>
        {compact ? (
          <strong>{name}</strong>
        ) : (
          <>
            <bdi>{name}</bdi>
            <span>{frames.length} artboards</span>
            {flags && <em>{flags}</em>}
            {samples.length && imageHeight > 28 ? (
              <div className="flowSamples" aria-hidden="true">
                {samples.map((frame) => {
                  const scale = Math.min(imageHeight / frame.height, (w - 40) / (3 * frame.width))
                  return (
                    <div key={frame.key} style={{ width: frame.width * scale, height: frame.height * scale }}>
                      <div
                        style={{
                          width: frame.width,
                          height: frame.height,
                          transform: 'scale(' + scale + ')',
                        }}
                      >
                        <CanvasImage
                          s={s}
                          item={frame.item}
                          frameKey={frame.key}
                          width={frame.width}
                          height={frame.height}
                          name={frame.name}
                          zoom={scale}
                          priority={false}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div className="flowRange">
                <span>{frames[0].screen.name}</span>
                <span>{frames.at(-1)!.screen.name}</span>
              </div>
            )}
          </>
        )}
        <button aria-label={'Zoom into ' + title} title={title} onClick={() => open(section)} />
      </div>
    )
  })
}
