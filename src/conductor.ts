import { creativeTools, verifySimulations } from './creative-run.ts'
import { bridgeChanges } from './bridge-store.ts'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { z } from 'zod'
import { progress } from './pipeline.ts'
import { creativeBriefDrift } from './creative-brief.ts'
import type { Store } from './store.ts'
import type { Summary } from './store-types.ts'
import type { Inspection, Contribution } from './work-journal.ts'
import { contribution, workOps } from './work-journal.ts'
import { reportFor, reportDir, runCheck } from './core.ts'

function signature(s: Summary, at?: string, updates?: ReturnType<typeof bridgeChanges>, learning?: string) {
  return createHash('sha256')
    .update(
      JSON.stringify([
        s.revision,
        s.latest,
        learning,
        s.work[0]?.id,
        updates,
        s.layout?.id,
        s.reviews[0]?.id,
        s.approvals[0]?.id,
        s.evidence[0]?.id,
        at,
        s.comments.map((c) => [c.id, c.replies.at(-1)?.id]),
      ]),
    )
    .digest('hex')
    .slice(0, 32)
}

const roles = {
  research:
    'Compare two relevant products or interaction patterns. Label related observations with the same pattern ID and stage. Describe an adaptation and a test for each. Use authorized sources through Codex search. Record concrete behavior, tradeoffs and opportunities. Mark unverified ideas as assumptions and keep private brief details out of queries.',
  journey:
    'Define a measurable outcome, the steps to achieve it, an interruption and how to recover. Identify existing behaviors that must survive the change.',
  concepts:
    'Use the research and journey reports to develop different interaction strategies. Hold task, setback and data constant. Name what stays fixed. Vary the decision and information hierarchy. Explore distinct visual identities only if the current brand constraints allow it.',
  expansion:
    'Audit the chosen direction against every acceptance criterion. Reuse established roles, test data and measured component rules. Build missing states and recovery paths. Verify the result of the action, then record checked state IDs and remaining limitations.',
  assessment:
    'Inspect the rendered choices without reading the recommendation. Run design-review to cross-check repeated screens and review coverage. Compare clarity of the next action, hierarchy, visual character, recovery, content and platform fit. Explain each concrete defect and how to repair it. State whether an independent agent performed this pass.',
}
function assignment(kind: Contribution['kind']) {
  const schema = contribution.options.find((option) => option.shape.kind.value === kind)!
  return { role: kind, task: roles[kind], report: z.toJSONSchema(schema) }
}

