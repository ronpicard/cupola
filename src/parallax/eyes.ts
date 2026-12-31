/** Turns face landmarks into the position of the point between the viewer's eyes. */

export type Landmark = { x: number; y: number; z: number }

/** Centimetres from the camera: x to the viewer's right, y up, z out from the camera. */
export type EyePosition = { x: number; y: number; z: number }

/** Outer eye corners in MediaPipe's 478-point face mesh. */
const RIGHT_EYE_OUTER = 33
const LEFT_EYE_OUTER = 263
const RIGHT_EYE_INNER = 133
const LEFT_EYE_INNER = 362

/** Average adult distance between the outer eye corners. Steadier than pupils, which move with gaze. */
const OUTER_EYE_SPAN_CM = 9.1
/** Focal length as a share of the frame's longer side: about a 68 degree lens, typical of webcams. */
const FOCAL_LENGTH_RATIO = 0.741

export type EyeEstimate = {
  position: EyePosition
  /** Eye centres in the video frame, 0 to 1, for drawing the preview. */
  left: { x: number; y: number }
  right: { x: number; y: number }
}

export function estimateEyes(landmarks: readonly Landmark[], frameWidth: number, frameHeight: number): EyeEstimate | null {
  const ro = landmarks[RIGHT_EYE_OUTER]
  const lo = landmarks[LEFT_EYE_OUTER]
  const ri = landmarks[RIGHT_EYE_INNER]
  const li = landmarks[LEFT_EYE_INNER]
  if (!ro || !lo || !ri || !li || !(frameWidth > 0) || !(frameHeight > 0)) return null

  // Landmark depth uses the same scale as x, so the 3D span stays constant as the head turns.
  const span = Math.hypot((lo.x - ro.x) * frameWidth, (lo.y - ro.y) * frameHeight, (lo.z - ro.z) * frameWidth)
  if (!(span > 4)) return null
  const cmPerPixel = OUTER_EYE_SPAN_CM / span
  const midX = (ro.x + lo.x + ri.x + li.x) / 4
  const midY = (ro.y + lo.y + ri.y + li.y) / 4

  return {
    position: {
      // The raw camera frame is not mirrored, so the viewer's right is the image's left.
      x: (0.5 - midX) * frameWidth * cmPerPixel,
      y: (0.5 - midY) * frameHeight * cmPerPixel,
      z: FOCAL_LENGTH_RATIO * Math.max(frameWidth, frameHeight) * cmPerPixel,
    },
    left: { x: (lo.x + li.x) / 2, y: (lo.y + li.y) / 2 },
    right: { x: (ro.x + ri.x) / 2, y: (ro.y + ri.y) / 2 },
  }
}
