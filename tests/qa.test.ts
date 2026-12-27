import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { render, compile } from '../src/render.ts'
import { check } from '../src/qa.ts'
import { launch } from '../src/qa-browser.ts'
import { signatures, changes } from '../src/qa-graph.ts'
import { fixture } from '../scripts/scale.ts'
import type { Project, Source, State } from '../src/types.ts'

function sample(regressions: boolean): Source {
  const ready: State = {
    id: 'ready',
    name: 'Sign up',
    goal: 'Save your name',
    next: [{ action: 'Submit', to: 'signup/retry' }],
    steps: [{ fill: '#name', value: 'Reem' }, { click: '#save' }, { expect: '#name', value: 'Reem' }],
  }
  const project: Project = {
    id: 'sample',
    name: 'Sample',
    brief: 'Save a profile.',
    platforms: ['web'],
    directions: [
      {
        id: 'a',
        name: 'Simple',
        accent: '#222',
        rationale: 'Clear',
        start: 'signup/ready',
        tokens: {},
        width: 400,
        height: 650,
      },
    ],
    screens: [
      {
        id: 'signup',
        name: 'Sign up',
        direction: 'a',
        flow: 'Account',
        requiredStates: ['loading'],
        states: [
          ready,
          {
            id: 'retry',
            name: 'Retry',
            goal: 'Retry saving',
            next: [{ action: 'Retry', to: regressions ? 'signup/ready' : 'signup/loading' }],
          },
          ...(regressions ? [] : [{ id: 'loading', name: 'Saving', goal: 'Wait for confirmation' }]),
        ],
      },
    ],
  }
  const app = `import {useState} from 'react'
    import './main.css'
    export default function Profile({go, state}){
      const [name,setName]=useState('')
      return <main><label htmlFor="name">Name</label>
        <input id="name" value={name} onChange={e=>setName(e.target.value)}
          onKeyDown={e=>{if(${regressions} && e.key==='Tab') e.preventDefault()}} />
        <p data-id="notice" lang="ar">يُرجى مراجعة البيانات</p>
        <button id="save" data-id="save" onClick={()=>{${regressions ? "setName('');" : ''}go('signup','retry')}}>Save</button>
        <output data-id="status">{state}</output>
      </main>
    }`
  return {
    project,
    files: {
      'project.json': Buffer.from(JSON.stringify(project)),
      'App.tsx': Buffer.from(app),
      'main.css': Buffer.from(
        'body{background:white}label,p{color:' +
          (regressions ? '#eaeaea' : '#222') +
          '}p{white-space:nowrap;overflow:hidden;width:' +
          (regressions ? 40 : 380) +
          'px}',
      ),
    },
  }
}

test('six seeded regressions have reproducible findings and disappear on repair', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-qa-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const bad = sample(true),
    good = sample(false)
  const target = [{ key: 'signup/ready', locale: 'ar' }]
  const report = await check(bad, target, dir)
  assert.equal(report.ok, false)
  for (const code of [
    'clipped-text',
    'keyboard-trap',
    'navigation-loop',
    'lost-value',
    'missing-state',
    'color-contrast',
  ]) {
    assert(
      report.findings.some((f) => f.code === code),
      code + ' absent: ' + JSON.stringify(report.findings),
    )
  }
  const fixed = await check(good, target, dir, { baseline: bad })
  assert.equal(fixed.ok, true, JSON.stringify(fixed.findings))
  assert(fixed.cases[0].pixels! > 0 && fixed.cases[0].diff)
  const repeat = await check(good, target, dir)
  assert.equal(repeat.cached, 1)
  assert.equal(repeat.cases[0].screenshot, fixed.cases[0].screenshot)
  const hash = readFileSync(fixed.cases[0].screenshot!)
  const rerun = await check(good, target, dir, { force: true })
  assert.equal(rerun.cached, 0)
  assert(hash.equals(readFileSync(rerun.cases[0].screenshot!)))
  good.files['App.tsx'] = Buffer.from('export default function Broken(){throw new Error("Broken preview")}')
  const failed = await check(good, target, dir)
  assert.equal(failed.ok, false)
  assert.equal(failed.cases[0].status, 'failed')
  assert.match(failed.findings[0].message, /Broken preview/)
})

