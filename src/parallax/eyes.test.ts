import test from 'node:test'
import assert from 'node:assert/strict'
import { estimateEyes, type Landmark } from './eyes.ts'

/** A face at a known place, projected the way a webcam would. */
function face(x: number, y: number, z: number, yaw = 0, w = 640, h = 480): Landmark[] {
  const focal = 0.741 * Math.max(w, h)
  const points: Landmark[] = []
  const put = (index: number, offset: number) => {
    const wx = x + offset * Math.cos(yaw)
    const dz = offset * Math.sin(yaw)
    points[index] = { x: 0.5 - (wx * focal) / z / w, y: 0.5 - (y * focal) / z / h, z: (dz * focal) / z / w }
  }
  // The subject's right eye is on their right, which is positive x here.
  put(33, 4.55)
  put(133, 1.6)
  put(362, -1.6)
  put(263, -4.55)
  return points
}
const near = (a: number, b: number, e: number) => assert.ok(Math.abs(a - b) < e, `${a} is not within ${e} of ${b}`)

test('recovers a known eye position in centimetres', () => {
  const eyes = estimateEyes(face(8, -3, 60), 640, 480)
  assert.ok(eyes)
  near(eyes.position.x, 8, 0.01)
  near(eyes.position.y, -3, 0.01)
  near(eyes.position.z, 60, 0.01)
})

test('moving to your right reads as positive x, up as positive y, closer as smaller z', () => {
  const at = (x: number, y: number, z: number) => estimateEyes(face(x, y, z), 640, 480)!.position
  assert.ok(at(5, 0, 60).x > at(0, 0, 60).x)
  assert.ok(at(0, 5, 60).y > at(0, 0, 60).y)
  assert.ok(at(0, 0, 40).z < at(0, 0, 60).z)
})

test('turning the head does not read as moving away', () => {
  near(estimateEyes(face(0, 0, 60, 0.6), 640, 480)!.position.z, 60, 0.5)
})

test('works for portrait phone frames', () => {
  near(estimateEyes(face(2, 4, 35, 0, 480, 640), 480, 640)!.position.z, 35, 0.01)
})

test('rejects missing or degenerate faces', () => {
  assert.equal(estimateEyes([], 640, 480), null)
  assert.equal(estimateEyes(face(0, 0, 60), 0, 480), null)
  const flat = face(0, 0, 60).map(() => ({ x: 0.5, y: 0.5, z: 0 }))
  assert.equal(estimateEyes(flat, 640, 480), null)
})
