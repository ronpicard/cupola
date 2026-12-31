/**
 * Weightless objects: they drift, spin, bump into each other and ease back towards where they
 * belong. No rendering here, so the behaviour can be tested on its own.
 */

import type { Vec3 } from '../parallax/projection.ts'

export type Body = {
  position: Vec3
  velocity: Vec3
  home: Vec3
  radius: number
  mass: number
  /** Rotation as a unit quaternion, and spin in radians per second. */
  rotation: [number, number, number, number]
  spin: Vec3
  /** How far it wanders around home, in world units. */
  wander: number
  phase: number
}

/** Gentle pull towards home. Low enough that a nudge carries an object well away first. */
const HOME_PULL = 0.14
const AIR_DRAG = 0.22
const SPIN_DRAG = 0.1
const REST_SPIN = 0.16
const BOUNCE = 0.72
const MAX_SPEED = 1.6
const HELD_PULL = 60
const HELD_DRAG = 13

export const body = (options: Partial<Body> & { home: Vec3; radius: number }): Body => ({
  position: { ...options.home },
  velocity: { x: 0, y: 0, z: 0 },
  mass: Math.pow(options.radius * 10, 3),
  rotation: [0, 0, 0, 1],
  spin: { x: 0, y: 0, z: 0 },
  wander: 0.02,
  phase: 0,
  ...options,
})

function turn(b: Body, dt: number): void {
  const [x, y, z, w] = b.rotation
  const { x: sx, y: sy, z: sz } = b.spin
  const h = dt / 2
  const next: Body['rotation'] = [
    x + h * (sx * w + sy * z - sz * y),
    y + h * (sy * w + sz * x - sx * z),
    z + h * (sz * w + sx * y - sy * x),
    w - h * (sx * x + sy * y + sz * z),
  ]
  const n = Math.hypot(...next)
  b.rotation = [next[0] / n, next[1] / n, next[2] / n, next[3] / n]
}

export type Room = {
  /** Keeps objects between the round window and the viewer's face. */
  minZ: number
  maxZ: number
  /** Width of the free space at a given depth, as a distance from the middle. */
  radiusAt(z: number): number
}

export type Held = { body: Body; target: Vec3 }

/** Things part around the viewer's head from this far ahead and this far to each side. */
const HEAD_AHEAD = 0.36
const HEAD_ASIDE = 0.2

/** Slides an object off to the side of the viewer's head, so it never passes through their view. */
function makeWay(b: Body, eye: Vec3): void {
  const ahead = (b.position.z - eye.z) / (HEAD_AHEAD + b.radius)
  if (Math.abs(ahead) >= 1) return
  const clear = (HEAD_ASIDE + b.radius) * Math.sqrt(1 - ahead * ahead)
  const dx = b.position.x - eye.x
  const dy = b.position.y - eye.y
  const aside = Math.hypot(dx, dy)
  if (aside >= clear) return
  // Dead ahead there is no side to prefer, so go down, out of the way of the view.
  const [nx, ny] = aside > 1e-6 ? [dx / aside, dy / aside] : [0, -1]
  b.position.x = eye.x + nx * clear
  b.position.y = eye.y + ny * clear
  const into = b.velocity.x * nx + b.velocity.y * ny
  if (into < 0) {
    b.velocity.x -= nx * into
    b.velocity.y -= ny * into
  }
}

