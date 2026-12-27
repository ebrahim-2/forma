import { z } from 'zod'
import { stateKey, slug, revision } from './validate.ts'

const line = z.string().trim().min(1).max(1200)
const bullets = z.array(line).min(1).max(16)
const common = { summary: line }
const source = z.strictObject({
  product: line,
  source: line,
  finding: line,
  tradeoff: line,
  kind: z.enum(['reference', 'observation', 'assumption']),
})
export const contribution = z.discriminatedUnion('kind', [
  z.strictObject({
    ...common,
    kind: z.literal('research'),
    sources: z.array(source).min(1).max(12),
    opportunities: bullets,
  }),
  z.strictObject({
    ...common,
    kind: z.literal('journey'),
    outcome: line,
    steps: bullets,
    risks: bullets,
    acceptance: bullets,
    preserve: z.array(line).max(12),
  }),
  z.strictObject({
    ...common,
    kind: z.literal('concepts'),
    alternatives: z
      .array(
        z.strictObject({
          id: slug,
          approach: line,
          visual: line,
          setback: line,
        }),
      )
      .min(1)
      .max(8),
  }),
  z.strictObject({
    ...common,
    kind: z.literal('assessment'),
    reviewer: line,
    method: z.enum(['independent', 'self']),
    inspected: z.array(stateKey).min(1).max(500),
    decision: z.enum(['revise', 'present']),
    findings: z
      .array(
        z.strictObject({
          key: stateKey,
          evidence: line,
          action: line,
        }),
      )
      .max(50),
    tradeoff: line,
  }),
  z.strictObject({
    ...common,
    kind: z.literal('expansion'),
    direction: slug,
    checked: z.array(stateKey).min(1),
    remaining: z.array(line).max(20),
  }),
])
export type Contribution = z.infer<typeof contribution>
export type Inspection = {
  kind: 'verification'
  summary: string
  ok: boolean
  at: string
  cases: number
  audited: number
  issues: { code: string; key?: string; detail: string; repair?: string }[]
  counts: { error: number; warning: number; review: number; excepted: number }
}
export type WorkEntry = {
  id: string
  revision: string
  at: string
  scope: string
  choice: string | null
  data: Contribution | Inspection
}
export const workOps = {
  run: [
    'Get the next Codex work packet. Advance runs checks or requests review for an exact revision.',
    {
      id: slug,
      revision: revision.optional(),
      mode: z.enum(['status', 'advance']).optional(),
      note: line.optional(),
    },
  ],
  contribute: [
    'Attach a research, journey, concepts, expansion or rendered critique report to this revision.',
    {
      id: slug,
      revision,
      report: contribution,
    },
  ],
  journal: [
    'Read saved design work, newest first. Optional kind filter.',
    {
      id: slug,
      revision: revision.optional(),
      kind: z.enum(['research', 'journey', 'concepts', 'assessment', 'expansion', 'verification']).optional(),
      offset: z.number().int().nonnegative().optional(),
      limit: z.number().int().min(1).max(50).optional(),
    },
  ],
  watch: [
    'Wait for new feedback, a human decision, a revision or another agent update. Does not approve or edit.',
    {
      id: slug,
      cursor: z.string().max(128).optional(),
      seconds: z.number().int().min(0).max(180).optional(),
    },
  ],
} as const
