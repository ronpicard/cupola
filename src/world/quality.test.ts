import test from 'node:test'
import assert from 'node:assert/strict'
import { FrameWatch, QUALITY, pinnedQuality } from './quality.ts'

test('steady 60 fps never steps down, sustained 25 fps does', () => {
  const good = new FrameWatch()
  for (let i = 0; i < 5000; i++) assert.equal(good.frame(1 / 60), false)
  const bad = new FrameWatch()
  let steps = 0
  for (let i = 0; i < 400; i++) if (bad.frame(1 / 25)) steps++
  assert.ok(steps >= 2)
})

test('one long stall is ignored', () => {
  const watch = new FrameWatch()
  for (let i = 0; i < 200; i++) assert.equal(watch.frame(i % 50 === 0 ? 1.5 : 1 / 60), false)
})

test('only known names pin the quality', () => {
  assert.equal(pinnedQuality('high'), 0)
  assert.equal(pinnedQuality('low'), QUALITY.length - 1)
  assert.equal(pinnedQuality('ultra'), null)
  assert.equal(pinnedQuality(null), null)
})
