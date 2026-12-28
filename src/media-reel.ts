import { mediaLayer, parseMedia, type MediaKeyframe } from './media-model.ts'

export const reelColors = {
  Evergreen: ['#103b32', '#f6efdd', '#efb865', '#367464'],
  Iris: ['#242043', '#f4f0fe', '#aba1fd', '#6356ab'],
  Persimmon: ['#582125', '#ffeed0', '#ffa15e', '#ae5544'],
}
export type Shot = { caption: string; src: string; width: number; height: number }

// A reel compiles to ordinary layers. No runtime dependency on the source project.
export function screenReel(id: string, title: string, shots: Shot[], palette: keyof typeof reelColors) {
  if (shots.length < 2 || shots.length > 6) throw Error('Choose two to six screens.')
  const [ink, paper, accent, shade] = reelColors[palette]
  const duration = shots.length * 3
  const portrait = shots.every((s) => s.width / s.height < 1)
  const cx = portrait ? 1390 : 960,
    cy = portrait ? 540 : 565
  const layers = [
    mediaLayer({
      id: 'brand',
      kind: 'text',
      text: title,
      name: 'Product name',
      x: 116,
      y: 70,
      width: portrait ? 800 : 660,
      height: 70,
      font: 'Outfit',
      size: Math.min(50, Math.floor(900 / Math.max(title.length, 1))),
      weight: 600,
      fill: paper,
    }),
  ]
  // Concentric contour lines keep moving between shots.
  for (let i = 0; i < 12; i++) {
    const w = (portrait ? 610 : 1200) + i * 60,
      h = (portrait ? 740 : 490) + i * 52,
      angle = -28 + i * 3
    layers.push(
      mediaLayer({
        id: 'contour-' + i,
        name: 'Contour ' + (i + 1),
        kind: 'ellipse',
        x: cx - w / 2,
        y: cy - h / 2,
        width: w,
        height: h,
        fill: '#00000000',
        stroke: shade,
        strokeWidth: 2,
        opacity: 0.68,
        rotation: angle,
        keyframes: [
          { time: duration / 2, rotation: angle + 40, scale: 1.08, easing: 'ease-in-out' },
          { time: duration, rotation: angle, scale: 1, easing: 'ease-in-out' },
        ],
      }),
    )
  }
  const bar = portrait ? 640 : 1670
  for (let i = 0; i < shots.length; i++) {
    const { src, width, height, caption } = shots[i]
    const start = 3 * i,
      end = start + 3
    const scale = portrait ? Math.min(850 / width, 902 / height) : Math.min(1550 / width, 744 / height)
    const w = width * scale,
      h = height * scale,
      x = cx - w / 2,
      y = cy - h / 2
    const incoming: MediaKeyframe[] = [
      { time: start, y: y + 48, scale: 0.95, opacity: 0 },
      { time: start + 0.55, y, scale: 1, opacity: 1, easing: 'ease-out' },
    ]
    const outgoing: MediaKeyframe[] =
      i === shots.length - 1
        ? []
        : [
            { time: end - 0.34, y, scale: 1, opacity: 1 },
            { time: end, y: y - 40, scale: 0.98, opacity: 0, easing: 'ease-in' },
          ]
    layers.push(
      mediaLayer({
        id: 'screen-' + i,
        kind: 'image',
        name: 'Screen ' + (i + 1),
        x,
        y,
        width: w,
        height: h,
        src,
        start,
        end: end === duration ? 0 : end,
        radius: portrait ? 39 : 15,
        stroke: paper,
        strokeWidth: 5,
        keyframes: [...incoming, ...outgoing],
      }),
    )
    const lines = caption.trim().split('\n')
    const longest = Math.max(...lines.map((v) => v.length), 1)
    const size = Math.min(
      portrait ? 124 : 40,
      Math.floor((portrait ? 1280 : 1420) / longest),
      Math.floor((portrait ? 600 : 120) / lines.length),
    )
    const top = portrait ? 528 - size * lines.length * 0.54 : 86
    const left = portrait ? 110 : 810
    layers.push(
      mediaLayer({
        id: 'caption-' + i,
        kind: 'text',
        name: 'Caption ' + (i + 1),
        text: caption,
        x: left,
        y: top,
        width: portrait ? 830 : 990,
        height: Math.ceil(size * lines.length * 1.17),
        size,
        weight: 520,
        lineHeight: 1.02,
        fill: paper,
        align: portrait ? 'left' : 'right',
        start,
        end: end === duration ? 0 : end,
        keyframes: [
          { time: start, x: left - 35, opacity: 0 },
          { time: start + 0.62, x: left, opacity: 1, easing: 'ease-out' },
          ...(i === shots.length - 1
            ? []
            : [
                { time: end - 0.35, opacity: 1 },
                { time: end, opacity: 0 },
              ]),
        ],
      }),
    )
    const px = bar / shots.length
    layers.push(
      mediaLayer({
        id: 'track-' + i,
        name: 'Track ' + (i + 1),
        kind: 'rect',
        x: 120 + i * px,
        y: 984,
        width: px - 12,
        height: 7,
        fill: shade,
        radius: 4,
      }),
      mediaLayer({
        id: 'step-' + i,
        name: 'Step ' + (i + 1),
        kind: 'rect',
        start,
        x: 120 + i * px,
        y: 984,
        width: px - 12,
        height: 7,
        fill: accent,
        radius: 4,
      }),
    )
  }
  return parseMedia({
    format: 'forma.media/1',
    id,
    title: title.slice(0, 160) + ' · Screen reel',
    duration,
    width: 1920,
    height: 1080,
    background: ink,
    layers,
  })
}
