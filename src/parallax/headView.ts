/**
 * Follows the viewer's head and answers for the renderer: where is the eye right now, in world units
 * in front of the glass, and how far is the head turned? Camera samples arrive 30 times a second or so and slightly
 * late; frames are drawn up to 120 times a second. This class bridges the two.
 */

import type { EyePosition, HeadTurn } from './eyes.ts'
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
const TURN_RATE = 16

/** Turns this small, in radians, are a glance around the screen or noise, and move nothing. */
const TURN_IGNORED = { x: 0.09, y: 0.14 }
const TURN_LIMIT = 0.6
/** The eyes sit about this far in front of the neck, in centimetres, so turning swings them aside. */
const EYES_FROM_NECK = 9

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

/** Lets a turn through once it is clearly more than `ignored`, without a step where it begins. */
function clearTurn(angle: number, ignored: number): number {
  return softLimit(angle - ignored * Math.tanh(angle / ignored), TURN_LIMIT)
}

export const NEUTRAL_EYE: Readonly<Vec3> = { x: 0, y: 0, z: NEUTRAL_DISTANCE }

export class HeadView {
  status: HeadStatus = 'searching'
  /** How far the head is turned from its middle, in radians, as of the last `eyeAt`. */
  readonly turn: HeadTurn = { x: 0, y: 0 }
  private readonly tx = new Track({ rest: 3, gain: 8, most: 55, floor: 1 })
  private readonly ty = new Track({ rest: 3, gain: 8, most: 55, floor: 1 })
  private readonly tz = new Track({ rest: 11, gain: 1, most: 32, floor: 2 })
  private readonly distance = new Hold(DISTANCE_SLACK)
  private readonly turnX = new Track({ rest: 3, gain: 60, most: 45, floor: 0.12 })
  private readonly turnY = new Track({ rest: 3, gain: 60, most: 45, floor: 0.12 })
  private neutral: (EyePosition & { turn: HeadTurn }) | null = null
  private pending: (EyePosition & { turn: HeadTurn })[] = []
  private pendingSince = 0
  private lastSample = -Infinity
  private readonly eyeX = new Glide(NEUTRAL_EYE.x)
  private readonly eyeY = new Glide(NEUTRAL_EYE.y)
  private readonly eyeZ = new Glide(NEUTRAL_EYE.z)
  private readonly glideTurnX = new Glide(0)
  private readonly glideTurnY = new Glide(0)

  /** Forget the middle position. The next moment of steady tracking sets a new one. */
  recenter(): void {
    this.neutral = null
    this.pending = []
    this.status = 'searching'
  }

  /** Feed one detection. `time` is when the frame was captured, in ms. */
  sample(position: EyePosition | null, time: number, turn: HeadTurn = { x: 0, y: 0 }): void {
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
    if (fresh) for (const track of [this.tx, this.ty, this.tz, this.turnX, this.turnY]) track.reset()
    this.lastSample = time
    const dt = Math.min(gap, 200) / 1000
    this.tx.push(position.x, dt)
    this.ty.push(position.y, dt)
    this.tz.push(position.z, dt)
    if (fresh) this.distance.reset(this.tz.value)
    else this.distance.push(this.tz.value, dt)
    this.turnX.push(turn.x, dt)
    this.turnY.push(turn.y, dt)

    if (this.neutral) {
      this.status = 'tracking'
      return
    }
    if (this.pending.length === 0) this.pendingSince = time
    this.pending.push({ ...position, turn })
    this.status = 'calibrating'
    if (time - this.pendingSince >= CALIBRATION_MS && this.pending.length >= CALIBRATION_MIN_SAMPLES) {
      this.neutral = {
        x: median(this.pending.map((p) => p.x)),
        y: median(this.pending.map((p) => p.y)),
        z: median(this.pending.map((p) => p.z)),
        turn: { x: median(this.pending.map((p) => p.turn.x)), y: median(this.pending.map((p) => p.turn.y)) },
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
    const turn = this.turnAt(now, scale.strength)
    this.turn.x = this.glideTurnX.step(turn.x, 0, following ? TURN_RATE : HOME_RATE, dt)
    this.turn.y = this.glideTurnY.step(turn.y, 0, following ? TURN_RATE : HOME_RATE, dt)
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

  /** How long the head has kept moving since the newest sample, in seconds. */
  private leadAt(now: number): number {
    return Math.min(MAX_PREDICTION_MS, Math.max(0, now - this.lastSample)) / 1000
  }

  /** How far the newest samples say the head is turned at `now`. */
  private turnAt(now: number, strength: number): HeadTurn {
    if (!this.neutral || !this.isFollowing(now)) return { x: 0, y: 0 }
    const lead = this.leadAt(now)
    return {
      x: clearTurn((this.turnX.value + this.turnX.velocity * lead - this.neutral.turn.x) * strength, TURN_IGNORED.x),
      y: clearTurn((this.turnY.value + this.turnY.velocity * lead - this.neutral.turn.y) * strength, TURN_IGNORED.y),
    }
  }

  /** Where the newest samples say the eye is at `now`. */
  private goalAt(now: number, { screenHeightCm, screen, strength }: HeadViewScale): Vec3 {
    if (!this.neutral || !this.isFollowing(now)) return NEUTRAL_EYE
    const lead = this.leadAt(now)
    // Turning swings the eyes towards the side the viewer faces, which on its own would open the
    // view on the other side. The turn is followed separately, so leave its share out here.
    const turn = this.turnAt(now, 1)
    const x = this.tx.value + this.tx.velocity * lead - this.neutral.x - EYES_FROM_NECK * Math.sin(turn.x)
    const y = this.ty.value + this.ty.velocity * lead - this.neutral.y - EYES_FROM_NECK * Math.sin(turn.y)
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
