// Local creative primitives. Every output is plain project data. Nothing is
// published or written automatically, and the generator never runs input code.
import { z } from 'zod'
import { renderArt, subjects, type Subject } from './illustration.ts'

const symbols = {
  compass: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20ZM16.7 7.3l-2.9 6.5-6.5 2.9 2.9-6.5Z',
  route: 'M6 7a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Zm0 0h9a3 3 0 0 1 0 6H8a3 3 0 0 0 0 6h12m-3-3 3 3-3 3',
  table: 'M5 7h14a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2ZM6 4h4m4 0h4M6 20h4m4 0h4',
  bell: 'M3 17h18M5 17a7 9 0 0 1 14 0M10 5h4m-2 0v3m-3 4a4 4 0 0 1 2-1.8M5 20h14',
  stay: 'M3 20V8l9-5 9 5v12M8 20v-6a4 4 0 1 1 8 0v6M2 20h20',
  seedling: 'M12 21V10m0 4C2 15 3 6 3 6s9-1 9 8Zm0-3C12 1 21 3 21 3s0 9-9 8Z',
  hourglass: 'M4 3h16M4 21h16M6 3c0 6 4 6 4 9s-4 3-4 9M18 3c0 6-4 6-4 9s4 3 4 9M9 18h6',
  sun: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
} as const

export const creativeInput = {
  kind: z.enum(['palette', 'type', 'illustration', 'motion', 'icon']),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional()
    .describe('Brand color in #RRGGBB notation'),
  theme: z.enum(['dark', 'light']).optional(),
  variant: z
    .string()
    .regex(/^[a-z0-9-]{1,64}$/)
    .optional()
    .describe(
      'Icon: compass, route, table, bell, stay, seedling, hourglass, sun. Type/motion: balanced, compact, expressive. Illustration: finance, learning, travel, health, football, inbox, delivery, calendar, or coast-SEED.',
    ),
}
const request = z.strictObject(creativeInput)

