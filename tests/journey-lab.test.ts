import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Store } from '../src/store.ts'
import { sourceFrom } from '../src/validate.ts'
import { journeyLab } from '../src/journey-lab.ts'
import { simulateTasks, taskSchema } from '../src/simulation.ts'

function fixture(t: TestContext, code: string, states: string[], ids = ['east']) {
  const root = mkdtempSync(join(tmpdir(), 'forma-probes-'))
  t.after(() => rmSync(root, { force: true, recursive: true }))
  const store = new Store(root)
  const project = {
    id: 'warehouse',
    name: 'Warehouse',
    brief: 'Control shipment exceptions',
    platforms: ['web'],
    directions: ids.map((id) => ({
      id,
      name: id,
      rationale: id,
      accent: '#291712',
      start: id + '/' + states[0],
      width: 390,
      height: 844,
      tokens: {},
    })),
    screens: ids.map((id) => ({
      id,
      direction: id,
      name: id,
      flow: 'Check',
      states: states.map((s) => ({ id: s, name: s, goal: 'Inspect scope' })),
    })),
  }
  const source = sourceFrom({
    'project.json': Buffer.from(JSON.stringify(project)),
    'App.tsx': Buffer.from(code),
  })
  const { id, revision } = store.create(source, 'fixture')
  return { store, source, id, revision }
}

const warehouse = `
import React,{useState} from 'react'
export default function Warehouse({state,screen,direction,go}){
 const [active,set]=useState(false)
 const [query,search]=useState("")
 if(state==="detail")return <button data-id="back" onClick={()=>{if(direction==="east"){set(false);search("")}go(screen,"list")}}>رجوع</button>
 return <main dir="rtl" style={{background:direction==="west"?"#efe":"#fff"}}>
   <input aria-label="بحث" type="search" id="search" value={query} onChange={e=>search(e.target.value)}/>
   <div><button aria-pressed={!active} onClick={()=>set(false)}>الكل</button><button data-id="filter" aria-pressed={active} onClick={()=>set(true)}>اليوم</button></div>
   <output id="count">{active?'٤٥':'١١٠'}</output>
   <button onClick={()=>go(screen,'detail')}>عرض التفاصيل</button>
   {direction==='third'&&<button>Extra flow</button>}
 </main>
}`

test(
  'Search and unannotated detail rows detect scope reset in RTL and produce replayable evidence',
  { timeout: 60000 },
  async (t) => {
    const { store, source, id, revision } = fixture(
      t,
      warehouse,
      ['list', 'detail'],
      ['east', 'west', 'third'],
    )
    const original = store.summary(id)
    const report = await journeyLab(store, id, revision, { limit: 3, locale: 'ar' })
    assert.equal(report.summary.available, 6)
    assert.equal(report.summary.scanned, 3)
    assert.equal(report.summary.changed, 2)
    assert.equal(report.summary.preserved, 4)
    assert.equal(report.summary.detours, 6)
    assert.equal(report.comparisons.length, 3)
    assert.equal(report.comparisons[0].sameControls, true)
    assert.equal(report.comparisons[0].samePlacement, true)
    assert.equal(report.comparisons[0].returns, 'same')
    assert.equal(report.comparisons[1].sameControls, false)
    const [broken, fixed] = report.observations
    assert.ok(broken.branches[0].evidence.some((x) => x.selector.includes('search') && x.change === 'reset'))
    assert.ok(broken.branches[1].evidence.some((x) => x.before === '٤٥' && x.after === '١١٠'))
    assert.deepEqual(broken.branches[1].path, ['east/list', 'east/detail', 'east/list'])
    assert.deepEqual(store.summary(id), original)
    const tasks = [broken, fixed].map((r) => taskSchema.parse(r.branches[1].replay))
    const [[a], [b]] = await simulateTasks(source, tasks)
    assert.equal(a.passed, false)
    assert.equal(a.failedAction, 'assert.aria')
    assert.equal(b.passed, true)
  },
)

