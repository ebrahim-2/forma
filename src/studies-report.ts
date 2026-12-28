import { compare } from './references.ts'
import type { Result, StudyReport } from './studies-render.ts'

type Pair = {
  a: string
  b: string
  task: ReturnType<typeof compare>
  recovery: ReturnType<typeof compare>
}

export function compareStudies(results: Result[], limit: number) {
  const pairs: Pair[] = []
  const decisions = new Map<string, string>()
  for (const [i, { candidate, captures, issues }] of results.entries()) {
    const { id } = candidate
    const { task, recovery } = captures
    if (!task || !recovery) {
      decisions.set(id, 'Repair the missing render and repeat both states.')
      continue
    }
    if (issues.length) decisions.set(id, 'Resolve reported issues before comparing this candidate.')
    else if (compare(task.measurement, recovery.measurement).samePixels)
      decisions.set(id, 'Task and setback look identical. Make the recovery visible.')
    else if (![task, recovery].every((shot) => shot.measurement.view.edgeDensity > 0))
      decisions.set(id, 'No visible detail detected in one view. Check the render at full size.')
    else if ([task, recovery].some((shot) => shot.comparisons.some((r) => r.evidence.samePixels)))
      decisions.set(id, 'A supplied reference matches exactly. Verify provenance and explore an alternative.')
    for (const prior of results.slice(0, i)) {
      if (!prior.captures.task || !prior.captures.recovery) continue
      pairs.push({
        a: prior.candidate.id,
        b: id,
        task: compare(prior.captures.task.measurement, task.measurement),
        recovery: compare(prior.captures.recovery.measurement, recovery.measurement),
      })
    }
  }

  // Greedy farthest-first selection within each level of interaction evidence.
  // A diffuse or very sparse image carries no reliable composition information.
  const shortlist: string[] = []
  const overlap = (m: Pair['task']) => (m.samePixels ? 1 : (m.compositionOverlap ?? 0.5))
  while (shortlist.length < limit) {
    const choices = results.flatMap(({ candidate: { id }, checked }) => {
      if (decisions.has(id)) return []
      const related = pairs.filter(
        (p) => (p.a === id && shortlist.includes(p.b)) || (p.b === id && shortlist.includes(p.a)),
      )
      const twin = related.find((p) => overlap(p.task) >= 0.9 && overlap(p.recovery) >= 0.9)
      if (twin) {
        decisions.set(
          id,
          'Both compositions closely match ' +
            (twin.a === id ? twin.b : twin.a) +
            '. Compare interaction and hierarchy before keeping both.',
        )
        return []
      }
      const closest = Math.max(0, ...related.map((p) => (overlap(p.task) + overlap(p.recovery)) / 2))
      return [{ id, tested: checked.length, closest }]
    })
    const pick = choices.sort((a, b) => b.tested - a.tested || a.closest - b.closest)[0]
    if (!pick) break
    decisions.set(
      pick.id,
      'Compare further. Both states rendered. ' + pick.tested + '/2 have checked actions.',
    )
    shortlist.push(pick.id)
  }
  for (const { candidate } of results)
    if (!decisions.has(candidate.id)) decisions.set(candidate.id, 'Outside the requested shortlist size.')
  return { pairs, shortlist, decisions }
}

const escape = (v: string) => v.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const pct = (v: number | null) => (v === null ? 'Insufficient detail' : Math.round(v * 100) + '%')

export function studyBoard(report: StudyReport) {
  const { target, candidates, sources } = report
  const column = Math.min(740, Math.max(302, Math.round(target.width * Math.min(1, 600 / target.height))))
  const sheet = Math.min(1600, candidates.length * (column + 22) - 22)
  const frames = (mode: 'task' | 'recovery') =>
    candidates
      .map((c) => {
        const shot = c.images[mode]
        return `<figure><figcaption>${c.label}</figcaption>${
          shot
            ? `<a href="${shot.path}"><img alt="Study ${c.label}, ${mode}" src="${shot.path}"></a>`
            : '<p>Missing render</p>'
        }</figure>`
      })
      .join('')
  const rationale = candidates
    .map((c) => {
      const art = c.art
      const refs = Object.entries(c.images).flatMap(([mode, shot]) =>
        shot.comparisons.map(({ source, evidence }) => {
          const ref = sources[source].supplied
          return `<p>${mode} · ${escape(ref.product)} · ${pct(evidence.compositionOverlap)} edge overlap
        · ${pct(evidence.paletteOverlap)} color overlap<br>${escape(evidence.next)}</p>`
        }),
      )
      return `<article><h3>${c.label} / ${c.id}</h3>
      <p>${escape(c.idea)}</p><p>Tradeoff · ${escape(c.tradeoff)}</p>
      <p><strong>${escape(c.decision)}</strong></p>
      ${c.issues.map((f) => `<p>${escape(f.code)} · ${escape(f.message)}</p>`).join('')}
      ${refs.join('')}
      ${c.kit ? `<a href="${c.kit}">View icon, type and illustration proof</a>` : ''}
      ${
        art?.photo && c.images.task
          ? `<p>Photograph · ${escape(art.photo.subject)}<br>${escape(art.photo.shot)}<br>Avoid ${escape(art.photo.avoid)}</p>
        <img width="240" alt="Requested photographic focal point" src="${c.folder}/study-art/framing.svg">`
          : ''
      }
      ${art?.motion ? `<p>Motion · ${escape(art.motion.event)} · ${art.motion.durationMs}ms</p>` : ''}
    </article>`
    })
    .join('')
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'">
<title>Compare studies · ${report.id}</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f4f4f1;color:#202421;font:15px/1.5 system-ui,sans-serif}
main{padding:32px 40px}header,section,details{margin:0 auto;max-width:${sheet}px}
header{display:flex;align-items:baseline;justify-content:space-between;border-bottom:1px solid #cacbc8}
h1{font-size:26px;font-weight:550;letter-spacing:-.03em;margin:0 0 18px}
h2,h3,summary{font-size:16px;font-weight:600;margin:24px 0 14px}
small{color:#525850}p{margin:8px 0 16px;max-width:76ch;overflow-wrap:anywhere}
section{overflow-x:auto;padding-bottom:10px}section h2,section>p{position:sticky;left:0}
.row{display:grid;grid-template-columns:repeat(${candidates.length},${column}px);gap:22px;width:max-content}
figure{margin:0}figcaption{font:600 14px/2.5 ui-monospace,monospace}
figure img{width:100%;display:block;outline:1px solid #0001;box-shadow:0 5px 15px #15211b09}
details{border-top:1px solid #cacbc8;margin-top:24px}summary{cursor:pointer}
article{border-top:1px solid #cacbc8;padding-bottom:12px}a{color:#005743}
</style>
<main><header><h1>Compare studies</h1><small>${report.id} / ${target.key} · ${target.width} × ${target.height} · ${target.locale} · ${target.theme}</small></header>
<section><h2>01 &nbsp; Task</h2><p dir="auto">${escape(report.task)}</p><div class="row">${frames('task')}</div>
<h2>02 &nbsp; Setback</h2><p dir="auto">${escape(report.recovery)}</p><div class="row">${frames('recovery')}</div></section>
<details><summary>Reveal rationale, checks and suggested shortlist</summary>
<p>Suggested for another pass · ${report.shortlist.join(', ') || 'None yet'}</p>
${rationale}<a href="report.json">See all comparisons and provenance</a>
${report.limitations.map((note) => '<p>' + escape(note) + '</p>').join('')}</details></main></html>`
}
