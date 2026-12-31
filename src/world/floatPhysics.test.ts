import test from 'node:test'
import assert from 'node:assert/strict'
import { body, nudge, step, type Room } from './floatPhysics.ts'

const room: Room = { minZ: -0.9, maxZ: 0.8, radiusAt: () => 0.6 }
const run = (bodies: ReturnType<typeof body>[], seconds: number, check?: () => void) => {
  for (let t = 0; t < seconds; t += 1 / 60) {
    step(bodies, room, null, t, 1 / 60)
    check?.()
  }
}

test('a nudged object drifts off, then finds its way home', () => {
  const b = body({ home: { x: 0, y: 0, z: 0 }, radius: 0.05, wander: 0 })
  nudge(b, { x: 0.05, y: 0, z: 0.03 }, { x: 0, y: 0, z: -1 }, 0.4)
  assert.ok(Math.abs(b.spin.y) > 0.5, 'an off-centre poke should spin it')
  run([b], 1)
  assert.ok(b.position.z < -0.2)
  run([b], 60)
  assert.ok(Math.hypot(b.position.x, b.position.y, b.position.z) < 0.05)
})

test('nothing escapes the room, even when thrown hard', () => {
  const b = body({ home: { x: 0, y: 0, z: 0 }, radius: 0.05 })
  b.velocity = { x: 9, y: -7, z: 8 }
  run([b], 20, () => {
    assert.ok(Math.hypot(b.position.x, b.position.y) <= 0.5501)
    assert.ok(b.position.z >= -0.8501 && b.position.z <= 0.7501)
  })
})

test('things part around the viewer, and one being held does not', () => {
  const eye = { x: 0, y: 0, z: 1.4 }
  const loose = body({ home: { x: 0.02, y: 0, z: 0.4 }, radius: 0.05, wander: 0 })
  const held = body({ home: { x: 0, y: 0.1, z: 0 }, radius: 0.05, wander: 0 })
  for (let t = 0; t < 2; t += 1 / 60) {
    eye.z = Math.max(-0.7, eye.z - 1.6 / 60)
    step([loose, held], room, { body: held, target: { x: 0, y: 0.1, z: 0 } }, t, 1 / 60, eye)
    const gap = Math.hypot(loose.position.x - eye.x, loose.position.y - eye.y, loose.position.z - eye.z)
    assert.ok(gap > 0.2, `came within ${gap}`)
  }
  assert.ok(Math.hypot(held.position.x, held.position.y - 0.1, held.position.z) < 0.02)
})

test('a collision separates the pair and keeps total momentum', () => {
  const a = body({ home: { x: -0.2, y: 0, z: 0 }, radius: 0.05, wander: 0 })
  const b = body({ home: { x: 0.2, y: 0, z: 0 }, radius: 0.08, wander: 0 })
  a.position = { x: -0.06, y: 0, z: 0 }
  b.position = { x: 0.06, y: 0, z: 0 }
  a.velocity.x = 0.5
  const before = a.mass * a.velocity.x + b.mass * b.velocity.x
  step([a, b], room, null, 0, 1e-6)
  assert.ok(Math.abs(a.mass * a.velocity.x + b.mass * b.velocity.x - before) < before * 0.001)
  assert.ok(b.velocity.x > 0)
  assert.ok(b.position.x - a.position.x >= 0.1299)
})

test('a held object follows the pointer', () => {
  const b = body({ home: { x: 0, y: 0, z: 0 }, radius: 0.05 })
  for (let t = 0; t < 1.5; t += 1 / 60) step([b], room, { body: b, target: { x: 0.3, y: 0.2, z: 0.1 } }, t, 1 / 60)
  assert.ok(Math.hypot(b.position.x - 0.3, b.position.y - 0.2, b.position.z - 0.1) < 0.02)
})

test('rotation stays a unit quaternion', () => {
  const b = body({ home: { x: 0, y: 0, z: 0 }, radius: 0.05, spin: { x: 3, y: -5, z: 2 } })
  run([b], 10)
  assert.ok(Math.abs(Math.hypot(...b.rotation) - 1) < 1e-9)
})
