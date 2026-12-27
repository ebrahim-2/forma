import { contrast } from './creative.ts'
import type { iconNames, scenes, KitSpec } from './assets.ts'

type Stock = (typeof iconNames)[number]
type Scene = (typeof scenes)[number]
type Custom = NonNullable<KitSpec['custom']>[number]
type Colors = { accent: string; text: string; canvas: string; brand: string }
type Pen = Required<Pick<KitSpec, 'stroke' | 'corners' | 'ink'>>

// Two independent strokes per master let an accent pick out the useful detail.
const paths: Record<Stock, [string, string]> = {
  home: ['M3 11 12 3l9 8v9H3Z', 'M9 20v-6a3 3 0 0 1 6 0v6'],
  search: ['M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Z', 'M15 15l6 6M7 9q1-2 3-2'],
  add: ['M3 12h18', 'M12 3v18'],
  back: ['M4 12h17', 'M11 5l-7 7 7 7'],
  forward: ['M3 12h17', 'M13 5l7 7-7 7'],
  check: ['M3 12l6 6', 'M9 18 21 5'],
  close: ['M5 5l14 14', 'M19 5 5 19'],
  settings: [
    'M3 7h4m6 0h8M3 17h8m6 0h4',
    'M13 7a3 3 0 1 0-6 0 3 3 0 1 0 6 0M17 17a3 3 0 1 0-6 0 3 3 0 1 0 6 0',
  ],
  user: ['M3 21q1-7 9-7t9 7', 'M16 7a4 4 0 1 0-8 0 4 4 0 1 0 8 0Z'],
  heart: ['M12 21C9 18 3 14 3 9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 5-6 9-9 12Z', 'M6.7 9Q7 7.6 8 7.6'],
  star: ['M12 3l3 6 6 1-4.8 4.6 1.3 6-5.5-3-5.5 3 1.3-6L3 10l6-1Z', 'M12 10v3'],
  clock: ['M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z', 'M12 6v6l4 2'],
  calendar: ['M3 5h18v15H3ZM3 10h18', 'M7 3v4m10-4v4M7 15h3'],
  pin: ['M12 21S4 15 4 10a8 7.5 0 0 1 16 0c0 5-8 11-8 11Z', 'M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z'],
  bookmark: ['M5 3h14v18l-7-4-7 4Z', 'M9 8h6'],
  bag: ['M5 8h14l2 13H3Z', 'M8 11V7a4 4 0 0 1 8 0v4'],
  mail: ['M3 5h18v14H3Z', 'M3 6l9 7 9-7'],
  menu: ['M3 5h18M3 19h18', 'M3 12h12'],
  layers: ['M12 3 2 8l10 5 10-5Z', 'M3 13l9 4 9-4M3 17l9 4 9-4'],
  download: ['M3 15v5h18v-5', 'M12 3v12m-5-5 5 5 5-5'],
  play: ['M6 3l15 9-15 9Z', 'M10 10v4'],
  pause: ['M6 4h3v16H6Z', 'M15 4h3v16h-3Z'],
  camera: ['M3 7h4l2-3h6l2 3h4v13H3Z', 'M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z'],
  share: [
    'M8 11l7-5M8 13l7 5',
    'M8 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M21 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0M21 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  ],
}
function svg(width: number, height: number, contents: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">\n${contents}\n</svg>\n`
}

// Convert user input to a bounded, canonical subset of path data before export.
// Explicit commands and absolute points keep validation independent of a DOM.
function iconData(path: string, stroke: number) {
  const arity: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, Q: 4, Z: 0 }
  const parts = path.match(/[MLHVQCZ]|[^\s,MLHVQCZ]+/g) ?? []
  const commands: string[] = []
  let draws = 0
  for (let i = 0; i < parts.length;) {
    const op = parts[i++]
    if (!Object.hasOwn(arity, op)) throw Error('Repeat the command for each icon path segment')
    commands.push(op)
    for (let j = 0; j < arity[op]; j++) {
      const point = Number(parts[i++])
      if (!Number.isFinite(point) || point < stroke / 2 || point > 24 - stroke / 2)
        throw Error('Icon path needs a valid point inside the 24 unit grid with stroke clearance')
      commands.push(String(point))
    }
    if (!['M', 'Z'].includes(op)) draws++
  }
  if (!draws) throw Error('Icon path needs at least one drawing segment')
  return commands.join(' ')
}
export function drawIcon(subject: Stock | Custom, pen: Pen, colors: Colors) {
  const [body, detail] =
    typeof subject === 'string'
      ? paths[subject]
      : [iconData(subject.path, pen.stroke), subject.detail ? iconData(subject.detail, pen.stroke) : null]
  const primary = pen.ink === 'accent' ? colors.accent : colors.text
  const secondary = pen.ink === 'duotone' ? colors.accent : primary
  const join = pen.corners === 'round' ? 'round' : 'bevel'
  return svg(
    24,
    24,
    `<g fill="none" stroke-width="${pen.stroke}" stroke-linecap="${pen.corners}" stroke-linejoin="${join}">
 <path stroke="${primary}" d="${body}"/>${detail ? `<path stroke="${secondary}" d="${detail}"/>` : ''}
</g>`,
  )
}

