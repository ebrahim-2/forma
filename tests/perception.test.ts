import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { readSource } from '../src/validate.ts'
import { observe } from '../src/perception.ts'

const sample = () => readSource(join(import.meta.dirname, '../examples/wayfare'))
const start = { key: 'map-search/ready' }

test('observation follows a named setback and measures visible targets without changing the project', async () => {
  const source = sample()
  const steps = structuredClone(source.project.screens[0].states[0].steps)
  const result = await observe(source, start, { steps: 4, element: 'alternative-0', limit: 2 })
  assert.deepEqual(result.history, [
    'map-search/ready',
    'map-details/ready',
    'map-checkout/ready',
    'map-checkout/sold-out',
  ])
  assert.equal(result.target.key, start.key)
  assert.equal(result.key, 'map-checkout/sold-out')
  assert.equal(result.completed, 4)
  assert.equal(result.available, steps?.length)
  assert.equal(result.controls.length, 2)
  assert.ok(result.controlsFound > result.controls.length)
  assert.ok(result.selection)
  assert.equal(result.selection.id, 'alternative-0')
  assert.equal(result.selection.viewport, 'inside')
  assert.equal(result.selection.role, 'button')
  assert.ok(result.selection.box[2] > 100 && result.selection.box[3] > 30)
  assert.ok(result.selection.style.size > 0)
  assert.equal(result.headings[0].role, 'h1')
  assert.ok(result.hierarchy[0].size >= result.hierarchy[1].size)
  assert.deepEqual(source.project.screens[0].states[0].steps, steps)
})

test('focused observation supports RTL, larger type, checked controls and CSS selectors', async () => {
  const result = await observe(
    sample(),
    { ...start, locale: 'ar', theme: 'dark', fontScale: 1.25 },
    { steps: 3, element: '[data-id="late"]', limit: 1 },
  )
  assert.equal(result.direction, 'rtl')
  assert.equal(result.key, 'map-checkout/ready')
  assert.equal(result.selection?.checked, true)
  assert.equal(result.selection?.id, 'late')
  assert.equal(result.hierarchy.length, 1)
  assert.equal(result.target.fontScale, 1.25)
})

test('invalid targets, ambiguous selectors and action failures never produce a successful observation', async () => {
  const src = sample()
  await assert.rejects(observe(src, start, { steps: 99 }), /defines/)
  await assert.rejects(observe(src, start, { limit: 0 }))
  await assert.rejects(observe(src, start, { element: 'button' }), /unique/)
  await assert.rejects(
    observe(src, start, { element: 'button);window.location.href="remote"' }),
    /Invalid element selector/,
  )
  const state = src.project.screens[0].states[0]
  state.steps = [{ expect: 'h1', value: 'Impossible heading' }]
  src.files['project.json'] = Buffer.from(JSON.stringify(src.project))
  await assert.rejects(observe(src, start, { steps: 1 }), /Step 1 expected/)
})
