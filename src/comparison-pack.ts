import { randomInt, randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { PNG } from 'pngjs'
import { z } from 'zod'
import { capture, loadReport, verifiedImage } from './design-review.ts'
import { reportDir } from './reports.ts'
import { digest, publishDirectory, assert } from './store-history.ts'
import { readBounded } from './sync-inventory.ts'
import { revision, slug, stateKey, targetSchema } from './validate.ts'
import { participantPage } from './comparison-pack-page.ts'
import type { Store } from './store.ts'

const task = z.string().trim().min(1).max(1200)
const file = z.string().min(1).max(4096)
const name = z.string().trim().min(1).max(120)
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const count = z.number().int().min(1).max(36)
const common = {
  task: task.describe('One neutral task for every candidate. Avoid clues about the creators.'),
  participants: count.optional().describe('Unique participant pages. Defaults to the number of candidates.'),
}
export const comparisonDesktopSpec = z.strictObject({
  ...common,
  keys: z.array(stateKey).min(2).max(6).optional(),
})
export const comparisonCliSpec = z.strictObject({
  ...common,
  keys: z.array(stateKey).min(1).max(6).optional(),
  external: z
    .array(z.strictObject({ name, path: file }))
    .max(5)
    .optional(),
})
export const comparisonOps = {
  'blind-pack': [
    'Create separate anonymous offline participant pages for a balanced, same-task comparison of 2–6 checked directions or local PNGs. Keep private.json to decode responses.',
    {
      id: slug,
      revision: revision.optional(),
      spec: comparisonCliSpec,
      out: file,
    },
  ],
  'blind-results': [
    'Decode one or more participant response files with private.json. Summarize preference, stated first actions and clarity. No project changes.',
    {
      pack: file.describe('Path to the private.json from blind-pack'),
      responses: z.array(file).min(1).max(36),
    },
  ],
} as const

type Spec = z.infer<typeof comparisonCliSpec>
const candidateSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('project'),
    direction: slug,
    key: stateKey,
    check: z.enum(['passed', 'failed']),
    pixels: hash,
  }),
  z.strictObject({ kind: z.literal('external'), name, pixels: hash }),
])
type Candidate = z.infer<typeof candidateSchema>
const studySchema = z.strictObject({
  version: z.literal(1),
  id: slug,
  revision,
  task,
  checkedAt: z.iso.datetime(),
  view: targetSchema.required().omit({ key: true }),
  candidates: z.array(candidateSchema).min(2).max(6),
  pages: z
    .array(z.strictObject({ ticket: z.uuid(), order: z.array(z.number().int().min(0).max(5)).min(2).max(6) }))
    .min(1)
    .max(36),
})
const manifestSchema = z.strictObject({ study: studySchema, fingerprint: hash })
const option = z.enum(['A', 'B', 'C', 'D', 'E', 'F'])
const responseSchema = z.strictObject({
  version: z.literal(1),
  ticket: z.uuid(),
  fingerprint: hash,
  preference: z.union([option, z.literal('tie')]),
  reason: z.string().trim().min(1).max(720),
  answers: z
    .array(
      z.strictObject({
        label: option,
        clarity: z.number().int().min(1).max(5),
        firstAction: z.string().trim().min(1).max(360),
      }),
    )
    .min(2)
    .max(6),
})

