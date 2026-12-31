/** Sizes of the window module, shared by the model and by the way the viewer moves through it. */

/** Distance from the axis to the middle of each inner and outer window edge, and their depths. */
export const INNER = 0.62
export const INNER_Z = -0.98
export const OUTER = 1.2
export const OUTER_Z = -0.1
/** The round window straight ahead: its radius, and the clear hole through its outermost ring. */
export const ROUND_WINDOW = 0.47
export const OPENING = ROUND_WINDOW - 0.02
export const OPENING_Z = INNER_Z - 0.115
/** The glass of the round window. */
export const PANE_Z = INNER_Z - 0.06

/** The module the window opens off: half its length and height, and how far back it goes. */
export const MODULE_LENGTH = 3.4
export const MODULE_HEIGHT = 1.85
export const MODULE_FRONT = OUTER_Z + 0.04
export const MODULE_BACK = 2.6
