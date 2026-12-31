/** Looks around without a camera: from the mouse, a phone's tilt, or a slow idle sway. */

import type { HeadTurn } from './eyes.ts'
import { NEUTRAL_DISTANCE, type Size, type Vec3 } from './projection.ts'

const EASE_SECONDS = 0.14
const TILT_RANGE_DEGREES = 26
/** How far round the view turns, in radians, with the pointer at the edge of the screen. It starts gently. */
const LOOK_ACROSS = 0.9
const LOOK_UP = 0.5
/** The eye moves the other way by this share of the screen, the way people lean to see further round. */
const LEAN_ASIDE = 0.4

export class PointerView {
  /** Where the viewer looks: -1 to 1 across the screen, y up. */
  private look = { x: 0, y: 0 }
  private lean = 0
  private tiltOrigin: { beta: number; gamma: number } | null = null
  /** How far round the view has turned, as of the last `eyeAt`. */
  readonly turn: HeadTurn = { x: 0, y: 0, tilt: 0 }
  private readonly eye: Vec3 = { x: 0, y: 0, z: NEUTRAL_DISTANCE }

  lookAt(x: number, y: number): void {
    this.look = { x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)) }
  }

  /** Moves from wherever the view already is, for dragging with a finger. */
  lookBy(dx: number, dy: number): void {
    this.lookAt(this.look.x + dx, this.look.y + dy)
  }

  /** Positive leans in towards the glass. */
  leanBy(amount: number): void {
    this.lean = Math.max(-1, Math.min(1, this.lean + amount))
  }

  /** Device orientation in degrees, measured from however the phone was first held. */
  tilt(beta: number, gamma: number, landscapeAngle = 0): void {
    this.tiltOrigin ??= { beta, gamma }
    // Let the starting pose creep towards the current one so the view never gets stuck at an edge.
    this.tiltOrigin.beta += (beta - this.tiltOrigin.beta) * 0.004
    this.tiltOrigin.gamma += (gamma - this.tiltOrigin.gamma) * 0.004
    const across = gamma - this.tiltOrigin.gamma
    const along = beta - this.tiltOrigin.beta
    const [x, y] =
      landscapeAngle === 90 ? [along, -across] : landscapeAngle === 270 || landscapeAngle === -90 ? [-along, across] : [across, along]
    // Turning the phone's right edge away brings your eye round to its left side, looking right.
    this.lookAt(x / TILT_RANGE_DEGREES, -y / TILT_RANGE_DEGREES)
  }

  recenter(): void {
    this.look = { x: 0, y: 0 }
    this.lean = 0
    this.tiltOrigin = null
  }

  eyeAt(dt: number, screen: Size, strength: number, looking: number, sway = 0, time = 0): Readonly<Vec3> {
    const reach = -LEAN_ASIDE * strength
    const tx = this.look.x * screen.width * 0.5 * reach + Math.sin(time * 0.00031) * screen.width * 0.24 * sway
    const ty = this.look.y * screen.height * 0.5 * reach + Math.sin(time * 0.00023 + 1) * screen.height * 0.12 * sway
    const tz = NEUTRAL_DISTANCE * Math.pow(0.55, this.lean) * (1 - 0.06 * sway * Math.sin(time * 0.00017))
    const blend = 1 - Math.exp(-dt / EASE_SECONDS)
    this.eye.x += (tx - this.eye.x) * blend
    this.eye.y += (ty - this.eye.y) * blend
    this.eye.z += (tz - this.eye.z) * blend
    const turned = (look: number, most: number) => look * (0.6 + 0.4 * look * look) * most * Math.min(looking, 1.3)
    this.turn.x += (turned(this.look.x, LOOK_ACROSS) - this.turn.x) * blend
    this.turn.y += (turned(this.look.y, LOOK_UP) - this.turn.y) * blend
    return this.eye
  }
}
