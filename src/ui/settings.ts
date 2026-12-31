/** The few choices worth remembering between visits. */

export type Settings = {
  /** 1 follows the head as built; higher exaggerates it. */
  strength: number
  /** How far turning the head, or pointing with the mouse, looks round. 1 is the usual, 0 is off. */
  looking: number
  /** Whether the station keeps moving round the Earth. */
  orbiting: boolean
  showCamera: boolean
}

export const STRENGTH = { min: 0.5, max: 2, step: 0.1 } as const
export const LOOKING = { min: 0, max: 2, step: 0.1 } as const
export const DEFAULT_SETTINGS: Readonly<Settings> = { strength: 1, looking: 1, orbiting: true, showCamera: false }
const KEY = 'cupola:settings'

const within = (value: unknown, { min, max }: { min: number; max: number }, otherwise: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : otherwise

/** Accepts anything and returns something usable, so a damaged entry can never break the page. */
export function parseSettings(text: string | null): Settings {
  let saved: Partial<Record<keyof Settings, unknown>> = {}
  try {
    const value: unknown = JSON.parse(text ?? '{}')
    if (typeof value === 'object' && value !== null) saved = value
  } catch {
    // Not ours, or cut short. Start fresh.
  }
  const { strength, looking, orbiting, showCamera } = saved
  return {
    strength: within(strength, STRENGTH, DEFAULT_SETTINGS.strength),
    looking: within(looking, LOOKING, DEFAULT_SETTINGS.looking),
    orbiting: typeof orbiting === 'boolean' ? orbiting : DEFAULT_SETTINGS.orbiting,
    showCamera: typeof showCamera === 'boolean' ? showCamera : DEFAULT_SETTINGS.showCamera,
  }
}

export function loadSettings(): Settings {
  try {
    return parseSettings(localStorage.getItem(KEY))
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    // Storage is off or full. The choice still holds for this visit.
  }
}
