import { test } from 'node:test'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, webkit } from 'playwright'
import { mediaRequest } from '../src/media-store.ts'
import { Store } from '../src/store.ts'
import { serve } from '../src/server.ts'
import assert from 'node:assert/strict'
import { mediaLayer, parseMedia, type MediaDoc } from '../src/media-model.ts'
import { decodeShare, encodeShare, localBranch, planShare } from '../src/media-share.ts'

const original = parseMedia({
  format: 'forma.media/1',
  id: 'tour',
  title: 'Trail map',
  width: 1920,
  height: 1080,
  duration: 6,
  layers: [
    { id: 'hero', kind: 'text', name: 'Headline', text: 'Go outside', keyframes: [{ time: 1, y: 30 }] },
    { id: 'sky', kind: 'rect', name: 'Sky' },
    { id: 'sun', kind: 'ellipse', name: 'Sun' },
  ],
})
const incoming = () => encodeShare(original, 5).then(decodeShare)
const history = async (v: number) => (v === 5 ? original : undefined)
const note = {
  id: 'one',
  author: 'Ida',
  text: 'Leave this up longer',
  time: 2,
  created: 108,
  layerId: 'sky',
  resolved: false,
}

test('two-way review carries only the current copy and keeps independent edits, timeline keys and notes', async () => {
  const mine = structuredClone(original)
  const theirs = await incoming()
  mine.layers[0].x += 42
  mine.layers[0].keyframes[0].x = 55
  mine.layers[1].fill = '#fffafa'
  theirs.layers[0].text = 'اطلع برا'
  theirs.layers[0].keyframes[0].y = 44
  theirs.layers[0].keyframes.push({ time: 3, scale: 1.5 })
  theirs.notes.push(note)
  const file = await encodeShare(theirs, 1)
  assert(!file.includes('Go outside') && !file.includes('lineage'))
  const plan = await planShare(mine, file, history)
  assert.equal(plan.commonVersion, 5)
  assert.equal(plan.changes.length, 4)
  assert(!plan.changes.some((c) => c.conflict))
  const result = plan.apply({})
  assert.equal(result.layers[0].text, 'اطلع برا')
  assert.equal(result.layers[0].x, 42)
  assert.equal(result.layers[1].fill, '#fffafa')
  assert.deepEqual(result.layers[0].keyframes, [
    { time: 1, x: 55, y: 44 },
    { time: 3, scale: 1.5 },
  ])
  assert.deepEqual(result.notes, [note])
  assert.equal(mine.notes.length, 0)
  result.notes[0].resolved = true
  const followUp = await encodeShare(result, 7)
  const second = structuredClone(theirs)
  second.notes[0].text = 'Hold the title'
  const merged = await planShare(second, followUp, async (v) => (v === 1 ? theirs : undefined))
  assert.equal(merged.commonVersion, 1)
  assert.deepEqual(merged.apply({}).notes, [{ ...note, text: 'Hold the title', resolved: true }])
})

test('a local branch keeps its private storage ID out of shared files and supports edits in both directions', async () => {
  const branch = localBranch(await incoming())
  assert.notEqual(branch.id, original.id)
  branch.layers[0].fill = '#1515ff'
  const branchFile = await encodeShare(branch, 2)
  assert(!branchFile.includes(branch.id))
  const owner = await planShare(original, branchFile, history)
  const merged = owner.apply({ 0: 'mine' })
  assert.equal(merged.id, original.id)
  assert.equal(merged.layers[0].fill, '#1515ff')
  merged.layers[0].x = 10
  const reply = await planShare(branch, await encodeShare(merged, 6), async (v) =>
    v === 2 ? branch : undefined,
  )
  assert.equal(reply.commonVersion, 2)
  const back = reply.apply({ 0: 'mine' })
  assert.equal(back.id, branch.id)
  assert.equal(back.layers[0].x, 10)
  assert.equal(back.title, branch.title)
})