export function step(bodies: readonly Body[], room: Room, held: Held | null, time: number, dt: number, eye?: Vec3): void {
  for (const b of bodies) {
    const v = b.velocity
    if (held?.body === b) {
      v.x += ((held.target.x - b.position.x) * HELD_PULL - v.x * HELD_DRAG) * dt
      v.y += ((held.target.y - b.position.y) * HELD_PULL - v.y * HELD_DRAG) * dt
      v.z += ((held.target.z - b.position.z) * HELD_PULL - v.z * HELD_DRAG) * dt
    } else {
      const wx = b.home.x + Math.sin(time * 0.19 + b.phase) * b.wander
      const wy = b.home.y + Math.sin(time * 0.23 + b.phase * 1.7) * b.wander
      const wz = b.home.z + Math.sin(time * 0.15 + b.phase * 2.3) * b.wander
      v.x += ((wx - b.position.x) * HOME_PULL - v.x * AIR_DRAG) * dt
      v.y += ((wy - b.position.y) * HOME_PULL - v.y * AIR_DRAG) * dt
      v.z += ((wz - b.position.z) * HOME_PULL - v.z * AIR_DRAG) * dt
    }
    const speed = Math.hypot(v.x, v.y, v.z)
    if (speed > MAX_SPEED && held?.body !== b) {
      const k = MAX_SPEED / speed
      v.x *= k
      v.y *= k
      v.z *= k
    }
    b.position.x += v.x * dt
    b.position.y += v.y * dt
    b.position.z += v.z * dt

    // Spin settles to a slow tumble instead of stopping dead.
    const spin = Math.hypot(b.spin.x, b.spin.y, b.spin.z)
    if (spin > REST_SPIN) {
      const k = 1 - SPIN_DRAG * dt
      b.spin.x *= k
      b.spin.y *= k
      b.spin.z *= k
    }
    turn(b, dt)
    if (eye && held?.body !== b) makeWay(b, eye)

    if (b.position.z < room.minZ + b.radius) {
      b.position.z = room.minZ + b.radius
      if (v.z < 0) v.z *= -BOUNCE
    } else if (b.position.z > room.maxZ - b.radius) {
      b.position.z = room.maxZ - b.radius
      if (v.z > 0) v.z *= -BOUNCE
    }
    const out = Math.hypot(b.position.x, b.position.y)
    const limit = Math.max(room.radiusAt(b.position.z) - b.radius, 0.01)
    if (out > limit) {
      const nx = b.position.x / out
      const ny = b.position.y / out
      b.position.x = nx * limit
      b.position.y = ny * limit
      const into = v.x * nx + v.y * ny
      if (into > 0) {
        v.x -= nx * into * (1 + BOUNCE)
        v.y -= ny * into * (1 + BOUNCE)
      }
    }
  }

  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i]!
      const b = bodies[j]!
      const dx = b.position.x - a.position.x
      const dy = b.position.y - a.position.y
      const dz = b.position.z - a.position.z
      const reach = a.radius + b.radius
      const d2 = dx * dx + dy * dy + dz * dz
      if (d2 >= reach * reach || d2 === 0) continue
      const d = Math.sqrt(d2)
      const [nx, ny, nz] = [dx / d, dy / d, dz / d]
      const total = a.mass + b.mass
      const overlap = reach - d
      const shareA = (overlap * b.mass) / total
      const shareB = (overlap * a.mass) / total
      a.position.x -= nx * shareA
      a.position.y -= ny * shareA
      a.position.z -= nz * shareA
      b.position.x += nx * shareB
      b.position.y += ny * shareB
      b.position.z += nz * shareB
      const closing = (b.velocity.x - a.velocity.x) * nx + (b.velocity.y - a.velocity.y) * ny + (b.velocity.z - a.velocity.z) * nz
      if (closing >= 0) continue
      const impulse = (-(1 + BOUNCE) * closing * a.mass * b.mass) / total
      a.velocity.x -= (nx * impulse) / a.mass
      a.velocity.y -= (ny * impulse) / a.mass
      a.velocity.z -= (nz * impulse) / a.mass
      b.velocity.x += (nx * impulse) / b.mass
      b.velocity.y += (ny * impulse) / b.mass
      b.velocity.z += (nz * impulse) / b.mass
      // A glancing knock sets both turning.
      a.spin.x += ny * closing * 1.5
      a.spin.y -= nx * closing * 1.5
      b.spin.x -= ny * closing * 1.5
      b.spin.y += nx * closing * 1.5
    }
  }
}

/** A poke at `hit` along `direction`. Off-centre pokes make it spin. */
export function nudge(b: Body, hit: Vec3, direction: Vec3, strength: number): void {
  b.velocity.x += direction.x * strength
  b.velocity.y += direction.y * strength
  b.velocity.z += direction.z * strength
  const rx = (hit.x - b.position.x) / b.radius
  const ry = (hit.y - b.position.y) / b.radius
  const rz = (hit.z - b.position.z) / b.radius
  const k = strength * 7
  b.spin.x += (ry * direction.z - rz * direction.y) * k
  b.spin.y += (rz * direction.x - rx * direction.z) * k
  b.spin.z += (rx * direction.y - ry * direction.x) * k
}
