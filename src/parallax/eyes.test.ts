import test from 'node:test'
import assert from 'node:assert/strict'
import { estimateEyes, type Landmark } from './eyes.ts'

/** What the tracker reports for eyes at a known place, in centimetres, on a head tilted and turned about them. */
function seen(x: number, y: number, z: number, { roll = 0, yaw = 0, w = 640, h = 480 } = {}) {
  // The tracker assumes a camera that sees 63 degrees top to bottom; webcams see about 68 across.
  const fitted = h / 2 / Math.tan((63 * Math.PI) / 360)
  const depth = (z * fitted) / (0.741 * Math.max(w, h))
  const [cr, sr, cy, sy] = [Math.cos(roll), Math.sin(roll), Math.cos(yaw), Math.sin(yaw)]
  const turn = [
    [cr * cy, -sr, cr * sy],
    [sr * cy, cr, sr * sy],
    [-sy, 0, cy],
  ]
  const between = [0, 2.625, 3.466]
  // Image x grows to the viewer's left, because the frame is not mirrored.
  const move = [-x, y, -depth].map((at, row) => at - turn[row]!.reduce((sum, v, i) => sum + v * between[i]!, 0))
  const pose = [0, 1, 2].flatMap((column) => [turn[0]![column]!, turn[1]![column]!, turn[2]![column]!, 0]).concat(move, 1)
  const landmarks: Landmark[] = []
  for (const [index, at] of [[33, 0.4], [133, 0.45], [362, 0.55], [263, 0.6]] as const) landmarks[index] = { x: at, y: 0.5, z: 0 }
  return { landmarks, pose, w, h }
}
const locate = (face: ReturnType<typeof seen>) => estimateEyes(face.landmarks, face.pose, face.w, face.h)
const near = (a: number, b: number, e: number) => assert.ok(Math.abs(a - b) < e, `${a} is not within ${e} of ${b}`)

test('recovers a known eye position in centimetres', () => {
  const eyes = locate(seen(8, -3, 60))
  assert.ok(eyes)
  near(eyes.position.x, 8, 0.01)
  near(eyes.position.y, -3, 0.01)
  near(eyes.position.z, 60, 0.01)
})

test('moving to your right reads as positive x, up as positive y, closer as smaller z', () => {
  const at = (x: number, y: number, z: number) => locate(seen(x, y, z))!.position
  assert.ok(at(5, 0, 60).x > at(0, 0, 60).x)
  assert.ok(at(0, 5, 60).y > at(0, 0, 60).y)
  assert.ok(at(0, 0, 40).z < at(0, 0, 60).z)
})

test('tilting or turning the head about the eyes does not read as moving', () => {
  for (const angles of [{ roll: 0.6 }, { yaw: 0.6 }, { roll: -0.4, yaw: 0.5 }]) {
    const { position } = locate(seen(2, 1, 60, angles))!
    near(position.x, 2, 0.01)
    near(position.y, 1, 0.01)
    near(position.z, 60, 0.01)
  }
})

test('reads which way the head faces', () => {
  const facing = (yaw: number, x = 0) => locate(seen(x, 0, 60, { yaw }))!.turn
  near(facing(0).x, 0, 0.001)
  near(facing(0).y, 0, 0.001)
  // Turning towards the image's left is turning to the viewer's right.
  near(facing(-0.5).x, 0.5, 0.001)
  near(facing(0.5).x, -0.5, 0.001)
  // The tracker reports a face off to the side as turned outwards by half its angle.
  near(facing(-0.5 * Math.atan2(15, 60), 15).x, 0, 0.001)
})

test('works for portrait phone frames', () => {
  near(locate(seen(2, 4, 35, { w: 480, h: 640 }))!.position.z, 35, 0.01)
})

test('finds the middle of each eye for the preview', () => {
  const eyes = locate(seen(0, 0, 60))!
  near(eyes.right.x, 0.425, 1e-9)
  near(eyes.left.x, 0.575, 1e-9)
})

test('rejects missing or degenerate faces', () => {
  const { landmarks, pose } = seen(0, 0, 60)
  assert.equal(estimateEyes([], pose, 640, 480), null)
  assert.equal(estimateEyes(landmarks, undefined, 640, 480), null)
  assert.equal(estimateEyes(landmarks, pose, 0, 480), null)
  assert.equal(estimateEyes(landmarks, pose.map(() => 0), 640, 480), null)
  assert.equal(estimateEyes(landmarks, pose.map(() => NaN), 640, 480), null)
})
