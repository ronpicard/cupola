/**
 * One Euro filter (Casiez, Roussel and Vogel, 2012): smooths hard while the signal is still, which
 * hides camera noise, and barely at all while it moves fast, which hides lag.
 */

export type OneEuroOptions = {
  /** Cutoff in Hz at rest. Lower is steadier. */
  minCutoff: number
  /** How quickly the cutoff opens up with speed. Higher is snappier. */
  beta: number
  /** Cutoff in Hz for the speed estimate itself. */
  derivativeCutoff: number
}

function smoothing(cutoff: number, dt: number): number {
  const r = 2 * Math.PI * cutoff * dt
  return r / (r + 1)
}

export class OneEuro {
  value = 0
  /** Smoothed speed in units per second. */
  velocity = 0
  private started = false
  private readonly options: OneEuroOptions

  constructor(options: OneEuroOptions) {
    this.options = options
  }

  reset(): void {
    this.started = false
    this.velocity = 0
  }

  push(raw: number, dt: number): number {
    if (!this.started || !(dt > 0)) {
      if (!this.started) this.value = raw
      this.started = true
      return this.value
    }
    const { minCutoff, beta, derivativeCutoff } = this.options
    const speed = (raw - this.value) / dt
    this.velocity += smoothing(derivativeCutoff, dt) * (speed - this.velocity)
    const cutoff = minCutoff + beta * Math.abs(this.velocity)
    this.value += smoothing(cutoff, dt) * (raw - this.value)
    return this.value
  }
}
