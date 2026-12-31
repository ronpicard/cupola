import test from 'node:test'
import assert from 'node:assert/strict'
import { NEUTRAL_DISTANCE, projectToScreen, screenInWorld, type Vec3 } from '../parallax/projection.ts'
import type { HeadTurn } from '../parallax/eyes.ts'
import { INNER, INNER_Z, MODULE_BACK, MODULE_HEIGHT, MODULE_LENGTH, OPENING, OPENING_Z, OUTER, OUTER_Z, PANE_Z } from './cabin.ts'
import type { V3 } from './orbit.ts'
import { outlookFrom } from './viewpoint.ts'

const desktop = screenInWorld({ width: 1600, height: 900 })
const screens = [desktop, screenInWorld({ width: 390, height: 844 }), screenInWorld({ width: 3440, height: 1440 })]

type Seat = Partial<Vec3> & { turn?: Partial<HeadTurn> }
const look = ({ x = 0, y = 0, z = NEUTRAL_DISTANCE, turn = {} }: Seat, screen = desktop, arrived = 1) =>
  outlookFrom({ eye: { x, y, z }, turn: { x: 0, y: 0, tilt: 0, ...turn }, arrived }, screen)

/** Where a point in the world shows on the viewer's screen, in the units their head moves in. */
function onScreen(point: Vec3, at: Seat, screen = desktop) {
  const { eye, facing, seat, pane } = look(at, screen)
  const from: V3 = [point.x - eye.x, point.y - eye.y, point.z - eye.z]
  const along = (axis: V3) => axis[0] * from[0] + axis[1] * from[1] + axis[2] * from[2]
  const { x, y } = projectToScreen({ x: seat.x + along(facing.right), y: seat.y + along(facing.up), z: seat.z + along(facing.back) }, seat)
  return { x: (x * screen.width) / pane.width, y: (y * screen.height) / pane.height }
}

const earth = { x: 300, y: -200, z: -5000 }
const astronaut = { x: 1, y: -1, z: -14 }
const frame = { x: OPENING, y: 0, z: OPENING_Z }

test('the welcome picture looks across the cabin through a screen in the middle of it', () => {
  const { eye, seat, pane } = look({}, desktop, 0)
  assert.deepEqual([eye, seat, pane], [{ x: 0, y: 0, z: NEUTRAL_DISTANCE }, { x: 0, y: 0, z: NEUTRAL_DISTANCE }, desktop])
})

test('at the window the whole round frame is in view, with some of the cabin around it', () => {
  for (const screen of screens) {
    const edge = onScreen(frame, {}, screen).x
    assert.ok(edge < (Math.min(screen.width, screen.height) / 2) * 0.97, `reaches ${edge}`)
    assert.ok(edge > (Math.min(screen.width, screen.height) / 2) * 0.6, `reaches only ${edge}`)
  }
})

test('turning the head carries everything across the screen together', () => {
  // The station's frame, the astronaut and the Earth, all straight ahead at very different distances.
  const line = [-1, -14, -5000].map((z) => ({ x: 0, y: 0, z }))
  for (const turn of [{ x: 0.3 }, { x: -0.5, y: 0.2 }, { y: -0.4, tilt: 0.3 }]) {
    const [near, middle, far] = line.map((point) => onScreen(point, { turn }))
    assert.ok(Math.hypot(near!.x, near!.y) > 0.4, 'hardly moved')
    for (const p of [middle!, far!]) assert.ok(Math.hypot(p.x - near!.x, p.y - near!.y) < 1e-9, 'came apart')
  }
  // Turning right brings what is on the right to the middle, and looking up brings down what is above.
  assert.ok(onScreen({ x: 3, y: 0, z: -3 }, { turn: { x: 0.7 } }).x < 0.3)
  assert.ok(onScreen({ x: 0, y: 0, z: -3 }, { turn: { y: 0.3 } }).y < -0.3)
})

test('moving aside, the distance keeps pace with the head and what is near slips past it', () => {
  for (const screen of screens) {
    for (const z of [NEUTRAL_DISTANCE, 0.9]) {
      const moved = (point: Vec3) => (onScreen(point, { x: 0.2, z }, screen).x - onScreen(point, { z }, screen).x) / 0.2
      assert.ok(Math.abs(moved(earth) - 1) < 0.01, `the Earth moved ${moved(earth)}`)
      assert.ok(moved(astronaut) > 0.88 && moved(astronaut) < 1, `the astronaut moved ${moved(astronaut)}`)
      assert.ok(moved(frame) > 0.2 && moved(frame) < 0.5, `the frame moved ${moved(frame)}`)
    }
  }
})

test('leaning in changes the size of distant things by exactly as much as the distance', () => {
  const size = (z: number) => onScreen({ x: 1000, y: 0, z: -9000 }, { z }).x
  assert.ok(Math.abs(size(NEUTRAL_DISTANCE * 0.8) / size(NEUTRAL_DISTANCE) - 0.8) < 0.001)
  assert.ok(Math.abs(size(NEUTRAL_DISTANCE * 1.3) / size(NEUTRAL_DISTANCE) - 1.3) < 0.001)
})

test('leaning in goes towards whatever is on the screen', () => {
  for (const turn of [{}, { x: 0.9 }, { x: -0.6, y: 0.4, tilt: 0.2 }]) {
    const { eye, facing } = look({ turn })
    const ahead = { x: eye.x - facing.back[0] * 1.2, y: eye.y - facing.back[1] * 1.2, z: eye.z - facing.back[2] * 1.2 }
    const close = onScreen(ahead, { z: NEUTRAL_DISTANCE * 0.6, turn })
    assert.ok(Math.hypot(close.x, close.y) < 1e-6, `slid aside to ${close.x}, ${close.y}`)
  }
})

test('the viewer stays inside the station and never jumps, wherever they move and look', () => {
  for (const screen of screens) {
    for (const turn of [{}, { x: 1, y: -0.7 }, { x: -1, y: 0.7, tilt: 0.5 }]) {
      for (const x of [-2, -0.9, 0, 0.4, 2]) {
        for (const y of [-1, 0, 0.7]) {
          let last = look({ x, y, z: 3.2, turn }, screen)
          for (let z = 3.2; z >= 0.5; z -= 0.01) {
            const now = look({ x, y, z, turn }, screen)
            const { eye } = now
            assert.ok(eye.z > PANE_Z + 0.15 && eye.z < MODULE_BACK - 0.3, `at ${eye.z}`)
            assert.ok(Math.abs(eye.x) < MODULE_LENGTH - 0.3 && Math.abs(eye.y) < MODULE_HEIGHT - 0.3)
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
