import { api, desktop } from './transport'
import { parseMedia, type MediaDoc } from '../src/media-model'

export type Entry = { id: string; title: string; version: number; updated: number }
export type Saved = { doc: MediaDoc; version: number }
export const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
export const listMedia = async (id?: string): Promise<Entry[]> =>
  (await api('media', id ? { op: 'history', id } : { op: 'list' }))!.data
export async function readMedia(id: string, version?: number): Promise<Saved> {
  const d = (await api('media', { op: 'read', id, version }))!.data
  const doc = parseMedia(d.doc)
  if (doc.id !== id) throw Error('Unexpected document ID.')
  return { doc, version: d.version }
}
export async function saveMedia(doc: MediaDoc, base: number): Promise<Saved> {
  const next = parseMedia(doc)
  const value = (await api('media', { op: 'save', id: next.id, base, doc: next }))!.data
  return { doc: next, version: value.version }
}
export function readBytes(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(Error('Could not read this file.'))
    reader.readAsDataURL(blob)
  })
}
export async function exportFile(name: string, blob: Blob): Promise<string> {
  if (!desktop) {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.download = name
    a.href = url
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
    return 'Check your browser downloads.'
  }
  const { path } = (await api('media', {
    op: 'export',
    name,
    base64: (await readBytes(blob)).split(',')[1],
  }))!.data
  return path
}
export const reveal = async (path: string) => {
  await api('media', { op: 'reveal', path })
}
