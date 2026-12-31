import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_SETTINGS, parseSettings } from './settings.ts'
import { MOMENTS, readOptions } from './options.ts'
import { momentAt } from '../world/orbit.ts'

test('saved settings survive a round trip', () => {
  const chosen = { strength: 1.6, looking: 0, orbiting: false, showCamera: true }
  assert.deepEqual(parseSettings(JSON.stringify(chosen)), chosen)
})

test('settings saved before turning was followed keep it on', () => {
  assert.deepEqual(parseSettings('{"strength":0.7,"orbiting":false,"showCamera":true}'), { strength: 0.7, looking: 1, orbiting: false, showCamera: true })
})

test('missing or damaged settings fall back to the defaults', () => {
  for (const text of [null, '', '{', 'null', '7', '[]', '{"strength":"big","orbiting":1}', '{"strength":null}']) assert.deepEqual(parseSettings(text), DEFAULT_SETTINGS)
})

test('movement strength stays in range', () => {
  assert.equal(parseSettings('{"strength":90}').strength, 2)
  assert.equal(parseSettings('{"strength":-4}').strength, 0.5)
  assert.equal(parseSettings('{"looking":-4}').looking, 0)
})

test('each named moment starts in that part of the orbit', () => {
  for (const [name, fraction] of Object.entries(MOMENTS)) {
    assert.equal(momentAt(fraction).toLowerCase(), name)
    const { start } = readOptions(`?at=${name}`)
    assert.equal(momentAt(start).toLowerCase(), name)
    assert.ok(Math.abs((start % 1) - fraction) < 1e-9)
  }
})

test('address options ignore nonsense', () => {
  assert.deepEqual(readOptions(''), { start: MOMENTS.day + 1, quality: null, eye: null })
  assert.deepEqual(readOptions('?at=toString&quality=ultra&eye=1,2'), { start: MOMENTS.day + 1, quality: null, eye: null })
  assert.deepEqual(readOptions('?at=0.5&eye=0.1,-0.2,1.3'), { start: 0.5, quality: null, eye: { x: 0.1, y: -0.2, z: 1.3 } })
  assert.equal(readOptions('?eye=0,0,0').eye, null)
})
