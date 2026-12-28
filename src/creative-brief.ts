import type { Store } from './store.ts'
import type { Summary } from './store-types.ts'
import type { Insight } from './types.ts'
import type { WorkEntry } from './work-journal.ts'

// References have no dedicated brand category. Match high-signal visual language or
// asset paths, and compare both sides so a removed or repurposed source is visible.
const visualTerms =
  /\b(?:brand(?:ing)?|identity|theme|logo|typography|typeface|font|palette|visual|colou?rs?|design[- ]system|style[- ]guide)\b|هوية|ألوان|شعار|نظام التصميم/iu
const visualAsset = /\.(?:png|jpe?g|webp|svg|ttf|woff2?)\b/i
const normalize = (s = '') => s.trim().replace(/\s+/g, ' ')
function references(items: Insight[] = []) {
  return new Map(
    items
      .filter(
        (r) => visualAsset.test(r.source ?? '') || visualTerms.test([r.id, r.insight, r.source].join(' ')),
      )
      .map((r) => [r.id, JSON.stringify([r.kind, normalize(r.insight), r.source])]),
  )
}
function difference(a: Set<string>, b: Set<string>) {
  return [...a].filter((item) => !b.has(item))
}
function excerpt(items: string[]) {
  return { total: items.length, items: items.slice(0, 4).map((text) => text.slice(0, 180)) }
}

// The scope-filtered planning log is newest first. This is an advisory only.
// Do not disclose the preferred direction, concept rationale or reference text.
export function creativeBriefDrift(store: Store, s: Summary, planning: WorkEntry[]) {
  const plan = planning.find((w) => w.data.kind === 'concepts')
  if (!plan || plan.revision === s.revision || s.revision !== s.latest) return
  const { id, product: current } = s.project
  const planned = store.summary(id, plan.revision).project
  const prior = planned.product
  const journey = planning.find((w) => w.data.kind === 'journey')?.data
  // Discovery normally has a placeholder thesis. Use the first draft for
  // attributes the author couldn't have settled on the initial brief.
  const discovery = planned.directions.length === 1 && planned.directions[0].id === 'discovery'
  const first = discovery ? s.history.find((item) => item.parent === plan.revision)?.revision : undefined
  const draft = first && first !== s.revision ? store.summary(id, first).project.product : current
  const constraints = journey?.kind === 'journey' && journey.preserve.length ? journey.preserve : undefined
  const retained = prior?.preserve ?? constraints ?? (first ? draft?.preserve : undefined)
  const before = new Set(retained?.map(normalize))
  const after = new Set(current?.preserve?.map(normalize))
  const added = difference(after, before)
  const removed = difference(before, after)
  const thesis = first && prior?.thesis === 'Undecided during discovery.' ? draft?.thesis : prior?.thesis
  const thesisChanged = normalize(thesis) !== normalize(current?.thesis)
  const oldRefs = references(prior?.references)
  const newRefs = references(current?.references)
  const changed = [...new Set([...oldRefs.keys(), ...newRefs.keys()])].filter(
    (id) => oldRefs.get(id) !== newRefs.get(id),
  )
  if (!added.length && !removed.length && !thesisChanged && !changed.length) return
  return {
    conceptsRevision: plan.revision,
    ...(added.length && { preserveAdded: excerpt(added) }),
    ...(removed.length && { preserveRemoved: excerpt(removed) }),
    ...(thesisChanged && { thesisChanged }),
    ...(changed.length && { visualReferencesChanged: excerpt(changed) }),
    advice:
      'After blind review, reconcile the earlier concepts with the current brief. Explain which visual choices changed and how each alternative still differs before proceeding.',
  }
}
