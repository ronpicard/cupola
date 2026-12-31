/** Rendering cost steps, best first. The engine only steps down, so it never flips back and forth. */

import type { MapSize } from './earth.ts'

export type Quality = {
  /** Most device pixels drawn per CSS pixel. */
  pixelRatio: number
  /** Smoothing samples for edges. */
  samples: number
  bloom: boolean
  shadowSize: number
  maps: MapSize
}

export const QUALITY: readonly Quality[] = [
  { pixelRatio: 2, samples: 4, bloom: true, shadowSize: 2048, maps: '8k' },
  { pixelRatio: 1.5, samples: 4, bloom: true, shadowSize: 2048, maps: '4k' },
  { pixelRatio: 1.1, samples: 4, bloom: true, shadowSize: 1024, maps: '4k' },
  { pixelRatio: 0.8, samples: 0, bloom: false, shadowSize: 1024, maps: '2k' },
]

/** Steps an address like `?quality=low` pins to. */
export function pinnedQuality(value: string | null): number | null {
  if (value === 'high') return 0
  if (value === 'medium') return 1
  if (value === 'low') return QUALITY.length - 1
  return null
}

const SLOW_FRAME = 1 / 42
const PATIENCE = 75
const SETTLE = 50
/** Frames are checked for evenness this many at a time, and have to fail this many checks in a row. */
const CHECK = 120
const CHECKS_FAILED = 2
/** More than this share of frames missing their turn on the screen shows as a shiver in anything moving. */
const MOST_LATE = 0.15
/** Evenness is worth sharpness, but not the glow. */
const EVEN_ENOUGH = QUALITY.length - 2

/** Watches frame times and says when to step down. */
export class FrameWatch {
  private slow = 0
  private settling = SETTLE
  private recent: number[] = []
  private uneven = 0

  /** Returns true when frames have been slow or uneven for long enough to act on. `level` is the current step. */
  frame(seconds: number, level: number): boolean {
    // Ignore stalls such as a hidden tab or a map upload.
    if (seconds > 0.25) return false
    if (this.settling > 0) {
      this.settling--
      return false
    }
    this.slow = seconds > SLOW_FRAME ? this.slow + 1 : Math.max(0, this.slow - 2)
    this.recent.push(seconds)
    if (this.recent.length >= CHECK) {
      this.uneven = lateShare(this.recent) > MOST_LATE ? this.uneven + 1 : 0
      this.recent = []
    }
    if (this.slow < PATIENCE && (this.uneven < CHECKS_FAILED || level >= EVEN_ENOUGH)) return false
    this.slow = this.uneven = 0
    this.recent = []
    this.settling = SETTLE
    return true
  }
}

/** The share of frames that took clearly longer than this screen's own rhythm, whatever its rate. */
function lateShare(frames: number[]): number {
  const beat = [...frames].sort((a, b) => a - b)[Math.floor(frames.length * 0.1)]!
  return frames.filter((seconds) => seconds > beat * 1.5).length / frames.length
}
