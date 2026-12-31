/** The few choices worth remembering between visits. */

export type Settings = {
  /** 1 follows the head as built; higher exaggerates it. */
  strength: number
  /** Whether the station keeps moving round the Earth. */
  orbiting: boolean
  showCamera: boolean
}

export const STRENGTH = { min: 0.5, max: 2, step: 0.1 } as const
export const DEFAULT_SETTINGS: Readonly<Settings> = { strength: 1, orbiting: true, showCamera: false }
const KEY = 'cupola:settings'

/** Accepts anything and returns something usable, so a damaged entry can never break the page. */
export function parseSettings(text: string | null): Settings {
  let saved: Partial<Record<keyof Settings, unknown>> = {}
  try {
    const value: unknown = JSON.parse(text ?? '{}')
    if (typeof value === 'object' && value !== null) saved = value
  } catch {
    // Not ours, or cut short. Start fresh.
  }
  const { strength, orbiting, showCamera } = saved
  return {
    strength: typeof strength === 'number' && Number.isFinite(strength) ? Math.min(STRENGTH.max, Math.max(STRENGTH.min, strength)) : DEFAULT_SETTINGS.strength,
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
