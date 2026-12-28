import { useEffect, useState } from 'react'
import type { ElementSample, StyleSample } from './system-sample'

// Rebuild only bounded binary font faces. No project CSS, remote URLs or
// family names may override the viewer or another project's text.
export type SampleFace = { family: string; weight: string; style: string; range: string; bytes: ArrayBuffer }
export function safeFaces(raw: unknown, elements: ElementSample[]) {
  const list: SampleFace[] = []
  if (!Array.isArray(raw)) return list
  let bytes = 0
  for (const value of raw.slice(0, 32)) {
    if (!value || typeof value !== 'object') continue
    const f = value as SampleFace
    if (
      !(f.bytes instanceof ArrayBuffer) ||
      f.bytes.byteLength < 12 ||
      f.bytes.byteLength > 6000000 ||
      !elements.some((item) => item.font === f.family) ||
      typeof f.weight !== 'string' ||
      !/^(?:normal|bold|\d{1,4}(?: \d{1,4})?)$/.test(f.weight) ||
      !['normal', 'italic', 'oblique'].includes(f.style) ||
      typeof f.range !== 'string' ||
      f.range.length > 4096 ||
      !/^[uU0-9a-fA-F,+?\s-]*$/.test(f.range)
    )
      continue
    const header = new DataView(f.bytes).getUint32(0)
    if (![0x00010000, 0x4f54544f, 0x774f4646, 0x774f4632, 0x74727565].includes(header)) continue
    bytes += f.bytes.byteLength
    if (bytes > 16 * 1024 * 1024) break
    list.push({ family: f.family, weight: f.weight, style: f.style, range: f.range, bytes: f.bytes })
  }
  return list
}
export type FaceInfo = {
  name: string
  status: 'Google Fonts' | 'Project font' | 'System font' | 'Local font' | 'Fallback' | 'Loading'
  weights?: string[]
}
export type LiveFaces = Map<string, FaceInfo>
const system =
  /^(system-ui|-apple-system|BlinkMacSystemFont|serif|sans-serif|ui-(sans-serif|serif|monospace|rounded)|monospace|cursive|fantasy|emoji|math)$/i
export function useLiveFaces(sample: StyleSample | null | undefined) {
  const [value, update] = useState<{ sample: StyleSample; faces: LiveFaces }>()
  useEffect(() => {
    if (!sample) return
    const registered: FontFace[] = []
    let alive = true
    async function resolveFamily(family: string): Promise<[string, FaceInfo]> {
      const matches = sample!.faces.filter((f) => f.family === family)
      if (!matches.length && system.test(family)) return [family, { name: family, status: 'System font' }]
      const name = 'specimen-' + crypto.randomUUID()
      const loaded: FontFace[] = []
      for (const f of matches.length ? matches : [null]) {
        try {
          if (!alive) break
          const font = f
            ? new FontFace(name, f.bytes, {
                style: f.style,
                weight: f.weight,
                unicodeRange: f.range || 'U+0-10FFFF',
              })
            : new FontFace(name, 'local("' + family + '")')
          await font.load()
          if (alive) {
            document.fonts.add(font)
            registered.push(font)
            loaded.push(font)
          }
        } catch {
          /* Unsupported or missing fonts remain explicitly identified. */
        }
      }
      if (!loaded.length) return [family, { name: 'system-ui', status: 'Fallback' }]
      return [
        family,
        {
          name: matches.length ? name : '"' + family + '"',
          status: matches.length ? 'Project font' : 'Local font',
          weights: matches.length ? loaded.map((f) => f.weight) : undefined,
        },
      ]
    }
    const families = [...new Set(sample.elements.filter((e) => e.specimen).map((e) => e.font))].slice(0, 24)
    Promise.all(families.map(resolveFamily)).then((pairs) => {
      if (alive) update({ sample, faces: new Map(pairs) })
    })
    return () => {
      alive = false
      for (const font of registered) document.fonts.delete(font)
    }
  }, [sample])
  return value && value.sample === sample ? value.faces : undefined
}
export function LiveType({
  item,
  faces,
  custom,
  preview,
}: {
  item: ElementSample
  faces?: LiveFaces
  custom?: string
  preview?: FaceInfo
}) {
  const face = preview ?? faces?.get(item.font)
  const status = face?.status ?? (faces ? 'Fallback' : 'Loading')
  const matched = face?.weights?.some((range) => {
    const [min, max = min] = range.replace('normal', '400').replace('bold', '700').split(' ').map(Number)
    return +item.weight >= min && +item.weight <= max
  })
  return (
    <span className="specLive" data-font-status={status}>
      <span
        className="specGlyph"
        dir="auto"
        style={{
          fontFamily: face?.name ?? 'system-ui',
          fontSize: Math.min(240, item.size),
          fontWeight: item.weight,
          lineHeight: item.line,
          fontStyle: item.style,
          letterSpacing: item.spacing,
          fontSynthesis: 'none',
        }}
      >
        {custom || item.specimen}
      </span>
      {(status === 'Fallback' || (!preview && matched === false)) && (
        <small>
          {status === 'Fallback' ? 'Font unavailable · system fallback' : 'Nearest available weight'}
        </small>
      )}
    </span>
  )
}
