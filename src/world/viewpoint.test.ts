import test from 'node:test'
import assert from 'node:assert/strict'
import { NEUTRAL_DISTANCE, projectToScreen, screenInWorld, type Vec3 } from '../parallax/projection.ts'
import { INNER, INNER_Z, OPENING, OPENING_Z, OUTER, OUTER_Z, PANE_Z } from './cabin.ts'
import { outlookFrom } from './viewpoint.ts'

const desktop = screenInWorld({ width: 1600, height: 900 })
const screens = [desktop, screenInWorld({ width: 390, height: 844 }), screenInWorld({ width: 3440, height: 1440 })]

const look = ({ x = 0, y = 0, z = NEUTRAL_DISTANCE }: Partial<Vec3>, screen = desktop, arrived = 1) => outlookFrom({ eye: { x, y, z }, arrived }, screen)

/** Where a point in the world shows on the viewer's screen, in the units their head moves in. */
function onScreen(point: Vec3, seat: Partial<Vec3>, screen = desktop) {
  const { eye, glass, pane } = look(seat, screen)
  const at = (p: Vec3) => ({ x: p.x - glass.x, y: p.y - glass.y, z: p.z - glass.z })
  const { x, y } = projectToScreen(at(point), at(eye))
  return { x: (x * screen.width) / pane.width, y: (y * screen.height) / pane.height }
}

/** How far to each side the viewer sees out, in degrees from straight ahead. */
function outside(seat: Partial<Vec3>, screen = desktop) {
  const { eye, glass, pane } = look(seat, screen)
  const angle = (side: number) => (Math.atan(Math.min((pane.width / 2 + side * eye.x) / (eye.z - glass.z), (OPENING + side * eye.x) / (eye.z - OPENING_Z))) * 180) / Math.PI
  return { left: angle(1), right: angle(-1), across: angle(1) + angle(-1) }
}

test('the welcome picture is a pane in the middle of the cabin', () => {
  assert.deepEqual(look({}, desktop, 0), { eye: { x: 0, y: 0, z: NEUTRAL_DISTANCE }, glass: { x: 0, y: 0, z: 0 }, pane: desktop })
})

test('at the window the pane never moves, whatever the head does', () => {
  for (const screen of screens) {
    const { glass, pane } = look({}, screen)
    assert.equal(glass.z, PANE_Z)
    for (const seat of [{ x: 0.7 }, { y: -0.4 }, { z: 0.6 }, { x: -1.5, y: 0.5, z: 2.6 }]) {
      const now = look(seat, screen)
      assert.deepEqual(now.glass, glass)
      assert.deepEqual(now.pane, pane)
    }
    // The round frame shows in the corners and just reaches the longer edge.
    const half = Math.max(pane.width, pane.height) / 2
    assert.ok(half > OPENING && half < OPENING * 1.06)
    assert.ok(Math.hypot(pane.width, pane.height) / 2 > OPENING * 1.08)
  }
})

test('the outside keeps pace with the head and the frame stays put', () => {
  const earth = { x: 300, y: -200, z: -5000 }
  const astronaut = { x: 1, y: -1, z: -14 }
  const frame = { x: OPENING, y: 0, z: OPENING_Z }
  for (const screen of screens) {
    for (const z of [NEUTRAL_DISTANCE, 0.9]) {
      const moved = (point: Vec3) => (onScreen(point, { x: 0.2, z }, screen).x - onScreen(point, { z }, screen).x) / 0.2
      assert.ok(Math.abs(moved(earth) - 1) < 0.01, `the Earth moved ${moved(earth)}`)
      assert.ok(moved(astronaut) > 0.93 && moved(astronaut) < 1, `the astronaut moved ${moved(astronaut)}`)
      assert.ok(moved(frame) > 0 && moved(frame) < 0.2, `the frame moved ${moved(frame)}`)
    }
  }
})

test('leaning in changes the size of things outside by exactly as much as the distance', () => {
  const size = (z: number) => onScreen({ x: 1000, y: 0, z: -9000 }, { z }).x
  assert.ok(Math.abs(size(NEUTRAL_DISTANCE * 0.8) / size(NEUTRAL_DISTANCE) - 0.8) < 0.001)
  assert.ok(Math.abs(size(NEUTRAL_DISTANCE * 1.3) / size(NEUTRAL_DISTANCE) - 1.3) < 0.001)
})

test('the view is wide, wider up close, and reaches round to the far side when moving aside', () => {
  assert.ok(outside({}).across > 60, `${outside({}).across}`)
  assert.ok(outside({ z: NEUTRAL_DISTANCE * 0.65 }).across > 80, `${outside({ z: NEUTRAL_DISTANCE * 0.65 }).across}`)
  assert.ok(outside({ x: 0.6 }).left > outside({}).left + 8)
  assert.ok(outside({ x: -0.6, z: NEUTRAL_DISTANCE * 0.65 }).right > 53)
})

test('the viewer stays inside the cabin and never jumps, wherever they move', () => {
  for (const screen of screens) {
    for (const x of [-2, -0.9, 0, 0.4, 2]) {
      for (const y of [-1, 0, 0.7]) {
        let last = look({ x, y, z: 3.2 }, screen)
        for (let z = 3.2; z >= 0.5; z -= 0.01) {
          const now = look({ x, y, z }, screen)
          const { eye } = now
          assert.ok(eye.z > PANE_Z + 0.15)
          if (eye.z < OUTER_Z) {
            const wall = INNER + ((eye.z - INNER_Z) * (OUTER - INNER)) / (OUTER_Z - INNER_Z)
            assert.ok(Math.hypot(eye.x, eye.y) < wall - 0.1, `through the wall at ${eye.x}, ${eye.y}, ${eye.z}`)
          }
          assert.ok(Math.hypot(eye.x - last.eye.x, eye.y - last.eye.y, eye.z - last.eye.z) < 0.03)
          last = now
        }
      }
    }
  }
})

test('floating up to the window goes steadily forward', () => {
  let last = look({}, desktop, 0)
  for (let arrived = 0.01; arrived <= 1.001; arrived += 0.01) {
    const now = look({}, desktop, Math.min(1, arrived))
    const step = last.eye.z - now.eye.z
    assert.ok(step > 0.005 && step < 0.035, `moved ${step} at ${arrived}`)
    last = now
  }
})
