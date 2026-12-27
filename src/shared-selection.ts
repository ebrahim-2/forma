import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { writeFileSync } from 'node:fs'
import { z } from 'zod'
import type { Store } from './store.ts'
import { anchorSchema, stateKey } from './validate.ts'
import { workspacePages } from './review-pages.ts'
import { canvasPage } from './canvas-pages.ts'
import { queryCanvas } from './canvas-query.ts'
import { createPage, launch } from './qa-browser.ts'
import { render, resolveTarget } from './render.ts'
import { assert } from './store-history.ts'
import { session, row, insert, studioFolder, update } from './bridge-store.ts'

export const shareInput = z.strictObject({
  anchor: anchorSchema.omit({ excerpt: true, reference: true }),
  page: z.string().min(1).max(100),
  window: z.string().uuid(),
  layout: z.string().nullable(),
  keys: z.array(stateKey).min(1).max(1000),
  intent: z.string().trim().min(1).max(2000),
  preserve: z.string().trim().max(1000),
  image: z.boolean(),
})
export type Shared = z.infer<typeof shareInput> & {
  id: string
  revision: string
  selection: string
  expires: number
}
export function shareSelection(store: Store, id: string, revision: string, payload: unknown) {
  const spec = shareInput.parse(payload)
  const summary = store.summary(id)
  assert(
    summary.revision === revision && (summary.layout?.id ?? null) === spec.layout,
    'The canvas changed. Select the frame again.',
  )
  const pages = workspacePages(summary.project, summary.layout)
  canvasPage(pages, spec.page, spec.anchor.key)
  const keys = new Set(pages[0].frames.map((f) => f.key))
  assert(
    spec.keys.includes(spec.anchor.key) &&
      spec.keys.every((k) => keys.has(k)) &&
      new Set(spec.keys).size === spec.keys.length,
    'Check which screens are included.',
  )
  const selection = randomUUID()
  const data = { ...spec, id, revision, selection, expires: Date.now() + 3600000 }
  session(store, (db) => insert(db, id, 'selection', 'shared', data, selection))
  return data
}
export function selectionFor(store: Store, id: string, selection: string) {
  const entry = session(store, (db) => row<Shared>(db, id, 'selection', selection))
  assert(
    entry.status === 'shared' && entry.data.expires > Date.now(),
    'Selection was cancelled or expired. Share it again.',
  )
  const s = store.summary(id)
  assert(
    s.revision === entry.data.revision && (s.layout?.id ?? null) === entry.data.layout,
    'Stale selection. Share the current canvas again.',
  )
  return entry.data
}
export function cancelSelection(store: Store, id: string, selection: string) {
  session(store, (db) => {
    const entry = row<Shared>(db, id, 'selection', selection)
    assert(entry.status === 'shared', 'Request already closed')
    update(db, id, selection, 'cancelled', entry.data)
  })
  return { cancelled: true }
}

// Use a clean, sandboxed render of the named state. No DOM or field values
// from a live reviewer session are read, even for a region selection.
export async function inspectSelection(store: Store, id: string, selection: string) {
  const item = selectionFor(store, id, selection)
  const { anchor, revision, page } = item
  const source = store.source(id, revision)
  const { screen, state, direction, target } = resolveTarget(source, anchor)
  const project = source.project
  const frame = queryCanvas(store.summary(id), { page, key: anchor.key }).items[0]
  const context = {
    ...item,
    frame,
    target,
    goal: state.goal,
    flow: screen.flow,
    tokens: direction.tokens,
    components: screen.components?.map((name) => ({ name, guide: project.library?.components?.[name] })),
    decisions: project.product?.decisions?.filter((d) => d.targets.includes(anchor.key)),
    constraints: project.product?.preserve,
    platforms: screen.platforms ?? project.platforms,
  }
  const browser = await launch()
  try {
    const worker = await createPage(browser)
    const view = await worker.load(await render(source, target), target.width, target.height, target.theme)
    const info = await view.evaluate((selected) => {
      const all = Array.from(document.querySelectorAll<HTMLElement>('#forma-root [data-id]'))
      const visible = all.filter((e) => e.checkVisibility() && e.getClientRects().length > 0)
      const matches = visible.filter((e) => e.dataset.id === selected)
      const nodes = selected ? matches : visible.slice(0, 80)
      const elements = nodes.map((el) => {
        const box = el.getBoundingClientRect(),
          style = getComputedStyle(el)
        const field =
          !!el.closest('input,textarea,select,[contenteditable],[data-private]') ||
          !!el.querySelector('input,textarea,select,[contenteditable],[data-private]')
        return {
          element: el.dataset.id,
          role: el.getAttribute('role') || el.localName,
          label: field
            ? undefined
            : (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 140),
          plain: !field && el.childNodes.length === 1 && el.firstChild instanceof Text,
          box: { x: box.x, y: box.y, width: box.width, height: box.height },
          style: {
            color: style.color,
            backgroundColor: style.backgroundColor,
            fontSize: style.fontSize,
            fontWeight: style.fontWeight,
            padding: style.padding,
            borderRadius: style.borderRadius,
          },
        }
      })
      return { elements, matched: !selected || matches.length === 1 }
    }, anchor.element)
    assert(
      info.matched,
      'The selected element is missing or ambiguous in this state. Select a unique anchor or share the frame.',
    )
    let crop: string | undefined
    if (item.image) {
      const box = anchor.element ? info.elements[0]?.box : undefined
      const w = Math.min(target.width, Math.max(520, (box?.width ?? 0) + 100)),
        h = Math.min(target.height, Math.max(380, (box?.height ?? 0) + 100))
      const center = box
        ? { x: box.x + box.width / 2, y: box.y + box.height / 2 }
        : { x: (anchor.x ?? 0.5) * target.width, y: (anchor.y ?? 0.5) * target.height }
      const clip =
        box || anchor.x !== undefined
          ? {
              x: Math.min(target.width - w, Math.max(0, center.x - w / 2)),
              y: Math.min(target.height - h, Math.max(0, center.y - h / 2)),
              width: w,
              height: h,
            }
          : undefined
      const bytes = await view.screenshot({
        clip,
        animations: 'disabled',
        caret: 'hide',
        maskColor: '#646879',
        mask: [view.locator('input,textarea,select,[contenteditable],[data-private]')],
      })
      crop = join(studioFolder(store, id), selection + '.png')
      writeFileSync(crop, bytes, { mode: 0o600 })
    }
    selectionFor(store, id, selection)
    return { ...context, elements: info.elements, crop }
  } finally {
    await browser.close()
  }
}
