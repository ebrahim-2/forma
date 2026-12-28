import { useEffect, useState } from 'react'
import type { GoogleFamily } from '../src/google-font-catalog'
import type { GoogleFontResult } from '../src/google-fonts'
import { missingGlyphs, readCoverage } from '../src/font-samples'
import type { FaceInfo } from './live-type'
import { api, params } from './shared'
import type { StudioProps } from './studio-tools'

export type Choice = { family: string; weights: number[]; italic: boolean }
type Face = { font: FontFace; ranges: [number, number][] }
export type FamilyProof = { family: string; info: FaceInfo; faces: Face[] }

let catalog: Promise<GoogleFamily[]> | undefined
export function fontCatalog() {
  return (catalog ??= fetch('/google-fonts.json')
    .then(async (result) => {
      if (!result.ok) throw Error('Catalogue unavailable')
      const list = (await result.json()) as GoogleFamily[]
      if (!Array.isArray(list) || !list.length) throw Error('Empty catalogue')
      return list
    })
    .catch((error) => {
      catalog = undefined
      throw error
    }))
}

async function familyFiles(scope: string, spec: Choice) {
  const { family } = spec
  const bundled = family === 'Noto Sans Arabic' ? 'sans' : family === 'Noto Kufi Arabic' ? 'kufi' : null
  if (bundled) {
    const response = await fetch('/type-' + bundled + '.ttf')
    if (!response.ok) throw Error('Bundled font unavailable.')
    const bytes = await response.arrayBuffer()
    return [{ bytes, ranges: readCoverage(new DataView(bytes)), style: 'normal', weight: '100 900' }]
  }
  // Only the family, style and requested weights leave the viewer. The worker
  // handles pinned file downloads and local verification. Never send sample text.
  const value = (await api('google-font' + scope, spec))?.data as GoogleFontResult
  if (value?.family !== family || !value.faces?.length) throw Error('Could not load the selected font.')
  return value.faces.map(({ bytes, ...face }) => {
    const data = atob(bytes)
    const font = new Uint8Array(data.length)
    for (let i = 0; i < data.length; i++) font[i] = data.charCodeAt(i)
    return { ...face, bytes: font.buffer }
  })
}

async function loadFamily(scope: string, spec: Choice): Promise<FamilyProof> {
  const name = 'google-' + crypto.randomUUID()
  const items = await familyFiles(scope, spec)
  const faces = await Promise.all(
    items.map(async ({ bytes, ranges, weight, style }) => ({
      ranges,
      font: await new FontFace(name, bytes, { weight, style }).load(),
    })),
  )
  return {
    family: spec.family,
    info: { name, status: 'Google Fonts', weights: faces.map((f) => f.font.weight) },
    faces,
  }
}

// A picker and its typography table may share the same loaded files. Dispose
// all aliases once the last viewer leaves, including abandoned requests.
type Entry = { users: number; promise: Promise<FamilyProof>; proof?: FamilyProof }
const active = new Map<string, Entry>()
export function useGoogleFamily({ s }: StudioProps, spec: Choice | undefined) {
  const [attempt, retry] = useState(0)
  const scope = params(s.project.id, s.revision)
  const key = spec ? JSON.stringify([scope, spec.family, spec.weights, spec.italic]) : ''
  const [state, update] = useState<{ key: string; proof?: FamilyProof; error?: string; attempt: number }>()
  useEffect(() => {
    if (!spec || !key) return
    let entry = active.get(key)
    if (!entry) {
      const pending: Entry = { users: 0, promise: loadFamily(scope, spec) }
      entry = pending
      active.set(key, pending)
      pending.promise.then(
        (result) => {
          if (!pending.users) return
          pending.proof = result
          for (const { font } of result.faces) document.fonts.add(font)
        },
        () => {
          if (active.get(key) === pending) active.delete(key)
        },
      )
    }
    entry.users++
    let alive = true
    entry.promise.then(
      (proof) => {
        if (alive) update({ key, proof, attempt })
      },
      (error) => {
        if (alive)
          update({
            key,
            attempt,
            error: error instanceof Error ? error.message : 'Unable to open this font.',
          })
      },
    )
    return () => {
      alive = false
      entry.users--
      window.setTimeout(() => {
        if (entry.users) return
        if (active.get(key) === entry) active.delete(key)
        for (const { font } of entry.proof?.faces ?? []) document.fonts.delete(font)
      }, 0)
    }
  }, [key, attempt])
  const current = state?.key === key && state.attempt === attempt ? state : undefined
  return { proof: current?.proof, error: current?.error, retry: () => retry((n) => n + 1) }
}

export function fontWarnings(proof: FamilyProof, text: string, weight: number, style: string) {
  const exactStyle = proof.faces.filter(({ font }) => font.style === style)
  const options = exactStyle.length ? exactStyle : proof.faces
  const rank = (face: Face) => {
    const [min, max = min] = face.font.weight.split(' ').map(Number)
    if (weight >= min && weight <= max) return 0
    if (weight < 400) return max < weight ? weight - max : 2000 + min - weight
    if (weight <= 500)
      return min > weight && min <= 500
        ? min - weight
        : max < weight
          ? 1000 + weight - max
          : 2000 + min - weight
    return min > weight ? min - weight : 2000 + weight - max
  }
  const best = options.reduce((a, b) => (rank(a) <= rank(b) ? a : b))
  return {
    missing: missingGlyphs(text, best.ranges),
    nearest: rank(best) ? best.font.weight : undefined,
    style: !exactStyle.length ? best.font.style : undefined,
  }
}

export function readPreference(key: string): Choice | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (
      value &&
      typeof value.family === 'string' &&
      value.family.length <= 100 &&
      Array.isArray(value.weights) &&
      value.weights.length > 0 &&
      value.weights.length <= 12 &&
      value.weights.every((v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 1000)
    )
      return { family: value.family, weights: value.weights, italic: value.italic === true }
  } catch {
    /* Local preferences may be disabled. */
  }
}
