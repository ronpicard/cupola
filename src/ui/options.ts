/** What the address bar can ask for, such as `?at=night&quality=low`. */

import type { Vec3 } from '../parallax/projection.ts'
import { pinnedQuality } from '../world/quality.ts'

/** Good places to start, as a share of the lap from one sunrise to the next. */
export const MOMENTS = { sunrise: 0.94, day: 0.115, sunset: 0.485, night: 0.865 } as const

export type Options = {
  /** The lap to begin at. The whole part picks which countries pass below. */
  start: number
  quality: number | null
  /** Pins the eye to one spot, for taking pictures. */
  eye: Vec3 | null
}

export function readOptions(search: string): Options {
  const query = new URLSearchParams(search)
  const at = query.get('at') ?? ''
  const fraction = Number.parseFloat(at)
  const share = Object.hasOwn(MOMENTS, at) ? MOMENTS[at as keyof typeof MOMENTS] : fraction >= 0 && fraction <= 1 ? fraction : MOMENTS.day
  // The first night crosses America and the day after it crosses Europe, the best of each.
  const start = share < 0.5 ? share + 1 : share
  const [x, y, z] = (query.get('eye') ?? '').split(',').map(Number.parseFloat)
  const eye = [x, y, z].every(Number.isFinite) && z! > 0.2 ? { x: x!, y: y!, z: z! } : null
  return { start, quality: pinnedQuality(query.get('quality')), eye }
}