const repeat = (n: number, fn: (i: number) => string) => Array.from({ length: n }, (_, i) => fn(i)).join('\n')
export function drawMark(mark: NonNullable<KitSpec['mark']>, color: string) {
  const count = { orbit: 3, fan: 12, bloom: 6 }[mark]
  const petal = {
    bloom: 'M0 -6C-35 -48 35 -48 0 -6Z',
    fan: 'M1 -8 4 -40 15 -37 4 -7Z',
    orbit: 'M-10 -10C-2 -53 49 -32 29 4C37 -22 5 -35 3 -7Z',
  }[mark]
  return svg(
    96,
    96,
    `<g fill="${color}" transform="translate(48 48)">${repeat(count, (i) => `<path transform="rotate(${(360 * i) / count})" d="${petal}"/>`)}<circle r="3"/></g>`,
  )
}

// Cut-paper scenes. Keep all forms editable as paths and circles; no external
// references, gradients, fonts, CSS variables or shared SVG identifiers.
export function illustration(scene: Scene, c: Colors, highlight: string) {
  const ink = c.text,
    paper = c.canvas,
    accent = c.accent
  const fill = (color: string, d: string, opacity = 1) =>
    `<path d="${d}" fill="${color}" opacity="${opacity}"/>`
  const line = (color: string, d: string, w = 3) =>
    `<path d="${d}" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`
  const dot = (x: number, y: number, r: number, color: string) =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`
  const star = (x: number, y: number, r: number, color: string) =>
    `<path transform="translate(${x} ${y}) scale(${r / 10})" d="M0 -10Q1 -1 10 0Q1 1 0 10Q-1 1 -10 0Q-1 -1 0 -10" fill="${color}"/>`
  const sun = contrast(highlight, paper) < 1.4 ? accent : highlight
  const rays = (x: number, y: number) =>
    `<g transform="translate(${x} ${y})">${repeat(11, (i) => `<path transform="rotate(${(i * 360) / 11})" d="M0 26v6" stroke="${sun}" stroke-width="2"/>`)}${dot(0, 0, 19, sun)}</g>`
  const shadow = `<ellipse cx="160" cy="191" rx="106" ry="7" fill="${ink}" opacity=".09"/>`
  const cloud = (x: number, y: number) =>
    `<g transform="translate(${x} ${y})">${fill(ink, 'M0 0a10 10 0 0 1 11-10 13 13 0 0 1 26 2 9 9 0 0 1 9 8Z', 0.13)}</g>`
  const cuts: Record<Scene, () => string> = {
    arrival: () =>
      rays(219, 64) +
      line(ink, 'M74 84q8-1 10 5 4-5 11-5M54 70q5 0 8 4 4-5 9-4', 2) +
      line(ink, 'M156 29v121') +
      fill(sun, 'M154 30l-29 5 29 7Z') +
      fill(accent, 'M149 48L70 140h79Q130 96 149 48Z') +
      fill(ink, 'M162 47q60 42 62 93h-62Q180 92 162 47Z') +
      line(paper, 'M124 87 87 131h27m81-37q10 12 15 32', 2) +
      fill(sun, 'M64 148h183l-31 26H90Z') +
      fill(ink, 'M64 148h183l-11 9H74Z') +
      repeat(3, (i) =>
        line(
          i === 1 ? ink : accent,
          `M${41 + i * 12} ${171 + i * 10}q15 -9 30 0t30 0t30 0t30 0t30 0t30 0t30 0`,
          3,
        ),
      ),
    invitation: () =>
      shadow +
      star(64, 59, 15, sun) +
      star(265, 84, 11, ink) +
      star(244, 50, 7, accent) +
      fill(ink, 'M76 95 160 30l84 65v92H76Z') +
      `<g transform="rotate(-8 160 103)">${fill(paper, 'M95 47h130v113H95Z')}${line(ink, 'M95 134V47h130v94', 2)}${fill(sun, 'M159 99c-34-17-20-40 0-26 19-15 35 9 0 26Z')}${line(ink, 'M119 112h84m-67 9h51', 3)}</g>` +
      fill(accent, 'M76 95l84 50 84-50v92H76Z') +
      line(paper, 'M78 185l82-48 82 48', 2) +
      dot(160, 143, 13, sun) +
      star(160, 143, 8, ink),
    discovery: () =>
      shadow +
      rays(232, 53) +
      star(69, 45, 12, sun) +
      star(108, 56, 7, accent) +
      star(260, 109, 11, ink) +
      line(ink, 'M115 189l45-77 47 77m-47-77v77', 7) +
      `<g transform="translate(160 105) rotate(-25)">${fill(ink, 'M-95 -10H0v20h-95Z')}${fill(sun, 'M-76 -15H5v30h-81Z')}${fill(accent, 'M-49 -22H73v44H-49Z')}${fill(ink, 'M49 -28h22v56H49Z')}${line(paper, 'M-33 -13h64m-64 6h21M55 -15v9', 3)}</g>` +
      dot(160, 112, 17, ink) +
      dot(160, 112, 7, sun) +
      dot(253, 147, 9, accent) +
      line(ink, 'M240 155q-3-4 12-9t14-1', 2),
    service: () =>
      star(90, 76, 14, sun) +
      star(248, 103, 11, accent) +
      star(228, 51, 7, ink) +
      line(ink, 'M147 45c-12-13 11-14 2-28m14 25c-9-10 11-12 4-24', 2) +
      dot(160, 62, 11, sun) +
      fill(accent, 'M78 143a82 74 0 0 1 164 0Z') +
      fill(ink, 'M160 69a82 74 0 0 1 82 74h-45q-1-53-37-74Z') +
      line(paper, 'M98 132q6-28 33-42m-17 37q4-9 13-16', 4) +
      fill(ink, 'M48 148h224l-15 12H63Z') +
      fill(sun, 'M83 202l28-32q9-6 28-5h36q0 11-17 11h30l32-12q11 0 5 9l-41 22h-48l-9 7Z') +
      line(ink, 'M127 176h45', 2) +
      fill(ink, 'M77 189l18-20 33 33H64Z'),
    growth: () =>
      shadow +
      star(67, 106, 10, sun) +
      star(225, 51, 14, accent) +
      fill(ink, 'M158 135Q91 131 87 53q56-4 71 82Z') +
      fill(accent, 'M163 126q5-58 83-51-7 55-83 51Z') +
      fill(sun, 'M161 99Q128 51 176 20q30 43-15 79Z') +
      line(paper, 'M109 75q20 11 38 45m33-6 44-26m-57-14 4-32', 2) +
      fill(accent, 'M111 129h98l-20 62h-58Z') +
      fill(ink, 'M105 125h110v14H105Z') +
      repeat(6, (i) => line(paper, `M${126 + i * 14} 147l${10 - i * 4} 35`, 3)),
    delivery: () =>
      cloud(36, 101) +
      cloud(239, 138) +
      cloud(70, 153) +
      star(244, 51, 13, sun) +
      line(ink, 'M80 94l63 54m97-54-63 54m-51-54 22 54m46-54-22 54', 2) +
      fill(accent, 'M80 94a80 70 0 0 1 160 0q-22-15-46 0-34-15-68 0-24-15-46 0Z') +
      fill(sun, 'M126 94q4-54 34-70 30 16 34 70-34-15-68 0Z') +
      fill(ink, 'M128 145h64v45h-64Z') +
      fill(sun, 'M149 145h22v45h-22Z') +
      line(paper, 'M136 181h6', 2) +
      line(ink, 'M207 148v25m8-14v23m-110-13v14', 2),
  }
  return svg(
    320,
    224,
    fill(paper, 'M0 0h320v224H0Z') + fill(accent, 'M8 8h304v208H8Z', 0.055) + cuts[scene](),
  )
}
