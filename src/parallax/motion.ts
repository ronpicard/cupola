/** Smoothing for head movement: reading the camera's samples, holding still and moving the view. */

export type TrackOptions = {
  /** How fast samples are believed at rest, per second. Lower is steadier. */
  rest: number
  /** How much faster for each unit per second of movement. */
  gain: number
  /** Fastest, for quick movement. Higher follows more closely but lets more noise in. */
  most: number
  /** Movement slower than this is taken for noise. */
  floor: number
}

/** The raw speed is smoothed over about this long before it is believed. */
const SPEED_SECONDS = 0.045
/** Stay quick this long after moving. A swaying head stops for a moment each time it turns back. */
const ALERT_SECONDS = 0.5

const settle = (dt: number, seconds: number) => 1 - Math.exp(-dt / seconds)

/**
 * Estimates position and speed from noisy samples. Each sample corrects a prediction made from the
 * last one, so steady movement is followed without lag. Still heads are smoothed hard.
 */
export class Track {
  value = 0
  /** Units per second. */
  velocity = 0
  private started = false
  private previous = 0
  private rawSpeed = 0
  private alert = 0
  private readonly options: TrackOptions

  constructor(options: TrackOptions) {
    this.options = options
  }

  reset(): void {
    this.started = false
  }

  push(raw: number, dt: number): void {
    if (!this.started) {
      this.started = true
      this.value = this.previous = raw
      this.velocity = this.rawSpeed = this.alert = 0
      return
    }
    if (!(dt > 0)) return
    const { rest, gain, most, floor } = this.options
    this.rawSpeed += ((raw - this.previous) / dt - this.rawSpeed) * settle(dt, SPEED_SECONDS)
    this.previous = raw
    this.alert = Math.max(Math.abs(this.rawSpeed), this.alert * Math.exp(-dt / ALERT_SECONDS))

    const memory = Math.exp(-dt * Math.min(most, rest + gain * Math.max(0, this.alert - floor)))
    const predicted = this.value + this.velocity * dt
    const surprise = raw - predicted
    this.value = predicted + (1 - memory * memory) * surprise
    this.velocity += ((1 - memory) ** 2 * surprise) / dt
  }
}

/** How fast a `Hold` lets go once a value has clearly moved, per second. */
const RELEASE_RATE = 45

/** Stays put while a value wavers by less than about `slack`, and follows once it really moves. */
export class Hold {
  value = 0
  private readonly slack: number

  constructor(slack: number) {
    this.slack = slack
  }

  reset(value: number): void {
    this.value = value
  }

  push(to: number, dt: number): void {
    const off = to - this.value
    const moved = (off * off) / (off * off + this.slack * this.slack)
    this.value += off * settle(dt, 1 / (RELEASE_RATE * Math.max(moved, 1e-6)))
  }
}

/**
 * Glides to a goal that may itself be moving, easing speed as well as position, so a correction
 * never shows as a jolt. A goal at steady speed is matched exactly.
 */
export class Glide {
  value: number
  private speed = 0

  constructor(value: number) {
    this.value = value
  }

  /** `rate` is how quickly the gap closes, per second. */
  step(goal: number, goalSpeed: number, rate: number, dt: number): number {
    // The exact answer for a critically damped spring, so any frame rate gives the same motion.
    const gap = this.value - (goal - goalSpeed * dt)
    const drift = this.speed - goalSpeed
    const push = drift + rate * gap
    const fade = Math.exp(-rate * dt)
    this.value = goal + (gap + push * dt) * fade
    this.speed = goalSpeed + (drift - rate * push * dt) * fade
    return this.value
  }
}
