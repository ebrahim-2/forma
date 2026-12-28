import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { pathToFileURL } from 'node:url'
import { PNG } from 'pngjs'
import { z } from 'zod'
import { execute, ops } from '../src/core.ts'
import { launch } from '../src/qa-browser.ts'
import { digest } from '../src/store-history.ts'
import { Store } from '../src/store.ts'
import { studiesOperation, type Candidate } from '../src/studies.ts'
import { sourceFrom } from '../src/validate.ts'

function setup(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'forma-studies-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const store = new Store(join(root, 'test-library'))
  const key = 'choose/ready'
  const project = {
    id: 'courts',
    name: 'Courts',
    brief: 'Reserve a tennis court',
    platforms: ['web'],
    directions: [
      {
        id: 'schedule',
        name: 'Schedule',
        rationale: 'Direct booking',
        accent: '#1b563a',
        tokens: { ink: '#163634' },
        width: 384,
        height: 480,
        start: key,
      },
    ],
    screens: [
      {
        id: 'choose',
        name: 'Choose',
        direction: 'schedule',
        flow: 'Booking',
        states: [{ id: 'ready', name: 'Find', goal: 'Select court' }],
      },
    ],
  }
  const { id, revision } = store.create(
    sourceFrom({
      'project.json': Buffer.from(JSON.stringify(project)),
      'App.tsx': Buffer.from('export default function App(){ return <p>Base project</p> }'),
      'Price.tsx': Buffer.from('export const Price = ({amount}) => <strong>{amount} ريال</strong>'),
    }),
    'test',
  )
  const candidate: Candidate = {
    id: 'pitch',
    idea: 'Show the booked pitch and offer its next available time.',
    tradeoff: 'Alternatives elsewhere are harder to compare.',
    tsx: `import { Price } from './Price'
      export default function Study({ study, tokens }) {
        const lost = study.mode === 'recovery'
        return <main style={{color:tokens.ink}}>
          <h1>{study.fixture.court}</h1>
          <Price amount={study.fixture.price} />
          <p>{lost ? 'حجز شخص آخر الموعد' : 'مساءً ٦'}</p>
          <button onClick={() => study.show(lost ? 'task' : 'recovery')}><span>{lost ? 'تغيير الوقت' : 'تأكيد'}</span></button>
        </main>
      }`,
    css: 'main{padding:20px;font:16px/1.5 sans-serif}button{font:inherit;padding:10px}',
    steps: {
      task: [{ click: 'button', expect: 'button span', value: 'تغيير الوقت' }],
      recovery: [{ click: 'button', expect: 'button span', value: 'تأكيد' }],
    },
  }
  const spec = {
    task: 'Reserve a court <img src=x onerror="alert(1)">',
    recovery: 'Handle a lost time.',
    fixture: { court: 'ملعب النخيل', price: 4500 },
    candidates: [candidate, { ...candidate, id: 'copy' }],
  }
  const args = { id, revision, key, locale: 'ar', spec, out: 'compare' }
  const access = (file: string) => join(root, file)
  const invoke = (a: unknown) => studiesOperation(store, 'studies', a, access)
  return { store, access, invoke, args, spec, candidate }
}

