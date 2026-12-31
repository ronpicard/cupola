/**
 * Follows the viewer's head and answers for the renderer: where is the eye right now, in world units
 * in front of the glass? Camera samples arrive 30 times a second or so and slightly late; frames are
 * drawn up to 120 times a second. This class bridges the two.
 */

import type { EyePosition } from './eyes.ts'
import { Glide, Hold, Track } from './motion.ts'
import { NEUTRAL_DISTANCE, type Size, type Vec3 } from './projection.ts'

export type HeadStatus = 'searching' | 'calibrating' | 'tracking' | 'lost'

/** How long the viewer has to be in view before their position becomes the middle. */
const CALIBRATION_MS = 700
const CALIBRATION_MIN_SAMPLES = 8
/** Hold the last position this long when the face disappears, then drift back to the middle. */
const LOST_AFTER_MS = 450
const RETURN_AFTER_MS = 1400
/** Up close the face can leave the camera's picture while the viewer is still there, so wait longer. */
const RETURN_AFTER_CLOSE_MS = 9000
const CLOSE = 0.72
/** Longest the head's motion is extrapolated, covering camera and detection delay. */
const MAX_PREDICTION_MS = 100
/** How quickly the view closes on the head, per second. */
const FOLLOW_RATE = 36
const FOLLOW_RATE_DISTANCE = 28
/** Distance errors this small, in centimetres, would show as the window's frame trembling up close. */
const DISTANCE_SLACK = 0.45
/** Coming home after losing the face is slow and calm. */
const HOME_RATE = 2.4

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
  private readonly tx = new Track({ rest: 3, gain: 8, most: 55, floor: 1 })
  private readonly ty = new Track({ rest: 3, gain: 8, most: 55, floor: 1 })
  private readonly tz = new Track({ rest: 11, gain: 1, most: 32, floor: 2 })
  private readonly distance = new Hold(DISTANCE_SLACK)
  private neutral: EyePosition | null = null
  private pending: EyePosition[] = []
  private pendingSince = 0
  private lastSample = -Infinity
  private readonly eyeX = new Glide(NEUTRAL_EYE.x)
  private readonly eyeY = new Glide(NEUTRAL_EYE.y)
  private readonly eyeZ = new Glide(NEUTRAL_EYE.z)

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
    const fresh = gap > LOST_AFTER_MS
    if (fresh) for (const track of [this.tx, this.ty, this.tz]) track.reset()
    this.lastSample = time
    const dt = Math.min(gap, 200) / 1000
    this.tx.push(position.x, dt)
    this.ty.push(position.y, dt)
    this.tz.push(position.z, dt)
    if (fresh) this.distance.reset(this.tz.value)
    else this.distance.push(this.tz.value, dt)

    if (this.neutral) {
      this.status = 'tracking'
      return
    }
    if (this.pending.length === 0) this.pendingSince = time
    this.pending.push({ ...position })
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
    const goal = this.goalAt(now, scale)
    const before = this.goalAt(now - dt * 1000, scale)
    const following = this.isFollowing(now)
    const rate = following ? FOLLOW_RATE : HOME_RATE
    // The way home starts with a jump in the goal, which is not movement.
    const speed = (to: number, from: number) => (following && dt > 0 ? (to - from) / dt : 0)
    return {
      x: this.eyeX.step(goal.x, speed(goal.x, before.x), rate, dt),
      y: this.eyeY.step(goal.y, speed(goal.y, before.y), rate, dt),
      z: this.eyeZ.step(goal.z, 0, following ? FOLLOW_RATE_DISTANCE : HOME_RATE, dt),
    }
  }

  private isFollowing(now: number): boolean {
    if (!this.neutral) return false
    const close = this.distance.value < this.neutral.z * CLOSE
    return now - this.lastSample < (close ? RETURN_AFTER_CLOSE_MS : RETURN_AFTER_MS)
  }

  /** Where the newest samples say the eye is at `now`. */
  private goalAt(now: number, { screenHeightCm, screen, strength }: HeadViewScale): Vec3 {
    if (!this.neutral || !this.isFollowing(now)) return NEUTRAL_EYE
    const lead = Math.min(MAX_PREDICTION_MS, Math.max(0, now - this.lastSample)) / 1000
    const x = this.tx.value + this.tx.velocity * lead - this.neutral.x
    const y = this.ty.value + this.ty.velocity * lead - this.neutral.y
    // Distance is not predicted: it is the noisier measurement, and guessing ahead overshoots.
    const worldPerCm = (screen.height / screenHeightCm) * strength
    const distance = NEUTRAL_DISTANCE * Math.pow(Math.max(this.distance.value, 5) / this.neutral.z, strength)
    return {
      x: softLimit(x * worldPerCm, screen.width * 0.95),
      y: softLimit(y * worldPerCm, screen.height * 0.95),
      z: Math.min(MAX_DISTANCE, Math.max(MIN_DISTANCE, distance)),
    }
  }
}
