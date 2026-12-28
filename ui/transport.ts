import { invoke } from '@tauri-apps/api/core'
import { projectSummary, type ReviewData } from '../src/projection'

declare global {
  interface Window {
    readonly __FORMA_SESSION__?: string
  }
}
export const desktop = location.protocol === 'tauri:'
export const auth = 'Bearer ' + (document.querySelector('meta[name="forma"]')?.getAttribute('content') ?? '')

function request(url: string, payload?: unknown, etag?: string) {
  const [action, query] = url.split('?')
  return {
    session: window.__FORMA_SESSION__,
    request: { action, ...Object.fromEntries(new URLSearchParams(query)), payload, etag },
  }
}
export async function api(url: string, payload?: unknown, etag?: string) {
  if (desktop) {
    try {
      type Data = ReviewData & { report: unknown; preview: string; previewVersion: string }
      const result = await invoke<{ etag: string; data: Data } | null>(
        'review_request',
        request(url, payload, etag),
      )
      if (!result) return null
      const data = url.startsWith('project?')
        ? {
            ...projectSummary(result.data),
            report: result.data.report,
            preview: result.data.preview,
            previewVersion: result.data.previewVersion,
          }
        : result.data
      return { data: data as any, etag: result.etag ?? '' }
    } catch (e) {
      throw new Error(String(e))
    }
  }
  const r = await fetch('/api/' + url, {
    headers: {
      Authorization: auth,
      ...(payload ? { 'Content-Type': 'application/json' } : {}),
      ...(etag ? { 'If-None-Match': etag } : {}),
    },
    method: payload ? 'POST' : 'GET',
    body: payload ? JSON.stringify(payload) : undefined,
  })
  if (r.status === 304) return null
  if (r.status === 401) throw Error('Your local session expired. Reopen Forma to continue.')
  const data = await r.json().catch(() => {
    if (r.status === 403) throw Error('Permission denied by the local server.')
    throw Error('The local server returned an unexpected response. Check that Forma is running.')
  })
  if (!r.ok) throw Error(data.error || 'Could not read the project.')
  return { data, etag: r.headers.get('ETag') || '' }
}
export async function picture(url: string, signal?: AbortSignal) {
  if (desktop) {
    const data = await invoke<ArrayBuffer>('review_image', request(url))
    return new Blob([data], { type: 'image/png' })
  }
  const response = await fetch('/api/' + url, { signal, headers: { Authorization: auth } })
  if (!response.ok) throw new Error('Image unavailable')
  return response.blob()
}