test('studies render task and recovery against real pixels, separate duplicate layouts, keep the base intact', async (t) => {
  const { store, access, args, spec, candidate } = setup(t)
  const reference = new PNG({ width: 384, height: 480 })
  reference.data.fill(255)
  for (let y = 10; y < 120; y++)
    for (let x = 10; x < 200; x++) reference.data.writeUInt32BE(0x172319ff, 4 * (y * 384 + x))
  const bytes = PNG.sync.write(reference)
  writeFileSync(access('calendar.png'), bytes)
  const time: Candidate = {
    ...candidate,
    id: 'time',
    idea: 'Keep the time visible above court alternatives.',
    tsx: `import court from './study-art/brand/kit/light/icons/court.svg'
      export default function Study({ study }) {
        const lost = study.mode === 'recovery'
        return <main><img src={court} alt="" width="48" height="48"/>
          <p>{lost ? 'مساءً ٧' : 'مساءً ٦'} · {study.fixture.court}</p>
          <button className="study-enter" onClick={() => study.show(lost ? 'task' : 'recovery')}><span>{lost ? 'تغيير الوقت' : 'تأكيد'}</span></button>
        </main>
      }`,
    css: 'main{padding:244px 20px 0;text-align:center}button{padding:10px}',
    art: {
      kit: {
        icons: [],
        illustrations: [],
        custom: [
          {
            id: 'court',
            path: 'M3 5 H21 V19 H3 Z',
            detail: 'M12 5 V19',
            source: 'Original test paths',
          },
        ],
      },
      photo: { subject: 'The net', shot: 'Eye level', avoid: 'Visible people', focus: [0.7, 0.45] },
      motion: { event: 'Confirm slot', durationMs: 240, from: [0, 8], ease: [0.4, 0, 0.2, 1] },
    },
  }
  const result = (await execute(
    store,
    'studies',
    {
      ...args,
      spec: { ...spec, candidates: [...spec.candidates, time] },
      sources: [
        { product: 'Example court search', notes: 'Unverified', image: 'calendar.png', mode: 'recovery' },
      ],
    },
    access,
  )) as Awaited<ReturnType<typeof studiesOperation>>
  assert.equal(result.play, undefined)
  assert.equal(existsSync(access('compare/play.html')), false)
  const report = JSON.parse(readFileSync(result.report, 'utf8'))
  assert.deepEqual(
    result.candidates.map((c) => c.issues),
    [[], [], []],
  )
  assert.deepEqual(result.shortlist, [candidate.id, time.id])
  assert.deepEqual(result.candidates[2].checked, ['task', 'recovery'])
  assert.equal(result.candidates[1].closestReference?.mode, 'recovery')
  assert.equal(report.pairs.length, 3)
  assert.equal(report.pairs[0].task.samePixels, true)
  assert.equal(report.sources[0].reference.sha256, digest(bytes))
  assert.deepEqual(report.candidates[0].images.task.comparisons, [])
  assert.equal(report.candidates[0].images.recovery.comparisons[0].evidence.samePixels, false)
  assert.equal(
    report.candidates[0].images.task.design.sha256,
    digest(readFileSync(result.candidates[0].images.task)),
  )
  assert.equal(store.summary(args.id).revision, args.revision)
  assert.equal(store.summary(args.id).history.length, 1)
  assert.equal(store.summary(args.id).selected, null)
  assert.equal(existsSync(access('compare/calendar.png')), false)
  assert.equal(existsSync(result.candidates[2].kit!), true)
  const art = access('compare/study-time/study-art')
  assert.match(readFileSync(join(art, 'art.css'), 'utf8'), /prefers-reduced-motion: no-preference/)
  assert.match(readFileSync(join(art, 'framing.svg'), 'utf8'), /translate\(336 121\.5\)/)
  const browser = await launch()
  try {
    const page = await browser.newPage({ offline: true, javaScriptEnabled: false })
    await page.goto(pathToFileURL(result.board).href)
    assert.equal(await page.locator('details[open]').count(), 0)
    assert.equal(await page.locator('[onerror]').count(), 0)
    assert.equal(await page.locator('figure img').count(), 6)
    assert.equal(
      await page
        .locator('figure img')
        .evaluateAll((images) => images.every((img) => (img as HTMLImageElement).naturalWidth === 384)),
      true,
    )
  } finally {
    await browser.close()
  }
})

test('broken studies, unchanged recovery and failed interactions remain available for repair', async (t) => {
  const { args, spec, candidate, invoke } = setup(t)
  const result = await invoke({
    ...args,
    spec: {
      ...spec,
      interactive: true,
      candidates: [
        { ...candidate, tsx: 'import App from "/bad"; export default App' },
        {
          ...candidate,
          id: 'identical',
          steps: undefined,
          tsx: 'export default () => <main>One state</main>',
        },
        {
          ...candidate,
          id: 'broken',
          steps: { task: [{ click: 'button', expect: 'button span', value: 'wrong' }] },
        },
      ],
    },
  })
  assert.deepEqual(result.shortlist, [])
  assert.equal(result.play, undefined)
  assert.match(result.playWarning!, /No study/)
  assert.match(result.candidates[0].issues[0].message, /Only project files/)
  assert.match(result.candidates[1].decision!, /look identical/)
  assert.equal(result.candidates[2].issues[0].code, 'lost-value')
  assert.equal(existsSync(result.candidates[2].images.recovery), true)
})

test('an identical external PNG holds the idea for provenance review, even when interaction checks pass', async (t) => {
  const { args, spec, candidate, invoke, access } = setup(t)
  const solid = new PNG({ width: 384, height: 480 })
  solid.data.fill(255)
  for (let y = 0; y < 120; y++)
    for (let x = 0; x < 384; x++) solid.data.writeUInt32BE(0x112233ff, 4 * (y * 384 + x))
  writeFileSync(access('supplied.png'), PNG.sync.write(solid))
  const result = await invoke({
    ...args,
    sources: [{ image: 'supplied.png', product: 'Supplied prototype', notes: 'Header contrast' }],
    spec: {
      ...spec,
      candidates: [
        {
          ...candidate,
          tsx: `export default function Study({study}) {
        return <main onClick={() => study.show('recovery')} style={{height:120, background:'#112233'}}>
          {study.mode === 'recovery' && <p style={{color:'white'}}>Changed</p>}
        </main>
      }`,
          css: '',
          steps: { task: [{ click: 'main', expect: 'p' }] },
        },
        { ...candidate, id: 'other', steps: undefined },
      ],
    },
  })
  assert.deepEqual(result.candidates[0].checked, ['task'])
  assert.equal(result.candidates[0].closestReference?.samePixels, true)
  assert.match(result.candidates[0].decision, /matches exactly/)
  assert.deepEqual(result.shortlist, ['other'])
})

