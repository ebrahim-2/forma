import type { ElementSample } from './system-sample'
import type { Direction } from '../src/types'

export function countBy<T>(items: T[], key: (one: T) => string) {
  const counts = new Map<string, { item: T; count: number }>()
  for (const item of items) {
    const value = key(item)
    const row = counts.get(value)
    if (row) row.count++
    else counts.set(value, { item, count: 1 })
  }
  return Array.from(counts.values()).sort((a, b) => b.count - a.count)
}

export function contrast(a: string, b: string) {
  function luminance(hex: string) {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255
      return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const x = luminance(a),
    y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

// Only compare opaque sRGB colors. Alpha needs an actual underlying surface.
let swatch: CanvasRenderingContext2D | null | undefined
export function color(value: string) {
  const v = value.trim()
  if (/^#[\da-f]{6}$/i.test(v)) return v.toUpperCase()
  if (!v || /^(?:var\(|currentColor|inherit|unset|revert|initial)/i.test(v) || !CSS.supports('color', v))
    return
  const ctx = (swatch ??= document.createElement('canvas').getContext('2d'))
  if (!ctx) return
  ctx.fillStyle = '#010203'
  ctx.fillStyle = v
  const parsed = ctx.fillStyle
  ctx.fillStyle = '#030201'
  ctx.fillStyle = v
  if (parsed === ctx.fillStyle && /^#[\da-f]{6}$/i.test(parsed)) return parsed.toUpperCase()
}

export function summarize(direction: Direction, els: ElementSample[]) {
  const authored = Object.entries(direction.tokens).flatMap(([key, value]) => {
    const hex = color(value)
    return hex ? [{ key, hex }] : []
  })
  const surfaces = countBy(
    els.flatMap((e) => [e.background, e.label ? e.color : '']).flatMap((x) => color(x) ?? []),
    (x) => x,
  )
  const palette = [...new Set([...authored.map((a) => a.hex), ...surfaces.map((r) => r.item)])]
  const text = countBy(
    els.filter((e) => e.specimen && e.size > 0 && e.tag !== 'svg'),
    (e) => JSON.stringify([e.font, e.size, e.weight, e.line, e.style, e.spacing]),
  ).sort((a, b) => b.item.size - a.item.size)
  const sizes = (values: number[]) =>
    countBy(
      values.filter((x) => x > 0),
      String,
    ).sort((a, b) => a.item - b.item)
  const space = sizes(els.flatMap((e) => [e.gap, ...e.padding]))
  const radii = sizes(els.map((e) => e.radius))
  const shadows = countBy(
    els.flatMap((e) => (e.shadow && e.shadow !== 'none' ? [e.shadow] : [])),
    (x) => x,
  )
  const controls = els.filter((e) => e.interactive)
  // Full-screen maps and charts are artwork, not icon specimens.
  const icons = els.filter(
    (e) =>
      (e.tag === 'svg' || (e.tag === 'img' && e.vector)) &&
      (Math.max(e.width, e.height) <= 160 || !!e.iconName),
  )
  return { authored, surfaces, palette, text, space, radii, shadows, controls, icons }
}
export type Values = ReturnType<typeof summarize>
export function cssTokens(d: Direction) {
  const keys = new Set<string>()
  const entries = Object.entries(d.tokens).flatMap(([key, value]) => {
    if (!/^[\w.-]+$/.test(key) || /[{};\\@!\r\n<>]|\/\*|\*\/|url\s*\(/i.test(value)) return []
    const id = key.replaceAll('.', '-')
    if (keys.has(id)) return []
    keys.add(id)
    return ['  --' + id + ': ' + value + ';']
  })
  return {
    text: ':root {\n' + entries.join('\n') + '\n}',
    omitted: Object.keys(d.tokens).length - entries.length,
  }
}
