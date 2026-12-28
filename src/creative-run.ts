import { referencePatterns } from './patterns.ts'
import { z } from 'zod'
import type { Store, Summary } from './store.ts'
import { tasteMemory } from './taste.ts'
import { simulateTasks, taskSchema, InvalidTask } from './simulation.ts'
import type { Inspection } from './work-journal.ts'

// Keep author preferences and recommendations out of the critique. The lead
// hands the reviewer just the anonymous export, never the whole work packet.
export function creativeTools(store: Store, s: Summary, phase: string) {
  const { id, product, platforms } = s.project
  const cmd = id + ' --revision ' + s.revision
  const compare = 'consistency ' + cmd
  if (phase === 'assess')
    return {
      artDirector: {
        export: 'art-review ' + cmd + ' --task "<neutral job and setback>" --out <new-folder>',
        brief:
          'Give only that folder to a fresh critic. Keep the recommendation, research and checks private. Inspect at actual size.',
        decode:
          'art-review ' + cmd + ' --spec @response.json --reviewer "<actual reviewer>" --method independent',
        fallback:
          'Use --method self when reviewing your own work. Check the decoded evidence before contributing its report.',
        compare,
      },
    }
  if (!['discovery', 'concepts', 'build', 'repair', 'feedback', 'expand', 'verify'].includes(phase)) return {}
  const memory = tasteMemory(store, s)
  const parent = s.history.find((v) => v.revision === s.revision)?.parent
  const author = {
    designLab: {
      inspect: 'product-review ' + cmd + (parent ? ' --baseline ' + parent : ''),
      interrupt: 'journey-lab ' + cmd,
      brief:
        'Hold success, data and the setback fixed. Test distinct decision paths before expansion. Inspect rendered pairs and compare with observed recovery. Verify intentional resets with the brief. Repair and check the same targets before comparing revisions again.',
      resources:
        'Discover existing tokens with design-sync. Use brand-kit, icons, google-fonts and google-font, type-kit, illustrate and motion for gaps. Validate shared studio tickets and checksums with studio-asset before reuse.',
    },
    ...(memory && {
      taste: {
        command: 'taste ' + cmd,
        latest: memory.last,
        choices: memory.choices.slice(0, 2),
        feedback: memory.comments.slice(0, 4),
        drafts: memory.drafts.slice(0, 3),
        comparisons: memory.comparisons.slice(0, 2).map(({ task, revision, guidance, observations }) => ({
          task,
          revision,
          guidance,
          reason: memory.studies.find((c) => c.request === observations[0])?.spec.reason,
        })),
        guidance:
          'Review reasons and past decisions as context. Respect the current scope and choice. Only use learn with actual anonymous human results.',
      },
    }),
  }
  if (phase === 'discovery')
    return {
      ...author,
      referenceStudy:
        'references ' + cmd + ' --key ' + s.project.directions[0].start + ' --sources @references.json',
      researchRule:
        'Use authorized evidence. Extract a behavior, a drawback and an original testable adaptation. Compare how two products recover from the same setback.',
    }
  if (phase === 'concepts' || phase === 'build') {
    const evidence = referencePatterns(s)
    return {
      ...author,
      referenceGaps: evidence.gaps,
      adaptations: evidence.patterns
        .flatMap((p) =>
          p.evidence.slice(0, 1).map((row) => ({
            id: p.id,
            stage: p.stage,
            support: p.support,
            adapt: row.adapt,
            verify: row.verify,
          })),
        )
        .slice(0, 4),
      patterns: 'patterns ' + cmd,
      studies:
        'studies ' +
        cmd +
        ' --key ' +
        s.project.directions[0].start +
        ' --spec @studies.json --out <new-folder>',
      direction:
        product?.mode === 'enhance'
          ? 'Compare a focused change against the baseline. Preserve the surrounding system.'
          : 'Explore several task and recovery pairs with shared data. Compare interaction, art and type at 1:1. Check the shortlist against the evidence before building interactive finalists.',
      assets:
        'For an existing product, inspect the actual font files and their registered weights. Check at native scale. Use a common icon and illustration vocabulary per direction. Specify photo framing and reduced motion in the study. Verify script coverage.',
    }
  }
  return {
    ...author,
    proof: {
      compare,
      simulate: 'simulate ' + cmd + ' --spec @task.json',
      platforms,
      persist:
        'Put critical task specs in simulation.json as an array in the draft. Verification will replay them. Exercise recovery with changed data and prove a value survives.',
    },
  }
}

export async function verifySimulations(store: Store, id: string, revision: string) {
  const source = store.source(id, revision)
  const file = source.files['simulation.json']
  if (!file) return
  const issues: Inspection['issues'] = []
  const checks: NonNullable<Inspection['simulations']>['checks'] = []
  let passed = true
  try {
    const tasks = z
      .array(taskSchema)
      .min(1)
      .max(8)
      .parse(JSON.parse(file.toString('utf8')))
    const batches = await simulateTasks(source, tasks)
    for (const [index, spec] of tasks.entries()) {
      for (const row of batches[index]) {
        if (!row.passed) passed = false
        checks.push({
          task: index + 1,
          key: spec.key,
          profile: row.profile,
          completed: row.completed,
          assertions: row.assertions,
          passed: row.passed,
          warnings: row.findings.filter((f) => f.severity === 'warning').length,
        })
        for (const issue of row.findings.filter((f) => f.severity === 'error'))
          issues.push({
            code: 'simulation-' + issue.code,
            key: issue.key ?? spec.key,
            detail:
              'Task ' + (index + 1) + ' · ' + row.profile + ' · step ' + issue.step + ' · ' + issue.message,
            repair: 'Replay this simulation and check the state and expected result.',
          })
      }
    }
  } catch (error) {
    passed = false
    const problem =
      error instanceof InvalidTask
        ? error.message
        : error instanceof z.ZodError
          ? 'Check ' + error.issues[0].path.join('.') + ' in simulation.json.'
          : 'Verify the JSON array, starting states, actions and runtime with simulate.'
    issues.push({
      code: 'simulation-invalid',
      detail: problem,
      repair: 'Fix the saved task before requesting review.',
    })
  }
  return { passed, checks, issues: issues.slice(0, 16) }
}