test('studies enforce local path resolution, input limits and the MCP schema', async (t) => {
  const { store, access, invoke, args, spec, candidate } = setup(t)
  assert.ok(z.toJSONSchema(z.strictObject(ops.studies[1])).properties)
  await assert.rejects(
    invoke({ ...args, spec: { ...spec, candidates: [candidate, candidate] } }),
    /different ID/,
  )
  await assert.rejects(
    invoke({ ...args, spec: { ...spec, candidates: [{ ...candidate, id: '../escape' }, candidate] } }),
  )
  await assert.rejects(invoke({ ...args, key: 'missing/ready' }), /Unknown screen/)
  await assert.rejects(
    invoke({ ...args, spec: { ...spec, fixture: { text: 'x'.repeat(257000) } } }),
    /256 KB/,
  )
  await assert.rejects(
    studiesOperation(
      store,
      'studies',
      {
        ...args,
        sources: [{ product: 'Example', image: 'outside.png', notes: 'test' }],
      },
      (path) => {
        if (path !== args.out) throw Error('Outside workspace')
        return access(path)
      },
    ),
    /Outside workspace/,
  )
  assert.equal(existsSync(access(args.out)), false)
  writeFileSync(access(args.out), 'keep')
  await assert.rejects(invoke(args), /Destination already exists/)
  assert.equal(readFileSync(access(args.out), 'utf8'), 'keep')
})

test('trusted play board isolates task and recovery, limits live frames and resets local state', async (t) => {
  const { spec, args, candidate, invoke } = setup(t)
  const result = await invoke({
    ...args,
    spec: {
      ...spec,
      interactive: true,
      candidates: [
        ...spec.candidates,
        { ...candidate, id: 'invalid', tsx: 'export default () => null' },
        { ...candidate, id: 'third' },
        { ...candidate, id: 'fourth' },
      ],
    },
  })
  assert.ok(result.play, result.playWarning)
  const browser = await launch()
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 800 } })
    page.setDefaultTimeout(4000)
    const requests: string[] = []
    await page.route('**/*', (route) => {
      if (route.request().url().startsWith('file:')) return route.continue()
      requests.push(route.request().url())
      return route.abort()
    })
    await page.addInitScript(() => {
      const messages: unknown[] = []
      window.addEventListener('message', (e) => messages.push(e.data))
      Object.assign(window, { messages })
    })
    await page.goto(pathToFileURL(result.play).href)
    const frame = page.frameLocator('iframe[title="Study A"]')
    const state = async (label: string) => frame.getByRole('button', { name: label }).waitFor()
    await state('تأكيد')
    assert.equal(await page.locator('iframe').count(), 3)
    assert.equal(await page.locator('[onerror]').count(), 0)
    assert.equal(await page.locator('iframe[title="Study C"]').count(), 0)
    assert.deepEqual(
      await page.locator('iframe').evaluateAll((list) => list.map((f) => f.getAttribute('sandbox'))),
      ['allow-scripts', 'allow-scripts', 'allow-scripts'],
    )
    assert.deepEqual(await frame.locator('body').evaluate(() => [innerWidth, innerHeight, window.origin]), [
      384,
      480,
      'null',
    ])
    await frame.getByRole('button').click()
    await state('تغيير الوقت')
    await page.getByRole('button', { name: 'Reset study A' }).click()
    await state('تأكيد')
    await page.locator('#recovery').click()
    await state('تغيير الوقت')
    await frame.getByRole('button').click()
    await state('تأكيد')
    await page.locator('#reset').click()
    await state('تغيير الوقت')
    await page.locator('#task').click()
    await state('تأكيد')
    const second = page.frameLocator('iframe[title="Study B"]')
    await second.getByRole('button').click()
    await page.locator('#next').click()
    await second.getByRole('button', { name: 'تغيير الوقت' }).waitFor()
    await page.frameLocator('iframe[title="Study E"]').getByRole('button').waitFor()
    assert.equal(await page.locator('iframe').count(), 3)
    assert.equal(await page.locator('iframe[title="Study A"]').count(), 0)
    assert.deepEqual(requests, [])
    assert.deepEqual(await page.evaluate(() => (window as any).messages), [])
  } finally {
    await browser.close()
  }
})
