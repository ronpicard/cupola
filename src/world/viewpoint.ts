/**
 * Places the viewer and their screen in the station. The welcome picture looks across the whole
 * window module. From there the viewer floats up to the round window once and stays there.
 *
 * The screen is a hole into one solid world. When the head turns, the screen comes round with it
 * and shows another part of that world, walls and windows and all. When the head moves, the eye moves
 * just as far in there: aside past whatever is on the screen, or up close to it.
 */

import { softLimit } from '../parallax/headView.ts'
import type { HeadTurn } from '../parallax/eyes.ts'
import { NEUTRAL_DISTANCE, type Size, type Vec3 } from '../parallax/projection.ts'
import { INNER, INNER_Z, OUTER, OUTER_Z } from './cabin.ts'
import { facing, type Facing } from './orbit.ts'

/** The viewer in front of their real screen. */
export type Stance = {
  /** The eye from the middle of the screen, in the units `screenInWorld` measures the screen in. */
  eye: Vec3
  /** How far round they are looking. */
  turn: Readonly<HeadTurn>
  /** 0 is the welcome picture, 1 is at the window. */
  arrived: number
}

/** The same viewer in the station. */
export type Outlook = {
  /** Where their eye is, and which way their screen faces. */
  eye: Vec3
  facing: Facing
  /** The eye from the middle of the screen, along the screen's own right, up and back. */
  seat: Vec3
  /** How big the screen is in there. */
  pane: Size
}

/** Where the middle of the screen is with the viewer at the window, looking straight ahead. */
const REST_Z = -0.55
/** How big the screen is there. Smaller puts the viewer closer to everything. */
const REST_SCALE = 0.7
/** Keeps the viewer's head clear of the walls, and between the window and the racks behind them. */
const WALL_ROOM = 0.14
const TRAVEL = 1.3

export function outlookFrom({ eye, turn, arrived }: Readonly<Stance>, screen: Size): Outlook {
  // Shrinking by a steady share, rather than a steady amount, keeps the approach even.
  const scale = Math.pow(REST_SCALE, arrived)
  const look = facing(turn)
  const seat = { x: eye.x * scale, y: eye.y * scale, z: eye.z * scale }
  // The head moves about the place where it rests, in the directions the screen faces.
  const ahead = seat.z - NEUTRAL_DISTANCE * scale
  const along = (i: 0 | 1 | 2) => look.right[i] * seat.x + look.up[i] * seat.y + look.back[i] * ahead
  const z = REST_Z * arrived + NEUTRAL_DISTANCE * scale + softLimit(along(2), TRAVEL)
  const wall = INNER + ((Math.min(z, OUTER_Z) - INNER_Z) * (OUTER - INNER)) / (OUTER_Z - INNER_Z)
  const out = Math.hypot(along(0), along(1))
  const fit = out > 0 ? softLimit(out, wall - WALL_ROOM) / out : 1
  return {
    eye: { x: along(0) * fit, y: along(1) * fit, z },
    facing: look,
    seat,
    pane: { width: screen.width * scale, height: screen.height * scale },
  }
}
