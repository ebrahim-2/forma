import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { base, execute } from './core.ts'
import { readSource } from './validate.ts'
import type { Store } from './store.ts'

export const samples = ['wayfare', 'roster', 'service', 'field-notes', 'paper-post', 'relay', 'meridian'] as const
type SampleId = (typeof samples)[number]
type Saved = { id: string; revision: string; desktopWarning?: string }

// The examples are built independently of the user's real records. Replay the
// model planning exercise for Sera so its review log is available offline.
export async function createSample(store: Store, id: SampleId) {
  const from = join(base, 'examples', id === 'paper-post' ? 'motion' : id)
  const request = 'example-' + id
  let ref: Saved
  if (id === 'service') {
    const p = readSource(from).project
    const { revision } = (await execute(store, 'brief', {
      id,
      request: request + '-brief',
      name: p.name,
      role: p.product!.audience,
      task: p.brief,
      platforms: p.platforms.join(','),
    })) as Saved
    const contributions = JSON.parse(readFileSync(join(base, 'evaluation/workflow/sera.json'), 'utf8'))
    for (const report of contributions) await execute(store, 'contribute', { id, revision, report })
    ref = (await execute(store, 'propose', {
      id,
      revision,
      request,
      from,
      message: 'Explore room, ledger and guest preference.',
    })) as Saved
  } else {
    ref = (await execute(store, id === 'field-notes' ? 'fdl' : 'create', { from, request })) as Saved
  }
  if (ref.id !== id || ref.desktopWarning) throw Error(ref.desktopWarning ?? 'Sample project mismatch')
  return ref
}

// Attach the independent walkthrough only to the unchanged fixture it examined.
// The invitation stops before a direction choice. No human decisions ship.
export async function reviewSample(store: Store, revision: string) {
  const id = 'service'
  const saved = store.source(id, revision)
  const fixture = readSource(join(base, 'examples', id))
  if (
    JSON.stringify(saved.project) !== JSON.stringify(fixture.project) ||
    Object.entries(fixture.files).some(
      ([k, bytes]) => k !== 'forma-assets.json' && !saved.files[k]?.equals(bytes),
    ) ||
    Object.keys(saved.files).some((k) => !fixture.files[k])
  )
    throw Error('Sample has changed')
  const action = { id, revision, mode: 'advance' }
  const step = (await execute(store, 'run', action)) as { phase: string }
  if (step.phase !== 'assess') throw Error('Expected a fresh sample assessment, got ' + step.phase)
  const report = JSON.parse(readFileSync(join(base, 'evaluation/workflow/sera-critique.json'), 'utf8'))
  await execute(store, 'contribute', { id, revision, report })
  const review = (await execute(store, 'run', action)) as { phase: string }
  if (review.phase !== 'direction') throw Error('Sample is not ready for human direction')
}
