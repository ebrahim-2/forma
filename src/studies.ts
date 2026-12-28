import { existsSync } from 'node:fs'
import { z } from 'zod'
import { kitSpec } from './assets.ts'
import { referenceOps } from './references.ts'
import { stateSchema } from './validate.ts'
import type { Store } from './store.ts'

const note = z.string().trim().min(1).max(1000)
const unit = z.number().min(0).max(1)
const offset = z.number().min(-500).max(500)
const steps = stateSchema.shape.steps.unwrap().min(1).max(12)
const art = z.strictObject({
  kit: kitSpec.optional().describe('Local brand-kit recipe. Supply original custom paths for domain icons.'),
  photo: z
    .strictObject({
      subject: note,
      shot: note,
      avoid: note,
      focus: z
        .tuple([unit, unit])
        .describe('Horizontal and vertical focal point from top left, each 0 to 1.'),
    })
    .optional(),
  motion: z
    .strictObject({
      event: note,
      durationMs: z.number().int().min(1).max(4000),
      from: z.tuple([offset, offset]).describe('Initial x and y displacement in pixels.'),
      ease: z.tuple([unit, z.number().min(-3).max(3), unit, z.number().min(-3).max(3)]),
    })
    .optional(),
})
const { sources, ...target } = referenceOps.references[1]
const candidate = z.strictObject({
  id: target.id,
  idea: note.describe('How this changes the decision or interaction.'),
  tradeoff: note,
  tsx: z
    .string()
    .trim()
    .min(1)
    .max(200_000)
    .describe(
      'Default React export receives preview props and study with mode (task or recovery), show(mode), fixture. Local imports resolve at project root.',
    ),
  css: z.string().max(100_000).optional(),
  steps: z.strictObject({ task: steps.optional(), recovery: steps.optional() }).optional(),
  art: art.optional(),
})
const spec = z.strictObject({
  task: note,
  recovery: note,
  interactive: z
    .boolean()
    .optional()
    .describe('Trusted drafts only. Also export isolated playable prototypes to play.html.'),
  fixture: z.record(z.string(), z.unknown()).optional().describe('Shared, fictional JSON data.'),
  candidates: z.array(candidate).min(2).max(8),
  shortlist: z
    .number()
    .int()
    .min(1)
    .max(8)
    .optional()
    .describe('Upper bound on alternatives. Defaults to three.'),
})
const input = {
  ...target,
  spec,
  sources: z
    .array(sources.element.extend({ mode: z.enum(['task', 'recovery']).optional() }))
    .min(1)
    .max(12)
    .optional(),
  out: z.string().min(1).max(4096).describe('New local folder for the comparison board and evidence.'),
}
export const studiesOps = {
  studies: [
    'Render 2–8 independent TSX studies of a task and setback. Compare PNG evidence and optional local references. No project writes or approvals.',
    input,
  ],
} as const
const requestSchema = z.strictObject(input)
export type StudyRequest = z.infer<typeof requestSchema>
export type Candidate = z.infer<typeof candidate>

export async function studiesOperation(
  store: Store,
  op: string,
  args: unknown,
  access: (s: string) => string,
) {
  if (op !== 'studies') throw Error('Unknown studies operation')
  const request = requestSchema.parse(args)
  const { candidates, fixture } = request.spec
  if (new Set(candidates.map((c) => c.id)).size !== candidates.length)
    throw Error('Each study needs a different ID')
  if (fixture && Buffer.byteLength(JSON.stringify(fixture)) > 256_000)
    throw Error('Shared fixture must be at most 256 KB')
  const out = access(request.out)
  if (existsSync(out)) throw Error('Destination already exists')
  const source = store.source(request.id, request.revision)
  const { runStudies } = await import('./studies-render.ts')
  return runStudies(source, { ...request, out }, access)
}
