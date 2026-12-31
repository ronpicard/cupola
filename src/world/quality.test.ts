import test from 'node:test'
import assert from 'node:assert/strict'
import { FrameWatch, QUALITY, pinnedQuality } from './quality.ts'

test('steady 60 fps never steps down, sustained 25 fps does', () => {
  const good = new FrameWatch()
  for (let i = 0; i < 5000; i++) assert.equal(good.frame(1 / 60, 0), false)
  const bad = new FrameWatch()
  let steps = 0
  for (let i = 0; i < 400; i++) if (bad.frame(1 / 25, 0)) steps++
  assert.ok(steps >= 2)
})

test('one long stall is ignored', () => {
  const watch = new FrameWatch()
  for (let i = 0; i < 200; i++) assert.equal(watch.frame(i % 50 === 0 ? 1.5 : 1 / 60, 0), false)
})

/** How often a watch says to step down over ten seconds or so of frames. */
function steps(frame: (i: number) => number, level = 0) {
  const watch = new FrameWatch()
  let count = 0
  for (let i = 0; i < 1000; i++) if (watch.frame(frame(i), level)) count++
  return count
}

test('a fast screen that keeps missing its turn steps down until it is even, but keeps the glow', () => {
  const missing = (i: number) => (i % 2 ? 1 / 120 : 2 / 120)
  assert.ok(steps(missing) >= 2)
  assert.ok(steps(missing, 1) >= 2)
  assert.equal(steps(missing, 2), 0)
})

test('even frames are left alone at any rate, with the odd one late and the clock a little off', () => {
  for (const rate of [48, 60, 120, 144]) assert.equal(steps((i) => (i % 12 === 0 ? 2 : 1 + 0.12 * Math.sin(i * 1.7)) / rate), 0, `${rate} a second`)
})

test('only known names pin the quality', () => {
  assert.equal(pinnedQuality('high'), 0)
  assert.equal(pinnedQuality('low'), QUALITY.length - 1)
  assert.equal(pinnedQuality('ultra'), null)
  assert.equal(pinnedQuality(null), null)
})
