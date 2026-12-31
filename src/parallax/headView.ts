/**
 * Follows the viewer's eyes and answers one question for the renderer: where is the eye right now,
 * in world units in front of the glass? Camera samples arrive 30 times a second or so and slightly
 * late; frames are drawn up to 120 times a second. This class bridges the two.
 */

import type { EyePosition } from './eyes.ts'
import { OneEuro } from './oneEuro.ts'
import { NEUTRAL_DISTANCE, type Size, type Vec3 } from './projection.ts'

export type HeadStatus = 'searching' | 'calibrating' | 'tracking' | 'lost'

/** How long the viewer has to be in view before their position becomes the middle. */
const CALIBRATION_MS = 700
const CALIBRATION_MIN_SAMPLES = 8
/** Hold the last position this long when the face disappears, then drift back to the middle. */
const LOST_AFTER_MS = 450
const RETURN_AFTER_MS = 1400
/** Longest the head's motion is extrapolated, covering camera and detection delay. */
const MAX_PREDICTION_MS = 75
/** Below this speed (cm/s) prediction would only amplify noise. */
const PREDICTION_SPEED_FLOOR = 3
const PREDICTION_SPEED_FULL = 14

const MIN_DISTANCE = 0.5
const MAX_DISTANCE = 3.2

export type HeadViewScale = {
  /** Physical height of the glass on the viewer's screen, in centimetres. */
  screenHeightCm: number
  screen: Size
  /** 1 is life-size. Higher exaggerates movement. */
  strength: number
}

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}

/** Lets values through unchanged near zero and eases them to a stop at `limit`. */
export function softLimit(value: number, limit: number): number {
  const knee = limit * 0.7
  const size = Math.abs(value)
  if (size <= knee) return value
  const room = limit - knee
  return Math.sign(value) * (knee + room * (1 - Math.exp(-(size - knee) / room)))
}

export const NEUTRAL_EYE: Readonly<Vec3> = { x: 0, y: 0, z: NEUTRAL_DISTANCE }

export class HeadView {
  status: HeadStatus = 'searching'
  private readonly fx = new OneEuro({ minCutoff: 1.4, beta: 0.32, derivativeCutoff: 6 })
  private readonly fy = new OneEuro({ minCutoff: 1.4, beta: 0.32, derivativeCutoff: 6 })
  private readonly fz = new OneEuro({ minCutoff: 0.9, beta: 0.16, derivativeCutoff: 4 })
  private neutral: EyePosition | null = null
  private pending: EyePosition[] = []
  private pendingSince = 0
  private lastSample = -Infinity
  private readonly eye: Vec3 = { ...NEUTRAL_EYE }

  /** Forget the middle position. The next moment of steady tracking sets a new one. */
  recenter(): void {
    this.neutral = null
    this.pending = []
    this.status = 'searching'
  }

  /** Feed one detection. `time` is when the frame was captured, in ms. */
  sample(position: EyePosition | null, time: number): void {
    if (!position) {
      if (time - this.lastSample > LOST_AFTER_MS && this.status !== 'searching') {
        this.status = this.neutral ? 'lost' : 'searching'
        this.pending = []
      }
      return
    }
    const gap = time - this.lastSample
    if (gap <= 0) return
    // A long gap means a new sighting: start clean instead of swooping across the room.
    if (gap > LOST_AFTER_MS) for (const f of [this.fx, this.fy, this.fz]) f.reset()
    this.lastSample = time
    const dt = Math.min(gap, 200) / 1000
    this.fx.push(position.x, dt)
    this.fy.push(position.y, dt)
    this.fz.push(position.z, dt)

    if (this.neutral) {
      this.status = 'tracking'
      return
    }
    if (this.pending.length === 0) this.pendingSince = time
    this.pending.push(position)
    this.status = 'calibrating'
    if (time - this.pendingSince >= CALIBRATION_MS && this.pending.length >= CALIBRATION_MIN_SAMPLES) {
      this.neutral = {
        x: median(this.pending.map((p) => p.x)),
        y: median(this.pending.map((p) => p.y)),
        z: median(this.pending.map((p) => p.z)),
      }
      this.pending = []
      this.status = 'tracking'
    }
  }

  /** Eye position for the frame being drawn at `now`, `dt` seconds after the previous one. */
  eyeAt(now: number, dt: number, scale: HeadViewScale): Readonly<Vec3> {
    const target = this.targetAt(now, scale)
    // Tracking eases over a frame or two; coming home after losing the face is slow and calm.
    const following = now - this.lastSample < RETURN_AFTER_MS && this.neutral !== null
    const blend = 1 - Math.exp(-dt / (following ? 0.022 : 0.7))
    this.eye.x += (target.x - this.eye.x) * blend
    this.eye.y += (target.y - this.eye.y) * blend
    this.eye.z += (target.z - this.eye.z) * blend
    return this.eye
  }

  private targetAt(now: number, { screenHeightCm, screen, strength }: HeadViewScale): Vec3 {
    if (!this.neutral || now - this.lastSample > RETURN_AFTER_MS) return NEUTRAL_EYE
    const speed = Math.hypot(this.fx.velocity, this.fy.velocity)
    const trust = Math.min(1, Math.max(0, (speed - PREDICTION_SPEED_FLOOR) / (PREDICTION_SPEED_FULL - PREDICTION_SPEED_FLOOR)))
    const lead = (Math.min(MAX_PREDICTION_MS, Math.max(0, now - this.lastSample)) / 1000) * trust
    const x = this.fx.value + this.fx.velocity * lead - this.neutral.x
    const y = this.fy.value + this.fy.velocity * lead - this.neutral.y
    const worldPerCm = (screen.height / screenHeightCm) * strength
    const distance = NEUTRAL_DISTANCE * Math.pow(Math.max(this.fz.value, 5) / this.neutral.z, strength)
    return {
      x: softLimit(x * worldPerCm, screen.width * 0.95),
      y: softLimit(y * worldPerCm, screen.height * 0.95),
      z: Math.min(MAX_DISTANCE, Math.max(MIN_DISTANCE, distance)),
    }
  }
}