// Keep the role packets short and omit design rationale from the critique.
export function packet(store: Store, id: string, rev?: string) {
  const s = store.summary(id, rev)
  const report = reportFor(store, id, s.revision)
  const status = progress(s, report)
  const { phase } = status
  const p = s.project
  const updates = bridgeChanges(store, id)
  const drift = creativeBriefDrift(store, s, status.planning)
  const tools = creativeTools(store, s, phase)
  const base = {
    ...tools,
    id,
    revision: s.revision,
    phase,
    title: status.title,
    next: status.description,
    waitingForHuman: status.waiting,
    selected: s.selected,
    ...(drift && { creativeBriefDrift: drift }),
    cursor: signature(
      s,
      report?.runs?.[0]?.at ?? report?.at,
      updates,
      'taste' in tools ? tools.taste?.latest : undefined,
    ),
    ...(updates.length ? { studioUpdates: updates, studioCommand: 'review_status ' + id } : {}),
  }
  const task = {
    brief: p.brief,
    audience: p.product?.audience,
    platforms: p.platforms,
    mode: p.product?.mode,
    baselineReference: p.product?.baseline,
    focus: p.product?.focus,
    preserve: p.product?.preserve,
  }
  const advance = 'run ' + id + ' --revision ' + s.revision + ' --mode advance'
  const submit = 'contribute ' + id + ' --revision ' + s.revision + ' --report @report.json'
  const journal = 'journal ' + id
  switch (phase) {
    case 'discovery':
      return {
        ...base,
        ...task,
        parallel: status.missing.map((kind) => assignment(kind as 'journey' | 'research')),
        submit,
        baseline:
          p.product?.mode === 'new' ? undefined : 'inventory ' + id + ' --from <repo> --platform <platform>',
      }
    case 'concepts':
      return {
        ...base,
        ...task,
        inputs: status.planning.slice(0, 2).map((w) => w.data),
        assignment:
          p.product?.mode === 'enhance'
            ? {
                ...assignment('concepts'),
                task: 'Prepare one scoped revision for the requested area. Preserve the original visual system, retained data and surrounding behavior. Compare it to the baseline.',
              }
            : assignment('concepts'),
        submit,
      }
    case 'build': {
      const concepts = status.planning.find((w) => w.data.kind === 'concepts')?.data
      return {
        ...base,
        ...task,
        journal,
        parallel:
          concepts?.kind === 'concepts'
            ? concepts.alternatives.map((c) => ({
                ...c,
                folder: 'directions/' + c.id,
                rule: 'Author an isolated draft. Keep state IDs stable. Test a full decision and recovery with shared data before expanding. Include the contrast between this direction and the others.',
              }))
            : [],
        integration:
          'One lead combines drafts, links requirements and decisions in project.product, removes discovery files, then uses propose or fdl against this revision. Preserve the brief and audience. Document the shared roles, component states and exceptions in library.',
      }
    }
    case 'feedback':
      return {
        ...base,
        open: status.feedback.map((c) => ({
          id: c.id,
          key: c.anchor.key,
          body: c.body,
          at: c.revision,
          latestReply: c.replies.at(-1)?.body,
        })),
        journal,
      }
    case 'expand':
      return {
        ...base,
        ...task,
        assignment: assignment('expansion'),
        submit,
        keys: p.screens
          .filter((d) => d.direction === s.selected)
          .flatMap((d) => d.states.map((state) => d.id + '/' + state.id)),
      }
    case 'verify':
      return {
        ...base,
        command: advance,
        optionalPlanning:
          !s.managed && !s.selected && !s.approvals.length
            ? { parallel: [assignment('research'), assignment('journey')], submit }
            : undefined,
      }
    case 'repair':
      return {
        ...base,
        gaps: status.gaps,
        regressions: report?.regressions?.slice(0, 30),
        checks: status.checked,
        assessment: status.critique,
        instructions: report?.regressions?.length
          ? 'Inspect the failed targeted views. Repeat those exact targets after repair. A default run cannot verify a different locale, viewport or theme.'
          : 'Fix the cause in the draft, publish a new revision and run again. Report unresolved failures without claiming success.',
      }
    case 'assess': {
      const keys = new Set(
        p.screens
          .filter((screen) => !s.selected || screen.direction === s.selected)
          .flatMap((screen) => screen.states.map((st) => screen.id + '/' + st.id)),
      )
      const images = (report.cases as { key: string; screenshot?: string }[]).filter(
        (row) => keys.has(row.key) && row.screenshot && /^[\w.-]+\.png$/.test(row.screenshot),
      )
      return {
        ...base,
        ...task,
        assignment: assignment('assessment'),
        designReview: 'design-review ' + id + ' --revision ' + s.revision,
        submit,
        inspect: images
          .slice(0, 36)
          .map((row) => ({ key: row.key, path: join(reportDir(store, id, s.revision), row.screenshot!) })),
        total: images.length,
        more: 'report ' + id + ' --offset 36',
        checks: status.checked,
      }
    }
    case 'present':
      return { ...base, command: advance, assessment: status.critique }
    case 'direction':
    case 'handoff':
      return {
        ...base,
        command: 'watch ' + id + ' --cursor ' + base.cursor + ' --seconds 60',
        note: s.reviews[0]?.note,
      }
    case 'approved':
      return { ...base, command: 'handoff ' + id + ' --revision ' + s.revision + ' --out <new-folder>' }
    default:
      return base
  }
}

