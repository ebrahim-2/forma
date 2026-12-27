import { z } from 'zod'

const count = z.number().int().nonnegative().nullable()
const duration = z.number().positive().nullable()
const entry = z.strictObject({
  person: z.string(),
  role: z.enum(['founder', 'designer', 'engineer', 'other']).nullable(),
  firstUsableScreenSeconds: duration,
  correctRevisionSeconds: duration,
  scopedEditUnaided: z.boolean().nullable(),
  undoRestored: z.boolean().nullable(),
  wrongTargets: count,
  lostInputs: count,
  accidentalDisclosures: count,
  falsePasses: count,
  observations: z.string().trim().min(1).max(4000).nullable(),
})
const anonymous = (i: number) => 'C' + String(i + 1).padStart(3, '0')

export function blankCreators() {
  return Array.from({ length: 6 }, (_, i) =>
    entry.parse({
      person: anonymous(i),
      role: null,
      firstUsableScreenSeconds: null,
      correctRevisionSeconds: null,
      scopedEditUnaided: null,
      undoRestored: null,
      wrongTargets: null,
      lostInputs: null,
      accidentalDisclosures: null,
      falsePasses: null,
      observations: null,
    })
  )
}

// The first six participants are fixed in advance. Additional sessions can
// reveal release blockers but never replace an earlier participant's result.
export function scoreCreators(input: unknown) {
  const visits = z.array(entry).min(6).max(8).parse(input)
  let completed = 0
  let hazards = 0
  let unaided = 0
  for (const [i, visit] of visits.entries()) {
    if (visit.person !== anonymous(i)) throw Error('Creator order changed')
    if (
      visit.scopedEditUnaided &&
      visit.correctRevisionSeconds &&
      visit.firstUsableScreenSeconds &&
      visit.correctRevisionSeconds < visit.firstUsableScreenSeconds
    )
      throw Error('Revision recorded before a usable screen')
    if (
      visit.role &&
      visit.scopedEditUnaided !== null &&
      visit.undoRestored !== null &&
      visit.wrongTargets !== null &&
      visit.lostInputs !== null &&
      visit.accidentalDisclosures !== null &&
      visit.falsePasses !== null &&
      visit.observations &&
      (!visit.scopedEditUnaided || (visit.firstUsableScreenSeconds && visit.correctRevisionSeconds))
    )
      completed++
    if (i < 6 && visit.scopedEditUnaided) unaided++
    hazards +=
      (visit.wrongTargets ?? 0) +
      (visit.lostInputs ?? 0) +
      (visit.accidentalDisclosures ?? 0) +
      (visit.falsePasses ?? 0) +
      Number(visit.undoRestored === false)
  }
  const decision = hazards
    ? 'blocked'
    : completed !== visits.length
    ? 'not assessed'
    : unaided >= 5
    ? 'met'
    : 'missed'
  return { decision, completed, firstSixUnaided: unaided, hazards, visits }
}