const editor = `
import React,{useState} from 'react'
export default function Editor({state,go,screen}){
 const [name,set]=useState("private-field-original")
 const [on,toggle]=useState(false)
 if(state==='conflict')return <div>
   <button data-id="retry" onClick={()=>go(screen,'draft')}>Keep</button>
   <button data-id="back" onClick={()=>go(screen,'picker')}>Back</button>
 </div>
 if(state==='picker')return <button data-id="new" onClick={()=>{set("private-field-original");toggle(false);go(screen,'draft')}}>New draft</button>
 return <main>
   <textarea id="caption" value={name} onChange={e=>set(e.target.value)}/>
   <input type="password" id="pin" defaultValue="private-passcode" />
   <input type="text" id="cc-number" autoComplete="cc-number" defaultValue="private-card"/>
   <button aria-checked={on} role="switch" data-id="share" onClick={()=>toggle(x=>!x)}>Public</button>
   <button data-id="confirm" onClick={()=>go(screen,'conflict')}>Submit</button>
 </main>
}`

test(
  'The second recovery choice can lose a draft even when the suggested route preserves it',
  { timeout: 40000 },
  async (t) => {
    const { store, id, revision } = fixture(t, editor, ['draft', 'conflict', 'picker'])
    const report = await journeyLab(store, id, revision, { key: 'east/draft' })
    const [direct, detour] = report.observations[0].branches
    assert.equal(direct.outcome, 'preserved')
    assert.equal(detour.outcome, 'changed')
    assert.deepEqual(detour.path, ['east/draft', 'east/conflict', 'east/picker', 'east/draft'])
    assert.deepEqual(
      detour.evidence.map((e) => e.change),
      ['reset', 'reset'],
    )
    assert.doesNotMatch(JSON.stringify(report), /private-|cc-number|"pin"/)
    assert.ok(detour.replay?.steps.some((s) => 'interrupt' in s))
  },
)

test(
  'Select control and native checkbox are checked after interruption without exporting option values',
  { timeout: 40000 },
  async (t) => {
    const { store, source, id, revision } = fixture(
      t,
      `
 import React from 'react'
 export default function Settings(){
  return <section>
   <select id="opt"><option value="sensitive-id-1">A</option><option disabled>B</option><option value="sensitive-id-2">C</option></select>
   <input type="checkbox" id="opt-in" />
  </section>
 }`,
      ['settings'],
    )
    const report = await journeyLab(store, id, revision, { theme: 'dark' })
    assert.equal(report.summary.detours, 0)
    assert.equal(report.summary.preserved, 2)
    const probes = report.observations[0].branches
    assert.ok(probes.every((b) => b.interruption === 'resize'))
    assert.ok(probes[1].replay?.steps.some((s) => 'select' in s && 'index' in s && s.index === 2))
    assert.doesNotMatch(JSON.stringify(report), /sensitive-id/)
    const checks = await simulateTasks(
      source,
      probes.map((p) => taskSchema.parse(p.replay)),
    )
    assert.ok(checks.every(([c]) => c.taskCompleted && c.passed))
  },
)

test(
  'A display-only screen and a one-way flow cannot be counted as successful returns',
  { timeout: 30000 },
  async (t) => {
    const { store, id, revision } = fixture(
      t,
      `
 import React from 'react'
 export default function News({state,go,screen}){
  if(state==='article')return <p>Story</p>
  return <><input id="query" type="search"/><button data-id="item" onClick={()=>go(screen,'article')}>Open</button></>
 }`,
      ['front', 'article'],
    )
    const report = await journeyLab(store, id, revision)
    assert.equal(report.summary.preserved, 0)
    assert.equal(report.summary.untested, 1)
    assert.equal(report.summary.inconclusive, 1)
    assert.equal(report.observations[0].branches[0].replay, undefined)
    await assert.rejects(journeyLab(store, id, revision, { limit: 31 }))
    await assert.rejects(journeyLab(store, id, revision, { key: 'east/front', direction: 'west' }))
    await assert.rejects(journeyLab(store, id, revision, { direction: '../../guest' }))
    await assert.rejects(journeyLab(store, id, revision, { key: 'east/front', command: 'unsafe' } as any))
  },
)
