import {
  BufferTarget,
  CanvasSource,
  getFirstEncodableVideoCodec,
  Mp4OutputFormat,
  Output,
  Quality,
  WebMOutputFormat,
} from 'mediabunny'
import type { MediaDoc } from './media-model.ts'
import { drawFrame, frameContext, type MediaImages } from './media-render.ts'

type Options = {
  signal?: AbortSignal
  onProgress?: (fraction: number) => void
  onRealtime?: () => void
}

const limit = 60 * 1024 * 1024
function checkSize(size: number) {
  if (size > limit) throw Error('The movie exceeds 60 MiB. Reduce its duration or dimensions.')
}
function checkCancelled(options: Options) {
  if (options.signal?.aborted) throw new DOMException('Video export cancelled.', 'AbortError')
}

export async function exportVideo(doc: MediaDoc, images: MediaImages, options: Options = {}): Promise<Blob> {
  const { width, height, duration, fps } = doc
  if (!duration) throw Error('Set a duration to export a movie.')
  checkCancelled(options)
  const ctx = frameContext(doc, images)
  // Aim below the library limit to leave space for variable bitrate peaks.
  const bitrate = Math.floor(
    Math.min(32_000_000, (limit * 6) / duration, Math.max(600_000, width * height * fps * 0.19)),
  )
  const quality = new Quality({ bitrate })
  const codec =
    typeof VideoEncoder === 'function' && typeof VideoFrame === 'function'
      ? await getFirstEncodableVideoCodec(['avc', 'vp9', 'vp8'], { width, height, frameRate: fps, quality })
      : null
  checkCancelled(options)
  if (!codec) return recordCanvas(ctx, doc, images, bitrate, options)

  const target = new BufferTarget()
  let bytes = 0
  target.on('write', ({ end }) => {
    bytes = Math.max(bytes, end)
  })
  const format = codec === 'avc' ? new Mp4OutputFormat({ fastStart: 'reserve' }) : new WebMOutputFormat()
  const output = new Output({ target, format })
  const source = new CanvasSource(ctx.canvas, { codec, quality, keyFrameInterval: 1 })
  const frames = Math.ceil(duration * fps)
  output.addVideoTrack(source, {
    maximumPacketCount: frames,
    // Preserve the shorter last sample when duration isn't a frame multiple.
    frameRate: Number.isInteger(duration * fps) ? fps : undefined,
  })
  try {
    await output.start()
    // Seek the timeline directly. Encoder backpressure can slow the job but
    // never changes the playhead or skips a frame.
    for (let index = 0; index < frames; index++) {
      checkCancelled(options)
      checkSize(bytes)
      const time = index / fps
      drawFrame(ctx, doc, time, images)
      await source.add(time, Math.min(1 / fps, duration - time))
      options.onProgress?.((index + 1) / (frames + 1))
    }
    checkCancelled(options)
    await output.finalize()
    checkCancelled(options)
    if (!target.buffer?.byteLength) throw Error('The encoder returned no frames.')
    checkSize(target.buffer.byteLength)
    options.onProgress?.(1)
    return new Blob([target.buffer], { type: format.mimeType })
  } catch (error) {
    if (output.state === 'started') await output.cancel().catch(() => {})
    throw error
  }
}

// Some desktop webviews expose captureStream but no WebCodecs for local URLs.
// This path runs in real time, so don't save a partial movie if the tab sleeps.
async function recordCanvas(
  ctx: CanvasRenderingContext2D,
  doc: MediaDoc,
  images: MediaImages,
  bitrate: number,
  options: Options,
): Promise<Blob> {
  const mimeType =
    typeof MediaRecorder === 'function' &&
    ['video/mp4;codecs=avc1.42002a', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((type) =>
      MediaRecorder.isTypeSupported(type),
    )
  if (!mimeType || !ctx.canvas.captureStream) {
    throw Error('Video encoding is unavailable here. Open Forma in a current Chrome or Safari browser.')
  }
  options.onRealtime?.()
  drawFrame(ctx, doc, 0, images)
  const stream = ctx.canvas.captureStream(doc.fps)
  try {
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bitrate })
    const chunks: Blob[] = []
    let bytes = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      await new Promise<void>((resolve, reject) => {
        recorder.onerror = () => reject(Error('Video capture failed. Try a smaller movie.'))
        recorder.ondataavailable = ({ data }) => {
          chunks.push(data)
          bytes += data.size
          if (bytes > limit) reject(Error('The movie exceeds 60 MiB. Reduce its duration or dimensions.'))
        }
        let finished = false
        recorder.onstop = () => (finished ? resolve() : reject(Error('Video capture stopped early.')))
        recorder.start(500)
        const start = performance.now()
        function capture() {
          try {
            checkCancelled(options)
            if (document.hidden) throw Error('Keep Forma visible while recording a movie.')
            const time = (performance.now() - start) / 1000
            if (time >= doc.duration) {
              finished = true
              recorder.stop()
              return
            }
            const index = Math.floor(time * doc.fps)
            drawFrame(ctx, doc, index / doc.fps, images)
            options.onProgress?.(time / doc.duration)
            const next = Math.min(doc.duration, (index + 1) / doc.fps)
            timer = setTimeout(capture, (next - time) * 1000)
          } catch (error) {
            reject(error)
          }
        }
        capture()
      })
    } finally {
      clearTimeout(timer)
      if (recorder.state !== 'inactive') recorder.stop()
    }
    checkCancelled(options)
    if (!bytes) throw Error('Video capture returned no frames.')
    options.onProgress?.(1)
    return new Blob(chunks, { type: mimeType.split(';')[0] })
  } finally {
    for (const track of stream.getTracks()) track.stop()
  }
}
