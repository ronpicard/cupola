/**
 * Follows the viewer's head and answers for the renderer: where is the eye right now, in world units
 * in front of the glass, and which way is the head held? Camera samples arrive 30 times a second or
 * so and slightly late; frames are drawn up to 120 times a second. This class bridges the two.
 *
 * It follows the neck rather than the eyes. A turning head swings the eyes aside, so watching only
 * the eyes would see every turn as a move as well, and the two would pull the view opposite ways.
 */

import type { EyePosition, HeadTurn } from './eyes.ts'
import { Follow } from './motion.ts'
import { NEUTRAL_DISTANCE, type Size, type Vec3 } from './projection.ts'

export type HeadStatus = 'searching' | 'calibrating' | 'tracking' | 'lost'

/** How long the viewer has to be in view before their position becomes the middle. */
const CALIBRATION_MS = 400
const CALIBRATION_MIN_SAMPLES = 8
/** Hold the last position this long when the face disappears, then drift back to the middle. */
const LOST_AFTER_MS = 450
const RETURN_AFTER_MS = 1400
/** Up close the face can leave the camera's picture while the viewer is still there, so wait longer. */
const RETURN_AFTER_CLOSE_MS = 9000
const CLOSE = 0.72
/** Coming home after losing the face is slow and calm. */
const HOME_PACE = 2.4
/** Longest time between two samples that still counts as following, in seconds. */
const LONGEST_INTERVAL = 0.1

/**
 * How each way of moving is steadied: centimetres across and up, shares of the usual distance, and
 * radians. They must all keep in step, or a head that turns and moves at once pulls the view about.
 */
const ASIDE = { rest: 1.2, slack: 0.25 }
const DISTANCE = { rest: 1.8, slack: 0.043 }
const TURN = { rest: 1.5, slack: 0.02 }

/** Turns this small, in radians, are a glance around the screen or noise, and move nothing. */
const TURN_IGNORED: Readonly<HeadTurn> = { x: 0.09, y: 0.12, tilt: 0.07 }
const TURN_LIMIT: Readonly<HeadTurn> = { x: 1, y: 0.7, tilt: 0.5 }
/**
 * A head can only turn so far before it loses sight of the screen, so the view gains on it: from
 * equal speed in the middle up to twice the speed further round, half of that gain by this angle.
 */
const TURN_GAINS = 0.2
/** The screen cannot tilt with the viewer, so a horizon that tips as far as their head looks like too much. */
const TILT_SHARE = 0.6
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
  /** 1 is the usual amount of looking round for a turn of the head. 0 leaves turning out. */
  looking: number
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
const clearTurn = (angle: number, ignored: number): number => angle - ignored * Math.tanh(angle / ignored)

/** How far the view turns for a head turned by `angle`. */
const lookFurther = (angle: number): number => angle * (1 + Math.abs(angle) / (Math.abs(angle) + TURN_GAINS))

/** Where the eyes are from the neck, for a head held like this. The camera is towards smaller z. */
const eyesFromNeck = (turn: Readonly<HeadTurn>): Vec3 => ({
  x: EYES_FROM_NECK * Math.sin(turn.x) * Math.cos(turn.y),
  y: EYES_FROM_NECK * Math.sin(turn.y),
  z: -EYES_FROM_NECK * Math.cos(turn.x) * Math.cos(turn.y),
})

const PLACE = ['x', 'y', 'z'] as const
const TURNS = ['x', 'y', 'tilt'] as const
const STRAIGHT: Readonly<HeadTurn> = { x: 0, y: 0, tilt: 0 }

type Sighting = { eyes: EyePosition; turn: Readonly<HeadTurn> }

export const NEUTRAL_EYE: Readonly<Vec3> = { x: 0, y: 0, z: NEUTRAL_DISTANCE }

export class HeadView {
  status: HeadStatus = 'searching'
  /** How far round the view has turned, in radians from their middle, as of the last `eyeAt`. */
  readonly turn: HeadTurn = { ...STRAIGHT }
  /** The neck from its middle: centimetres across and up, and a share of the usual distance. */
  private readonly neck = { x: new Follow(ASIDE), y: new Follow(ASIDE), z: new Follow(DISTANCE) }
  /** The head's turn from its middle. */
  private readonly head = { x: new Follow(TURN), y: new Follow(TURN), tilt: new Follow(TURN) }
  private neutral: Sighting | null = null
  private close = false
  /** The usual time between two samples, in seconds. */
  private interval = 1 / 30
  private pending: Sighting[] = []
  private pendingSince = 0
  private lastSample = -Infinity

  /** Forget the middle position. The next moment of steady tracking sets a new one. */
  recenter(): void {
    this.neutral = null
    this.pending = []
    this.status = 'searching'
  }