type RGB = [number, number, number]
const linear = (s: number) => (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4)
const encoded = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)
const rgb = (hex: string) => [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255)) as RGB
function hex(channels: RGB) {
  return (
    '#' +
    channels
      .map((x) =>
        Math.round(Math.max(0, Math.min(1, encoded(x))) * 255)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}
function lightness(color: string) {
  const [r, g, b] = rgb(color)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrast(a: string, b: string) {
  const x = lightness(a),
    y = lightness(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

// Interpolate in OKLab so visually adjacent tones are easier to distinguish.
// Convert to sRGB and measure the quantized result before reporting contrast.
function lab(color: string): RGB {
  const [r, g, b] = rgb(color)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}
function mix(from: string, to: string, t: number) {
  const a = lab(from)
  const [x, y, z] = lab(to).map((v, i) => a[i] * (1 - t) + v * t)
  const l = (x + 0.3963377774 * y + 0.2158037573 * z) ** 3
  const m = (x - 0.1055613458 * y - 0.0638541728 * z) ** 3
  const s = (x - 0.0894841775 * y - 1.291485548 * z) ** 3
  return hex([
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ])
}
function readable(color: string, background: string, toward: string) {
  for (let i = 0; i <= 100; i++) {
    const sample = mix(color, toward, i / 100)
    if (contrast(sample, background) >= 4.5) return sample
  }
  return toward
}
function palette(brand: string, dark: boolean) {
  const white = '#ffffff',
    black = '#000000'
  const background = dark ? black : white,
    ink = dark ? white : black
  const canvas = mix(background, brand, dark ? 0.16 : 0.035)
  const text = mix(ink, brand, 0.16)
  const accent = readable(brand, canvas, ink)
  const muted = readable(mix(canvas, ink, 0.46), canvas, ink)
  const onAccent = contrast(white, accent) > contrast(black, accent) ? white : black
  const ratio = (a: string, b: string) => Math.floor(contrast(a, b) * 100) / 100
  return {
    tokens: { brand, canvas, text, muted, accent, onAccent },
    ratios: {
      textOnCanvas: ratio(text, canvas),
      mutedOnCanvas: ratio(muted, canvas),
      accentOnCanvas: ratio(accent, canvas),
      labelOnAccent: ratio(onAccent, accent),
    },
  }
}

function icon(name: string, ink: string) {
  if (!Object.hasOwn(symbols, name)) throw Error('Select one of ' + Object.keys(symbols).join(', '))
  const path = symbols[name as keyof typeof symbols]
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"
 fill="none" stroke="${ink}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
  <path d="${path}"/>
</svg>`
  return { name, svg }
}

// A small, original travel illustration. The seed controls the sun, islands,
// buildings and reflection. All paths are internal and use flat, editable fills.
function illustration(seed: string, brand: string, dark: boolean) {
  let state = 9
  for (const ch of seed) state = (Math.imul(state, 31) + ch.charCodeAt(0)) >>> 0
  const next = (a: number, b: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return a + Math.floor((state / 4294967296) * (b - a))
  }
  const sky = mix(brand, dark ? '#111325' : '#fff4dc', 0.82)
  const sea = mix(brand, dark ? '#161e38' : '#7bcacc', 0.5)
  const paper = dark ? '#adcbd4' : '#fffbee'
  const ink = mix(brand, '#14223c', 0.6)
  const sun = dark ? '#fff2b7' : '#ff8759'
  const sx = next(203, 273),
    sy = next(43, 73)
  const houses = Array.from({ length: 6 }, (_, i) => {
    const x = i * 27 - 6,
      y = 38 + i * 14 + next(-5, 5)
    const facade = mix(paper, brand, next(0, 24) / 100)
    return `<g transform="translate(${x} ${y})">
    <path d="M0 72V0H30V72Z" fill="${facade}"/>
    <path d="M30 0l11 8v64H30Z" fill="${mix(facade, brand, 0.4)}"/>
    <path d="M4 0a11 11 0 0 1 22 0Z" fill="${i % 2 ? facade : brand}"/>
    <path d="M12 20v-6a3 3 0 0 1 6 0v6Z M9 54V37a6 6 0 0 1 12 0v17Z" fill="${ink}"/>
    <path d="M10 21h10" stroke="${brand}" stroke-width="2"/>
  </g>`
  }).join('\n  ')
  const ripples = Array.from({ length: 14 }, (_, i) => {
    const width = next(4, 36)
    const x = sx + next(-17, 17) - width / 2
    return `<rect x="${x}" y="${129 + i * 4}" width="${width}" height="1.8" rx=".9"/>`
  }).join('\n    ')
  const stars = dark
    ? Array.from({ length: 18 }, () => `<circle cx="${next(65, 305)}" cy="${next(4, 49)}" r=".8"/>`).join('')
    : ''
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 192" width="320" height="192">
  <rect width="320" height="192" fill="${sky}"/>
  <g fill="${sun}">${stars}<circle cx="${sx}" cy="${sy}" r="26"/></g>
  <path d="M96 123Q160 ${next(68, 95)} 226 106T329 ${next(72, 100)}V130H96Z" fill="${mix(sky, ink, 0.24)}"/>
  <rect y="121" width="320" height="71" fill="${sea}"/>
  <g fill="${sun}" opacity=".72">
    ${ripples}
  </g>
  <g fill="none" stroke="${ink}" stroke-width="1.6" stroke-linecap="round">
    <path d="M111 33q6-1 9 4q3-5 9-4M129 22q4 0 6 3q2-3 6-3M148 42q5 0 8 4q3-4 8-4"/>
  </g>
  ${houses}
  <path d="M0 69Q63 79 98 126T194 163L218 192H0Z" fill="${ink}"/>
  <path d="M0 102C80 108 58 179 152 192H0Z" fill="${brand}"/>
</svg>`
  return { seed, svg }
}

export function creative(input: z.input<typeof request>) {
  const { kind, theme = 'light', color = '#345b90', variant } = request.parse(input)
  const dark = theme === 'dark'
  const result = palette(color, dark)
  if (kind === 'palette') return { kind, ...result }
  if (kind === 'icon') return { kind, ...icon(variant ?? 'compass', result.tokens.accent) }
  if (kind === 'illustration') {
    const seed = variant ?? 'oia'
    if (['coast', 'oia', 'stay'].includes(seed) || seed.startsWith('coast-'))
      return { kind, ...illustration(seed.startsWith('coast-') ? seed.slice(6) : seed, color, dark) }
    const aliases = new Map<string, Subject>([
      ['soccer', 'football'],
      ['pitch', 'football'],
      ['wallet', 'finance'],
      ['book', 'learning'],
      ['message', 'inbox'],
      ['shipping', 'delivery'],
      ['booking', 'calendar'],
      ['plane', 'travel'],
      ['heart', 'health'],
    ])
    const subject = subjects.find((name) => seed === name) ?? aliases.get(seed)
    if (!subject)
      throw Error(
        'Choose ' +
          subjects.join(', ') +
          ', or coast-SEED for a seeded landscape. Use custom layers in Illustration studio for another subject.',
      )
    return { kind, seed, svg: renderArt({ subject, primary: color }, theme) }
  }
  const style = z.enum(['balanced', 'compact', 'expressive']).parse(variant ?? 'balanced')
  const settings = { compact: [1.125, 130, 4], balanced: [1.2, 190, 8], expressive: [1.333, 320, 15] }
  const [ratio, duration, lift] = settings[style]
  if (kind === 'type') {
    const roles = ['detail', 'body', 'lead', 'heading', 'title', 'display']
    const tokens = Object.fromEntries(
      roles.map((name, i) => [name, Number((ratio ** (i - 1)).toFixed(3)) + 'rem']),
    )
    return { kind, tokens, leading: { body: 1.55, display: 1.13 }, ratio }
  }
  const easing = 'cubic-bezier(.22,1,.36,1)'
  const css = `@keyframes forma-enter { from { opacity: 0; transform: translateY(${lift}px); } }
@media (prefers-reduced-motion: no-preference) {
  .forma-enter { animation: forma-enter ${duration}ms ${easing} both; }
}`
  return {
    kind,
    tokens: { duration: duration + 'ms', easing, lift: lift + 'px' },
    reducedMotion: 'none',
    css,
  }
}
