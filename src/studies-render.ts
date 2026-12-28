import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PNG } from 'pngjs'
import { check, type Finding } from './qa.ts'
import { compare, measure, measureReferences } from './references.ts'
import { resolveTarget } from './render.ts'
import { digest, publishDirectory, writeFiles } from './store-history.ts'
import { playBoard } from './studies-play.ts'
import { makeArt } from './studies-art.ts'
import { compareStudies, studyBoard } from './studies-report.ts'
import type { Candidate, StudyRequest } from './studies.ts'
import type { Files, Source, Target } from './types.ts'

const modes = ['task', 'recovery'] as const
type Mode = (typeof modes)[number]
type References = Awaited<ReturnType<typeof measureReferences>>
type Capture = {
  image: string
  measurement: ReturnType<typeof measure>
  comparisons: { source: number; evidence: ReturnType<typeof compare> }[]
}
export type Result = {
  candidate: Candidate
  captures: Partial<Record<Mode, Capture>>
  issues: Finding[]
  checked: Mode[]
  files: Files
}

// Each alternative gets a private, two-state manifest, without touching saved
// files, refinements, QA records or any other alternative's module graph.
function draft(base: Source, target: Target, request: StudyRequest, c: Candidate, art: Files) {
  const { screen, state, direction } = resolveTarget(base, target)
  const files: Files = {
    'Study.tsx': Buffer.from(c.tsx),
    'Study.css': Buffer.from(c.css ?? ''),
    'Study.fixture.json': Buffer.from(JSON.stringify(request.spec.fixture ?? {})),
    'Study.entry.tsx': Buffer.from(`
      import Candidate from './Study.tsx'
      import fixture from './Study.fixture.json'
      ${art['art.css'] ? "import './study-art/art.css'" : ''}
      import './Study.css'
      export default function Study(props) {
        const study = { mode: props.state, fixture, show: mode => props.go(props.screen, mode) }
        return <Candidate {...props} state={${JSON.stringify(state.id)}} study={study} />
      }
    `),
  }
  for (const [name, bytes] of Object.entries(art)) files['study-art/' + name] = bytes
  for (const path of Object.keys(files))
    if (Object.hasOwn(base.files, path)) throw Error('Reserved study path already exists in project ' + path)
  const source: Source = {
    project: {
      ...base.project,
      directions: [{ ...direction, start: screen.id + '/task' }],
      screens: [
        {
          id: screen.id,
          direction: direction.id,
          name: screen.name,
          flow: screen.flow,
          entry: 'Study.entry.tsx',
          states: modes.map((id) => ({ id, name: id, goal: request.spec[id], steps: c.steps?.[id] })),
        },
      ],
    },
    files: { ...base.files, ...files },
  }
  return { source, files, views: modes.map((id) => ({ ...target, key: screen.id + '/' + id })) }
}

