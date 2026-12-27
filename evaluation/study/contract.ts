// Kept free of Node dependencies. The facilitator and offline participant page
// validate the exact same assignment fields and completion rules.
export type Trial = {
  label: string
  variant: string
  completedUnaided: boolean | null
  recovered: boolean | null
  successfulSeconds: number | null
  lostInputs: number | null
  rank: number | null
  blockers: string[] | null
}
export type Session = { brief: string; title: string; task: string; reason: string | null; trials: Trial[] }
export type Sheet = { participant: string; sessions: Session[] }

function check(ok: unknown): asserts ok {
  if (!ok) throw Error('The results are incomplete or do not match this assignment.')
}
const keys = (a: object, b: object) =>
  Object.keys(a).length === Object.keys(b).length &&
  Object.keys(b).every((k) => Object.prototype.hasOwnProperty.call(a, k))
const text = (v: unknown) => typeof v === 'string' && v.trim().length > 0 && v.length <= 4000
export function validateResult(value: unknown, blank: Sheet, complete: boolean): Sheet {
  const sheet = value as Sheet
  check(sheet && keys(sheet, blank) && sheet.participant === blank.participant)
  check(Array.isArray(sheet.sessions) && sheet.sessions.length === blank.sessions.length)
  let pending = false
  for (const [i, s] of sheet.sessions.entries()) {
    const base = blank.sessions[i]
    check(s && keys(s, base) && s.title === base.title && s.task === base.task && s.brief === base.brief)
    check(Array.isArray(s.trials) && s.trials.length === base.trials.length)
    for (const [j, t] of s.trials.entries()) {
      const expected = base.trials[j]
      check(t && keys(t, expected) && t.label === expected.label && t.variant === expected.variant)
      if (t.completedUnaided === null) {
        check(
          !complete &&
            t.recovered === null &&
            t.lostInputs === null &&
            t.successfulSeconds === null &&
            t.blockers === null,
        )
        pending = true
      } else {
        check(!pending && typeof t.completedUnaided === 'boolean' && typeof t.recovered === 'boolean')
        check(Number.isSafeInteger(t.lostInputs) && t.lostInputs! >= 0)
        check(Array.isArray(t.blockers) && t.blockers.every(text))
        check(
          t.completedUnaided
            ? t.recovered && Number.isFinite(t.successfulSeconds) && t.successfulSeconds! > 0
            : t.successfulSeconds === null,
        )
      }
      if (s.reason === null) check(t.rank === null)
      else check(t.rank === 1 || t.rank === 2 || t.rank === 3)
    }
    if (s.reason === null) {
      check(!complete)
      pending = true
    } else check(!pending && text(s.reason))
  }
  return sheet
}
