import { randomInt } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { z } from 'zod'

import { blankCreators, scoreCreators } from './creator-pilot.ts'

const legacyTools = ['forma', 'claude-code', 'codex'] as const
const pilotTools = ['forma', 'claude-design', 'codex'] as const
const labels = ['A', 'B', 'C'] as const
// Every three rotations spread the conditions across first, second and third.
// The reverse rotations also balance which condition follows which.
const orders = [
  [0, 1, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
  [0, 2, 1],
  [1, 0, 2],
]
const briefSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string(),
  brief: z.string(),
  task: z.string(),
  setback: z.string(),
  variants: z.array(z.string()).length(3),
  change: z.string(),
})
const original = z
  .array(briefSchema)
  .length(6)
  .parse(JSON.parse(readFileSync(new URL('../evaluation/briefs.json', import.meta.url), 'utf8')))
const changes = z
  .array(briefSchema)
  .length(2)
  .parse(JSON.parse(readFileSync(new URL('../evaluation/revision-briefs.json', import.meta.url), 'utf8')))
function conditions(format: 1 | 2) {
  return format === 2
    ? { tools: pilotTools, briefs: [...original, ...changes] }
    : { tools: legacyTools, briefs: original }
}
const text = z.string().trim().min(1)
const seconds = z.number().positive()
const count = z.number().int().nonnegative()
const slot = z.enum(labels)
const runSchema = z.strictObject({
  brief: text,
  label: slot,
  tool: z.enum([...legacyTools, 'claude-design']),
  model: text.nullable(),
  version: text.nullable(),
  seconds: seconds.nullable(),
  usage: text.nullable(),
  costUSD: z.number().nonnegative().nullable(),
  feedbackRounds: count.nullable(),
  assetSet: text.nullable(),
  deliverable: text.nullable(),
  changeApplied: z.boolean().nullable(),
  regressions: count.nullable(),
  inconsistencies: count.nullable(),
  reviewSeconds: seconds.nullable(),
  criticalBlockers: z.array(text).nullable(),
  failures: z.array(text).nullable(),
})
const trialSchema = z.strictObject({
  label: slot,
  variant: text,
  completedUnaided: z.boolean().nullable(),
  recovered: z.boolean().nullable(),
  lostInputs: count.nullable(),
  successfulSeconds: seconds.nullable(),
  rank: z.number().int().min(1).max(3).nullable(),
  blockers: z.array(text).nullable(),
})
const sheetSchema = z.strictObject({
  participant: text,
  sessions: z
    .array(
      z.strictObject({
        brief: text,
        title: text,
        task: text,
        reason: text.nullable(),
        trials: z.array(trialSchema).length(3),
      })
    )
    .min(6)
    .max(8),
})
const protocolSchema = z.strictObject({
  format: z.union([z.literal(1), z.literal(2)]),
  participants: z.number().int().min(1).max(1000),
  timeLimitSeconds: seconds,
  feedbackRounds: count,
  representative: z.boolean(),
  blind: z.boolean(),
  comparable: z.boolean(),
  recruitment: text.nullable(),
  notes: text.nullable(),
})
type Trial = z.infer<typeof trialSchema>
type Run = z.infer<typeof runSchema>
const reviewer = (index: number) => 'P' + String(index + 1).padStart(3, '0')
function tasksFor(person: number, briefs: typeof original) {
  return briefs.map((_, index) => {
    const b = briefs[(person + index) % briefs.length]
    const n = person + briefs.indexOf(b)
    return {
      brief: b.id,
      title: b.title,
      task: b.task,
      reason: null,
      trials: orders[n % 6].map((i) => ({
        label: labels[i],
        variant: b.variants[(i + n) % 3],
        completedUnaided: null,
        recovered: null,
        lostInputs: null,
        successfulSeconds: null,
        rank: null,
        blockers: null,
      })),
    }
  })
}
const save = (file: string, value: unknown) =>
  writeFileSync(file, JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'))
function requireMatch(ok: boolean, description: string) {
  if (!ok) throw Error('Invalid comparison data. ' + description)
}

export function initStudy(root: string, participants = 6, format: 1 | 2 = 1) {
  const { tools, briefs } = conditions(format)
  const study = protocolSchema.parse({
    format,
    participants,
    timeLimitSeconds: 1800,
    feedbackRounds: 1,
    representative: false,
    blind: false,
    comparable: false,
    recruitment: null,
    notes: null,
  })
  if (existsSync(root)) throw Error('Choose a new study directory')
  mkdirSync(root, { mode: 0o700 })
  mkdirSync(join(root, 'private'), { mode: 0o700 })
  mkdirSync(join(root, 'review'), { mode: 0o700 })
  save(join(root, 'private', 'protocol.json'), study)
  save(join(root, 'private', 'briefs.json'), briefs)
  if (format === 2) save(join(root, 'private', 'creators.json'), blankCreators())
  const runs: Run[] = []
  for (const brief of briefs) {
    const mapping = orders[randomInt(orders.length)]
    for (const i of mapping)
      runs.push({
        brief: brief.id,
        label: labels[i],
        tool: tools[mapping.indexOf(i)],
        model: null,
        version: null,
        seconds: null,
        usage: null,
        costUSD: null,
        feedbackRounds: null,
        assetSet: null,
        deliverable: null,
        changeApplied: null,
        regressions: null,
        inconsistencies: null,
        reviewSeconds: null,
        criticalBlockers: null,
        failures: null,
      })
  }
  save(join(root, 'private', 'runs.json'), runs)
  for (let i = 0; i < participants; i++)
    save(join(root, 'review', reviewer(i) + '.json'), {
      participant: reviewer(i),
      sessions: tasksFor(i, briefs),
    })
  return {
    status: 'unavailable',
    root,
    participants,
    briefs: briefs.length,
    runs: runs.length,
    next: 'Keep private/ with the facilitator. Complete run records and masked participant forms before scoring.',
  }
}

function aggregate(trials: Trial[], runs: Run[]) {
  const times = trials
    .filter((t) => t.completedUnaided)
    .map((t) => t.successfulSeconds)
    .filter((t): t is number => t !== null)
    .sort((a, b) => a - b)
  const n = times.length
  const total = (values: (number | null)[]) =>
    values.every((v) => v !== null) ? values.reduce((a, b) => a + b, 0) : null
  return {
    observed: trials.filter((t) => t.completedUnaided !== null).length,
    completed: trials.filter((t) => t.completedUnaided).length,
    recovered: trials.filter((t) => t.recovered).length,
    lostInputs: total(trials.map((t) => t.lostInputs)),
    medianSuccessfulSeconds: n ? (times[Math.floor((n - 1) / 2)] + times[Math.floor(n / 2)]) / 2 : null,
    criticalBlockers: total([
      ...runs.map((r) => r.criticalBlockers?.length ?? null),
      ...trials.map((t) => t.blockers?.length ?? null),
    ]),
    regressions: total(runs.map((r) => r.regressions)),
    inconsistencies: total(runs.map((r) => r.inconsistencies)),
    reviewSeconds: total(runs.map((r) => r.reviewSeconds)),
    runSeconds: total(runs.map((r) => r.seconds)),
    costUSD: total(runs.map((r) => r.costUSD)),
    failures: runs.flatMap((r) => r.failures ?? []),
  }
}

export function scoreStudy(root: string) {
  const protocol = protocolSchema.parse(read(join(root, 'private', 'protocol.json')))
  const { tools, briefs } = conditions(protocol.format)
  const creatorPilot =
    protocol.format === 2 ? scoreCreators(read(join(root, 'private', 'creators.json'))) : undefined
  const catalog = z
    .array(briefSchema)
    .length(briefs.length)
    .parse(read(join(root, 'private', 'briefs.json')))
  requireMatch(
    JSON.stringify(catalog) === JSON.stringify(briefs),
    'Briefs differ from this evaluation version.'
  )
  const runs = z
    .array(runSchema)
    .length(briefs.length * 3)
    .parse(read(join(root, 'private', 'runs.json')))
  const observations = Array.from({ length: protocol.participants }, (_, i) => {
    const sheet = sheetSchema.parse(read(join(root, 'review', reviewer(i) + '.json')))
    requireMatch(sheet.participant === reviewer(i), 'Incorrect participant.')
    const planned = tasksFor(i, briefs)
    requireMatch(sheet.sessions.length === planned.length, 'Wrong number of tasks.')
    sheet.sessions.forEach((s, j) => {
      const expected = planned[j]
      requireMatch(
        s.brief === expected.brief &&
          s.title === expected.title &&
          s.task === expected.task &&
          s.trials.every(
            (t, k) => t.label === expected.trials[k].label && t.variant === expected.trials[k].variant
          ),
        'Changed assignment for ' + sheet.participant
      )
      for (const t of s.trials) {
        requireMatch(
          !t.completedUnaided || t.recovered !== false,
          'Completion requires recovery from the setback.'
        )
        requireMatch(
          t.completedUnaided === true || t.successfulSeconds === null,
          'Only completed tasks have a success time.'
        )
      }
    })
    return sheet
  })
  const issues = new Set<string>()
  if (!protocol.representative || !protocol.recruitment) issues.add('Representative recruitment unconfirmed.')
  if (!protocol.blind) issues.add('Masking unconfirmed.')
  if (!protocol.comparable) issues.add('Comparable runs unconfirmed.')
  if (observations.length % 3) issues.add('Trial positions and variant exposure are unbalanced.')
  const totals: Record<string, Trial[]> = Object.fromEntries(tools.map((tool) => [tool, []]))
  const byBrief = briefs.map(({ id }) => {
    const group = runs.filter((run) => run.brief === id)
    requireMatch(
      group.length === 3 &&
        tools.every((tool) => group.some((record) => record.tool === tool)) &&
        new Set(group.map((r) => r.tool)).size === 3 &&
        new Set(group.map((r) => r.label)).size === 3,
      'Expected one run per tool and label for ' + id
    )
    if (new Set(group.map((r) => r.assetSet)).size !== 1) issues.add('Unequal source assets for ' + id)
    for (const r of group) {
      if (
        !r.model ||
        !r.version ||
        !r.seconds ||
        !r.assetSet ||
        !r.deliverable ||
        !r.failures ||
        !r.criticalBlockers ||
        !r.reviewSeconds ||
        r.regressions === null ||
        r.inconsistencies === null ||
        r.changeApplied === null
      )
        issues.add('Incomplete run records for ' + id)
      if ((r.seconds ?? 0) > protocol.timeLimitSeconds || r.feedbackRounds !== protocol.feedbackRounds)
        issues.add('Time or feedback budget mismatch for ' + id)
      if (r.changeApplied === false && !r.failures?.length)
        issues.add('Missing change failure reason for ' + id)
    }
    const sheets = observations.map((o) => o.sessions.find((s) => s.brief === id)!)
    const trials = tools.map((tool) => {
      const label = group.find((run) => run.tool === tool)!.label
      return sheets.map((s) => s.trials.find((t) => t.label === label)!)
    })
    for (const s of sheets)
      if (
        !s.reason ||
        s.trials.some(
          (t) =>
            t.completedUnaided === null ||
            t.recovered === null ||
            t.lostInputs === null ||
            !t.rank ||
            !t.blockers ||
            (t.completedUnaided && t.successfulSeconds === null)
        )
      )
        issues.add('Incomplete reviews for ' + id)
    const metrics = Object.fromEntries(
      tools.map((tool, i) => {
        totals[tool].push(...trials[i])
        return [
          tool,
          aggregate(
            trials[i],
            group.filter((r) => r.tool === tool)
          ),
        ]
      })
    )
    const preference = (index: number) => {
      let wins = 0,
        losses = 0,
        ties = 0,
        unknown = 0
      for (let i = 0; i < trials[0].length; i++) {
        const a = trials[0][i].rank,
          b = trials[index][i].rank
        if (!a || !b) unknown++
        else if (a === b) ties++
        else if (a < b) wins++
        else losses++
      }
      const margin = wins - Math.floor(observations.length / 2)
      return {
        wins,
        losses,
        ties,
        unknown,
        majority: margin > 0,
        changedVotesToLoseMajority: Math.max(0, margin),
      }
    }
    return { id, metrics, vsClaude: preference(1), vsCodex: preference(2) }
  })
  const overall = Object.fromEntries(
    tools.map((tool) => [
      tool,
      aggregate(
        totals[tool],
        runs.filter((r) => r.tool === tool)
      ),
    ])
  )
  const preferredBriefs = byBrief.filter((b) => b.vsClaude.majority).length
  const status = !Object.values(overall).some((s) => s.observed)
    ? 'unavailable'
    : issues.size
    ? 'internal'
    : 'completed'
  const passed =
    overall.forma.criticalBlockers === 0 &&
    overall.forma.completed >= overall[tools[1]].completed &&
    preferredBriefs > briefs.length / 2
  return {
    status,
    decision: status === 'completed' ? (passed ? 'met' : 'missed') : 'not assessed',
    participants: protocol.participants,
    preferredBriefs,
    ...(creatorPilot ? { creatorPilot } : {}),
    issues: [...issues],
    overall,
    byBrief,
    uncertainty:
      'Each participant tries all conditions. Results are paired and apply only to these tasks and this sample. Counts include ties. Review the vote margins, failures and raw notes.',
    protocol,
    runs,
    observations,
  }
}

if (import.meta.main) {
  const [action, directory, count] = process.argv.slice(2)
  try {
    if (!directory || !['init', 'pilot', 'score'].includes(action))
      throw Error('Usage: benchmark pilot|init <new-directory> [participants] | benchmark score <directory>')
    const root = resolve(directory)
    console.log(
      JSON.stringify(
        action === 'score'
          ? scoreStudy(root)
          : initStudy(root, count === undefined ? 6 : Number(count), action === 'pilot' ? 2 : 1),
        null,
        2
      )
    )
  } catch (e) {
    console.error(e instanceof Error ? e.message : 'Invalid comparison data')
    process.exitCode = 1
  }
}
