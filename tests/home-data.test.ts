import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { base, execute } from '../src/core.ts'
import { serve } from '../src/server.ts'
import { Store } from '../src/store.ts'
import { readSource } from '../src/validate.ts'

function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'forma-home-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return new Store(dir)
}

test('Home returns only compact current project metadata and handles missing and stale covers', (t) => {
  const store = fixture(t)
  assert.deepEqual(store.home(), [])
  const source = readSource(join(base, 'examples/wayfare'))
  const { id, revision } = store.create(source, 'example-wayfare')
  const [card] = store.home()
  assert.deepEqual(card, {
    id,
    revision,
    name: source.project.name,
    screens: source.project.screens.length,
    platforms: source.project.platforms,
    updated: store.summary(id).history[0].at,
    example: true,
    briefOnly: false,
    covers: [],
  })
  const directory = join(store.root, 'reports', id, revision)
  mkdirSync(directory, { recursive: true })
  const report = join(directory, 'report.json')
  for (const name of ['map', 'list', 'third', 'extra', 'other'])
    writeFileSync(join(directory, name + '.png'), name)
  const capture = (key: string, screenshot: string) => ({
    key,
    screenshot,
    status: 'passed',
    target: { key, width: 390, height: 780 },
  })
  const [map, second, third] = source.project.directions.map((d) => d.start)
  const cases = [
    capture('map-search/filters', 'extra.png'),
    capture(map, '../other.png'),
    capture(map, 'missing.png'),
    capture(map, 'map.png'),
    capture(map, 'other.png'),
    capture(third, 'third.png'),
    capture(second, 'list.png'),
  ]
  const files = () => store.home()[0].covers.map((item) => item.file)
  writeFileSync(report, JSON.stringify({ revision, cases }))
  assert.deepEqual(files(), ['map.png', 'list.png', 'third.png'])
  store.approve(id, revision, 'direction:shortlist', 'Keep the list')
  assert.deepEqual(files(), ['list.png', 'map.png', 'third.png'])
  assert.equal(store.home()[0].example, false)
  writeFileSync(report, JSON.stringify({ revision: '0'.repeat(40), cases }))
  assert.deepEqual(files(), [])
  writeFileSync(report, 'bad report')
  assert.deepEqual(files(), [])
  writeFileSync(report, JSON.stringify({ revision, cases }))
  const next = store.propose(id, revision, source, 'New draft', 'another')
  assert.equal(store.home()[0].revision, next.revision)
  assert.deepEqual(files(), [])
})

test('Home includes unrendered briefs and personal projects with sample IDs, and keeps projects API stable', async (t) => {
  const store = fixture(t)
  store.create(readSource(join(base, 'examples/roster')), 'personal')
  await execute(store, 'brief', {
    id: 'draft',
    request: 'new',
    name: 'My draft',
    task: 'Private task',
    role: 'Private role',
    platforms: 'web,ios',
  })
  const site = await serve(store, 0)
  t.after(() => site.close())
  const html = await (await fetch(site.origin)).text()
  const token = html.match(/name="forma" content="([^"]+)"/)?.[1]
  assert(token)
  const headers = { Authorization: 'Bearer ' + token }
  const get = async (path: string) => (await fetch(site.origin + '/api/' + path, { headers })).json()
  assert.equal((await fetch(site.origin + '/api/home')).status, 403)
  assert.deepEqual(await get('projects'), store.list())
  const cards = await get('home')
  assert.deepEqual(cards, store.home())
  assert.equal(cards[0].briefOnly, true)
  assert.deepEqual(cards[0].platforms, ['web', 'ios'])
  assert.equal(cards[1].example, false)
  assert(!JSON.stringify(cards).includes('Private'))
})
