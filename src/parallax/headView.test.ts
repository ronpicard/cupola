import test from 'node:test'
import assert from 'node:assert/strict'
import { HeadView, softLimit, type HeadViewScale } from './headView.ts'
import { OneEuro } from './oneEuro.ts'
import { PointerView } from './pointerView.ts'
import { NEUTRAL_DISTANCE } from './projection.ts'

const scale: HeadViewScale = { screenHeightCm: 20, screen: { width: 2, height: 1.2 }, strength: 1 }
const FRAME = 1000 / 30

/** Seeded noise so a failure is always the same failure. */
function noise(seed: number) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647 - 0.5
  }
}

function calibrated(x = 3, y = -4, z = 58) {
  const view = new HeadView()
  let t = 1000
  while (view.status !== 'tracking') {
    view.sample({ x, y, z }, t)
    t += FRAME
    assert.ok(t < 4000, 'never calibrated')
  }
  return { view, t }
}

function settle(view: HeadView, from: number, seconds: number, feed?: (t: number) => { x: number; y: number; z: number } | null) {
  let eye = view.eyeAt(from, 0.01, scale)
  for (let t = from; t < from + seconds * 1000; t += FRAME) {
    if (feed) view.sample(feed(t), t)
    for (let i = 0; i < 2; i++) eye = view.eyeAt(t + (i * FRAME) / 2, FRAME / 2000, scale)
  }
  return { ...eye }
}

test('wherever you sit becomes the middle', () => {
  const { view, t } = calibrated()
  const eye = settle(view, t, 1, () => ({ x: 3, y: -4, z: 58 }))
  assert.ok(Math.hypot(eye.x, eye.y) < 0.01)
  assert.ok(Math.abs(eye.z - NEUTRAL_DISTANCE) < 0.01)
})

test('ten centimetres of head movement is ten centimetres of window', () => {
  const { view, t } = calibrated(0, 0, 60)
  const eye = settle(view, t, 2, () => ({ x: 10, y: 0, z: 60 }))
  assert.ok(Math.abs(eye.x - (10 / 20) * 1.2) < 0.02, `${eye.x}`)
})

test('leaning in brings the eye closer to the glass', () => {
  const { view, t } = calibrated(0, 0, 60)
  assert.ok(settle(view, t, 2, () => ({ x: 0, y: 0, z: 40 })).z < NEUTRAL_DISTANCE * 0.75)
})

test('holds, then drifts home when the face leaves, and picks up again', () => {
  const { view, t } = calibrated(0, 0, 60)
  settle(view, t, 1, () => ({ x: 8, y: 0, z: 60 }))
  const held = settle(view, t + 1000, 0.5, () => null)
  assert.ok(held.x > 0.3, 'let go too early')
  const home = settle(view, t + 1500, 6, () => null)
  assert.equal(view.status, 'lost')
  assert.ok(Math.abs(home.x) < 0.03, `${home.x}`)
  view.sample({ x: 1, y: 0, z: 60 }, t + 8000)
  assert.equal(view.status, 'tracking')
})

test('a still head gives a still picture through camera noise', () => {
  const { view, t } = calibrated(0, 0, 60)
  const n = noise(7)
  const xs: number[] = []
  settle(view, t, 1, () => ({ x: n() * 0.12, y: n() * 0.12, z: 60 + n() * 0.8 }))
  for (let at = t + 1000; at < t + 4000; at += FRAME) {
    view.sample({ x: n() * 0.12, y: n() * 0.12, z: 60 + n() * 0.8 }, at)
    xs.push(view.eyeAt(at + 10, FRAME / 1000, scale).x)
  }
  const spread = Math.max(...xs) - Math.min(...xs)
  // Under a fifth of a percent of the screen's width.
  assert.ok(spread < 0.004, `wobbles by ${spread}`)
})

test('keeps up with a moving head', () => {
  const { view, t } = calibrated(0, 0, 60)
  const path = (at: number) => 8 * Math.sin(((at - t) / 1000) * Math.PI)
  let worst = 0
  for (let at = t; at < t + 4000; at += FRAME) {
    view.sample({ x: path(at), y: 0, z: 60 }, at)
    for (let i = 1; i <= 4; i++) {
      const now = at + (i * FRAME) / 4
      const eye = view.eyeAt(now, FRAME / 4000, scale)
      if (at > t + 1000) worst = Math.max(worst, Math.abs(eye.x - (path(now) / 20) * 1.2))
    }
  }
  // 8 cm each way, once every two seconds: stay within 2 cm throughout.
  assert.ok(worst < (2 / 20) * 1.2, `fell ${((worst / 1.2) * 20).toFixed(2)} cm behind`)
})

test('recentring takes the new position as the middle', () => {
  const { view, t } = calibrated(0, 0, 60)
  view.recenter()
  const eye = settle(view, t, 3, () => ({ x: 12, y: 3, z: 70 }))
  assert.ok(Math.hypot(eye.x, eye.y) < 0.02)
})

test('soft limit is exact near the middle and never passes its limit', () => {
  assert.equal(softLimit(0.5, 1), 0.5)
  assert.ok(softLimit(50, 1) <= 1)
  assert.ok(softLimit(-50, 1) >= -1)
  assert.ok(softLimit(0.9, 1) > softLimit(0.8, 1))
})

test('one euro filter starts at the first value and settles on a constant', () => {
  const f = new OneEuro({ minCutoff: 1, beta: 0.1, derivativeCutoff: 1 })
  assert.equal(f.push(5, 0.033), 5)
  for (let i = 0; i < 200; i++) f.push(9, 0.033)
  assert.ok(Math.abs(f.value - 9) < 0.01)
})

test('the mouse moves the eye towards the pointer, and tilt starts from how the phone is held', () => {
  const run = (v: PointerView) => {
    let eye = v.eyeAt(0.016, scale.screen, 1)
    for (let i = 0; i < 200; i++) eye = v.eyeAt(0.016, scale.screen, 1)
    return eye
  }
  const mouse = new PointerView()
  mouse.lookAt(1, -1)
  assert.ok(run(mouse).x > 0.3 && run(mouse).y < -0.2)
  const phone = new PointerView()
  phone.tilt(45, 0)
  assert.ok(Math.abs(run(phone).x) < 0.001)
  phone.tilt(45, 20)
  assert.ok(run(phone).x < -0.2)
})
