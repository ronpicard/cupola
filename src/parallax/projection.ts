/**
 * The maths that turns a screen into a window. The screen is a rectangle at z = 0, centred on the
 * origin, with the viewer's eye in front of it at positive z. Everything behind the glass has
 * negative z and anything that floats out into the room has positive z.
 *
 * The camera sits at the eye and always faces square to the screen. The view frustum is skewed so
 * that its edges pass through the screen's edges, which is what a real window does.
 */

export type Vec3 = { x: number; y: number; z: number }
export type Size = { width: number; height: number }
export type Frustum = { left: number; right: number; top: number; bottom: number }

/** Height of the glass in world units on a landscape screen. */
export const SCREEN_HEIGHT = 1.2
/** Narrow screens grow taller in world units instead, so the round window still fits across. */
export const MIN_SCREEN_WIDTH = 0.98
/** Eye distance from the glass, in world units, when the viewer sits where they started. */
export const NEUTRAL_DISTANCE = 1.45

/** Skewed frustum at the near plane for an eye looking through a `screen`-sized window. */
export function windowFrustum(eye: Vec3, screen: Size, near: number): Frustum {
  const scale = near / eye.z
  return {
    left: (-screen.width / 2 - eye.x) * scale,
    right: (screen.width / 2 - eye.x) * scale,
    top: (screen.height / 2 - eye.y) * scale,
    bottom: (-screen.height / 2 - eye.y) * scale,
  }
}

/** World-space size of the glass for a viewport given in CSS pixels. */
export function screenInWorld(viewport: Size): Size {
  const aspect = Math.max(viewport.width, 1) / Math.max(viewport.height, 1)
  const width = Math.max(SCREEN_HEIGHT * aspect, MIN_SCREEN_WIDTH)
  return { width, height: width / aspect }
}

/** Where a world point lands on the glass, in world units on the z = 0 plane. */
export function projectToScreen(point: Vec3, eye: Vec3): { x: number; y: number } {
  const t = eye.z / (eye.z - point.z)
  return { x: eye.x + (point.x - eye.x) * t, y: eye.y + (point.y - eye.y) * t }
}

/**
 * Rough physical width of one CSS pixel. Browsers do not expose the real screen size, but phones,
 * tablets and desktop screens each cluster tightly enough for head movement to feel life-size.
 */
export function cmPerCssPixel(viewport: Size, touch: boolean, display: { width: number; density: number }): number {
  // A dense screen this narrow is a laptop, and those agree closely. Anything else is a guess.
  if (!touch) return display.density >= 2 && display.width <= 1800 ? 0.02 : 0.0215
  return Math.min(viewport.width, viewport.height) < 600 ? 0.0165 : 0.0192
}
