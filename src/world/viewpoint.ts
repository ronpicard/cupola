/**
 * Places the viewer and their screen in the cabin. The welcome picture looks across the whole
 * module. From there the viewer floats up to the round window once, and the screen becomes its pane:
 * fixed on the screen, at one scale, so nothing but the viewer's own head ever moves the view.
 * Turning the head swings the world outside round their eye and leaves the pane and its frame alone.
 */

import { softLimit } from '../parallax/headView.ts'
import type { HeadTurn } from '../parallax/eyes.ts'
import type { Size, Vec3 } from '../parallax/projection.ts'
import { INNER, INNER_Z, OPENING, OUTER, OUTER_Z, PANE_Z } from './cabin.ts'

/** The viewer in front of their real screen. */
export type Stance = {
  /** The eye from the middle of the screen, in the units `screenInWorld` measures the screen in. */
  eye: Vec3
  /** How far round they are looking. */
  turn: Readonly<HeadTurn>
  /** 0 is the welcome picture, 1 is at the window. */
  arrived: number
}

/** The same viewer in the cabin: their eye, and the middle and size of the pane they look through. */
export type Outlook = { eye: Vec3; glass: Vec3; pane: Size }

/** The screen's longer side just reaches the frame, which then shows only in the corners. */
const PANE_REACH = OPENING / 0.97
/** Keeps the viewer's head clear of the cabin wall. */
const WALL_ROOM = 0.14

const mix = (a: number, b: number, t: number) => a + (b - a) * t

export function outlookFrom({ eye, arrived }: Readonly<Pick<Stance, 'eye' | 'arrived'>>, screen: Size): Outlook {
  // Shrinking by a steady share, rather than a steady amount, keeps the approach even.
  const scale = Math.pow(PANE_REACH / (Math.max(screen.width, screen.height) / 2), arrived)
  const glass = { x: 0, y: 0, z: mix(0, PANE_Z, arrived) }
  const z = glass.z + eye.z * scale
  const wall = INNER + ((Math.min(z, OUTER_Z) - INNER_Z) * (OUTER - INNER)) / (OUTER_Z - INNER_Z)
  const out = Math.hypot(eye.x, eye.y) * scale
  const fit = out > 0 ? (softLimit(out, wall - WALL_ROOM) / out) * scale : scale
  return { eye: { x: eye.x * fit, y: eye.y * fit, z }, glass, pane: { width: screen.width * scale, height: screen.height * scale } }
}
