import test from 'node:test'
import assert from 'node:assert/strict'
import { NEUTRAL_DISTANCE, screenInWorld } from '../parallax/projection.ts'
import { INNER, INNER_Z, OPENING, OPENING_Z, OUTER, OUTER_Z } from './cabin.ts'
import { outlookFrom } from './viewpoint.ts'

const desktop = screenInWorld({ width: 1600, height: 900 })
const screens = [desktop, screenInWorld({ width: 390, height: 844 }), screenInWorld({ width: 3440, height: 1440 })]
const DEGREE = Math.PI / 180

type Seat = { x?: number; y?: number; z?: number; turnX?: number; turnY?: number }
const look = ({ x = 0, y = 0, z = NEUTRAL_DISTANCE, turnX = 0, turnY = 0 }: Seat, screen = desktop) =>
  outlookFrom({ eye: { x, y, z }, turn: { x: turnX * DEGREE, y: turnY * DEGREE } }, screen)

/** How far to each side the viewer sees out through the round window, in degrees from straight ahead. */
function outside(seat: Seat, screen = desktop) {
  const { eye, glass } = look(seat, screen)
  const pane = eye.z - glass.z
  const hole = eye.z - OPENING_Z
  const left = Math.min((eye.x - glass.x + screen.width / 2) / pane, (eye.x + OPENING) / hole)
  const right = Math.min((glass.x + screen.width / 2 - eye.x) / pane, (OPENING - eye.x) / hole)
  const [l, r] = [Math.atan(left) / DEGREE, Math.atan(right) / DEGREE]
  return { left: l, right: r, across: l + r }
}

test('sitting back in the middle looks through a pane in the middle of the cabin', () => {
  assert.deepEqual(look({}), { eye: { x: 0, y: 0, z: NEUTRAL_DISTANCE }, glass: { x: 0, y: 0, z: 0 } })
  const back = look({ z: 2.4 })
  assert.equal(back.eye.z, 2.4)
  assert.equal(back.glass.z, 0)
})

test('leaning in opens the outside up until the frame leaves the screen', () => {
  let before = outside({}).across
  assert.ok(before < 25, `starts at ${before}`)
  for (const share of [0.9, 0.8, 0.7, 0.6]) {
    const now = outside({ z: NEUTRAL_DISTANCE * share }).across
    assert.ok(now > before + 4, `${now} after ${before} at ${share}`)
    before = now
  }
  assert.ok(before > 90, `only ${before} degrees at the window`)
  for (const screen of screens) {
    for (const share of [0.65, 0.5]) {
      const { eye, glass } = look({ z: NEUTRAL_DISTANCE * share }, screen)
      // Where the edge of the opening lands on the glass, against the edge of the screen.
      const rim = (OPENING * (eye.z - glass.z)) / (eye.z - OPENING_Z)
      assert.ok(rim > (Math.max(screen.width, screen.height) / 2) * 0.99, `the frame is ${rim} out`)
    }
  }
})

test('moving aside opens the other side, by more at the window', () => {
  const seated = outside({ x: 0.5 }).left - outside({}).left
  const close = outside({ x: 0.5, z: 0.94 }).left - outside({ z: 0.94 }).left
  assert.ok(seated > 5, `${seated}`)
  assert.ok(close > 5, `${close}`)
  assert.ok(outside({ x: 0.5, z: 0.94 }).left > 55)
  // Behind a fixed pane, moving aside narrows the view instead.
  assert.ok(outside({ x: 0.9 }).across > outside({}).across * 1.15)
})

test('turning the head opens the side it faces', () => {
  const across = (seat: Seat) => {
    const { eye, glass } = look(seat)
    const pane = eye.z - glass.z
    return { left: (eye.x - glass.x + desktop.width / 2) / pane, right: (glass.x + desktop.width / 2 - eye.x) / pane }
  }
  for (const z of [NEUTRAL_DISTANCE, 0.94]) {
    assert.ok(across({ z, turnX: 25 }).right > across({ z }).right * 1.25)
    assert.ok(across({ z, turnX: -25 }).left > across({ z }).left * 1.25)
  }
  assert.ok(outside({ z: 0.94, turnX: 25 }).right > outside({ z: 0.94 }).right + 5)
  const up = look({ turnY: 20 })
  assert.ok(up.glass.y > up.eye.y + 0.2)
})

test('the viewer stays inside the cabin and never jumps, wherever they move', () => {
  for (const screen of screens) {
    for (const x of [-2, -0.9, 0, 0.4, 2]) {
      for (const y of [-1, 0, 0.7]) {
        for (const turnX of [-34, 0, 20]) {
          let last = look({ x, y, z: 3.2, turnX }, screen)
          for (let z = 3.2; z >= 0.5; z -= 0.01) {
            const now = look({ x, y, z, turnX }, screen)
            const { eye, glass } = now
            assert.ok(eye.z > OPENING_Z + 0.1 && eye.z - glass.z > 0.45)
            if (eye.z < OUTER_Z) {
              const wall = INNER + ((eye.z - INNER_Z) * (OUTER - INNER)) / (OUTER_Z - INNER_Z)
              assert.ok(Math.hypot(eye.x, eye.y) < wall - 0.1, `through the wall at ${eye.x}, ${eye.y}, ${eye.z}`)
            }
            const step = Math.hypot(eye.x - last.eye.x, eye.y - last.eye.y, eye.z - last.eye.z)
            assert.ok(step < 0.12, `jumped ${step} at ${z}`)
            last = now
          }
        }
      }
    }
  }
})