async function study(
  base: Source,
  target: Required<Target>,
  request: StudyRequest,
  references: References,
  candidate: Candidate,
  index: number,
  play?: ReturnType<typeof playBoard>,
): Promise<Result> {
  const result: Result = { candidate, captures: {}, issues: [], checked: [], files: {} }
  const scratch = mkdtempSync(join(tmpdir(), 'forma-study-'))
  try {
    const { direction } = resolveTarget(base, target)
    const art = makeArt(base.project, request.revision, direction.id, candidate.art, scratch)
    const { source, files, views } = draft(base, target, request, candidate, art)
    result.files = files
    const run = await check(source, views, join(scratch, 'qa'))
    result.issues = run.findings
    for (const [index, row] of run.cases.entries()) {
      if (!row.screenshot) continue
      const mode = modes[index]
      const image = mode + '.png'
      const bytes = readFileSync(row.screenshot)
      const measurement = measure(PNG.sync.read(bytes), digest(bytes))
      const comparisons = references.flatMap((ref, source) =>
        (request.sources?.[source].mode ?? 'task') === mode
          ? [{ source, evidence: compare(measurement, ref.measurement) }]
          : [],
      )
      result.files[image] = bytes
      result.captures[mode] = { image, measurement, comparisons }
      const steps = candidate.steps?.[mode] ?? []
      const action = steps.findIndex((s) => s.click || s.fill || s.press)
      if (row.status === 'passed' && action >= 0 && steps.slice(action).some((s) => s.expect))
        result.checked.push(mode)
    }
    const { task, recovery } = result.captures
    if (run.ok && task && recovery && task.measurement.pixels !== recovery.measurement.pixels)
      await play?.add(source, views, index)
  } catch (error) {
    result.issues.push({ code: 'study-error', message: String(error).slice(0, 1000) })
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
  return result
}

export async function runStudies(base: Source, request: StudyRequest, access: (s: string) => string) {
  const { id, revision, spec, out, sources, ...view } = request
  const { target } = resolveTarget(base, view)
  if (target.width * target.height * spec.candidates.length * modes.length > 48_000_000)
    throw Error('Use fewer candidates or a smaller viewport for a maximum of 48 megapixels per comparison')
  const references = await measureReferences(sources ?? [], access)
  const results: Result[] = []
  const player = spec.interactive ? playBoard(spec, target) : undefined
  for (const [index, candidate] of spec.candidates.entries())
    results.push(await study(base, target, request, references, candidate, index, player))
  const play = player?.finish()

  const report = prepareReport(request, target, references, results)
  const { shortlist, candidates } = report
  return publishDirectory(out, (stage) => {
    for (const [i, result] of results.entries()) writeFiles(join(stage, candidates[i].folder), result.files)
    writeFiles(stage, {
      'report.json': Buffer.from(JSON.stringify(report, null, 2) + '\n'),
      'index.html': Buffer.from(studyBoard(report)),
      ...(play?.html && { 'play.html': play.html }),
    })
    return {
      id,
      revision,
      target,
      board: join(out, 'index.html'),
      ...(play?.html && { play: join(out, 'play.html') }),
      ...(play?.warning && { playWarning: play.warning }),
      report: join(out, 'report.json'),
      shortlist,
      candidates: candidates.map(({ id, label, images, checked, issues, decision, kit }) => ({
        id,
        label,
        checked,
        decision,
        issues: issues.slice(0, 4),
        issueCount: issues.length,
        images: Object.fromEntries(
          Object.entries(images).map(([mode, image]) => [mode, join(out, image.path)]),
        ),
        kit: kit && join(out, kit),
        closestReference: Object.entries(images)
          .flatMap(([mode, shot]) =>
            shot.comparisons.map(({ source, evidence }) => ({
              source,
              mode,
              samePixels: evidence.samePixels,
              compositionOverlap: evidence.compositionOverlap,
              similarAspect: evidence.similarAspect,
              next: evidence.next,
            })),
          )
          .sort(
            (a, b) =>
              Number(b.samePixels) - Number(a.samePixels) ||
              Number(b.similarAspect) - Number(a.similarAspect) ||
              (b.compositionOverlap ?? -1) - (a.compositionOverlap ?? -1),
          )[0],
      })),
      references: references.length,
      limitations: report.limitations,
    }
  })
}

function prepareReport(
  { id, revision, spec, sources }: StudyRequest,
  target: Required<Target>,
  references: References,
  results: Result[],
) {
  const { pairs, shortlist, decisions } = compareStudies(results, spec.shortlist ?? 3)
  const candidates = results.map(({ candidate, issues, captures, checked, files }, i) => {
    const folder = 'study-' + candidate.id
    const images: Partial<
      Record<
        Mode,
        {
          path: string
          design: Capture['measurement']['view']
          comparisons: Capture['comparisons']
        }
      >
    > = {}
    for (const mode of modes) {
      const shot = captures[mode]
      if (shot)
        images[mode] = {
          path: join(folder, shot.image),
          design: shot.measurement.view,
          comparisons: shot.comparisons,
        }
    }
    return {
      id: candidate.id,
      label: String.fromCharCode(65 + i),
      idea: candidate.idea,
      tradeoff: candidate.tradeoff,
      folder,
      images,
      checked,
      issues,
      decision: decisions.get(candidate.id)!,
      steps: candidate.steps,
      art: candidate.art,
      kit: files['study-art/brand/preview.html'] ? join(folder, 'study-art/brand/preview.html') : undefined,
    }
  })
  return {
    version: 1,
    id,
    revision,
    target,
    task: spec.task,
    recovery: spec.recovery,
    fixtureSha256: digest(JSON.stringify(spec.fixture ?? {})),
    sources: references.map(({ metadata, measurement }, i) => ({
      supplied: { ...metadata, mode: sources?.[i].mode ?? 'task' },
      reference: measurement.view,
    })),
    candidates,
    pairs,
    shortlist,
    limitations: [
      'The shortlist prioritizes verified actions and distinct compositions. Review every tradeoff and verify whether the shared data was used.',
      'Screenshots show the initial state at reduced motion. Only supplied steps exercise behavior. Labels, rights and source notes are unverified.',
      'Edge and color overlap cannot establish originality, quality or usability. No selection or project change was recorded.',
    ],
  }
}
export type StudyReport = ReturnType<typeof prepareReport>