test('divergent fields, delete versus edit, and concurrent ID collisions require explicit choices', async () => {
  const mine = structuredClone(original)
  const theirs = await incoming()
  mine.layers[0].text = 'Hike'
  theirs.layers[0].text = 'Walk'
  mine.layers[1].height = 88
  theirs.layers.splice(1, 1)
  mine.notes = [note]
  theirs.notes = [{ ...note, text: 'New comment' }]
  const plan = await planShare(mine, await encodeShare(theirs, 1), history)
  assert.equal(plan.changes.length, 3)
  assert(plan.changes.every((c) => c.conflict))
  assert.throws(() => plan.apply({ 0: 'incoming' }), /Choose/)
  const local = plan.apply({ 0: 'mine', 1: 'mine', 2: 'mine' })
  assert.deepEqual(local.layers, mine.layers)
  assert.deepEqual(local.notes, mine.notes)
  const mixed = plan.apply({ 0: 'mine', 1: 'incoming', 2: 'incoming' })
  assert.equal(mixed.layers[0].text, 'Hike')
  assert.equal(mixed.layers.length, 2)
  assert.deepEqual(mixed.notes, theirs.notes)
})

test('layer order is merged independently of inserted items, including concurrent moves', async () => {
  const mine = structuredClone(original)
  const theirs = await incoming()
  mine.layers.push(mediaLayer({ id: 'cloud', kind: 'ellipse', name: 'Cloud' }))
  theirs.layers.reverse()
  theirs.layers.splice(1, 0, mediaLayer({ id: 'star', kind: 'path', name: 'Star', path: 'M0 0 L40 30' }))
  const copy = await encodeShare(theirs, 2)
  const plan = await planShare(mine, copy, history)
  const ids = plan.apply({}).layers.map((l) => l.id)
  assert.deepEqual(
    ids.filter((id) => id !== 'cloud'),
    ['sun', 'star', 'sky', 'hero'],
  )
  assert.equal(ids.length, 5)
  mine.layers.unshift(mine.layers.splice(1, 1)[0])
  const conflict = await planShare(mine, copy, history)
  assert(conflict.changes.some((c) => c.conflict && c.label === 'Layer order'))
})

test('no automatic edits with missing or mismatched ancestry, no cross-design writes and no invalid merged state', async () => {
  const theirs = await incoming()
  theirs.duration = 2
  const file = await encodeShare(theirs, 2)
  for (const missing of [undefined, { ...original, title: 'Different' }]) {
    const plan = await planShare(original, file, async () => missing)
    assert.equal(plan.commonVersion, undefined)
    assert.throws(() => plan.apply({}), /Choose/)
    assert.equal(plan.apply({ 0: 'mine' }).duration, 6)
  }
  await assert.rejects(planShare({ ...original, id: 'another' }, file, history), /Different design/)
  const mine = structuredClone(original)
  mine.layers[0].keyframes.push({ time: 4, x: 30 })
  const broken = await planShare(mine, file, history)
  assert.throws(() => broken.apply({}), /Keyframes/)
  assert.equal(broken.apply({ 0: 'mine' }).duration, 6)
  const same = await planShare(original, await encodeShare(original, 5), history)
  assert.equal(same.changes.length, 0)
})

test('share reader rejects scripts, network images, active SVG, illegal metadata and duplicate identities', async () => {
  const share = JSON.parse(await encodeShare(original, 1))
  const invalid = (patch: Partial<MediaDoc>) => JSON.stringify({ ...share, doc: { ...share.doc, ...patch } })
  for (const text of [
    'no',
    JSON.stringify({ ...share, script: 'alert(1)' }),
    JSON.stringify({ ...share, origin: { version: -1, hash: 'not-a-digest' } }),
    invalid({ lineage: 'hidden' }),
    invalid({ layers: [original.layers[0], original.layers[0]] }),
    ...['https://example.com/img.jpg', 'data:image/svg+xml,<svg onload="alert(1)"/>'].map((src) =>
      invalid({ layers: [{ ...original.layers[0], kind: 'image', src }] }),
    ),
  ])
    await assert.rejects(decodeShare(text))
})

