/** The sound of the station, made on the spot: air fans, a low electrical hum and soft bumps. */

export class CabinSound {
  private context: AudioContext | null = null
  private output: GainNode | null = null
  private on = false

  /** Call from a tap or key press the first time, or the browser will keep it silent. */
  set(on: boolean): void {
    this.on = on
    if (on && !this.context) this.build()
    const { context, output } = this
    if (!context || !output) return
    if (on) void context.resume()
    output.gain.cancelScheduledValues(context.currentTime)
    output.gain.setTargetAtTime(on ? 0.5 : 0, context.currentTime, on ? 0.7 : 0.15)
    // Rest the audio hardware once the fade has finished.
    if (!on) setTimeout(() => !this.on && void context.suspend(), 900)
  }

  /** A soft knock, as if something bumped the wall. */
  bump(strength: number): void {
    const { context, output } = this
    if (!this.on || !context || !output || strength < 0.03) return
    const now = context.currentTime
    const tone = context.createOscillator()
    const level = context.createGain()
    tone.type = 'sine'
    tone.frequency.setValueAtTime(260 + Math.random() * 90, now)
    tone.frequency.exponentialRampToValueAtTime(95, now + 0.11)
    level.gain.setValueAtTime(0.0001, now)
    level.gain.exponentialRampToValueAtTime(0.34 * Math.min(1, strength) + 0.02, now + 0.006)
    level.gain.exponentialRampToValueAtTime(0.0001, now + 0.24)
    tone.connect(level).connect(output)
    tone.start(now)
    tone.stop(now + 0.26)
  }

  dispose(): void {
    this.on = false
    void this.context?.close()
    this.context = null
  }

  private build(): void {
    const context = new AudioContext()
    const output = context.createGain()
    output.gain.value = 0
    output.connect(context.destination)

    const seconds = 6
    const noise = context.createBuffer(1, context.sampleRate * seconds, context.sampleRate)
    const data = noise.getChannelData(0)
    const blend = Math.floor(context.sampleRate * 0.5)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    // Cross-fade the end into the start so the loop has no click.
    for (let i = 0; i < blend; i++) {
      const t = i / blend
      data[data.length - blend + i] = data[data.length - blend + i]! * Math.sqrt(1 - t) + data[i]! * Math.sqrt(t)
    }
    const air = (type: BiquadFilterType, frequency: number, q: number, gain: number, offset: number) => {
      const source = context.createBufferSource()
      source.buffer = noise
      source.loop = true
      source.loopStart = 0.5
      const filter = context.createBiquadFilter()
      filter.type = type
      filter.frequency.value = frequency
      filter.Q.value = q
      const level = context.createGain()
      level.gain.value = gain
      source.connect(filter).connect(level).connect(output)
      source.start(0, offset)
    }
    air('lowpass', 210, 0.4, 0.34, 0.6)
    air('bandpass', 640, 0.7, 0.075, 2.1)
    air('bandpass', 2300, 0.8, 0.016, 3.7)

    for (const [frequency, gain] of [[58, 0.1], [116.4, 0.05], [174.2, 0.016], [401, 0.0035]] as const) {
      const hum = context.createOscillator()
      hum.frequency.value = frequency
      const level = context.createGain()
      level.gain.value = gain
      // A very slow swell keeps the hum from sounding like a test tone.
      const swell = context.createOscillator()
      swell.frequency.value = 0.05 + frequency / 4000
      const depth = context.createGain()
      depth.gain.value = gain * 0.35
      swell.connect(depth).connect(level.gain)
      hum.connect(level).connect(output)
      hum.start()
      swell.start()
    }
    this.context = context
    this.output = output
  }
}
