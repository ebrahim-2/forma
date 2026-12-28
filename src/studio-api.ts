import { z } from 'zod'
import { join } from 'node:path'
import { slug, revision, readSource } from './validate.ts'
import { session, row, receipt } from './bridge-store.ts'
import { shareSelection, cancelSelection, selectionFor, type Shared } from './shared-selection.ts'
import { publicDraft, draftFor, decide, status, previewChange } from './proposals.ts'
import { manageLibrary } from './design-library.ts'
import { codexDraft, connection, turnPreview } from './codex-run.ts'
import { assert } from './store-history.ts'
import { runCheck, preflight, base } from './core.ts'
import { desktopRevision } from './desktop.ts'
import type { Store } from './store.ts'

export const actions = [
  'receipt',
  'share',
  'cancel',
  'decide',
  'draft',
  'library',
  'codex',
  'request-preview',
  'connection',
  'proposals',
  'quick-edit',
  'fork',
  'studio-export',
  'google-font',
  'product-review',
  'journey-lab',
] as const
const token = z.string().uuid()
export async function studioAction(store: Store, action: string, id: string, rev: string, body: any) {
  slug.parse(id)
  revision.parse(rev)
  switch (action) {
    case 'google-font':
      store.summary(id, rev)
      return (await import('./google-fonts.ts')).googleFont(store, body)
    case 'studio-export':
      return (await import('./studio-export.ts')).studioExport(store, id, rev, body)
    case 'product-review':
      return (await import('./product-review.ts')).productReview(store, id, rev, body)
    case 'journey-lab': {
      const { journeyLab, journeyArgs } = await import('./journey-lab.ts')
      return journeyLab(store, id, rev, z.strictObject(journeyArgs).parse(body))
    }
    case 'receipt': {
      const r = z
        .strictObject({
          nonce: token,
          window: token,
          status: z.enum(['deferred', 'visible', 'rejected']),
          page: z.string().optional(),
          key: z.string().optional(),
        })
        .parse(body)
      return receipt(store, id, r.nonce, r.status, r.window, r.page, r.key)
    }
    case 'share':
      return shareSelection(store, id, rev, body)
    case 'cancel':
      return cancelSelection(store, id, token.parse(body.selection))
    case 'connection':
      return connection()
    case 'library':
      return manageLibrary(store, id, rev, body)
    case 'request-preview':
      return turnPreview(store, id, token.parse(body.selection))
    case 'codex':
      return codexDraft(
        store,
        id,
        token.parse(body.selection),
        z
          .string()
          .regex(/^[a-f0-9]{64}$/)
          .parse(body.checksum),
      )
    case 'proposals':
      return status(store, id)
    case 'quick-edit': {
      const shared = shareSelection(store, id, rev, body.selection)
      return previewChange(store, {
        id,
        selection: shared.selection,
        message: shared.intent,
        changes: body.changes,
      })
    }
    case 'draft': {
      const proposal = token.parse(body.proposal)
      const entry = draftFor(store, id, proposal)
      assert(entry.data.revision === rev, 'The project has changed since this proposal was made.')
      const shared =
        entry.status === 'draft'
          ? selectionFor(store, id, entry.data.selection)
          : session(store, (db) => row<Shared>(db, id, 'selection', entry.data.selection).data)
      return { ...publicDraft(entry.data), status: entry.status, shared }
    }
    case 'decide': {
      const { proposal, decision, checksum } = z
        .strictObject({
          proposal: token,
          decision: z.enum(['keep', 'discard', 'undo']),
          checksum: z.string().regex(/^[a-f0-9]{64}$/),
        })
        .parse(body)
      const result = await decide(store, id, rev, proposal, decision, checksum)
      if ('revision' in result) {
        try {
          const report = await runCheck(store, id, result.revision, [])
          return { ...result, verified: report.ok }
        } catch {
          return { ...result, verified: false }
        }
      }
      return result
    }
    case 'fork': {
      const key = slug.parse(body.id)
      const draft =
        body.example === 'service' ? readSource(join(base, 'examples/service')) : store.source(id, rev)
      assert(!draft.files['design.fdl.json'], 'Choose a React example to duplicate.')
      draft.project.id = key
      draft.project.name = z.string().trim().min(1).max(100).parse(body.name)
      draft.files['project.json'] = Buffer.from(JSON.stringify(draft.project, null, 2) + '\n')
      const ref = store.create(draft, 'fork-' + key, await preflight(draft))
      await desktopRevision(store, key, ref.revision)
      await runCheck(store, key, ref.revision, [])
      return ref
    }
    default:
      throw Error('Unsupported desktop action')
  }
}
