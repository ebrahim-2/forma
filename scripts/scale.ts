import { arch, cpus, platform, release, totalmem } from 'node:os'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { check } from '../src/qa.ts'
import type { Project, Source } from '../src/types.ts'
import { sourceFrom } from '../src/validate.ts'

/** Fixed design corpus. One shared edit has 72 dependents, 20 visible
 * changes and two distinct exceptions to the recurring visual change. */
export function fixture(changed = false): Source {
  const team = (n: number) => 'team-' + String(n).padStart(3, '0')
  const project: Project = {
    id: 'scale-lab',
    name: 'Scale Lab',
    brief: 'Check a scheduling dashboard across 100 teams.',
    platforms: ['web'],
    directions: [
      {
        id: 'operations',
        name: 'Operations',
        rationale: 'Scan one roster at a time.',
        accent: '#1b6252',
        start: 'team-001/ready',
        tokens: { ink: '#172f2b' },
        width: 390,
        height: 640,
      },
    ],
    screens: Array.from({ length: 100 }, (_, n) => {
      const id = team(n + 1)
      return {
        id,
        name: 'Team ' + (n + 1),
        direction: 'operations',
        flow: 'Department ' + (Math.floor(n / 10) + 1),
        entry: n < 24 ? 'Review.tsx' : 'Roster.tsx',
        states: [
          {
            id: 'ready',
            name: 'Ready',
            goal: 'Review appointments',
            next: [
              { action: 'No bookings', to: id + '/empty' },
              { action: 'Connection lost', to: id + '/unavailable' },
              { action: 'Next team', to: team(n === 99 ? 1 : n + 2) + '/ready' },
            ],
          },
          {
            id: 'empty',
            name: 'Empty',
            goal: 'Look for bookings',
            next: [{ action: 'Reload', to: id + '/ready' }],
          },
          {
            id: 'unavailable',
            name: 'Unavailable',
            goal: 'Recover access',
            next: [{ action: 'Retry', to: id + '/ready' }],
          },
        ],
      }
    }),
  }
  const files = {
    'project.json': Buffer.from(JSON.stringify(project)),
    'Review.tsx': Buffer.from(`import {Board} from "./Board"; import {badge} from "./badge"
      export default function Review(props){return <Board {...props} badge={badge} />}`),
    'Roster.tsx': Buffer.from('export {Board as default} from "./Board"'),
    'badge.ts': Buffer.from(`export const badge="${changed ? '#833625' : '#20584a'}"`),
    'Board.tsx': Buffer.from(`import "./board.css"
      export function Board({screen,state,go,tokens,badge}){
        const n=Number(screen.split('-')[1])
        return <main style={{color:tokens.ink}}>
          <small>OPERATIONS / WEEK 08</small><h1>Team {n}</h1>
          {state==='ready' ? <>
            <p>Today's appointments</p>
            {n<=20 && badge && <span style={{background:badge}}>{n===19?'Coverage needed':n===20?'Review by 4pm':'On schedule'}</span>}
            <div><b>09:30</b> Team briefing</div><div><b>11:15</b> Planning</div>
            <button onClick={()=>go(screen,'empty')}>No bookings</button>
            <button onClick={()=>go(screen,'unavailable')}>Connection lost</button>
            <button onClick={()=>go('team-'+String(n%100+1).padStart(3,'0'))}>Next team</button>
          </> : <><p>{state==='empty'?'Nothing booked':'Connection lost'}</p>
             <button onClick={()=>go(screen)}>{state==='empty'?'Reload':'Retry'}</button></>}
        </main>
      }`),
    'board.css': Buffer.from(`body{background:#f5f5ef;font:16px system-ui}main{padding:32px}
      small{font-weight:bold}span{display:inline-block;padding:7px 16px;color:white;border-radius:80px;margin-bottom:24px}
      main div{padding:18px 0;border-bottom:1px solid #ccd1cc}b{margin-right:16px}
      button{color:white;background:#172f2b;margin-top:12px;border:none;border-radius:9px;display:block;padding:14px;width:100%;font:inherit}`),
  }
  return sourceFrom(files)
}

export async function scale(directory: string) {
  const before = fixture(),
    after = fixture(true)
  const dir = resolve(directory)
  mkdirSync(dir, { recursive: true })
  const timings: Record<string, number> = {}
  async function timed(name: string, source: Source, options: Parameters<typeof check>[3]) {
    const start = performance.now()
    const result = await check(source, [], dir, options)
    timings[name] = Math.round(performance.now() - start)
    console.error(
      name,
      timings[name] + 'ms',
      result.rendered + ' rendered',
      result.cached + ' cached',
      result.findings.length + ' findings',
    )
    assert.equal(result.cases.length, 300)
    assert(result.ok, JSON.stringify(result.findings.slice(0, 4)))
    return result
  }
  const original = await timed('baseline', before, { force: true })
  const selective = await timed('selective', after, { baseline: before, selective: true, force: true })
  assert.equal(selective.affected.length, 72)
  assert.equal(selective.rendered, 72)
  assert.equal(selective.cached, 228)
  assert.deepEqual(
    selective.groups.map((g) => g.keys.length).sort((a, b) => a - b),
    [1, 1, 18],
  )
  // Keep the hashes before a forced redraw could overwrite the PNG paths.
  const hashes = (data: typeof selective) =>
    data.cases.map((row) => ({ key: row.key, bytes: readFileSync(row.screenshot!), pixels: row.pixels ?? 0 }))
  const reference = hashes(selective)
  const full = await timed('full', after, { baseline: before, selective: false, force: true })
  assert.equal(full.rendered, 300)
  for (const [index, test] of hashes(full).entries()) {
    const ref = reference[index]
    assert(
      ref.key === test.key && ref.pixels === test.pixels && ref.bytes.equals(test.bytes),
      'Mismatch ' + test.key,
    )
  }
  assert.deepEqual(selective.groups, full.groups)
  const report = {
    at: new Date().toISOString(),
    environment: {
      platform: platform(),
      os: release(),
      arch: arch(),
      cpu: cpus()[0].model,
      cores: cpus().length,
      memoryGiB: Math.round(totalmem() / 2 ** 30),
      renderer: original.renderer,
      viewport: '390×640',
    },
    timingsMs: timings,
    screens: before.project.screens.length,
    states: original.cases.length,
    rendered: selective.rendered,
    reused: selective.cached,
    changed: full.cases.filter((c) => c.pixels).length,
    groupSizes: selective.groups.map((g) => g.keys.length),
    identicalToFull: true,
  }
  writeFileSync(join(dir, 'scale-report.json'), JSON.stringify(report, null, 2))
  return report
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  console.log(JSON.stringify(await scale(process.argv[2] ?? '.forma/scale'), null, 2))
}
