/** Turns the face tracker's answer into where the viewer's eyes are and how their head is held. */

export type Landmark = { x: number; y: number; z: number }

/** Centimetres from the camera: x to the viewer's right, y up, z out from the camera. */
export type EyePosition = { x: number; y: number; z: number }

/** Eye corners in MediaPipe's 478-point face mesh. */
const RIGHT_EYE_OUTER = 33
const LEFT_EYE_OUTER = 263
const RIGHT_EYE_INNER = 133
const LEFT_EYE_INNER = 362

/**
 * Between the eyes in MediaPipe's canonical face, in centimetres from the middle of the head. It is
 * the average of the four corners above.
 */
const BETWEEN_EYES = { y: 2.625, z: 3.466 }
/** MediaPipe works out the head's position for a camera that sees this much, top to bottom. */
const FITTED_VIEW_DEGREES = 63
/** A face off to one side of the picture is reported as turned outwards by this share of its angle. */
const OFF_CENTRE_TURN = 0.5
/** Focal length as a share of the frame's longer side: about a 68 degree lens, typical of webcams. */
const FOCAL_LENGTH_RATIO = 0.741

/** How the head is held, in radians: turned to the viewer's right, raised, and tipped to their right shoulder. */
export type HeadTurn = { x: number; y: number; tilt: number }

export type EyeEstimate = {
  position: EyePosition
  turn: HeadTurn
  /** Eye centres in the video frame, 0 to 1, for drawing the preview. */
  left: { x: number; y: number }
  right: { x: number; y: number }
}

/**
 * `pose` is MediaPipe's facial transformation matrix: 16 numbers, column by column, that place the
 * canonical face in front of the camera. It is fitted to the whole face, so it stays steady when the
 * head tilts or turns, where measuring between the eyes alone does not.
 */
export function estimateEyes(landmarks: readonly Landmark[], pose: readonly number[] | undefined, frameWidth: number, frameHeight: number): EyeEstimate | null {
  const ro = landmarks[RIGHT_EYE_OUTER]
  const lo = landmarks[LEFT_EYE_OUTER]
  const ri = landmarks[RIGHT_EYE_INNER]
  const li = landmarks[LEFT_EYE_INNER]
  if (!ro || !lo || !ri || !li || pose?.length !== 16 || !(frameWidth > 0) || !(frameHeight > 0)) return null

  const along = (row: number) => pose[4 + row]! * BETWEEN_EYES.y + pose[8 + row]! * BETWEEN_EYES.z + pose[12 + row]!
  const fittedFocal = frameHeight / 2 / Math.tan((FITTED_VIEW_DEGREES * Math.PI) / 360)
  const focal = FOCAL_LENGTH_RATIO * Math.max(frameWidth, frameHeight)
  const position = {
    // The raw camera frame is not mirrored, so the viewer's right is the image's left.
    x: -along(0),
    y: along(1),
    // A longer lens than the one assumed means the face is farther away for the same size.
    z: (-along(2) * focal) / fittedFocal,
  }
  // The third column of the pose is the way the nose points. What the head does about that line is tilt.
  const [outX, outY, outZ] = [-pose[8]!, pose[9]!, pose[10]!]
  const turn = {
    x: Math.atan2(outX, outZ) - OFF_CENTRE_TURN * Math.atan2(position.x, position.z),
    y: Math.atan2(outY, Math.hypot(outX, outZ)) - OFF_CENTRE_TURN * Math.atan2(position.y, position.z),
    tilt: Math.atan2(pose[1]!, pose[5]!),
  }
  if (!(position.z > 0) || !Number.isFinite(position.x + position.y + position.z + turn.x + turn.y + turn.tilt)) return null

  return {
    position,
    turn,
    left: { x: (lo.x + li.x) / 2, y: (lo.y + li.y) / 2 },
    right: { x: (ro.x + ri.x) / 2, y: (ro.y + ri.y) / 2 },
  }
}
