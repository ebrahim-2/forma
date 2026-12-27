import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PNG } from 'pngjs'
import { Store } from '../src/store.ts'
import { sourceFrom } from '../src/validate.ts'
import { contribution } from '../src/work-journal.ts'
import { referenceOperation } from '../src/references.ts'

function fixture(t: { after: (fn: () => void) => void }) {
  const root = mkdtempSync(join(tmpdir(), 'forma-refs-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const store = new Store(join(root, 'test-library'))
  const key = 'choose/ready'
  const project = {
    id: 'routing',
    name: 'Routes',
    brief: 'Find a route',
    platforms: ['web'],
    directions: [
      {
        id: 'one',
        name: 'One',
        rationale: 'Direct',
        accent: '#123456',
        tokens: {},
        width: 384,
        height: 384,
        start: key,
      },
    ],
    screens: [
      {
        id: 'choose',
        name: 'Choose',
        direction: 'one',
        flow: 'Main',
        states: [{ id: 'ready', name: 'Select', goal: 'Choose route' }],
      },
    ],
  }
  const app = `export default function App(){
    return <main style={{height:384,background:'#fff',position:'relative'}}>
      {[0,1,2,3].map((i)=><div key={i} style={{position:'absolute',left:12,top:12+i*24,width:96,height:12,background:'#123456'}}/>)}
    </main>
  }`
  const { id, revision } = store.create(
    sourceFrom({ 'project.json': Buffer.from(JSON.stringify(project)), 'App.tsx': Buffer.from(app) }),
    'seed',
  )
  function image(name: string, color = 0x123456ff, top = 12, scale = 1) {
    const png = new PNG({ width: 384 * scale, height: 384 * scale })
    png.data.fill(255)
    for (let x = 12 * scale; x < 108 * scale; x++)
      for (let y = top * scale; y < (top + 96) * scale; y++) {
        if ((y - top * scale) % (24 * scale) < 12 * scale)
          png.data.writeUInt32BE(color, 4 * (y * png.width + x))
      }
    writeFileSync(join(root, name), PNG.sync.write(png))
    return {
      product: 'Sample ' + name,
      image: name,
      url: 'https://example.invalid/research',
      notes: 'Unverified claim that visitors prefer this screen.',
    }
  }
  const input = { id, revision, key }
  const access = (file: string) => join(root, file)
  return { store, root, input, access, image }
}

test('references separates palette, composition and aspect evidence from local observations', async (t) => {
  const { store, root, input, access, image } = fixture(t)
  const sources = [
    image('same.png'),
    image('scaled.png', 0x123456ff, 12, 2),
    image('recolored.png', 0xff0000ff),
    image('moved.png', 0x123456ff, 268),
    image('blank.png', 0xffffffff),
  ]
  const wide = new PNG({ width: 768, height: 384 })
  wide.data.fill(255)
  writeFileSync(join(root, 'blank.png'), PNG.sync.write(wide))
  const result = await referenceOperation(store, 'references', { ...input, sources }, access)
  assert.equal(result.version, 1)
  assert.equal(result.target.width, 384)
  assert.equal(result.design.dominantRegions[0].name, 'top left')
  const [same, scaled, recolored, moved, blank] = result.comparisons
  assert.equal(same.samePixels, true)
  assert.equal(same.paletteOverlap, 1)
  assert.equal(same.compositionOverlap, 1)
  assert.equal(scaled.samePixels, false)
  assert.equal(scaled.compositionOverlap, 1)
  assert.equal(scaled.meanChannelDelta, 0)
  assert.equal(recolored.accentOverlap, 0)
  assert.equal(recolored.compositionOverlap, 1)
  assert.equal(moved.paletteOverlap, 1)
  assert.equal(moved.compositionOverlap, 0)
  assert.equal(moved.reference.dominantRegions[0].name, 'bottom left')
  assert.equal(blank.similarAspect, false)
  assert.equal(blank.compositionOverlap, null)
  assert.equal(blank.accentOverlap, null)
  assert.equal(same.supplied.notes, sources[0].notes)
  assert.ok(!JSON.stringify(result).includes(root))
  const draft = contribution.parse(result.suggestedContribution)
  assert.equal(draft.kind, 'research')
  assert.equal(draft.sources.length, 5)
  assert.ok(
    draft.sources.every(
      (s) => s.kind === 'observation' && s.source.includes('unverified') && !s.finding.includes('prefer'),
    ),
  )
  assert.equal(store.summary(input.id).revision, input.revision)
})

test('references requires revision-bound local PNGs, checks access and rejects invalid data', async (t) => {
  const { store, root, input, access, image } = fixture(t)
  const valid = image('example.png')
  const args = { ...input, sources: [valid] }
  const invoke = (a: unknown) => referenceOperation(store, 'references', a, access)
  await assert.rejects(
    referenceOperation(store, 'references', args, () => {
      throw Error('Outside workspace')
    }),
    /Outside workspace/,
  )
  await assert.rejects(invoke({ ...args, revision: undefined }))
  await assert.rejects(invoke({ ...args, sources: [{ ...valid, url: 'file:///tmp/image' }] }))
  const tiny = new PNG({ width: 5, height: 5 })
  writeFileSync(join(root, valid.image), PNG.sync.write(tiny))
  await assert.rejects(invoke(args), /96px/)
  writeFileSync(join(root, valid.image), Buffer.alloc(128))
  await assert.rejects(invoke(args), /Expected a non-interlaced PNG/)
})
