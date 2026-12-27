import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { compileFdl, editFdl, documentSchema, fdlOperation } from '../src/fdl.ts'
import { execute } from '../src/core.ts'
import { Store } from '../src/store.ts'
import { launch, createPage, testSteps, runtimeErrors } from '../src/qa-browser.ts'
import { compile, documentFor } from '../src/render.ts'

const example = join(import.meta.dirname, '../examples/field-notes')
const file = 'design.fdl.json'
const document = () => documentSchema.parse(JSON.parse(readFileSync(join(example, file), 'utf8')))
const files = { 'Plate.tsx': readFileSync(join(example, 'Plate.tsx')) }
const key = 'journal/write'

test('FDL derives components, anchors and navigation from the authored scene', () => {
  const doc = document()
  const result = compileFdl(doc, files)
  const screen = result.project.screens[0]
  assert.equal(screen.entry, 'fdl-out/plate.tsx')
  assert.ok(screen.components?.includes('field'))
  assert.deepEqual(screen.states[0].next, [{ action: 'Save sighting', to: 'journal/saved' }])
  assert.equal(screen.states[1].next?.length, 2)
  assert.ok(result.files['fdl-out/plate.css'].toString().includes('@media(min-width:840px)'))
  const edited = editFdl(doc, [
    { op: 'node', key, id: 'spread', set: { at: { wide: { gap: '28px' } } } },
    { op: 'component', name: 'field', set: { style: { borderRadius: '12px' } } },
    { op: 'value', name: 'count', value: '3' },
    { op: 'token', direction: 'plate', name: 'ink', value: '#111111' },
  ])
  const next = compileFdl(edited, files)
  const css = next.files['fdl-out/plate.css'].toString()
  assert.match(css, /grid-template-columns:1.1fr 1fr;.*gap:28px/)
  assert.match(css, /border-radius:12px/)
  assert.equal(next.project.directions[0].tokens.ink, '#111111')
  assert.equal(edited.values?.count, '3')
  assert.equal(doc.values?.count, '1')
  assert.equal(doc.components?.field.style?.borderRadius, '7px')
})

test('invalid bindings, style injection, bad references, duplicate anchors and cycles fail compilation', () => {
  const doc = document()
  const ui = doc.screens[0].states[0].ui
  function rejects(node: unknown, pattern: RegExp) {
    ui.children = [node as never]
    assert.throws(() => compileFdl(doc, files), pattern)
  }
  rejects({ tag: 'script' }, /Invalid/)
  rejects({ style: { color: 'red; display:none' } }, /single CSS value/)
  rejects({ tag: 'button', on: { go: 'unknown/ready' }, text: 'Open' }, /Broken transition/)
  rejects({ tag: 'input', bind: 'missing' }, /Unknown field/)
  rejects({ tag: 'input', type: 'checkbox', bind: 'note' }, /Incompatible value/)
  rejects({ tag: 'button', on: { toggle: 'count' } }, /Incompatible value/)
  rejects({ tag: 'p', text: '{{x()}}' }, /Invalid field expression/)
  rejects({ style: { color: '$unlisted' } }, /Unknown token/)
  rejects({ at: { print: { display: 'none' } } }, /Unknown breakpoint/)
  rejects({ react: '../escape.tsx' }, /Invalid/)
  rejects({ react: 'Widget.tsx' }, /Unknown React module/)
  rejects({ use: 'field', variant: 'absent' }, /Unknown variant/)
  rejects({ use: 'unknown' }, /Unknown component/)
  rejects({ children: [{ id: 'same' }, { id: 'same' }] }, /Duplicate element/)
  doc.components!.loop = { children: [{ use: 'loop' }] }
  rejects({ use: 'loop' }, /Component cycle/)
  assert.throws(() => compileFdl(document(), { 'project.json': Buffer.alloc(0) }), /Reserved/)
})

test('a compact edit previews and persists through the versioned store without discarding custom files', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'forma-fdl-'))
  t.after(() => rmSync(root, { force: true, recursive: true }))
  const store = new Store(root)
  const access = (input: string) => {
    assert.equal(input, 'example')
    return example
  }
  const run = (op: string, args: unknown) => fdlOperation(store, op, args, access)
  const dry = (await run('fdl', { from: 'example', mode: 'preview' })) as { affected: string[] }
  assert.deepEqual(dry.affected, [key, 'journal/saved'])
  assert.equal(store.list().length, 0)
  const saved = (await run('fdl', { from: 'example' })) as { id: string; revision: string }
  const { id, revision } = saved
  assert.ok(existsSync(join(root, 'previews', id, revision, 'plate.html')))
  const request = {
    id,
    revision,
    message: 'Choose rust for the solid action',
    edits: [{ op: 'variant', name: 'action', variant: 'solid', set: { style: { background: '$rust' } } }],
  }
  await run('fdl-edit', { ...request, mode: 'preview' })
  assert.equal(store.summary(id).revision, revision)
  const next = (await run('fdl-edit', request)) as { revision: string }
  assert.notEqual(next.revision, revision)
  const result = store.source(id)
  assert.deepEqual(result.files['Plate.tsx'], files['Plate.tsx'])
  assert.match(result.files['fdl-out/plate.css'].toString(), /background:var\(--fdl-rust\)/)
  await assert.rejects(run('fdl-edit', request))
  assert.equal(store.summary(id).revision, next.revision)
})

