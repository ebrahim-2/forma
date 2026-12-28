import { safeVector, type SampleVector } from './system-vector'
import { safeFaces, type SampleFace } from './live-type'
import { useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { locate, type Snapshot } from './shared'
import { desktop } from './transport'

export type ElementSample = {
  tag: string
  vector?: SampleVector
  iconName?: string
  role: string
  label: string
  controlText?: string
  specimen: string
  style: string
  spacing: string
  id: string
  component: string
  variant: string
  x: number
  y: number
  width: number
  height: number
  color: string
  background: string
  font: string
  size: number
  weight: string
  line: string
  radius: number
  gap: number
  padding: number[]
  shadow: string
  interactive: boolean
  disabled: boolean
}
export type StyleSample = { key: string; elements: ElementSample[]; faces: SampleFace[] }

type SampleProps = {
  s: Snapshot
  frameKey: string
  theme: 'light' | 'dark'
  locale: string
  onSample: (sample: StyleSample | null) => void
}

// Messages are untrusted, even from the right frame. Rebuild each record and
// restrict style values to their computed forms, excluding URLs and variables.
const bounded = (value: unknown): value is string => typeof value === 'string' && value.length <= 120
const text = (value: string) => value.replace(/[<>\u0000-\u001f\u007f]/g, '')
const color = (value: string) => (/^rgba?\([\d., /%]+\)$/.test(value) ? value : 'rgba(0, 0, 0, 0)')
const metric = (n: number) => Number.isFinite(n) && n >= 0 && n <= 65536

function readElement(raw: unknown, w: number, h: number): ElementSample | null {
  if (!raw || typeof raw !== 'object') return null
  const {
    tag,
    iconName,
    vector,
    role,
    label,
    controlText,
    specimen,
    style,
    spacing,
    id,
    component,
    variant,
    x,
    y,
    width,
    height,
    color: ink,
    background,
    font,
    size,
    weight,
    line,
    radius,
    gap,
    padding,
    shadow,
    interactive,
    disabled,
  } = raw as ElementSample
  if (
    ![tag, role, label, id, component, variant, ink, background, font, weight, line].every(bounded) ||
    !/^[a-z][a-z0-9-]*$/.test(tag) ||
    typeof shadow !== 'string' ||
    shadow.length > 320 ||
    typeof interactive !== 'boolean' ||
    typeof disabled !== 'boolean' ||
    !Array.isArray(padding) ||
    padding.length !== 4 ||
    ![width, height, size, radius, gap, ...padding].every(metric) ||
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    x >= w ||
    y >= h ||
    x + width <= 0 ||
    y + height <= 0 ||
    width === 0 ||
    height === 0
  )
    return null
  return {
    tag,
    vector: safeVector(vector),
    iconName: bounded(iconName) ? text(iconName) : undefined,
    role: text(role),
    label: text(label),
    controlText: bounded(controlText) ? text(controlText) : undefined,
    specimen: bounded(specimen) ? text(specimen) : '',
    style: ['normal', 'italic', 'oblique'].includes(style) ? style : 'normal',
    spacing: bounded(spacing) && /^-?\d{1,3}(\.\d+)?px$/.test(spacing) ? spacing : 'normal',
    id: text(id),
    component: text(component),
    variant: text(variant),
    x,
    y,
    width,
    height,
    color: color(ink),
    background: color(background),
    font: /^[\p{L}\p{M}\p{N} ._-]+$/u.test(font) ? font : 'system-ui',
    size,
    weight: /^\d{1,4}(?:\.\d+)?$/.test(weight) ? weight : '400',
    line: /^\d+(?:\.\d+)?px$/.test(line) ? line : 'normal',
    radius,
    gap,
    padding: [...padding],
    shadow:
      /^(?:rgba?|inset|px|[\d.,() +-])+$/.test(shadow) && CSS.supports('box-shadow', shadow)
        ? shadow
        : 'none',
    interactive,
    disabled,
  }
}

export function SystemSample({ s, frameKey, theme, locale, onSample }: SampleProps) {
  const { dir, state } = locate(s.project, frameKey)
  const width = dir?.width ?? 0,
    height = dir?.height ?? 0
  const url =
    dir && state && s.preview
      ? s.preview +
        (desktop ? '/' + dir.id : '') +
        '?' +
        new URLSearchParams({
          ...(desktop && s.previewVersion ? { generation: s.previewVersion } : {}),
          key: frameKey,
          theme,
          locale,
          width: String(width),
          height: String(height),
          fontScale: '1',
          measure: '1',
        })
      : ''
  // A new URL gets a new WindowProxy. Late replies from the last artboard
  // cannot be attributed to a new theme or locale with the same frame key.
  return <SampleFrame key={url || frameKey} {...{ url, frameKey, width, height, onSample }} />
}

function SampleFrame({
  url,
  frameKey,
  width,
  height,
  onSample,
}: Pick<SampleProps, 'frameKey' | 'onSample'> & {
  url: string
  width: number
  height: number
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [done, setDone] = useState(false)
  const notify = useEffectEvent(onSample)
  useLayoutEffect(() => {
    if (done) return
    const source = frame.current?.contentWindow
    const timer = window.setTimeout(() => finish(null), source ? 12000 : 0)
    function cleanup() {
      window.clearTimeout(timer)
      window.removeEventListener('message', receive)
    }
    function finish(result: StyleSample | null) {
      cleanup()
      setDone(true)
      notify(result)
    }
    function receive(event: MessageEvent) {
      if (
        !source ||
        event.source !== source ||
        (event.origin !== 'null' && !(desktop && event.origin === 'forma-preview://localhost'))
      )
        return
      const msg = event.data
      if (msg?.type === 'forma:missing' || msg?.type === 'forma:error') return finish(null)
      if (
        msg?.type !== 'forma:system' ||
        msg.key !== frameKey ||
        !Array.isArray(msg.elements) ||
        msg.elements.length > 240
      )
        return
      const elements: ElementSample[] = []
      for (const raw of msg.elements) {
        const item = readElement(raw, width, height)
        if (item) elements.push(item)
      }
      finish(elements.length ? { key: frameKey, elements, faces: safeFaces(msg.faces, elements) } : null)
    }
    window.addEventListener('message', receive)
    return cleanup
  }, [done, frameKey, width, height])
  if (done || !url) return null
  return (
    <iframe
      ref={frame}
      title="Design system sample"
      sandbox="allow-scripts"
      src={url}
      inert
      aria-hidden="true"
      tabIndex={-1}
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width,
        height,
        border: 0,
        opacity: 0,
        pointerEvents: 'none',
      }}
    />
  )
}