test(
  'a teammate opens an editable copy, returns a timed note and merges without overwriting a local edit',
  { timeout: 45000 },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'forma-offline-review-'))
    const owner = new Store(join(root, 'owner'))
    const guest = new Store(join(root, 'guest'))
    const first = await serve(owner, 0)
    const second = await serve(guest, 0)
    t.after(() => {
      first.close()
      second.close()
      rmSync(root, { recursive: true, force: true })
    })
    const browser =
      process.env.FORMA_CANVAS_ENGINE === 'webkit'
        ? await webkit.launch()
        : await chromium.launch({
            chromiumSandbox: true,
            ...(process.env.FORMA_CHROMIUM
              ? { executablePath: process.env.FORMA_CHROMIUM }
              : existsSync(chromium.executablePath())
                ? {}
                : { channel: 'chrome' }),
          })
    t.after(() => browser.close())
    const page = await browser.newPage({ viewport: { width: 1200, height: 680 } })
    const external: string[] = []
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url())
      if (!url.protocol.startsWith('http') || [first.origin, second.origin].includes(url.origin))
        return route.continue()
      external.push(url.origin)
      return route.abort()
    })
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const { id } = original
    mediaRequest(owner.root, { op: 'save', id, base: 0, doc: original })
    const copy = await encodeShare(original, 1)
    await page.goto(second.origin + '/?media=')
    await button('New project').click()
    await button('Open a copy').waitFor()
    await page.locator('input[type="file"][accept*="json"]').setInputFiles({
      name: 'tour.forma.json',
      mimeType: 'application/json',
      buffer: Buffer.from(copy),
    })
    await button('Save to library').click()
    const title = page.getByRole('textbox', { name: 'Design title' })
    await title.fill('Guest title')
    await title.press('Enter')
    await button('Headline').click()
    await button('Share').click()
    await page.getByLabel('Your name').fill('Akram')
    await page.getByLabel('Note', { exact: true }).fill('خلّ العنوان أكبر')
    await button('Add note').click()
    const [file] = await Promise.all([page.waitForEvent('download'), button('Export a copy').click()])
    const reply = readFileSync(await file.path())
    const updated = await decodeShare(reply.toString('utf8'))
    assert.equal(updated.title, 'Guest title')
    assert.equal(updated.notes[0].layerId, 'hero')
    assert(updated.notes[0].time > 0)
    const saved = (store: Store) => (mediaRequest(store.root, { op: 'read', id }) as { doc: MediaDoc }).doc
    assert.equal(saved(owner).notes.length, 0)
    mediaRequest(owner.root, { op: 'save', id, base: 1, doc: { ...original, title: 'Owner title' } })
    await page.goto(first.origin + '/?media=' + id)
    await button('Share').click()
    await page.getByRole('dialog').locator('input[type=file]').setInputFiles({
      name: file.suggestedFilename(),
      mimeType: 'application/json',
      buffer: reply,
    })
    await page.getByText(/Compared with your saved version 1/).waitFor()
    assert(await button('Apply changes').isDisabled())
    assert.equal(saved(owner).notes.length, 0)
    await page.getByRole('radio', { name: 'Keep mine · Title' }).click()
    await button('Apply changes').click()
    await page.getByText(/Saved locally · v3/).waitFor()
    assert.equal(saved(owner).title, 'Owner title')
    assert.deepEqual(saved(owner).notes, updated.notes)
    assert.equal(saved(guest).title, 'Guest title')
    // The same workflow is available without a second device. A duplicate
    // creates a local branch only after an explicit choice.
    await button('Home').click()
    await button('New project').click()
    await page.locator('input[type="file"][accept*="json"]').setInputFiles({
      name: 'saved.forma.json',
      mimeType: 'application/json',
      buffer: Buffer.from(await encodeShare(saved(owner), 3)),
    })
    await button('Save to library').click()
    await button('Save a local branch').click()
    await button('Share').click()
    await page.getByLabel('Your name').fill('Ada')
    await page.getByLabel('Note', { exact: true }).fill('Try stronger contrast')
    await button('Add note').click()
    const [branch] = await Promise.all([page.waitForEvent('download'), button('Export a copy').click()])
    const fromBranch = readFileSync(await branch.path())
    assert.equal(saved(owner).notes.length, 1)
    assert.equal((mediaRequest(owner.root, { op: 'list' }) as unknown[]).length, 2)
    await page.goto(first.origin + '/?media=' + id)
    await button('Share').click()
    await page.getByRole('dialog').locator('input[type=file]').setInputFiles({
      name: branch.suggestedFilename(),
      mimeType: 'application/json',
      buffer: fromBranch,
    })
    await page.getByText(/Compared with your saved version 3/).waitFor()
    await page.getByRole('radio', { name: 'Keep mine · Title' }).click()
    await button('Apply changes').click()
    await page.getByText(/Saved locally · v4/).waitFor()
    assert.equal(saved(owner).notes[1].text, 'Try stronger contrast')
    assert.deepEqual(external, [])
    assert.deepEqual(errors, [])
  },
)
