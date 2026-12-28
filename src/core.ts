import { tasteOps, tasteOperation } from './taste.ts'
import { consistencyOps, consistencyOperation } from './consistency.ts'
import { studiesOps, studiesOperation } from './studies.ts'
import { simulationOps, simulationOperation } from './simulation.ts'
import { artOps, artReview } from './art-review.ts'
import { proposalOps, proposalOperation } from './proposals.ts'
import { libraryRequest, manageLibrary } from './design-library.ts'
import { reportFor, reportDir, runId, saveImage } from './reports.ts'
export { reportFor, reportDir } from './reports.ts'
import { referenceOps, referenceOperation } from './references.ts'
import { showProject } from './desktop.ts'
import { queryCanvas } from './canvas-query.ts'
import { studioOps, studioOperation } from './studio-ops.ts'
import { motionOps, motionOperation } from './motion.ts'
import { mediaOps, mediaOperation } from './media-commands.ts'
import { mediaEntries } from './media-store.ts'
import { byRecent, matchingCards, projectCards, projectRecord } from './project-cards.ts'
import { auditOps, auditOperation } from './audit.ts'
import { syncOps, syncOperation } from './sync.ts'
import { workOps, contribution } from './work-journal.ts'
import { workOperation } from './conductor.ts'
import { progress } from './pipeline.ts'
import { fdlOps, fdlOperation, patchFdlSource, setFdlPages } from './fdl.ts'
import { assetOps, assetOperation } from './assets.ts'
import { creative, creativeInput } from './creative.ts'
import { readFileSync, mkdirSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { Source, Target, Project } from './types.ts'
import type { Summary, Coverage } from './store-types.ts'
import type { Store } from './store.ts'
import {
  readSource,
  slug,
  revision,
  exportSource,
  schema,
  sourceFrom,
  targetSchema,
  stateKey,
  designPageSchema,
} from './validate.ts'

import { focusInput, context, why, impact, critique, designSystem } from './intelligence-query.ts'
import { readiness } from './intelligence.ts'
import { editsSchema, patchSource } from './language.ts'
import { briefInput, workingBrief } from './language-brief.ts'

import { libraryRoot, desktopRevision, desktopSync, inbox, inboxId } from './desktop.ts'
export const base = resolve(import.meta.dirname, '..')
export const dataRoot = libraryRoot(base)
export const keyOf = (screen: string, state: string) => screen + '/' + state
export function describe(p: Project, key: string) {
  const [sid, st] = key.split('/')
  const screen = p.screens.find((a) => a.id === sid)
  const state = screen?.states.find((a) => a.id === st)
  if (!screen || !state) throw Error('Unknown screen/state ' + key)
  const direction = p.directions.find((d) => d.id === screen.direction)!
  return { screen, state, direction }
}
export const allKeys = (p: Project) => p.screens.flatMap((s) => s.states.map((st) => keyOf(s.id, st.id)))
export function coverageTotals(rows: Coverage[]) {
  const ret: Record<string, Record<string, number>> = Object.create(null)
  for (const row of rows) {
    const counts = (ret[row.platform] ??= {
      required: 0,
      passed: 0,
      failed: 0,
      missing: 0,
      linked: 0,
      unknown: 0,
      stale: 0,
      excluded: 0,
    })
    counts[row.status]++
    if (row.status !== 'excluded') counts.required++
  }
  return ret
}
export function resume(r: Summary) {
  const { project: p, revision, latest, selected, comments, approvals, reviews, history, handoffApproved } = r
  const ids = new Set(p.screens.filter((s) => !selected || s.direction === selected).map((s) => s.id))
  const open = comments.filter((c) => !c.resolved)
  const review = reviews.find((x) => x.revision === revision)
  const next =
    revision !== latest
      ? 'Inspect history only. Resume latest to edit.'
      : open.length
        ? 'Read pending comments before revising.'
        : !selected
          ? p.directions.length === 1 && p.directions[0].id === 'discovery'
            ? 'Resolve discovery questions, then replace the working brief with testable directions.'
            : 'Present directions for a creative decision.'
          : handoffApproved
            ? 'Approved for handoff. Inspect implementation gaps.'
            : review
              ? 'Review requested. Await the reviewer.'
              : 'Expand or check the selected design, then request review.'
  return {
    id: p.id,
    name: p.name,
    brief: p.brief,
    product: p.product && {
      mode: p.product.mode,
      audience: p.product.audience,
      outcome: p.product.outcome,
      thesis: p.product.thesis,
      questions: p.product.questions,
      requirements: p.product.requirements?.length ?? 0,
      briefReady: readiness(p).ready,
    },
    revision,
    latest,
    selected,
    handoffApproved,
    directions: p.directions.map(({ id, name, start, rationale, recommended }) => ({
      id,
      name,
      start,
      rationale,
      recommended,
    })),
    decisions: p.decisions,
    scenarios: p.scenarios,
    screens: p.screens.length,
    states: allKeys(p).length,
    canvas: { command: 'pages ' + p.id, authoredPages: p.pages?.length ?? 0 },
    designSystem: {
      command: 'system ' + p.id,
      componentGuides: Object.keys(p.library?.components ?? {}).length,
      tokenGuides: Object.keys(p.library?.tokens ?? {}).length,
      patterns: p.library?.patterns?.length ?? 0,
    },
    coverage: coverageTotals(r.coverage.filter((x) => ids.has(x.key.split('/')[0]))),
    pending: open.length,
    comments: open
      .slice(0, 8)
      .map(({ id, body, anchor, revision, stale }) => ({ id, body, anchor, revision, stale })),
    approvals: approvals.slice(0, 3),
    latestReview: review,
    changes: history.slice(0, 3).map((x) => ({ ...x, changed: x.changed.slice(0, 12) })),
    next,
  }
}
import { preflight } from './preflight.ts'
export { preflight } from './preflight.ts'
export async function runCheck(
  store: Store,
  id: string,
  rev: string,
  targets: Target[],
  baseline?: string,
  force = false,
) {
  const { check } = await import('./qa.ts')
  const directory = reportDir(store, id, rev)
  const source = store.source(id, rev)
  for (const t of targets) describe(source.project, targetSchema.parse(t).key)
  const prev = baseline ? store.source(id, revision.parse(baseline)) : undefined
  mkdirSync(directory, { recursive: true })
  const cache = join(store.root, 'cache', id)
  const result = await check(source, targets, cache, { baseline: prev, force, selective: !!prev })
  const local = (path?: string) => saveImage(directory, cache, path)
  const cases = result.cases.map((c) => ({ ...c, screenshot: local(c.screenshot), diff: local(c.diff) }))
  return store.publishCheck(id, {
    ...result,
    cases,
    baseline,
    revision: rev,
    scope: targets.length ? 'subset' : baseline ? 'affected' : 'all',
  })
}
const common = { id: slug, revision: revision.optional() }
const write = { id: slug, revision }
const note = z.string().min(1).max(6000)
const page = {
  offset: z.number().int().nonnegative().optional(),
  limit: z.number().int().min(1).max(100).optional(),
}
const request = z
  .string()
  .regex(/^[a-zA-Z0-9_-]{1,100}$/)
  .optional()
const canvasTarget = {
  page: z.string().min(1).max(100).optional(),
  key: stateKey.optional(),
}
export const ops = {
  ...proposalOps,
  ...artOps,
  ...tasteOps,
  patterns: [
    'Group the current research by task stage. Compare observed behavior, assumptions, adaptations and tests.',
    common,
  ],
  ...consistencyOps,
  ...studiesOps,
  ...simulationOps,
  library: [
    'Catalog, inspect, preview or adopt a versioned library from the local workspace.',
    { ...write, spec: libraryRequest },
  ],
  show: [
    'Focus the current revision in the studio. Optionally select a canvas page and frame. No approvals are recorded.',
    { ...write, ...canvasTarget, window: z.string().uuid().optional() },
  ],
  pages: [
    'List canvas pages. Supply a page ID to inspect its frames or a state key to find the pages containing it.',
    { ...common, ...canvasTarget, ...page },
  ],
  'set-pages': [
    'Replace the authored pages in this revision. Preserve every page to keep. Generated and reviewer pages are separate.',
    {
      ...write,
      pages: z.array(designPageSchema),
      message: note,
      request,
      mode: z.enum(['preview', 'apply']).optional(),
    },
  ],
  ...referenceOps,
  ...studioOps,
  ...motionOps,
  ...mediaOps,
  ...auditOps,
  ...syncOps,
  ...workOps,
  ...fdlOps,
  ...assetOps,
  generate: ['Create a local palette, type scale, motion, SVG icon or illustration.', creativeInput],
  inbox: [
    'List saved human briefs or retrieve a specific brief by --ticket.',
    { ticket: inboxId.optional(), ...page },
  ],
  begin: [
    'Start a versioned discovery project from a saved brief. The brief stays in the inbox.',
    { id: slug, ticket: inboxId },
  ],
  'desktop-sync': ['Rebuild local desktop previews for a project or all projects.', { id: slug.optional() }],
  projects: [
    'Find local apps, graphics and motion videos by name, ID or exact key (app:ID or media:ID). Use the returned id with pages for apps or media-read for graphics and motion.',
    { type: z.enum(['app', 'graphic', 'motion']).optional(), query: z.string().max(300).optional(), ...page },
  ],
  list: ['List local app projects and current revisions.', {}],
  schema: ['Get the manifest JSON schema and authoring contract.', {}],
  brief: [
    'Create a working discovery brief. Separate platform names with commas.',
    { ...briefInput, request },
  ],
  system: [
    'Inspect design rules, token values, declared component use, states, patterns, decisions and documentation gaps. Filter by component for the full guide.',
    { ...common, ...focusInput, ...page },
  ],
  context: [
    'Get a compact page of task context, rationale, feedback and coverage. Filters intersect.',
    { ...common, ...focusInput, ...page },
  ],
  why: [
    'Trace the documented decisions, assumptions, feedback and history behind one state.',
    { ...common, key: stateKey },
  ],
  impact: [
    'Count states and neighboring transitions affected by a proposed component, requirement or token change.',
    { ...common, ...focusInput, ...page },
  ],
  critique: [
    'Check planning gaps, latest preview coverage and unresolved feedback before review.',
    { ...common, ...page },
  ],
  'design-review': [
    'Plan a blind visual review from saved previews. Group identical pixels, prioritize journeys and setbacks, and inspect coverage and capture settings. No rendering or approval.',
    { ...common, ...page, run: runId.optional() },
  ],
  patch: [
    'Apply typed design edits to this exact revision, with optional code files. Use preview mode for a dry run.',
    {
      ...write,
      message: note,
      request,
      edits: editsSchema,
      files: z.record(z.string(), z.string()).optional(),
      mode: z.enum(['preview', 'apply']).optional(),
      reopen: z.boolean().optional(),
    },
  ],
  resume: ['Get a compact brief, coverage, open feedback and next creative checkpoint.', common],
  inspect: [
    'Read one state and its context or a filtered page of the screen catalog.',
    {
      ...common,
      key: z.string().optional(),
      flow: z.string().optional(),
      direction: slug.optional(),
      component: slug.optional(),
      ...page,
    },
  ],
  feedback: ['Read queued and resolved comments and replies.', { ...common, ...page }],
  history: ['Read a page of revision history.', { ...common, ...page }],
  coverage: [
    'Inspect implementation evidence by state or platform.',
    {
      ...common,
      ...page,
      key: z.string().optional(),
      platform: z.string().optional(),
      status: z.string().optional(),
    },
  ],
  read: [
    'Read project file names or the text of one source file.',
    { ...common, file: z.string().optional() },
  ],
  create: [
    'Create a project from a source folder, or a map of UTF-8 files.',
    { from: z.string().optional(), files: z.record(z.string(), z.string()).optional(), request },
  ],
  propose: [
    'Publish a validated new draft against the exact base revision. Pass a complete folder or an edited file map. Set reopen for a new creative checkpoint.',
    {
      ...write,
      reopen: z.boolean().optional(),
      from: z.string().optional(),
      files: z.record(z.string(), z.string().nullable()).optional(),
      message: note,
      request,
    },
  ],
  restore: ['Restore an earlier revision as a new draft.', { ...write, to: revision, request }],
  checkout: ['Copy project source into a new directory for drafting.', { ...common, out: z.string() }],
  review: ['Request human review of an exact revision.', { ...write, note }],
  reply: [
    'Reply to a thread with an explanation and optionally resolve it.',
    { ...write, comment: z.string(), note, resolve: z.boolean().optional() },
  ],
  check: [
    'Render and test named states or all states. Optional baseline compares affected states.',
    {
      ...common,
      targets: z.array(targetSchema).optional(),
      baseline: revision.optional(),
      force: z.boolean().optional(),
    },
  ],
  observe: [
    'Measure the live prototype after a prefix of its scripted steps. Focus on an element by data-id or CSS selector.',
    {
      ...common,
      ...targetSchema.shape,
      steps: z.number().int().min(0).max(100).optional(),
      element: z.string().trim().min(1).max(500).optional(),
      limit: page.limit,
    },
  ],
  snapshot: [
    'Get a checked preview image for a screen/state, optionally a pixel comparison.',
    {
      ...common,
      key: z.string(),
      index: z.number().int().nonnegative().optional(),
      kind: z.enum(['screenshot', 'diff']).optional(),
      run: runId.optional(),
    },
  ],
  report: [
    'Read the current review evidence and run history, or a saved QA run by its run UUID.',
    { ...common, ...page, run: runId.optional() },
  ],
  record: [
    'Import observed app evidence. Do not infer app tests from preview results.',
    {
      ...write,
      rows: z
        .array(
          z.object({
            key: z.string(),
            platform: z.string(),
            kind: z.enum(['link', 'behavior', 'visual', 'release']),
            status: z.enum(['linked', 'passed', 'failed', 'missing', 'stale', 'excluded']),
            artifact: z.string(),
            build: z.string(),
            environment: z.string().optional(),
            note: z.string().optional(),
            at: z.string().optional(),
            image: z.string().optional(),
          }),
        )
        .min(1),
    },
  ],
  handoff: [
    'Export for trusted developers only. Includes source, alternative designs and revision evidence. Use Client review in the studio for selected images.',
    { ...write, out: z.string() },
  ],
  backup: [
    'Back up one project with its source, history, feedback and evidence.',
    { id: slug, out: z.string() },
  ],
  recover: ['Recover a project into an empty slot from backup.', { from: z.string() }],
} as const
export type Operation = keyof typeof ops
export async function execute(
  store: Store,
  op: Operation,
  input: unknown,
  access: (s: string) => string = resolve,
) {
  const result = await executeOperation(store, op, input, access)
  if (
    result &&
    typeof result === 'object' &&
    'id' in result &&
    'revision' in result &&
    typeof result.id === 'string' &&
    typeof result.revision === 'string'
  ) {
    try {
      if (op === 'recover') await desktopSync(store, result.id)
      else if (['begin', 'brief', 'create', 'propose', 'restore', 'patch', 'set-pages'].includes(op))
        await desktopRevision(store, result.id, result.revision)
    } catch (e) {
      return { ...result, desktopWarning: 'Design saved. Run desktop-sync to repair previews. ' + String(e) }
    }
  }
  return result
}
async function executeOperation(
  store: Store,
  op: Operation,
  input: unknown,
  access: (s: string) => string = resolve,
) {
  if (!Object.hasOwn(ops, op)) throw Error('Unknown operation ' + op)
  const a: any = z.strictObject(ops[op][1]).parse(input)
  const { id, revision: rev } = a
  const select = <T>(items: T[]) => ({
    total: items.length,
    offset: a.offset ?? 0,
    items: items.slice(a.offset ?? 0, (a.offset ?? 0) + (a.limit ?? 24)),
  })
  if (Object.hasOwn(simulationOps, op)) return simulationOperation(store, op, a)
  if (Object.hasOwn(studiesOps, op)) return studiesOperation(store, op, a, access)
  if (Object.hasOwn(consistencyOps, op)) return consistencyOperation(store, op, a)
  if (Object.hasOwn(tasteOps, op)) return tasteOperation(store, op, a)
  if (op === 'art-review') return artReview(store, a, access)
  if (Object.hasOwn(proposalOps, op)) return proposalOperation(store, op, a)
  if (op === 'library') return manageLibrary(store, id, rev, a.spec)
  if (op === 'show') return showProject(store, id, rev, a.page, a.key, a.window)
  if (op === 'pages') return queryCanvas(store.summary(id, rev), a)
  if (Object.hasOwn(referenceOps, op)) return referenceOperation(store, op, a, access)
  if (Object.hasOwn(studioOps, op)) return studioOperation(store, op, a, access)
  if (Object.hasOwn(motionOps, op)) return motionOperation(store, op, a, access)
  if (Object.hasOwn(mediaOps, op)) return mediaOperation(store, op, a, access)
  if (Object.hasOwn(auditOps, op)) return auditOperation(store, op, a, access)
  if (Object.hasOwn(syncOps, op)) return syncOperation(store, op, a, access)
  if (Object.hasOwn(workOps, op)) return workOperation(store, op, a)
  if (Object.hasOwn(fdlOps, op)) return fdlOperation(store, op, a, access)
  if (Object.hasOwn(assetOps, op)) return assetOperation(store, op, a, access)
  switch (op) {
    case 'generate':
      return creative(a)
    case 'inbox':
      return select(inbox(store, a.ticket))
    case 'desktop-sync':
      return desktopSync(store, id)
    case 'begin': {
      const ticket = inbox(store, a.ticket)[0]
      if (!ticket) throw Error('Unknown brief')
      const args = z.strictObject(briefInput).parse({
        id,
        role: ticket.role,
        baseline: ticket.baseline,
        preserve: ticket.preserve,
        focus: ticket.focus,
        task: ticket.task,
        name: ticket.name,
        platforms: ticket.platforms.join(','),
        mode: ticket.mode,
      })
      const draft = workingBrief(args)
      return store.beginTicket(draft, ticket.id, await preflight(draft))
    }
    case 'projects': {
      const apps = !a.type || a.type === 'app' ? store.home({ covers: false }) : []
      const media = a.type === 'app' ? [] : mediaEntries(store.root)
      const matches = matchingCards(projectCards(apps, media), a.type ?? 'all', a.query ?? '')
      const page = select(matches.sort(byRecent))
      return { ...page, items: page.items.map(projectRecord) }
    }
    case 'list':
      return store.list()
    case 'schema':
      return {
        manifest: z.toJSONSchema(schema),
        edits: z.toJSONSchema(editsSchema),
        contributions: z.toJSONSchema(contribution),
        props: readFileSync(join(base, 'src/types.ts'), 'utf8'),
        entry:
          'App.tsx default React export. Use data-id for anchors. Screen/state keys have the form screen-id/state-id.',
      }
    case 'brief': {
      const draft = workingBrief(a)
      return store.create(draft, a.request ?? randomUUID(), await preflight(draft))
    }
    case 'set-pages':
    case 'patch': {
      const original = store.source(id, rev)
      const fdl = original.files['design.fdl.json']
      let draft: Source
      if (op === 'set-pages') {
        draft = fdl
          ? setFdlPages(original, a.pages)
          : sourceFrom({
              ...original.files,
              'project.json': Buffer.from(
                JSON.stringify({ ...original.project, pages: a.pages }, null, 2) + '\n',
              ),
            })
      } else {
        draft = fdl ? patchFdlSource(original, a.edits, a.files) : patchSource(original, a.edits, a.files)
      }
      const signatures = await preflight(draft)
      if (a.mode === 'preview') {
        const before = await preflight(original)
        const affected = [...signatures].filter(([key, hash]) => before.get(key) !== hash).map(([key]) => key)
        return {
          id,
          base: rev,
          preview: true,
          affected,
          readiness: readiness(draft.project),
          ...(op === 'set-pages' && {
            pages: draft.project.pages?.map((p) => ({ id: p.id, name: p.name, frames: p.frames.length })),
          }),
        }
      }
      return store.propose(id, rev, draft, a.message, a.request ?? randomUUID(), signatures, a.reopen)
    }
    case 'create':
    case 'propose': {
      if (!!a.from === !!a.files) throw Error('Provide one of --from or --files')
      let src: Source
      if (a.from) src = readSource(access(a.from))
      else {
        const files = Object.assign(Object.create(null), op === 'propose' ? store.source(id, rev).files : {})
        for (const [key, data] of Object.entries(a.files)) {
          if (data === null) delete files[key]
          else files[key] = Buffer.from(String(data))
        }
        src = sourceFrom(files)
      }
      const signatures = await preflight(src)
      return op === 'create'
        ? store.create(src, a.request || randomUUID(), signatures)
        : store.propose(id, rev, src, a.message, a.request || randomUUID(), signatures, a.reopen)
    }
    case 'recover':
      return store.recover(access(a.from))
    case 'backup':
      return store.backup(id, access(a.out))
    case 'checkout':
      return { path: exportSource(store.source(id, rev), access(a.out)) }
    case 'restore':
      return store.restore(id, rev, a.to, a.request || randomUUID())
    case 'review':
      return store.requestReview(id, rev, a.note)
    case 'reply':
      return store.reply(id, a.comment, rev, a.note, !!a.resolve)
    case 'record': {
      const entries = a.rows.map(({ image, ...e }: any) =>
        image ? { ...e, asset: readFileSync(access(image)) } : e,
      )
      return store.record(id, rev, entries)
    }
    case 'handoff':
      return store.handoff(id, rev, access(a.out))
    case 'read': {
      const { files } = store.source(id, rev)
      if (!a.file) return Object.keys(files)
      if (!Object.hasOwn(files, a.file) || !/[.](?:tsx?|jsx?|md|txt|css|json|svg)$/.test(a.file))
        throw Error('Select a known text source')
      return files[a.file].toString('utf8')
    }
  }
  const s = store.summary(id, rev)
  const p = s.project
  switch (op) {
    case 'system':
      return designSystem(s, a)
    case 'context':
      return context(s, a, reportFor(store, id, s.revision))
    case 'impact':
      return impact(s, a)
    case 'why':
      return why(s, a.key)
    case 'critique':
      return critique(s, a, reportFor(store, id, s.revision))
    case 'patterns': {
      const { referencePatterns } = await import('./patterns.ts')
      return referencePatterns(s)
    }
    case 'design-review': {
      const { designReview } = await import('./design-review.ts')
      return designReview(store, s, a)
    }
    case 'resume': {
      const current = progress(s, reportFor(store, id, s.revision))
      return {
        ...resume(s),
        workflow: { phase: current.phase, next: current.description, command: 'run ' + id },
      }
    }
    case 'history':
      return select(s.history)
    case 'feedback':
      return select(s.comments)
    case 'coverage':
      return select(
        s.coverage.filter(
          (c) =>
            (!a.key || c.key === a.key) &&
            (!a.platform || a.platform === c.platform) &&
            (!a.status || a.status === c.status),
        ),
      )
    case 'observe': {
      const { id, revision, steps, element, limit, ...target } = a
      const { observe } = await import('./perception.ts')
      const observation = await observe(store.source(id, revision ?? s.revision), target, {
        steps,
        element,
        limit,
      })
      return { revision: s.revision, ...observation }
    }
    case 'snapshot': {
      describe(p, a.key)
      const saved = reportFor(store, id, s.revision, a.run)
      const row = saved?.cases.filter((r: Target) => r.key === a.key)[a.index ?? 0]
      const file = row?.[a.kind || 'screenshot']
      if (!file || !/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*[.]png$/.test(file))
        throw Error('No matching image. Run check with this target first.')
      return {
        key: row.key,
        revision: s.revision,
        target: row.target,
        path: join(reportDir(store, id, s.revision), file),
      }
    }
    case 'inspect': {
      if (!a.key)
        return select(
          p.screens.filter(
            (d) =>
              (!a.direction || d.direction === a.direction) &&
              (!a.flow || d.flow === a.flow) &&
              (!a.component || d.components?.includes(a.component)),
          ),
        )
      const { screen, state, direction } = describe(p, a.key)
      const report = reportFor(store, id, s.revision)
      const preview = report
        ? {
            directory: reportDir(store, id, s.revision),
            cases: report.cases.filter((r: Target) => r.key === a.key),
            findings: report.findings.filter((r: Target) => r.key === a.key),
          }
        : undefined
      return {
        preview,
        screen: { ...screen, states: screen.states.map((s) => s.id) },
        state,
        direction,
        system: p.system,
        decisions: p.decisions,
        comments: s.comments.filter((c) => c.anchor.key === a.key),
        coverage: s.coverage.filter((c) => c.key === a.key),
      }
    }
    case 'check':
    case 'report': {
      const report =
        op === 'check'
          ? await runCheck(store, id, s.revision, a.targets ?? [], a.baseline, !!a.force)
          : reportFor(store, id, s.revision, a.run)
      if (!report) return { checked: false }
      const { cases, findings, groups, affected, removed, runs, regressions, supplemental, ...rest } = report
      return {
        ...rest,
        directory: reportDir(store, id, s.revision),
        ...(runs
          ? {
              runs: select(runs),
              regressions: select(regressions ?? []),
              supplemental: select(supplemental ?? []),
            }
          : {}),
        cases: select(cases),
        findings: select(findings),
        groups: select(groups),
        affected: select(affected),
        removed: select(removed),
      }
    }
  }
}
