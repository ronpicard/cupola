/** Opening the front camera, and saying plainly what went wrong when it will not open. */

export type CameraProblem =
  /** The visitor, or their system settings, said no. */
  | 'denied'
  /** Another page has this one inside it and does not pass camera access on. */
  | 'embedded'
  | 'missing'
  | 'busy'
  | 'insecure'
  | 'unsupported'
  /** The camera opened but the face tracker did not load. */
  | 'tracker'
  /** The camera was unplugged or switched off part way through. */
  | 'ended'

export class CameraError extends Error {
  readonly problem: CameraProblem
  constructor(problem: CameraProblem, cause?: unknown) {
    super(`Camera problem: ${problem}`, { cause })
    this.problem = problem
  }
}

/** Whether the page runs inside another page's iframe. */
export function isEmbedded(): boolean {
  try {
    return window.self !== window.top
  } catch {
    return true
  }
}

type Policy = { allowsFeature(feature: string): boolean }
type PolicyDocument = { permissionsPolicy?: Policy; featurePolicy?: Policy }

/** True when the page around this one forbids the camera, which no prompt can fix. */
export function cameraBlockedByPolicy(doc: PolicyDocument): boolean {
  try {
    const policy = doc.permissionsPolicy ?? doc.featurePolicy
    return policy ? !policy.allowsFeature('camera') : false
  } catch {
    return false
  }
}

/** Sorts a getUserMedia failure into something we can explain. */
export function cameraProblem(error: unknown, embedded = false): CameraProblem {
  const name = error instanceof Error || error instanceof DOMException ? error.name : ''
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
    case 'PermissionDeniedError':
      // Safari and Firefox do not reveal the policy, so inside a frame assume the frame is why.
      return embedded ? 'embedded' : 'denied'
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return 'missing'
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'busy'
    default:
      return embedded ? 'embedded' : 'unsupported'
  }
}

export async function openCamera(): Promise<MediaStream> {
  if (cameraBlockedByPolicy(document as PolicyDocument)) throw new CameraError(isEmbedded() ? 'embedded' : 'denied')
  if (!navigator.mediaDevices?.getUserMedia) throw new CameraError(window.isSecureContext ? 'unsupported' : 'insecure')
  const video: MediaTrackConstraints & { faceFraming?: ConstrainBoolean } = {
    facingMode: 'user',
    width: { ideal: 640 },
    height: { ideal: 480 },
    // A faster camera means less lag between your head and the view.
    frameRate: { ideal: 60, min: 15 },
    // Auto-framing keeps the face centred, which would cancel out the very movement we need.
    faceFraming: { ideal: false },
  }
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: false, video })
  } catch (error) {
    // A camera can turn the frame rate down flat; ask again with no conditions before giving up.
    if (error instanceof Error && error.name === 'OverconstrainedError') {
      try {
        return await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user' } })
      } catch (second) {
        throw new CameraError(cameraProblem(second, isEmbedded()), second)
      }
    }
    throw new CameraError(cameraProblem(error, isEmbedded()), error)
  }
}
