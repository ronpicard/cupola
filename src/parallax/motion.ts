/** Smoothing for head movement. */

/** Fastest a gap closes, per second. Higher follows more closely but lets more noise in. */
const MOST = 60
/** How quickly the pace itself changes, per second, so nothing starts or stops with a jolt. */
const EASE = 8

export type FollowOptions = {
  /** How quickly small gaps close, per second. Lower is steadier while the head is still. */
  rest: number
  /** A gap this wide, in the value's own units, is taken half as noise and half as movement. */
  slack: number
}

/**
 * Follows a value that is measured now and then and never quite right. It closes small gaps slowly
 * and large ones fast, and slides from one to the other. It never guesses ahead, so it cannot swing
 * past where the head stopped and come back.
 */
export class Follow {
  value = 0
  private from = 0
  private to = 0
  /** How long the way from one measurement to the next takes, and how much of it is left, in seconds. */
  private span = 0
  private left = 0
  private halfway = 0
  private pace: number
  private readonly options: FollowOptions

  constructor(options: FollowOptions) {
    this.options = options
    this.pace = options.rest
  }

  /**
   * Sets a new goal. `seconds` is when the next one is expected: moving evenly from goal to goal
   * keeps the rhythm of the camera out of the picture.
   */
  aim(goal: number, seconds: number): void {
    this.from = this.goal
    this.to = goal
    this.span = this.left = seconds
  }

  private get goal(): number {
    return this.left > 0 ? this.to + ((this.from - this.to) * this.left) / this.span : this.to
  }

  /** `pace` fixes how quickly the gap closes, per second, instead of going by its width. */
  step(dt: number, pace?: number): number {
    this.left = Math.max(0, this.left - dt)
    const { goal } = this
    const { rest, slack } = this.options
    const gap = (goal - this.value) / slack
    this.pace += ((pace ?? rest + ((MOST - rest) * gap * gap) / (gap * gap + 1)) - this.pace) * (1 - Math.exp(-dt * EASE))
    // Two steps in a row, so the speed changes smoothly as well as the position.
    const share = 1 - Math.exp(-dt * this.pace)
    this.halfway += (goal - this.halfway) * share
    this.value += (this.halfway - this.value) * share
    return this.value
  }
}
