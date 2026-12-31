import test from 'node:test'
import assert from 'node:assert/strict'
import { MIN_SCREEN_WIDTH, SCREEN_HEIGHT, cmPerCssPixel, projectToScreen, screenInWorld, windowFrustum } from './projection.ts'

const close = (a: number, b: number, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`)
const screen = { width: 2, height: 1.2 }

test('an eye in the middle gets a symmetric frustum', () => {
  const f = windowFrustum({ x: 0, y: 0, z: 1.5 }, screen, 0.1)
  close(f.left, -f.right)
  close(f.bottom, -f.top)
  close(f.right, (1 / 1.5) * 0.1)
})

test('the frustum always passes through the corners of the glass', () => {
  for (const eye of [{ x: 0.7, y: -0.3, z: 0.9 }, { x: -1.4, y: 0.5, z: 2.1 }]) {
    const near = 0.05
    const f = windowFrustum(eye, screen, near)
    // Extend each near-plane edge out to the glass and it must land on the screen's edge.
    close(eye.x + (f.left / near) * eye.z, -1)
    close(eye.x + (f.right / near) * eye.z, 1)
    close(eye.y + (f.top / near) * eye.z, 0.6)
    close(eye.y + (f.bottom / near) * eye.z, -0.6)
  }
})

test('points on the glass stay put while depth slides the right way', () => {
  const left = { x: -0.4, y: 0, z: 1.5 }
  const right = { x: 0.4, y: 0, z: 1.5 }
  close(projectToScreen({ x: 0.3, y: 0.1, z: 0 }, left).x, projectToScreen({ x: 0.3, y: 0.1, z: 0 }, right).x)
  // Far things travel with the head, near things in front of the glass travel against it.
  assert.ok(projectToScreen({ x: 0, y: 0, z: -5 }, right).x > projectToScreen({ x: 0, y: 0, z: -5 }, left).x)
  assert.ok(projectToScreen({ x: 0, y: 0, z: 0.5 }, right).x < projectToScreen({ x: 0, y: 0, z: 0.5 }, left).x)
})

test('landscape screens share a height and phones widen to fit the round window', () => {
  close(screenInWorld({ width: 1600, height: 900 }).height, SCREEN_HEIGHT)
  const phone = screenInWorld({ width: 390, height: 844 })
  close(phone.width, MIN_SCREEN_WIDTH)
  close(phone.width / phone.height, 390 / 844)
})

test('pixel size guesses stay in the range of real devices', () => {
  const on = (width: number, height: number, touch: boolean, density: number) => cmPerCssPixel({ width, height }, touch, { width, density }) * width
  // MacBook screens are 30.2 and 34.5 cm wide, and a 27 inch monitor 59.7.
  close(on(1512, 860, false, 2), 30.2, 0.2)
  close(on(1728, 1000, false, 2), 34.5, 0.2)
  close(on(2560, 1300, false, 2), 59.7, 6)
  assert.ok(on(393, 852, true, 3) < 7.5)
  assert.ok(on(1024, 1366, true, 2) / 1024 > on(393, 852, true, 3) / 393)
})