test('build reads virtual files only, links nested CSS and rejects escape attempts', async () => {
  const src = sample(false)
  src.files['main.css'] = Buffer.from('@import "./brand.css";')
  src.files['brand.css'] = Buffer.from('body{background:url(./star.svg)}')
  src.files['star.svg'] = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>')
  const bundle = await compile(src)
  assert.deepEqual(bundle.get('App.tsx')?.deps, ['App.tsx', 'brand.css', 'main.css', 'star.svg'])
  for (const path of [
    '../secret.ts',
    '/outside.ts',
    'node:fs',
    'react/../package.json',
    'https://network.invalid/sdk.js',
  ]) {
    src.files['App.tsx'] = Buffer.from('import "' + path + '"; export default () => <div />')
    await assert.rejects(compile(src), /Import leaves|Only project files/)
  }
  src.files['App.tsx'] = Buffer.from('import "./main.css";export default ()=>null')
  src.files['main.css'] = Buffer.from('body{background:url("../../outside.jpg")}')
  await assert.rejects(compile(src), /Import leaves/)
})

test('dependency closures compare before and after, including removed imports and shared changes', async () => {
  const before = fixture(false),
    after = fixture(true)
  const track = async (s: Source) => signatures(s, await compile(s))
  const old = await track(before)
  const delta = changes(old, await track(after))
  assert.equal(delta.affected.length, 72)
  assert(!delta.affected.includes('team-025/ready'))
  after.files['Review.tsx'] = Buffer.from('export {Board as default} from "./Board"')
  delete after.files['badge.ts']
  assert.deepEqual(changes(old, await track(after)).affected, delta.affected)
  after.files['board.css'] = Buffer.from('body {background:#222}')
  assert.equal(changes(old, await track(after)).affected.length, 300)
})

test('sandboxed preview supports pointer and keyboard anchors, Escape and normal navigation after cancel', async () => {
  const doc = await render(sample(false), { key: 'signup/ready' })
  const browser = await launch()
  try {
    const page = await browser.newPage()
    await page.route('https://preview.invalid/', (route) =>
      route.fulfill({ contentType: 'text/html', body: doc }),
    )
    await page.route('https://review.invalid/', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: `
      <script>
        window.addEventListener('message',e=>{
          if(e.source===document.querySelector('iframe').contentWindow)
            document.body.dataset[e.data.type.split(':')[1]]=JSON.stringify(e.data)
        })
      </script>
      <iframe sandbox="allow-scripts" src="https://preview.invalid/" width="400" height="650"></iframe>`,
      }),
    )
    await page.goto('https://review.invalid/')
    const frame = page.frameLocator('iframe')
    await frame.locator('#name').fill('Reem')
    const pick = async (active: boolean) => {
      await page.evaluate(
        (active) =>
          document.querySelector('iframe')!.contentWindow!.postMessage({ type: 'forma:pick', active }, '*'),
        active,
      )
      await frame
        .locator(active ? 'html[data-forma-picking]' : 'html:not([data-forma-picking])')
        .waitFor({ state: 'attached' })
    }
    await pick(true)
    await frame.locator('#save').click()
    await page.waitForFunction(() => !!document.body.dataset.anchor)
    const anchor = await page.evaluate(() => JSON.parse(document.body.dataset.anchor!).anchor)
    assert.equal(anchor.element, 'save')
    assert.equal(anchor.key, 'signup/ready')
    assert(anchor.x > 0 && anchor.x < 1)
    assert.equal(await frame.locator('output').innerText(), 'ready')
    await pick(false)
    const notice = frame.locator('[data-id=notice]')
    assert.equal(await notice.getAttribute('tabindex'), null)
    await frame.locator('#name').focus()
    // A prototype with a custom keyboard handler must not block reviewer Tab.
    await frame
      .locator('#name')
      .evaluate((el) => el.addEventListener('keydown', (e) => e.preventDefault(), { once: true }))
    await pick(true)
    await page.keyboard.press('Tab')
    assert(await notice.evaluate((el) => el === document.activeElement))
    await page.keyboard.press('Tab')
    assert(await frame.locator('#save').evaluate((el) => el === document.activeElement))
    await page.keyboard.press('Shift+Tab')
    assert(await notice.evaluate((el) => el === document.activeElement))
    for (const [key, id] of [
      ['Enter', 'notice'],
      ['Space', 'save'],
    ]) {
      if (id === 'save') await page.keyboard.press('Tab')
      await page.evaluate(() => {
        delete document.body.dataset.anchor
      })
      await page.keyboard.press(key)
      await page.waitForFunction(() => !!document.body.dataset.anchor)
      const picked = await page.evaluate(() => JSON.parse(document.body.dataset.anchor!).anchor)
      assert.equal(picked.element, id)
      assert.equal(picked.key, 'signup/ready')
      assert(picked.x > 0 && picked.x < 1 && picked.y > 0 && picked.y < 1)
      assert.equal(await frame.locator('output').innerText(), 'ready')
    }
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => !!document.body.dataset.cancel)
    assert.deepEqual(await page.evaluate(() => JSON.parse(document.body.dataset.cancel!)), {
      type: 'forma:cancel',
      key: 'signup/ready',
    })
    assert.equal(await frame.locator('html').getAttribute('data-forma-picking'), null)
    assert.equal(await notice.getAttribute('tabindex'), null)
    assert.equal(await frame.locator('output').getAttribute('tabindex'), null)
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => !!document.body.dataset.navigate)
    assert.equal(await frame.locator('output').innerText(), 'retry')
    assert.equal(await frame.locator('#name').inputValue(), 'Reem')
  } finally {
    await browser.close()
  }
})

