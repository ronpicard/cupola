/**
 * Carries the viewer through the cabin. Sitting back, the screen is a pane in the middle of the
 * module. Leaning in takes the viewer and that pane forward together, up to the round window, so
 * its frame slides away past the edges of the screen and the outside opens up around them.
 */

import { softLimit } from '../parallax/headView.ts'
import type { HeadTurn } from '../parallax/eyes.ts'
import { NEUTRAL_DISTANCE, type Size, type Vec3 } from '../parallax/projection.ts'
import { OPENING, OPENING_Z } from './cabin.ts'

/** The viewer in front of their real screen. */
export type Stance = {
  /** The eye from the middle of the screen, in world units. */
  eye: Vec3
  /** How far the head is turned from its middle. */
  turn: HeadTurn
}

/** The same viewer placed in the cabin, with the middle of the screen they look through. */
export type Outlook = { eye: Vec3; glass: Vec3 }

/** The viewer is at the window once their distance has shrunk to this share of where they began. */
const ARRIVED = 0.65
const CLOSEST = 0.5
/** Never nearer to the outermost ring than this. */
const NOSE_ROOM = 0.17
/** How far from the middle the viewer can get when sitting back. */
const SEATED_ROOM = 2
/** Moving aside and turning both bring the viewer a little closer, so the view widens as it swings. */
const ASIDE_DRAWS_IN = 0.5
const TURN_DRAWS_IN = 1.5
/** Share of a turn of the head that the view follows, from the seat and at the window. */
const TURN_SEATED = 0.55
const TURN_AT_WINDOW = 0.9

const smooth = (t: number) => t * t * (3 - 2 * t)
const mix = (a: number, b: number, t: number) => a + (b - a) * t

export function outlookFrom({ eye, turn }: Readonly<Stance>, screen: Size): Outlook {
  const nearness = (distance: number) => smooth(Math.min(1, Math.max(0, (1 - distance / NEUTRAL_DISTANCE) / (1 - ARRIVED))))
  const follow = eye.z * mix(TURN_SEATED, TURN_AT_WINDOW, nearness(eye.z))
  const turned = { x: Math.tan(turn.x) * follow, y: Math.tan(turn.y) * follow }
  const aside = { x: eye.x - turned.x, y: eye.y - turned.y }
  const drawn = ASIDE_DRAWS_IN * (eye.x * eye.x + eye.y * eye.y) + TURN_DRAWS_IN * (turned.x * turned.x + turned.y * turned.y)
  const distance = Math.max(CLOSEST, eye.z / (1 + drawn / (NEUTRAL_DISTANCE * NEUTRAL_DISTANCE)))
  const near = nearness(distance)

  // At the window, just close enough that the opening reaches the edges of the screen.
  const half = Math.max(screen.width, screen.height) / 2
  const atWindow = OPENING_Z + Math.max(NOSE_ROOM, (OPENING * distance) / half)
  // There is little room to move at the window. What is left over slides the pane the other way,
  // which opens the far side just as moving would.
  const wanted = { x: eye.x - turned.x * 0.5 * near, y: eye.y - turned.y * 0.5 * near }
  const reach = Math.hypot(wanted.x, wanted.y)
  const fit = reach > 0 ? softLimit(reach, mix(SEATED_ROOM, OPENING * 0.55, near)) / reach : 1
  const x = wanted.x * fit
  const y = wanted.y * fit
  const paneLimit = half * mix(1.9, 0.7, near)
  const z = mix(distance, atWindow, near)
  return { eye: { x, y, z }, glass: { x: x - softLimit(aside.x, paneLimit), y: y - softLimit(aside.y, paneLimit), z: z - distance } }
}
