/**
 * Where the station is and which way the window faces. One number, `lap`, drives everything: its
 * fraction is the place in the orbit (0 sunrise, 0.25 noon, 0.5 sunset, 0.75 midnight) and its
 * whole part counts laps, with the Earth turning a little further east under each one.
 *
 * Vectors are plain triples. Two frames matter here: the sky (x to the vernal equinox, z to the
 * celestial north pole) and the Earth (x to 0 N 0 E, z to the north pole).
 */

export type V3 = readonly [number, number, number]

const RAD = Math.PI / 180
/** The space station's real orbital tilt. */
const INCLINATION = 51.6 * RAD
/** Longitude of the ascending node in the sky. */
const ASCENDING_NODE = 0
/** Late August, to match the season of the surface map. */
const SUN_DECLINATION = 9 * RAD
const SUN_RIGHT_ASCENSION = 170 * RAD
/** How far the Earth turns during one real 92-minute orbit. */
const EARTH_TURN_PER_LAP = 23.2 * RAD
/** Chosen so the first lap crosses the United States by night and Europe in the morning. */
const EARTH_TURN_START = 102 * RAD

/** Height above the ground in Earth radii. Higher than the real station's 0.066, so more of the map is in view. */
export const ALTITUDE = 0.16
/** How far the middle of the window looks below straight ahead. */
export const VIEW_PITCH = -39 * RAD
/** And how far it looks towards the pole, off the direction of travel. */
export const VIEW_YAW = 24 * RAD

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s]
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const normalize = (a: V3): V3 => scale(a, 1 / Math.hypot(...a))

/** Rotate about the polar axis. */
const spin = (a: V3, angle: number): V3 => {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return [a[0] * c - a[1] * s, a[0] * s + a[1] * c, a[2]]
}

/** Station position (unit vector) for an angle along the orbit from the ascending node. */
function alongOrbit(angle: number): V3 {
  const x = Math.cos(angle)
  const y = Math.sin(angle)
  return spin([x, y * Math.cos(INCLINATION), y * Math.sin(INCLINATION)], ASCENDING_NODE)
}

const SUN_SKY: V3 = [
  Math.cos(SUN_DECLINATION) * Math.cos(SUN_RIGHT_ASCENSION),
  Math.cos(SUN_DECLINATION) * Math.sin(SUN_RIGHT_ASCENSION),
  Math.sin(SUN_DECLINATION),
]
/** The point in the orbit closest to the sun. */
const NOON_ANGLE = Math.atan2(dot(SUN_SKY, alongOrbit(Math.PI / 2)), dot(SUN_SKY, alongOrbit(0)))

export type OrbitState = {
  /** The window's right, up and back directions in the Earth frame: the columns of a rotation matrix. */
  right: V3
  up: V3
  back: V3
  /** Station position in the Earth frame, in Earth radii. */
  position: V3
  /** Direction to the sun in the Earth frame. */
  sun: V3
  /** Direction to the sun as seen from the window (x right, y up, z towards the viewer). */
  sunInWindow: V3
  /** Angle of the Earth frame relative to the sky, for placing the stars. */
  earthAngle: number
}

export function orbitAt(lap: number): OrbitState {
  const angle = NOON_ANGLE + (lap - 0.25) * 2 * Math.PI
  const out = alongOrbit(angle)
  const forward = alongOrbit(angle + Math.PI / 2)
  const left = cross(out, forward)

  const heading = add(scale(forward, Math.cos(VIEW_YAW)), scale(left, Math.sin(VIEW_YAW)))
  const view = add(scale(heading, Math.cos(VIEW_PITCH)), scale(out, Math.sin(VIEW_PITCH)))
  const back = scale(view, -1)
  const right = normalize(cross(heading, out))
  const up = cross(back, right)

  const earthAngle = EARTH_TURN_START + lap * EARTH_TURN_PER_LAP
  const toEarth = (v: V3) => spin(v, -earthAngle)
  return {
    right: toEarth(right),
    up: toEarth(up),
    back: toEarth(back),
    position: scale(toEarth(out), 1 + ALTITUDE),
    sun: toEarth(SUN_SKY),
    sunInWindow: [dot(SUN_SKY, right), dot(SUN_SKY, up), dot(SUN_SKY, back)],
    earthAngle,
  }
}

/** Which way someone at the window looks: right, up and back, as directions seen from the window itself. */
export type Facing = { right: V3; up: V3; back: V3 }

/** `x` turns to the right, `y` upwards, and `tilt` tips towards the right shoulder, in radians. */
export function facing({ x, y, tilt }: { x: number; y: number; tilt: number }): Facing {
  const [cx, sx, cy, sy, ct, st] = [Math.cos(x), Math.sin(x), Math.cos(y), Math.sin(y), Math.cos(tilt), Math.sin(tilt)]
  const back: V3 = [-sx * cy, -sy, cx * cy]
  const level: V3 = [cx, 0, sx]
  const upright = cross(back, level)
  return { right: add(scale(level, ct), scale(upright, -st)), up: add(scale(upright, ct), scale(level, st)), back }
}

/** The same place and time with the window swung round. */
export function swing(state: OrbitState, to: Facing): OrbitState {
  const { right, up, back, sun } = state
  const inEarth = (v: V3) => add(add(scale(right, v[0]), scale(up, v[1])), scale(back, v[2]))
  const [r, u, b] = [inEarth(to.right), inEarth(to.up), inEarth(to.back)]
  return { ...state, right: r, up: u, back: b, sunInWindow: [dot(sun, r), dot(sun, u), dot(sun, b)] }
}

/** 0 with the Earth or its edge in the middle of the view, up to 1 with nothing there but space. `gaze` is a unit direction. */
export function spaceAhead(position: V3, gaze: V3): number {
  const distance = Math.hypot(...position)
  // How far the gaze and the Earth's edge are from straight down, in radians.
  const fromNadir = Math.acos(Math.max(-1, Math.min(1, -dot(position, gaze) / distance)))
  const t = Math.max(0, Math.min(1, (fromNadir - Math.asin(1 / distance) - 0.12) / 0.5))
  return t * t * (3 - 2 * t)
}

/** First point where a ray from `origin` meets the unit sphere, or null when it misses. */
export function hitEarth(origin: V3, direction: V3): V3 | null {
  const b = dot(origin, direction)
  const c = dot(origin, origin) - 1
  const h = b * b - c
  if (h < 0 || b > 0) return null
  return add(origin, scale(direction, -b - Math.sqrt(h)))
}

export function latLon(point: V3): { lat: number; lon: number } {
  const p = normalize(point)
  return { lat: Math.asin(Math.max(-1, Math.min(1, p[2]))) / RAD, lon: Math.atan2(p[1], p[0]) / RAD }
}

/** 1 when the station is in full sun, 0 in the Earth's shadow, easing across the edge. */
export function sunlightAt(state: OrbitState): number {
  const along = dot(state.position, state.sun)
  if (along > 0) return 1
  const miss = Math.sqrt(Math.max(0, dot(state.position, state.position) - along * along))
  const t = Math.max(0, Math.min(1, (miss - 1) / 0.012))
  return t * t * (3 - 2 * t)
}

export type OrbitMoment = 'Sunrise' | 'Day' | 'Sunset' | 'Night'

export function momentAt(lap: number): OrbitMoment {
  const f = lap - Math.floor(lap)
  if (f < 0.04 || f > 0.9) return 'Sunrise'
  if (f < 0.46) return 'Day'
  return f < 0.6 ? 'Sunset' : 'Night'
}