test('font scale affects computed sizes, QA results and keys while default sizing stays stable', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-type-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const src = sample(false)
  src.files['App.tsx'] = Buffer.from(
    `export default function Test(){return <p style={{width:120,overflow:'hidden',whiteSpace:'nowrap',fontSize:16,fontFamily:'monospace'}}>0123456789</p>}`,
  )
  const key = 'signup/loading'
  const result = await check(src, [{ key }, { key, fontScale: 1.75 }], dir)
  assert.equal(result.cases[0].status, 'passed')
  assert.notEqual(result.cases[0].screenshot, result.cases[1].screenshot)
  assert(result.cases[1].findings.some((f) => f.code === 'clipped-text'))
  await assert.rejects(render(src, { key, fontScale: 2.5 }), /Font scale/)
})

test('the QA browser cannot contact a service or persist project data', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-offline-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const src = sample(false)
  src.files['App.tsx'] = Buffer.from(`
    import {useEffect, useState} from 'react'
    export default function Probe(){
      const [result,setResult]=useState('testing')
      useEffect(()=>{
        let canWrite=false
        try { localStorage.setItem('sample','0'); canWrite=true } catch {}
        fetch('https://no-service.invalid/transaction', {method:'POST'})
          .then(()=>setResult('allowed'))
          .catch(()=>setResult(canWrite?'storage':'blocked'))
      },[])
      return <p id={result}>{result}</p>
    }
  `)
  src.project.screens[0].states[2].steps = [{ expect: '#blocked' }]
  src.files['project.json'] = Buffer.from(JSON.stringify(src.project))
  const result = await check(src, [{ key: 'signup/loading' }], dir)
  assert(result.ok, JSON.stringify(result.findings))
})

test('enlarging text exposes adjacent cell and row collisions without reporting clipped or hidden text', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-overlap-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const src = sample(false)
  src.files['App.tsx'] = Buffer.from(`
    import './main.css'
    export default function Schedule(){return <main>
      <div className="grid"><span data-id="morning">06:00–14:00</span><span data-id="evening">14:00–22:00</span></div>
      <div className="rows"><b data-id="stay">Thalassa</b><span data-id="rating">4.6 stars</span></div>
      <div className="grid"><span className="cut">Truncated intentionally</span><span>Room</span></div>
      <div className="hidden"><span>Visible</span><span style={{opacity:0}}>Invisible</span><span style={{visibility:'hidden'}}>Hidden</span></div>
    </main>}
  `)
  src.files['main.css'] = Buffer.from(`
    main{font:14px/1.25 monospace;padding:12px}
    .grid{display:grid;grid-template-columns:128px 128px;margin-bottom:60px;white-space:nowrap}
    .rows{display:grid;grid-template-rows:20px 20px;margin-bottom:80px}
    .cut{overflow:hidden;text-overflow:ellipsis}
    .hidden{display:grid}.hidden span{grid-area:1/1}
  `)
  const key = 'signup/loading'
  const result = await check(src, [{ key }, { key, fontScale: 2 }], dir)
  assert.equal(result.cases[0].status, 'passed', JSON.stringify(result.cases[0].findings))
  const overlaps = result.cases[1].findings.filter((f) => f.code === 'text-overlap')
  assert.equal(overlaps.length, 2, JSON.stringify(overlaps))
  assert(overlaps.some((f) => f.selector?.includes('morning') && f.selector.includes('evening')))
  assert(overlaps.some((f) => f.selector?.includes('stay') && f.selector.includes('rating')))
})
