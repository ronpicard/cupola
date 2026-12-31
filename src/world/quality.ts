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

/** Watches frame times and says when to step down. */
export class FrameWatch {
  private slow = 0
  private settling = SETTLE

  /** Returns true when frames have been slow for long enough to act on. */
  frame(seconds: number): boolean {
    // Ignore stalls such as a hidden tab or a map upload.
    if (seconds > 0.25) return false
    if (this.settling > 0) {
      this.settling--
      return false
    }
    this.slow = seconds > SLOW_FRAME ? this.slow + 1 : Math.max(0, this.slow - 2)
    if (this.slow < PATIENCE) return false
    this.slow = 0
    this.settling = SETTLE
    return true
  }
}