test('the same FDL journey reflows, swaps the React plate and retains user input in a real browser', async (t) => {
  const source = compileFdl(document(), files)
  const browser = await launch()
  t.after(() => browser.close())
  const worker = await createPage(browser)
  const page = await worker.load(documentFor(source, { key }, await compile(source)), 390, 844, 'light')
  const get = (id: string) => page.locator('[data-id="' + id + '"]')
  const columns = () =>
    get('spread').evaluate((node) => getComputedStyle(node).gridTemplateColumns.split(' ').length)
  assert.equal(await columns(), 1)
  assert.equal(
    await get('save').evaluate((node) => getComputedStyle(node).backgroundColor),
    'rgb(21, 61, 54)',
  )
  assert.deepEqual(await testSteps(page, source.project.screens[0].states[0]), [])
  assert.deepEqual(await runtimeErrors(page, worker.errors), [])
  await worker.load(documentFor(source, { key }, await compile(source)), 390, 844, 'light')
  await get('note').fill('Two dives by the old jetty.')
  await get('species').selectOption({ label: 'European robin' })
  await get('count').selectOption('3')
  await page.getByRole('img', { name: /European robin/ }).waitFor()
  await page.setViewportSize({ width: 1120, height: 800 })
  assert.equal(await columns(), 2)
  assert.equal(await page.locator('figcaption').innerText(), 'European robin\nErithacus rubecula')
  await get('save').press('Enter')
  await get('species-count').waitFor()
  assert.equal(await get('species-count').innerText(), 'European robin × 3')
  assert.equal(await get('saved-note').innerText(), 'Two dives by the old jetty.')
  await get('edit').click()
  assert.equal(await get('count').inputValue(), '3')
  await get('save').click()
  await get('reset').click()
  assert.equal(await get('note').inputValue(), '')
  assert.equal(await get('species').inputValue(), 'Common kingfisher')
  assert.deepEqual(await runtimeErrors(page, worker.errors), [])
})

test('required fields, conditional children, toggle and dark theme work in the sandbox', async (t) => {
  const doc = document()
  doc.values = { address: '', opted: false }
  doc.screens[0].states[0].ui = {
    tag: 'form',
    on: { action: 'Confirm', go: 'journal/saved' },
    children: [
      { tag: 'input', type: 'email', label: 'Email', required: true, bind: 'address' },
      { tag: 'button', text: 'Show address', on: { toggle: 'opted' } },
      { tag: 'p', when: { field: 'opted', is: true }, text: '{{address}}', dark: { color: '#44ff00' } },
      { tag: 'button', type: 'submit', text: 'Submit' },
    ],
  }
  doc.screens[0].states[1].ui = { tag: 'h1', text: '{{address}}' }
  const source = compileFdl(doc)
  const browser = await launch()
  t.after(() => browser.close())
  const worker = await createPage(browser)
  const page = await worker.load(
    documentFor(source, { key, theme: 'dark' }, await compile(source)),
    390,
    844,
    'dark',
  )
  await page.getByText('Submit').click()
  assert.equal(await page.locator('input').evaluate((el: HTMLInputElement) => el.validity.valueMissing), true)
  await page.locator('input').fill('test@example.org')
  assert.equal(await page.locator('p').count(), 0)
  await page.getByText('Show address').click()
  assert.equal(await page.locator('p').evaluate((el) => getComputedStyle(el).color), 'rgb(68, 255, 0)')
  await page.locator('input').press('Enter')
  assert.equal(await page.locator('h1').textContent(), 'test@example.org')
  assert.deepEqual(await runtimeErrors(page, worker.errors), [])
})

test('discovery can graduate to FDL, take a typed manifest patch and keep evolving', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'forma-discovery-'))
  t.after(() => rmSync(root, { force: true, recursive: true }))
  const store = new Store(root)
  const id = 'field-notes'
  const discovery = (await execute(store, 'brief', {
    id,
    name: 'Tidelog',
    role: 'Birders',
    task: 'Keep field notes',
  })) as { revision: string }
  const created = (await execute(store, 'fdl', {
    id,
    from: example,
    revision: discovery.revision,
    message: 'Try illustrated identification',
  })) as { revision: string }
  assert.ok(store.source(id, discovery.revision).files['Brief.tsx'])
  assert.ok(!store.source(id).files['Brief.tsx'])
  const revision = created.revision
  const patch = (await execute(store, 'patch', {
    id,
    revision,
    message: 'Darken ink and clarify the task',
    edits: [
      { op: 'token', direction: 'plate', name: 'ink', value: '#102010' },
      { op: 'state', key, set: { goal: 'Record a reliable bird count and a short note.' } },
    ],
  })) as { revision: string }
  await assert.rejects(
    execute(store, 'patch', {
      id,
      revision: patch.revision,
      message: 'Unsafe unlink',
      edits: [{ op: 'unlink', from: key, action: 'Save sighting' }],
    }),
    /generated transition/,
  )
  await execute(store, 'fdl-edit', {
    id,
    revision: patch.revision,
    message: 'Round all inputs',
    edits: [{ op: 'component', name: 'field', set: { style: { borderRadius: '14px' } } }],
  })
  const result = store.source(id)
  assert.equal(result.project.screens[0].states[0].goal, 'Record a reliable bird count and a short note.')
  assert.equal(result.project.screens[0].states[0].next?.length, 1)
  assert.match(result.files['fdl-out/plate.css'].toString(), /--fdl-ink:#102010/)
  assert.match(result.files['fdl-out/plate.css'].toString(), /border-radius:14px/)
  assert.equal(JSON.parse(result.files[file].toString()).directions[0].tokens.ink, '#102010')
})
