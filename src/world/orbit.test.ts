import test from 'node:test'
import assert from 'node:assert/strict'
import { ALTITUDE, cross, dot, facing, hitEarth, latLon, momentAt, orbitAt, spaceAhead, sunlightAt, swing, type V3 } from './orbit.ts'
import { placeName } from './places.ts'

const near = (a: number, b: number, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`)

test('the window axes are a right-handed rotation everywhere on the orbit', () => {
  for (let lap = 0; lap < 3; lap += 0.07) {
    const s = orbitAt(lap)
    for (const v of [s.right, s.up, s.back, s.sun, s.sunInWindow]) near(Math.hypot(...v), 1)
    near(dot(s.right, s.up), 0)
    near(dot(s.right, s.back), 0)
    near(dot(cross(s.right, s.up), s.back), 1)
    near(Math.hypot(...s.position), 1 + ALTITUDE)
  }
})

test('the sun is overhead at noon, behind the Earth at midnight and at the edge in between', () => {
  const height = (lap: number) => {
    const s = orbitAt(lap)
    return dot(s.position, s.sun) / Math.hypot(...s.position)
  }
  assert.ok(height(0.25) > 0.6)
  assert.ok(height(0.75) < -0.6)
  near(height(0), 0, 1e-6)
  near(height(0.5), 0, 1e-6)
  assert.equal(sunlightAt(orbitAt(0.25)), 1)
  assert.equal(sunlightAt(orbitAt(0.75)), 0)
})

test('the middle of the window always looks at the ground, with the horizon above', () => {
  for (let lap = 0; lap < 1; lap += 0.05) {
    const s = orbitAt(lap)
    assert.ok(hitEarth(s.position, [-s.back[0], -s.back[1], -s.back[2]]))
    const up: V3 = [-s.back[0] + s.up[0] * 0.8, -s.back[1] + s.up[1] * 0.8, -s.back[2] + s.up[2] * 0.8]
    const n = Math.hypot(...up)
    assert.equal(hitEarth(s.position, [up[0] / n, up[1] / n, up[2] / n]), null)
  }
})

test('latitude stays inside the orbit tilt', () => {
  for (let lap = 0; lap < 1; lap += 0.02) assert.ok(Math.abs(latLon(orbitAt(lap).position).lat) <= 51.61)
})

test('names moments and places', () => {
  assert.deepEqual([0.01, 0.25, 0.5, 0.75, 1.98].map(momentAt), ['Sunrise', 'Day', 'Sunset', 'Night', 'Sunrise'])
  assert.equal(placeName(27.5, 30), 'Egypt and the Nile')
  assert.equal(placeName(36, 139), 'Japan')
  assert.equal(placeName(-20, 179), 'the South Pacific')
})

test('looking round turns the view the way the head goes, and keeps it a rotation', () => {
  const s = orbitAt(0.14)
  const seen = swing(s, facing({ x: 0.5, y: -0.3, tilt: 0.4 }))
  for (const v of [seen.right, seen.up, seen.back, seen.sunInWindow]) near(Math.hypot(...v), 1)
  near(dot(seen.right, seen.up), 0)
  near(dot(cross(seen.right, seen.up), seen.back), 1)
  const ahead = (turn: { x?: number; y?: number; tilt?: number }) => {
    const { back, up } = swing(s, facing({ x: 0, y: 0, tilt: 0, ...turn }))
    return { across: -dot(back, s.right), upward: -dot(back, s.up), lean: dot(up, s.right) }
  }
  near(ahead({ x: 0.5 }).across, Math.sin(0.5))
  near(ahead({ y: 0.3 }).upward, Math.sin(0.3))
  near(ahead({ tilt: 0.4 }).lean, Math.sin(0.4))
  assert.deepEqual(swing(s, facing({ x: 0, y: 0, tilt: 0 })).position, s.position)
})

test('stars come out only when looking away from the Earth', () => {
  const { position } = orbitAt(0.25)
  const out: V3 = [position[0] / (1 + ALTITUDE), position[1] / (1 + ALTITUDE), position[2] / (1 + ALTITUDE)]
  assert.equal(spaceAhead(position, [-out[0], -out[1], -out[2]]), 0)
  assert.equal(spaceAhead(position, out), 1)
  const s = orbitAt(0.25)
  assert.equal(spaceAhead(position, [-s.back[0], -s.back[1], -s.back[2]]), 0)
})