async function verify(store: Store, s: Summary) {
  const {
    project: { id },
    revision,
  } = s
  const baseline = s.history.find((h) => h.revision === revision)?.parent ?? undefined
  const qa = await runCheck(store, id, revision, [], baseline)
  const { runAudit } = await import('./audit.ts')
  const audit = await runAudit(store, { id, revision }, { peers: true })
  const simulations = await verifySimulations(store, id, revision)
  const ok = qa.ok && audit.ok && simulations?.passed !== false
  const issues: Inspection['issues'] = [
    ...(simulations?.issues ?? []),
    ...qa.findings.map((f) => ({ code: f.code, key: f.key, detail: f.message })),
    ...audit.findings
      .filter((f) => f.severity === 'error')
      .map((f) => ({ code: f.code, key: f.key, detail: f.evidence, repair: f.repair })),
    ...audit.findings
      .filter((f) => f.severity !== 'error')
      .map((f) => ({ code: f.code, key: f.key, detail: f.evidence, repair: f.repair })),
  ]
  const data: Inspection = {
    kind: 'verification',
    summary:
      qa.cases.length +
      ' states checked, ' +
      audit.rendered +
      ' audit views. ' +
      (simulations ? simulations.checks.length + ' task profiles. ' : '') +
      (ok && !qa.reviewBlocked ? 'Ready for visual critique.' : 'Resolve the blocking findings.'),
    ok,
    at: qa.at,
    cases: qa.cases.length,
    audited: audit.rendered,
    counts: audit.summary,
    ...(simulations && { simulations }),
    ...(audit.consistency && {
      consistency: {
        typography: audit.consistency.typography,
        measured: audit.consistency.measured,
        compared: audit.consistency.compared,
        unpaired: audit.consistency.unpaired,
        complete: audit.consistency.complete,
        total: audit.consistency.total,
        findings: audit.consistency.findings.map((f) => ({
          key: f.target.key,
          code: f.code,
          detail: f.evidence,
          repair: f.repair,
        })),
      },
    }),
    issues: issues.slice(0, 30),
  }
  const official = reportFor(store, id, revision)
  if (official?.at !== qa.at) throw Error('A newer check finished. Run again.')
  store.saveWork(id, revision, data, qa)
}
export async function workOperation(store: Store, op: string, input: unknown) {
  if (op === 'contribute') {
    const { id, revision, report } = z.strictObject(workOps.contribute[1]).parse(input)
    if (report.kind === 'assessment' && report.blind) {
      const { verifyArtReport } = await import('./art-review.ts')
      verifyArtReport(store, id, revision, report)
    }
    const saved = store.saveWork(id, revision, report, reportFor(store, id, revision))
    return { saved: saved.id, ...packet(store, id) }
  }
  if (op === 'journal') {
    const { id, revision, offset = 0, limit = 10, kind } = z.strictObject(workOps.journal[1]).parse(input)
    const items = store.summary(id, revision).work.filter((w) => !kind || w.data.kind === kind)
    return { total: items.length, offset, items: items.slice(offset, offset + limit) }
  }
  if (op === 'watch') {
    const { id, cursor, seconds = 30 } = z.strictObject(workOps.watch[1]).parse(input)
    const until = Date.now() + seconds * 1000
    let view = packet(store, id)
    const start = cursor ?? view.cursor
    while (start === view.cursor && Date.now() < until) {
      await pause(Math.min(750, until - Date.now()))
      view = packet(store, id)
    }
    return { ...view, changed: start !== view.cursor }
  }
  const { id, revision, mode, note } = z.strictObject(workOps.run[1]).parse(input)
  if (mode !== 'advance') return packet(store, id, revision)
  const s = store.summary(id)
  if (!revision || revision !== s.revision)
    throw Error('Advance requires the current --revision. Resume first.')
  const report = reportFor(store, id, revision)
  const status = progress(s, report)
  if (status.phase === 'verify') await verify(store, s)
  else if (status.phase === 'present' && status.assessmentId) {
    store.presentWork(id, revision, status.assessmentId, note ?? status.critique!.summary, report)
  }
  return packet(store, id)
}
