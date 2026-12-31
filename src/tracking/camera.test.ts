import test from 'node:test'
import assert from 'node:assert/strict'
import { cameraBlockedByPolicy, cameraProblem } from './camera.ts'

const named = (name: string) => Object.assign(new Error(name), { name })

test('each browser error becomes a problem we can explain', () => {
  assert.equal(cameraProblem(named('NotAllowedError')), 'denied')
  assert.equal(cameraProblem(named('SecurityError')), 'denied')
  assert.equal(cameraProblem(named('NotFoundError')), 'missing')
  assert.equal(cameraProblem(named('OverconstrainedError')), 'missing')
  assert.equal(cameraProblem(named('NotReadableError')), 'busy')
  assert.equal(cameraProblem(named('AbortError')), 'busy')
  assert.equal(cameraProblem(named('TypeError')), 'unsupported')
  assert.equal(cameraProblem('not even an error'), 'unsupported')
})

test('inside a frame, a refusal points at the frame rather than the visitor', () => {
  assert.equal(cameraProblem(named('NotAllowedError'), true), 'embedded')
  assert.equal(cameraProblem(named('NotSupportedError'), true), 'embedded')
  // A missing or busy camera is still exactly that.
  assert.equal(cameraProblem(named('NotFoundError'), true), 'missing')
  assert.equal(cameraProblem(named('NotReadableError'), true), 'busy')
})

test('a permissions policy is read when the browser has one', () => {
  const saying = (allowed: boolean) => ({ allowsFeature: (feature: string) => feature === 'camera' && allowed })
  assert.equal(cameraBlockedByPolicy({ permissionsPolicy: saying(false) }), true)
  assert.equal(cameraBlockedByPolicy({ permissionsPolicy: saying(true) }), false)
  assert.equal(cameraBlockedByPolicy({ featurePolicy: saying(false) }), true)
  assert.equal(cameraBlockedByPolicy({}), false)
  assert.equal(cameraBlockedByPolicy({ permissionsPolicy: { allowsFeature: () => { throw new Error('no') } } }), false)
})
