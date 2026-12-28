import { createElement } from 'react'
import type { ElementSample } from './system-sample'

// Never insert project XML into the viewer. Rebuild individual drawing primitives
// with a closed vocabulary. The same validated attributes drive preview and copy.
const attributes = {
  path: ['d'],
  line: ['x1', 'x2', 'y1', 'y2'],
  circle: ['cx', 'cy', 'r'],
  ellipse: ['cx', 'cy', 'rx', 'ry'],
  rect: ['x', 'y', 'width', 'height', 'rx', 'ry'],
  polygon: ['points'],
  polyline: ['points'],
} as const
type Kind = keyof typeof attributes
type Shape = { tag: Kind; props: Readonly<Record<string, string>> }
export type SampleVector = {
  width: number
  height: number
  viewBox: string
  shapes: Shape[]
  monochrome: boolean
  ink: string
}
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 1e6
const size = (n: unknown): n is number => finite(n) && n >= 0.01 && n <= 65536
const opacity = (v: unknown): v is number => finite(v) && v >= 0 && v <= 1
const paint = (v: unknown): v is string =>
  typeof v === 'string' &&
  v.length <= 80 &&
  /^(?:none|#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|rgba?\([\d., /%]+\))$/i.test(v)
// Structured messages may contain sparse arrays or shadow built-in methods.
function numbers(raw: unknown, length?: number) {
  if (
    !Array.isArray(raw) ||
    raw.length < 1 ||
    raw.length > 48 ||
    (length !== undefined && raw.length !== length)
  )
    return
  const result = [...raw]
  if (result.every(finite)) return result as number[]
}
const numberPattern = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?%?$/
function coordinates(key: string, value: string) {
  if (!value.length || value.length > 32768) return false
  if (key === 'd') return /^[Mm][MmLlHhVvCcSsQqTtAaZzEe0-9 ,.+\s-]+$/.test(value)
  if (key === 'points') return /^[Ee0-9 ,.+\s-]+$/.test(value)
  return value.length <= 40 && numberPattern.test(value) && finite(parseFloat(value))
}
function readShape(raw: unknown): Shape | undefined {
  if (
    !record(raw) ||
    typeof raw.tag !== 'string' ||
    !Object.hasOwn(attributes, raw.tag) ||
    !record(raw.geometry)
  )
    return
  const tag = raw.tag as Kind
  const props: Record<string, string> = {}
  for (const name of attributes[tag]) {
    const value = raw.geometry[name]
    if (value === undefined) continue
    if (typeof value !== 'string' || !coordinates(name, value)) return
    props[name] = value
  }
  if (!Object.keys(props).length || !paint(raw.fill) || !paint(raw.stroke)) return
  props.fill = raw.fill
  props.stroke = raw.stroke
  if (raw.fillRule === 'evenodd') props.fillRule = 'evenodd'
  if (raw.vectorEffect === 'non-scaling-stroke') props.vectorEffect = 'non-scaling-stroke'
  if (!finite(raw.strokeWidth) || raw.strokeWidth < 0 || raw.strokeWidth > 4096) return
  props.strokeWidth = String(raw.strokeWidth)
  if (raw.lineCap === 'round' || raw.lineCap === 'square') props.strokeLinecap = raw.lineCap
  if (raw.lineJoin === 'round' || raw.lineJoin === 'bevel') props.strokeLinejoin = raw.lineJoin
  if (finite(raw.miter) && raw.miter >= 1 && raw.miter !== 4) props.strokeMiterlimit = String(raw.miter)
  for (const part of ['opacity', 'fillOpacity', 'strokeOpacity'] as const) {
    const n = raw[part]
    if (!opacity(n)) return
    if (n !== 1) props[part] = String(n)
  }
  if (raw.matrix !== undefined) {
    const matrix = numbers(raw.matrix, 6)
    if (!matrix) return
    props.transform = 'matrix(' + matrix.join(' ') + ')'
  }
  if (raw.dashes !== undefined) {
    if (
      !Array.isArray(raw.dashes) ||
      !raw.dashes.length ||
      raw.dashes.length > 48 ||
      !raw.dashes.every((v) => finite(v) && v >= 0) ||
      !finite(raw.offset)
    )
      return
    props.strokeDasharray = raw.dashes.join(' ')
    if (raw.offset) props.strokeDashoffset = String(raw.offset)
  }
  return { tag, props }
}

export function safeVector(raw: unknown): SampleVector | undefined {
  if (
    !record(raw) ||
    !size(raw.width) ||
    !size(raw.height) ||
    !Array.isArray(raw.shapes) ||
    !raw.shapes.length ||
    raw.shapes.length > 96
  )
    return
  const box = numbers(raw.box, 4)
  if (!box || !size(box[2]) || !size(box[3])) return
  const shapes: Shape[] = []
  const paintColors = new Set<string>()
  let budget = 65536
  for (const obj of raw.shapes) {
    const shape = readShape(obj)
    if (!shape) return
    for (const value of Object.values(shape.props)) budget -= value.length
    if (budget < 0) return
    shapes.push(shape)
    for (const value of [shape.props.fill, shape.props.stroke]) if (value !== 'none') paintColors.add(value)
  }
  if (!paintColors.size) return
  return {
    viewBox: box.join(' '),
    width: raw.width,
    height: raw.height,
    shapes,
    ink: [...paintColors][0],
    monochrome: paintColors.size === 1,
  }
}

function appearance(shape: Shape, vector: SampleVector, original: boolean) {
  if (original || !vector.monochrome) return shape.props
  const { fill, stroke } = shape.props
  return {
    ...shape.props,
    fill: fill === 'none' ? 'none' : 'currentColor',
    stroke: stroke === 'none' ? 'none' : 'currentColor',
  }
}
export function SystemVector({
  el,
  size = 24,
  original = false,
}: {
  el: ElementSample
  size?: number
  original?: boolean
}) {
  const v = el.vector
  if (!v) return null
  const ratio = size / Math.max(v.width, v.height)
  const width = v.width * ratio,
    height = v.height * ratio
  return (
    <svg
      data-system-vector=""
      aria-hidden="true"
      width={width}
      height={height}
      viewBox={v.viewBox}
      style={{ width, height, display: 'block', flexShrink: 0 }}
    >
      {v.shapes.map((shape, i) => createElement(shape.tag, { key: i, ...appearance(shape, v, original) }))}
    </svg>
  )
}

// The clipboard version is standalone, with no project styles, references,
// class names or executable content. Original paint is the default on copy.
export function vectorMarkup(el: ElementSample, original = true) {
  const v = el.vector
  if (!v) return ''
  const body = v.shapes
    .map((shape) => {
      const attrs = Object.entries(appearance(shape, v, original)).map(([name, value]) => {
        const key = name.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())
        return key + '="' + value + '"'
      })
      return '<' + shape.tag + ' ' + attrs.join(' ') + '/>'
    })
    .join('')
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    v.width +
    '" height="' +
    v.height +
    '" viewBox="' +
    v.viewBox +
    '">' +
    body +
    '</svg>'
  )
}
