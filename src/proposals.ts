import { z } from 'zod'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { session, row, insert, update, enqueue } from './bridge-store.ts'
import { inspectSelection, selectionFor, type Shared } from './shared-selection.ts'
import { slug, stateKey } from './validate.ts'
import { assert, prepare, regular } from './store-history.ts'
import { editsSchema, patchSource, type DesignEdit } from './language.ts'
import { patchFdlSource } from './fdl.ts'
import { refinementSchema } from './refinement.ts'
import { preflight } from './preflight.ts'
import { desktopRevision } from './desktop.ts'
import { compile, documentFor } from './render.ts'
import { check } from './qa.ts'
import { atomic } from './qa-images.ts'
import type { Store } from './store.ts'
import type { Source } from './types.ts'

const token = z.string().uuid()
const previewInput = {
  id: slug,
  selection: token,
  message: z.string().trim().min(1).max(2000),
  edits: editsSchema.optional(),
  files: z.record(z.string(), z.string()).optional(),
  changes: z
    .array(z.strictObject({ key: stateKey, change: refinementSchema }))
    .min(1)
    .max(250)
    .optional(),
}
const previewSchema = z.strictObject(previewInput)
type Input = z.infer<typeof previewSchema>
export const proposalOps = {
  inspect_selection: [
    'Inspect an explicitly shared, current selection. Returns scoped context and an optional masked design image.',
    { id: slug, selection: token },
  ],
  preview_change: [
    'Render and test a private draft within the shared scope. Use changes for localized label/style overrides or edits and files for source changes. No publication.',
    previewInput,
  ],
  show_proposal: [
    'Invite the originating viewer to compare a private draft. Returns a queued receipt, not a decision.',
    { id: slug, proposal: token },
  ],
  review_status: [
    'List active selections, draft decisions, current focus receipts and pending feedback. Filter by selection, proposal or nonce.',
    { id: slug, selection: token.optional(), proposal: token.optional(), nonce: token.optional() },
  ],
  apply_proposal: [
    'Finish or replay a draft already accepted in the reviewer window. Cannot grant consent.',
    { id: slug, proposal: token },
  ],
} as const
type Proposal = {
  id: string
  proposal: string
  selection: string
  revision: string
  checksum: string
  input: Input
  affected: string[]
  message: string
  ok: boolean
  findings: string[]
  cases: { key: string; pixels?: number }[]
  at: number
  result?: string
  undo?: string
}
function buildDraft(original: Source, input: Input, share: Shared) {
  const edits: DesignEdit[] = [...(input.edits ?? [])]
  const patch = original.files['design.fdl.json'] ? patchFdlSource : patchSource
  if (input.changes) {
    assert(!edits.length && !input.files, 'Use one editing method per draft.')
    const groups = new Map<string, NonNullable<import('./types.ts').State['refinements']>>()
    for (const { key, change } of input.changes) {
      assert(share.keys.includes(key), 'Outside the shared selection: ' + key)
      if (share.anchor.element)
        assert(change.element === share.anchor.element, 'Choose the shared element only')
      assert(
        change.locale === (share.anchor.locale ?? 'en') && change.theme === (share.anchor.theme ?? 'light'),
        'Choose the shared locale and theme',
      )
      const [screen, state] = key.split('/')
      const before =
        original.project.screens.find((s) => s.id === screen)?.states.find((s) => s.id === state)
          ?.refinements ?? []
      const changes = groups.get(key) ?? [...before]
      const i = changes.findIndex(
        (c) => c.element === change.element && c.locale === change.locale && c.theme === change.theme,
      )
      if (i < 0) changes.push(change)
      else changes[i] = { ...changes[i], ...change, style: { ...changes[i].style, ...change.style } }
      groups.set(key, changes)
    }
    for (const [key, refinements] of groups) edits.push({ op: 'state', key, set: { refinements } })
  } else {
    assert(
      !share.anchor.element,
      'Use changes for an element selection. Request frame scope for a source edit.',
    )
    assert(
      edits.every((e) => ['state', 'link', 'unlink', 'token'].includes(e.op)),
      'Planning edits need a new product revision.',
    )
    if (!edits.length && input.files) edits.push({ op: 'state', key: share.anchor.key, set: {} })
  }
  assert(edits.length, 'Provide changes, edits or source files.')
  return patch(original, edits, input.files)
}
export function publicDraft({ input, ...draft }: Proposal) {
  return {
    ...draft,
    files: Object.keys(input.files ?? {}),
    edits: input.edits?.map((e) => e.op),
    elements: input.changes?.map((c) => c.change.element),
  }
}
export async function previewChange(store: Store, raw: unknown) {
  // Persist and replay exactly the JSON form used to compute the reviewed checksum.
  const input: Input = JSON.parse(JSON.stringify(previewSchema.parse(raw)))
  const { id, selection, message } = input
  const share = selectionFor(store, id, selection)
  const { revision, anchor } = share
  const original = store.source(id, revision)
  const source = buildDraft(original, input, share)
  const checksum = prepare(source, id)
  if (input.files) {
    const bundle = await compile(source)
    const entries = new Set(
      source.project.screens
        .filter((sc) => share.keys.some((k) => k.startsWith(sc.id + '/')))
        .map((sc) => sc.entry ?? 'App.tsx'),
    )
    const allowed = new Set([...entries].flatMap((entry) => bundle.get(entry)?.deps ?? []))
    for (const path of Object.keys(input.files))
      assert(allowed.has(path), 'Unrelated file outside the shared screens: ' + path)
  }
  const [before, after] = await Promise.all([preflight(original), preflight(source)])
  const affected = [...after].filter(([key, value]) => before.get(key) !== value).map(([key]) => key)
  const extra = affected.filter((k) => !share.keys.includes(k))
  assert(
    !extra.length,
    'Outside the shared selection: ' +
      extra.slice(0, 8).join(', ') +
      '. Limit the change or share more screens.',
  )
  assert(affected.length, 'The draft did not change any selected states.')
  const targets = affected.map((key) => ({
    key,
    locale: anchor.locale,
    theme: anchor.theme,
    fontScale: anchor.fontScale,
    ...(key === anchor.key ? { width: anchor.width, height: anchor.height } : {}),
  }))
  const result = await check(source, targets, join(store.root, 'cache', id), { baseline: original })
  const proposal = randomUUID()
  const draft: Proposal = {
    id,
    proposal,
    selection,
    revision,
    checksum,
    input,
    affected,
    message,
    at: Date.now(),
    ok: result.ok,
    findings: result.findings.slice(0, 10).map((f) => f.message.slice(0, 400)),
    cases: result.cases.map(({ key, pixels }) => ({ key, pixels })),
  }
  const folder = join(store.root, 'previews', id, checksum.slice(0, 40))
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  regular(folder, true)
  const bundle = await compile(source)
  for (const dir of source.project.directions)
    atomic(join(folder, dir.id + '.html'), documentFor(source, { key: dir.start }, bundle, true))
  selectionFor(store, id, selection)
  session(store, (db) => insert(db, id, 'proposal', 'draft', draft, proposal))
  return publicDraft(draft)
}
export function draftFor(store: Store, id: string, proposal: string) {
  return session(store, (db) => row<Proposal>(db, id, 'proposal', token.parse(proposal)))
}
export function invite(store: Store, id: string, proposal: string) {
  const draft = draftFor(store, id, proposal)
  assert(draft.status === 'draft', 'This proposal is no longer open.')
  const shared = selectionFor(store, id, draft.data.selection)
  return enqueue(store, {
    id,
    revision: shared.revision,
    nonce: randomUUID(),
    at: Date.now(),
    proposal,
    window: shared.window,
  })
}
export function status(
  store: Store,
  id: string,
  q: { selection?: string; proposal?: string; nonce?: string } = {},
) {
  const s = store.summary(id)
  const entries = session(store, (db) =>
    db
      .prepare(
        `SELECT token,kind,status,at,json_extract(data,'$.revision') AS revision,
  json_extract(data,'$.expires') AS expires,json_extract(data,'$.window') AS window,json_extract(data,'$.layout') AS layout,
  (SELECT json_extract(data,'$.layout') FROM requests parent WHERE parent.token=json_extract(requests.data,'$.selection')) AS parentLayout,
  (SELECT status FROM requests parent WHERE parent.token=json_extract(requests.data,'$.selection')) AS parentStatus,
  (SELECT json_extract(data,'$.expires') FROM requests parent WHERE parent.token=json_extract(requests.data,'$.selection')) AS parentExpires,
  json_extract(data,'$.selection') AS selection, json_extract(data,'$.proposal') AS proposal, json_extract(data,'$.result') AS result,
  json_extract(data,'$.message') AS message,json_extract(data,'$.visible') AS visible, json_extract(data,'$.viewer') AS viewer
  FROM requests WHERE id=? AND (? IS NULL OR token=?) AND (? IS NULL OR json_extract(data,'$.selection')=?)
  AND (? IS NULL OR json_extract(data,'$.proposal')=?) ORDER BY seq DESC LIMIT 60`,
      )
      .all(
        id,
        q.nonce ?? null,
        q.nonce ?? null,
        q.selection ?? null,
        q.selection ?? null,
        q.proposal ?? null,
        q.proposal ?? null,
      ),
  )
  return {
    id,
    revision: s.revision,
    layout: s.layout?.id,
    comments: s.comments.filter((c) => !c.resolved).map((c) => c.id),
    handoff: s.handoffApproved,
    requests: entries.map((e) => ({
      ...e,
      token: String(e.token),
      kind: String(e.kind),
      revision: String(e.revision),
      message: e.message,
      result: e.result,
      visible: e.visible ? JSON.parse(String(e.visible)) : undefined,
      status: ['queued', 'deferred', 'shared', 'draft'].includes(String(e.status))
        ? e.kind === 'proposal' && e.parentStatus !== 'shared'
          ? 'cancelled'
          : Date.now() > Number(e.parentExpires ?? e.expires ?? Number(e.at) + 90000)
            ? 'expired'
            : s.revision !== e.revision ||
                (e.kind === 'selection' && e.layout !== (s.layout?.id ?? null)) ||
                (e.kind === 'proposal' && e.parentLayout !== (s.layout?.id ?? null))
              ? 'stale'
              : e.status
        : e.status,
    })),
  }
}
export async function applyProposal(store: Store, id: string, proposal: string) {
  const { status, data } = draftFor(store, id, proposal)
  if (status === 'kept') return { id, revision: data.result! }
  assert(status === 'accepted', 'Only the reviewer can keep this draft in Forma.')
  const share = session(store, (db) => row<Shared>(db, id, 'selection', data.selection).data)
  const source = buildDraft(store.source(id, data.revision), data.input, share)
  assert(prepare(source, id) === data.checksum, 'Draft content changed. Preview it again.')
  const signatures = await preflight(source)
  const result = session(store, (db) => {
    const current = row<Proposal>(db, id, 'proposal', proposal)
    if (current.status === 'kept') return { id, revision: current.data.result! }
    assert(current.status === 'accepted' && current.data.checksum === data.checksum, 'Decision changed.')
    const result = store.propose(id, data.revision, source, data.message, 'keep-' + proposal, signatures)
    update(db, id, proposal, 'kept', { ...data, result: result.revision })
    return result
  })
  await desktopRevision(store, id, result.revision)
  return result
}
export async function decide(
  store: Store,
  id: string,
  base: string,
  proposal: string,
  decision: 'keep' | 'discard' | 'undo',
  checksum: string,
) {
  const draft = draftFor(store, id, proposal)
  const { data } = draft
  assert(checksum === data.checksum, 'This is not the reviewed draft.')
  if (decision === 'undo') {
    const ref = session(store, (db) => {
      const current = row<Proposal>(db, id, 'proposal', proposal)
      assert(
        current.status === 'kept' && base === current.data.result,
        'Only the latest kept design can be undone.',
      )
      const result = store.restore(id, base, data.revision, 'undo-' + proposal)
      update(db, id, proposal, 'undone', { ...current.data, undo: result.revision })
      return result
    })
    await desktopRevision(store, id, ref.revision)
    return ref
  }
  assert(data.revision === base, 'Draft belongs to another revision.')
  if (decision === 'keep' && ['kept', 'accepted'].includes(draft.status))
    return applyProposal(store, id, proposal)
  if (decision === 'keep') {
    selectionFor(store, id, data.selection)
    assert(data.ok, 'Correct the draft findings before keeping.')
  }
  session(store, (db) => {
    const current = row<Proposal>(db, id, 'proposal', proposal)
    assert(current.status === 'draft', 'This proposal was already decided.')
    const share = row<Shared>(db, id, 'selection', data.selection)
    if (decision === 'keep')
      assert(share.status === 'shared' && share.data.expires > Date.now(), 'Selection expired.')
    update(db, id, proposal, decision === 'keep' ? 'accepted' : 'discarded', data)
    if (decision === 'keep') update(db, id, data.selection, 'closed', share.data)
  })
  if (decision === 'keep') return applyProposal(store, id, proposal)
  return { discarded: true }
}
export async function proposalOperation(store: Store, op: string, a: any) {
  switch (op) {
    case 'inspect_selection':
      return inspectSelection(store, a.id, a.selection)
    case 'preview_change':
      return previewChange(store, a)
    case 'show_proposal':
      return invite(store, a.id, a.proposal)
    case 'review_status':
      return status(store, a.id, a)
    case 'apply_proposal':
      return applyProposal(store, a.id, a.proposal)
    default:
      throw Error('Unknown proposal operation')
  }
}