function shuffled(n: number) {
  const order = Array.from({ length: n }, (_, i) => i)
  for (let i = n - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  return order
}

// In every block of N pages each candidate occupies every position once.
// Independent shuffles mean A is never a stable name across participants.
function assignments(n: number, requested: number) {
  const result = []
  while (result.length < requested) {
    const base = shuffled(n)
    for (const offset of shuffled(n)) {
      result.push({ ticket: randomUUID(), order: [...base.slice(offset), ...base.slice(0, offset)] })
      if (result.length === requested) break
    }
  }
  return result
}
const bytes = 1024 * 1024
const save = (file: string, content: string) => writeFileSync(file, content, { flag: 'wx', mode: 0o600 })
function build(
  store: Store,
  id: string,
  rev: string,
  spec: Spec,
  out: string,
  access: (s: string) => string,
) {
  const { project } = store.summary(id, rev)
  const keys = spec.keys ?? project.directions.slice(0, 6).map((d) => d.start)
  const total = keys.length + (spec.external?.length ?? 0)
  assert(
    total >= 2 && total <= 6,
    'Choose 2–6 candidates in total, including at least one checked project direction',
  )
  const participants = spec.participants ?? total
  const dir = reportDir(store, id, rev)
  const { data } = loadReport(dir, rev)
  assert(data && data.scope !== 'subset', 'Run a full check of this revision first')
  const rows = new Map<string, z.infer<typeof capture>>()
  const regressions = (data.regressions ?? []).map((raw) => capture.safeParse(raw).data)
  for (const raw of data.cases) {
    const row = capture.safeParse(raw).data
    if (!row || !keys.includes(row.key)) continue
    assert(
      row.target.key === row.key && !rows.has(row.key),
      'Ambiguous capture. Run one full check with matching view settings',
    )
    rows.set(row.key, row)
  }
  const first = rows.get(keys[0])
  assert(first, 'Missing checked image for ' + keys[0] + '. Run a full check')
  const { key: _, ...view } = first.target
  const candidates: Candidate[] = []
  const images: string[] = []
  let size = 0
  function add(row: Candidate, image: PNG) {
    assert(
      !candidates.some((c) => c.pixels === row.pixels),
      'Two candidates have identical pixels. Choose distinct screens',
    )
    candidates.push(row)
    const clean = new PNG({ width: image.width, height: image.height })
    clean.data = image.data
    const buffer = PNG.sync.write(clean)
    size += 4 * Math.ceil(buffer.length / 3)
    assert(
      size < 15 * bytes && size * participants < 192 * bytes,
      'Pack too large. Use smaller images or fewer participants',
    )
    images.push(buffer.toString('base64'))
  }
  for (const key of keys) {
    const screen = project.screens.find(
      (s) => s.id === key.split('/')[0] && s.states.some((t) => s.id + '/' + t.id === key),
    )
    assert(screen, 'Unknown project state ' + key)
    assert(
      !candidates.some((c) => c.kind === 'project' && c.direction === screen.direction),
      'Choose one state per direction',
    )
    const row = rows.get(key)
    assert(row, 'Missing checked image for ' + key + '. Run a full check')
    const { key: _, ...settings } = row.target
    assert(
      JSON.stringify(view) === JSON.stringify(settings),
      'Compare the same viewport, scale, theme and locale',
    )
    assert(
      !regressions.some((c) => c && c.key === key && JSON.stringify(c.target) === JSON.stringify(row.target)),
      'A later spot check failed for ' + key + '. Run a fresh full check',
    )
    const item = verifiedImage(dir, row)
    assert(item, 'Missing or damaged capture for ' + key + '. Run a fresh check')
    add(
      { kind: 'project', key, direction: screen.direction, check: row.status, pixels: item.pixels },
      item.image,
    )
  }
  for (const external of spec.external ?? []) {
    assert(
      !candidates.some((c) => c.kind === 'external' && c.name === external.name),
      'Use distinct external names',
    )
    const path = access(external.path)
    // Reuse the same bounded, single-header decoder and exact pixel dimensions.
    const item = verifiedImage(dirname(path), { ...first, screenshot: basename(path) })
    assert(
      item,
      'External PNG must be a regular non-interlaced ' +
        view.width +
        ' × ' +
        view.height +
        ' file with a simple filename',
    )
    add({ kind: 'external', name: external.name, pixels: item.pixels }, item.image)
  }
  const study = studySchema.parse({
    version: 1,
    id,
    revision: rev,
    checkedAt: data.at,
    task: spec.task,
    view,
    candidates,
    pages: assignments(total, participants),
  })
  const fingerprint = digest(JSON.stringify(study))
  return publishDirectory(out, (stage) => {
    const paths = study.pages.map(({ ticket, order }, i) => {
      const folder = 'review-' + String(i + 1).padStart(2, '0')
      mkdirSync(join(stage, folder), { mode: 0o700 })
      save(
        join(stage, folder, 'participant.html'),
        participantPage(
          spec.task,
          ticket,
          fingerprint,
          order.map((j) => images[j]),
        ),
      )
      return join(out, folder, 'participant.html')
    })
    save(join(stage, 'private.json'), JSON.stringify({ study, fingerprint }, null, 2))
    return {
      id,
      revision: rev,
      out,
      pack: join(out, 'private.json'),
      participants: paths,
      candidates: total,
      warnings: candidates.flatMap((c) =>
        c.kind === 'project' && c.check === 'failed' ? [c.key + ' has QA findings.'] : [],
      ),
      scope:
        'Share one participant.html per reviewer. Keep private.json and receipts private. Inspect pixels for visible branding and sensitive data before sharing.',
    }
  })
}

// No path fields are parsed from the desktop request. Its output directory
// is allocated by the host, and all inputs come from revision captures.
export function projectPack(store: Store, id: string, rev: string, spec: unknown, out: string) {
  return build(store, id, rev, comparisonDesktopSpec.parse(spec), out, () => {
    throw Error('External file unsupported')
  })
}
function results(pack: string, responses: string[]) {
  const { study, fingerprint } = manifestSchema.parse(JSON.parse(readBounded(pack, 256 * 1024).toString()))
  assert(digest(JSON.stringify(study)) === fingerprint, 'Private mapping changed')
  const n = study.candidates.length
  const pages = new Map(study.pages.map((p) => [p.ticket, p.order]))
  assert(
    pages.size === study.pages.length &&
      study.pages.every(
        ({ order }) => order.length === n && new Set(order).size === n && order.every((i) => i < n),
      ),
    'Invalid participant mapping',
  )
  const summary = study.candidates.map((candidate) => ({
    candidate,
    preferences: 0,
    firstPosition: 0,
    clarity: [0, 0, 0, 0, 0],
    firstActions: [] as string[],
  }))
  const seen = new Set<string>()
  let ties = 0
  const rationale = responses.map((path) => {
    const response = responseSchema.parse(JSON.parse(readBounded(path, 32 * 1024).toString()))
    const { ticket, preference, answers } = response
    const order = pages.get(ticket)
    assert(order && response.fingerprint === fingerprint, 'Response belongs to another study')
    assert(!seen.has(ticket), 'Duplicate participant response')
    seen.add(ticket)
    assert(
      answers.length === n && answers.every((a, i) => a.label === option.options[i]),
      'Missing, repeated or reordered answer',
    )
    summary[order[0]].firstPosition++
    for (const [i, a] of answers.entries()) {
      const target = summary[order[i]]
      target.clarity[a.clarity - 1]++
      target.firstActions.push(a.firstAction)
    }
    if (preference === 'tie') {
      ties++
      return { candidate: null, reason: response.reason }
    }
    const index = order[option.options.indexOf(preference)]
    assert(index !== undefined, 'Unknown preferred option')
    summary[index].preferences++
    return { candidate: index, reason: response.reason }
  })
  return {
    id: study.id,
    revision: study.revision,
    task: study.task,
    view: study.view,
    checkedAt: study.checkedAt,
    invited: pages.size,
    received: seen.size,
    ties,
    candidates: summary.map((row, i) => ({
      index: i,
      ...row,
      meanClarity:
        Math.round((100 * row.clarity.reduce((s, count, i) => s + count * (i + 1), 0)) / seen.size) / 100,
    })),
    rationale,
    scope:
      'Self-reported preference and intended actions on static screens. Verify actual behavior in a separate task. Responses are unauthenticated and may contain personal or untrusted text.',
  }
}
export function comparisonOperation(
  store: Store,
  op: string,
  args: unknown,
  access: (path: string) => string,
) {
  if (op === 'blind-pack') {
    const a = z.strictObject(comparisonOps[op][1]).parse(args)
    return build(store, a.id, a.revision ?? store.summary(a.id).revision, a.spec, access(a.out), access)
  }
  if (op === 'blind-results') {
    const a = z.strictObject(comparisonOps[op][1]).parse(args)
    return results(
      access(a.pack),
      a.responses.map((path) => access(path)),
    )
  }
  throw Error('Unknown comparison operation')
}