  /** Feed one detection. `time` is when the frame was captured, in ms. */
  sample(position: EyePosition | null, time: number, turn: Readonly<HeadTurn> = STRAIGHT): void {
    if (!position) {
      if (time - this.lastSample > LOST_AFTER_MS && this.status !== 'searching') {
        this.status = this.neutral ? 'lost' : 'searching'
        this.pending = []
      }
      return
    }
    const gap = (time - this.lastSample) / 1000
    if (gap <= 0) return
    this.interval += (Math.min(gap, LONGEST_INTERVAL) - this.interval) * 0.2
    this.lastSample = time
    const seen: Sighting = { eyes: { ...position }, turn: { ...turn } }

    if (this.neutral) {
      this.status = 'tracking'
      this.aim(seen, this.neutral)
      return
    }
    if (this.pending.length === 0) this.pendingSince = time
    this.pending.push(seen)
    this.status = 'calibrating'
    if (time - this.pendingSince >= CALIBRATION_MS && this.pending.length >= CALIBRATION_MIN_SAMPLES) {
      const middle = (of: (seen: Sighting) => number) => median(this.pending.map(of))
      this.neutral = {
        eyes: { x: middle((s) => s.eyes.x), y: middle((s) => s.eyes.y), z: middle((s) => s.eyes.z) },
        turn: { x: middle((s) => s.turn.x), y: middle((s) => s.turn.y), tilt: middle((s) => s.turn.tilt) },
      }
      this.pending = []
      this.status = 'tracking'
    }
  }

  /** Eye position for the frame being drawn at `now`, `dt` seconds after the previous one. */
  eyeAt(now: number, dt: number, { screenHeightCm, screen, strength, looking }: HeadViewScale): Readonly<Vec3> {
    const following = this.neutral !== null && now - this.lastSample < (this.close ? RETURN_AFTER_CLOSE_MS : RETURN_AFTER_MS)
    if (!following) for (const follow of [...Object.values(this.neck), ...Object.values(this.head)]) follow.aim(0, 0)
    const pace = following ? undefined : HOME_PACE
    for (const axis of PLACE) this.neck[axis].step(dt, pace)
    for (const axis of TURNS) {
      const turned = this.head[axis].step(dt, pace)
      const clear = clearTurn(turned, TURN_IGNORED[axis])
      this.turn[axis] = softLimit((axis === 'tilt' ? clear * TILT_SHARE : lookFurther(clear)) * looking, TURN_LIMIT[axis])
    }

    // The view turns about the eye, so it needs no swing of its own. As far as turning is switched
    // off, the eyes still go where the camera sees them.
    const swing = this.swing(1 - Math.min(1, looking))
    const worldPerCm = (screen.height / screenHeightCm) * strength
    const distance = NEUTRAL_DISTANCE * Math.pow(Math.max(1 + this.neck.z.value + swing.z, 0.1), strength)
    return {
      x: softLimit((this.neck.x.value + swing.x) * worldPerCm, screen.width * 0.95),
      y: softLimit((this.neck.y.value + swing.y) * worldPerCm, screen.height * 0.95),
      z: Math.min(MAX_DISTANCE, Math.max(MIN_DISTANCE, distance)),
    }
  }

  /** Heads for where a sample says the head is from its middle. */
  private aim({ eyes, turn }: Sighting, neutral: Sighting): void {
    const [swung, middle] = [eyesFromNeck(turn), eyesFromNeck(neutral.turn)]
    const moved = (axis: keyof Vec3) => eyes[axis] - swung[axis] - (neutral.eyes[axis] - middle[axis])
    this.neck.x.aim(moved('x'), this.interval)
    this.neck.y.aim(moved('y'), this.interval)
    this.neck.z.aim(moved('z') / neutral.eyes.z, this.interval)
    for (const axis of TURNS) this.head[axis].aim(turn[axis] - neutral.turn[axis], this.interval)
    this.close = eyes.z < neutral.eyes.z * CLOSE
  }

  /** `share` of how far the turn so far has swung the eyes from their middle, in the units of `neck`. */
  private swing(share: number): Vec3 {
    const { neutral, head } = this
    if (!neutral || share === 0) return { x: 0, y: 0, z: 0 }
    const [swung, middle] = [eyesFromNeck({ x: neutral.turn.x + head.x.value, y: neutral.turn.y + head.y.value, tilt: 0 }), eyesFromNeck(neutral.turn)]
    return { x: (swung.x - middle.x) * share, y: (swung.y - middle.y) * share, z: ((swung.z - middle.z) * share) / neutral.eyes.z }
  }
}
