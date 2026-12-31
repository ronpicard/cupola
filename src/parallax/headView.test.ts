import test from 'node:test'
import assert from 'node:assert/strict'
import { HeadView, softLimit, type HeadViewScale } from './headView.ts'
import { Follow } from './motion.ts'
import { PointerView } from './pointerView.ts'
import { NEUTRAL_DISTANCE } from './projection.ts'

const scale: HeadViewScale = { screenHeightCm: 20, screen: { width: 2, height: 1.2 }, strength: 1, looking: 1 }
const FRAME = 1000 / 30

/** Seeded noise so a failure is always the same failure. */
function noise(seed: number) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647 - 0.5
  }
}

function calibrated(x = 3, y = -4, z = 58) {
  const view = new HeadView()
  let t = 1000
  while (view.status !== 'tracking') {
    view.sample({ x, y, z }, t)
    t += FRAME
    assert.ok(t < 4000, 'never calibrated')
  }
  return { view, t }
}

function settle(view: HeadView, from: number, seconds: number, feed?: (t: number) => { x: number; y: number; z: number } | null) {
  let eye = view.eyeAt(from, 0.01, scale)
  for (let t = from; t < from + seconds * 1000; t += FRAME) {
    if (feed) view.sample(feed(t), t)
    for (let i = 0; i < 2; i++) eye = view.eyeAt(t + (i * FRAME) / 2, FRAME / 2000, scale)
  }
  return { ...eye }
}

test('wherever you sit becomes the middle', () => {
  const { view, t } = calibrated()
  const eye = settle(view, t, 1, () => ({ x: 3, y: -4, z: 58 }))
  assert.ok(Math.hypot(eye.x, eye.y) < 0.01)
  assert.ok(Math.abs(eye.z - NEUTRAL_DISTANCE) < 0.01)
})

test('ten centimetres of head movement is ten centimetres of window', () => {
  const { view, t } = calibrated(0, 0, 60)
  const eye = settle(view, t, 2, () => ({ x: 10, y: 0, z: 60 }))
  assert.ok(Math.abs(eye.x - (10 / 20) * 1.2) < 0.02, `${eye.x}`)
})

test('leaning in brings the eye closer to the glass', () => {
  const { view, t } = calibrated(0, 0, 60)
  assert.ok(settle(view, t, 2, () => ({ x: 0, y: 0, z: 40 })).z < NEUTRAL_DISTANCE * 0.75)
})

test('holds, then drifts home when the face leaves, and picks up again', () => {
  const { view, t } = calibrated(0, 0, 60)
  settle(view, t, 1, () => ({ x: 8, y: 0, z: 60 }))
  const held = settle(view, t + 1000, 0.5, () => null)
  assert.ok(held.x > 0.3, 'let go too early')
  const home = settle(view, t + 1500, 6, () => null)
  assert.equal(view.status, 'lost')
  assert.ok(Math.abs(home.x) < 0.03, `${home.x}`)
  view.sample({ x: 1, y: 0, z: 60 }, t + 8000)
  assert.equal(view.status, 'tracking')
})

test('up close, waits much longer for a face the camera has lost', () => {
  const { view, t } = calibrated(0, 0, 60)
  settle(view, t, 1.5, () => ({ x: 0, y: 0, z: 34 }))
  const waiting = settle(view, t + 1500, 6, () => null)
  assert.ok(waiting.z < NEUTRAL_DISTANCE * 0.65, `backed away to ${waiting.z}`)
  const home = settle(view, t + 7500, 8, () => null)
  assert.ok(Math.abs(home.z - NEUTRAL_DISTANCE) < 0.03, `${home.z}`)
})

test('a still head gives a still picture through camera noise', () => {
  const { view, t } = calibrated(0, 0, 60)
  const n = noise(7)
  const xs: number[] = []
  settle(view, t, 1, () => ({ x: n() * 0.12, y: n() * 0.12, z: 60 + n() * 0.8 }))
  for (let at = t + 1000; at < t + 4000; at += FRAME) {
    view.sample({ x: n() * 0.12, y: n() * 0.12, z: 60 + n() * 0.8 }, at)
    xs.push(view.eyeAt(at + 10, FRAME / 1000, scale).x)
  }
  const spread = Math.max(...xs) - Math.min(...xs)
  // Under a fifth of a percent of the screen's width.
  assert.ok(spread < 0.004, `wobbles by ${spread}`)
})

test('keeps up with a moving head', () => {
  const { view, t } = calibrated(0, 0, 60)
  const path = (at: number) => 8 * Math.sin(((at - t) / 1000) * Math.PI)
  let worst = 0
  for (let at = t; at < t + 4000; at += FRAME) {
    view.sample({ x: path(at), y: 0, z: 60 }, at)
    for (let i = 1; i <= 4; i++) {
      const now = at + (i * FRAME) / 4
      const eye = view.eyeAt(now, FRAME / 4000, scale)
      // A short, steady delay is hard to notice. One that comes and goes looks like hunting.
      if (at > t + 1000) worst = Math.max(worst, Math.abs(eye.x - (path(now - 60) / 20) * 1.2))
    }
  }
  assert.ok(worst < (0.4 / 20) * 1.2, `strayed ${((worst / 1.2) * 20).toFixed(2)} cm`)
})

test('tilting the head moves the view smoothly between camera frames', () => {
  const { view, t } = calibrated(0, 0, 58)
  const n = noise(3)
  // Rocking 24 degrees each way about the neck carries the eyes along an arc.
  const path = (at: number) => {
    const roll = 0.42 * Math.sin(((at - t) / 1000) * Math.PI)
    return { x: 12 * Math.sin(roll), y: 12 * (Math.cos(roll) - 1), z: 58 }
  }
  const draw = 1000 / 120
  const delay = 45
  const seen: number[] = []
  const real: number[] = []
  let worst = 0
  let sampled = t
  for (let now = t + delay; now < t + 5000; now += draw) {
    for (; sampled + delay <= now; sampled += FRAME) {
      const p = path(sampled)
      view.sample({ x: p.x + n() * 0.12, y: p.y + n() * 0.12, z: p.z + n() * 0.8 }, sampled)
    }
    const eye = view.eyeAt(now, draw / 1000, scale)
    if (now < t + 1000) continue
    seen.push((eye.x / 1.2) * 20)
    real.push(path(now).x)
    worst = Math.max(worst, Math.abs(seen.at(-1)! - path(now - delay - 60).x))
  }
  // How sharply the speed changes from one drawn frame to the next, which is what reads as stutter.
  const jerkiness = (xs: number[]) => Math.hypot(...xs.slice(2).map((x, i) => x - 2 * xs[i + 1]! + xs[i]!))
  const ratio = jerkiness(seen) / jerkiness(real)
  assert.ok(ratio < 7, `${ratio.toFixed(1)} times as jerky as the head`)
  assert.ok(worst < 0.6, `strayed ${worst.toFixed(2)} cm`)
})

test('a quick move that stops does not swing past where the head is', () => {
  const { view, t } = calibrated(0, 0, 60)
  const eased = (at: number) => {
    const u = Math.min(1, Math.max(0, (at - t - 500) / 500))
    return u * u * (3 - 2 * u)
  }
  let [farthest, closest] = [0, Infinity]
  for (let at = t; at < t + 2500; at += FRAME) {
    view.sample({ x: 8 * eased(at), y: 0, z: 60 - 15 * eased(at) }, at)
    for (let i = 1; i <= 4; i++) {
      const eye = view.eyeAt(at + (i * FRAME) / 4, FRAME / 4000, scale)
      farthest = Math.max(farthest, (eye.x / 1.2) * 20)
      closest = Math.min(closest, (eye.z / NEUTRAL_DISTANCE) * 60)
    }
  }
  assert.ok(farthest <= 8, `went ${farthest.toFixed(2)} cm across for 8`)
  assert.ok(60 - closest <= 15 + 1e-9, `leaned in ${(60 - closest).toFixed(2)} cm for 15`)
})

/** Where a camera sees the eyes of someone who only turns their head, 60 cm away. */
const turned = ({ x, y }: { x: number; y: number }) => ({ x: 9 * Math.sin(x) * Math.cos(y), y: 9 * Math.sin(y), z: 60 + 9 * (1 - Math.cos(x) * Math.cos(y)) })

/** Turns the head for two seconds without moving the neck, and says what the view makes of it. */
function look(turn: { x?: number; y?: number; tilt?: number }, looking = 1, from = {}) {
  const straight = { x: 0, y: 0, tilt: 0, ...from }
  const held = { ...straight, ...turn }
  const view = new HeadView()
  let t = 1000
  for (; view.status !== 'tracking'; t += FRAME) view.sample(turned(straight), t, straight)
  let eye = view.eyeAt(t, 0.01, { ...scale, looking })
  for (const end = t + 2000; t < end; t += FRAME) {
    view.sample(turned(held), t, held)
    for (let i = 0; i < 2; i++) eye = view.eyeAt(t + (i * FRAME) / 2, FRAME / 2000, { ...scale, looking })
  }
  return { eye: { ...eye }, turn: { ...view.turn } }
}

test('turning, nodding and tilting the head look that way', () => {
  const right = look({ x: 0.4 }).turn
  assert.ok(right.x > 0.3 && right.x < 0.6, `${right.x}`)
  assert.ok(look({ x: -0.4 }).turn.x < -0.25)
  assert.ok(look({ y: 0.35 }).turn.y > 0.15)
  assert.ok(look({ tilt: 0.4 }).turn.tilt > 0.12)
  assert.ok(Math.abs(right.y) + Math.abs(right.tilt) < 1e-6)
})

test('the further the head turns, the more the view gains on it, so the screen stays in sight', () => {
  const small = look({ x: 0.2 }).turn.x
  const large = look({ x: 0.6 }).turn.x
  assert.ok(small < 0.2, `${small}`)
  assert.ok(large > 0.75, `${large}`)
  assert.ok(Math.abs(look({ x: -0.6 }).turn.x + large) < 1e-6)
  // Never more than twice as fast as the head, which would feel like being flung round.
  let last = 0
  for (let x = 0.12; x < 0.9; x += 0.04) {
    const now = look({ x }).turn.x
    assert.ok(now - last < 0.04 * 2.05 && now >= last, `${now - last} for 0.04 at ${x}`)
    last = now
  }
})

test('a glance around the screen moves nothing, and straight ahead is however the head was held', () => {
  const glance = look({ x: 0.05, y: 0.06, tilt: 0.04 }).turn
  assert.ok(Math.hypot(glance.x, glance.y, glance.tilt) < 0.02, JSON.stringify(glance))
  const slouched = look({}, 1, { x: 0.2, y: -0.3, tilt: 0.1 }).turn
  assert.ok(Math.hypot(slouched.x, slouched.y, slouched.tilt) < 1e-6)
})

test('turning can be switched off, and never swings round without end', () => {
  const off = look({ x: 0.5, y: 0.4, tilt: 0.5 }, 0)
  assert.ok(Math.hypot(off.turn.x, off.turn.y, off.turn.tilt) < 1e-6)
  // The eyes then simply go where the camera sees them.
  const seen = turned({ x: 0.5, y: 0.4 })
  assert.ok(Math.hypot(off.eye.x - (seen.x / 20) * 1.2, off.eye.y - (seen.y / 20) * 1.2, off.eye.z - (NEUTRAL_DISTANCE * seen.z) / 60) < 0.01)
  assert.ok(look({ x: 1.4 }, 2).turn.x <= 1)
})

test('turning the head turns the view and nothing else, all the way through the turn', () => {
  const view = new HeadView()
  let t = 1000
  for (; view.status !== 'tracking'; t += FRAME) view.sample(turned({ x: 0, y: 0 }), t)
  const from = t
  let last = 0
  for (; t < from + 1500; t += FRAME) {
    const u = Math.min(1, (t - from) / 400)
    const turn = { x: 0.5 * u * u * (3 - 2 * u), y: 0, tilt: 0 }
    view.sample(turned(turn), t, turn)
    for (let i = 1; i <= 4; i++) {
      const eye = view.eyeAt(t + (i * FRAME) / 4, FRAME / 4000, scale)
      assert.ok(Math.hypot(eye.x, eye.y, eye.z - NEUTRAL_DISTANCE) < 1e-6, `the turn moved the eye to ${eye.x}`)
      assert.ok(view.turn.x >= last - 1e-9, 'the view turned back')
      last = view.turn.x
    }
  }
  assert.ok(last > 0.55, `${last}`)
})

test('a head that turns and moves at once does both in step', () => {
  const view = new HeadView()
  let t = 1000
  for (; view.status !== 'tracking'; t += FRAME) view.sample({ x: 0, y: 0, z: 60 }, t)
  const from = t
  for (; t < from + 900; t += FRAME) {
    const u = Math.min(1, (t - from) / 400)
    const part = u * u * (3 - 2 * u)
    const turn = { x: 0, y: 0, tilt: 0.45 * part }
    view.sample({ x: 8 * part, y: 0, z: 60 }, t, turn)
    for (let i = 1; i <= 4; i++) {
      const eye = view.eyeAt(t + (i * FRAME) / 4, FRAME / 4000, scale)
      const moved = eye.x / ((8 / 20) * 1.2)
      const tilted = (0.07 + view.turn.tilt / 0.6) / 0.45
      // Turns smaller than 0.07 are left out, so only compare once the view has started round.
      if (view.turn.tilt > 0.05) assert.ok(Math.abs(moved - tilted) < 0.12, `moved ${moved.toFixed(2)} of the way but tilted ${tilted.toFixed(2)}`)
    }
  }
})

test('a head held still in a turn gives a still picture through camera noise', () => {
  const { view, t } = calibrated(0, 0, 60)
  const n = noise(11)
  const seen: number[] = []
  for (let at = t; at < t + 5000; at += FRAME) {
    view.sample({ x: 0, y: 0, z: 60 }, at, { x: 0.3 + n() * 0.01, y: n() * 0.01, tilt: 0.2 + n() * 0.004 })
    view.eyeAt(at + 10, FRAME / 1000, scale)
    if (at > t + 2000) seen.push(view.turn.x)
  }
  // Under a quarter of a degree.
  assert.ok(Math.max(...seen) - Math.min(...seen) < 0.0045, `${Math.max(...seen) - Math.min(...seen)}`)
})

test('recentring takes the new position as the middle', () => {
  const { view, t } = calibrated(0, 0, 60)
  view.recenter()
  const eye = settle(view, t, 3, () => ({ x: 12, y: 3, z: 70 }))
  assert.ok(Math.hypot(eye.x, eye.y) < 0.02)
})

test('soft limit is exact near the middle and never passes its limit', () => {
  assert.equal(softLimit(0.5, 1), 0.5)
  assert.ok(softLimit(50, 1) <= 1)
  assert.ok(softLimit(-50, 1) >= -1)
  assert.ok(softLimit(0.9, 1) > softLimit(0.8, 1))
})

const NOISE_AND_MOVES = { rest: 1.2, slack: 0.25 }

test('a follower ignores wavering and follows a real move', () => {
  const follow = new Follow(NOISE_AND_MOVES)
  let widest = 0
  for (let i = 0; i < 1000; i++) {
    if (i % 4 === 0) follow.aim(i % 8 ? 0.06 : -0.06, 1 / 30)
    widest = Math.max(widest, Math.abs(follow.step(1 / 120)))
  }
  assert.ok(widest < 0.01, `wavers by ${widest}`)
  follow.aim(10, 1 / 30)
  for (let i = 0; i < 36; i++) follow.step(1 / 120)
  assert.ok(follow.value > 9.5, `only got to ${follow.value}`)
})

test('a follower never passes its goal or turns back, however the goal jumps', () => {
  const follow = new Follow(NOISE_AND_MOVES)
  for (const goal of [5, -3, -2.8, 9]) {
    const up = goal > follow.value
    let last = follow.value
    follow.aim(goal, 1 / 30)
    for (let i = 0; i < 400; i++) {
      const now = follow.step(1 / 120)
      // It may finish the move it was making before it turns round, but never goes past the new goal.
      if (i > 60) assert.ok(up ? now >= last && now <= goal : now <= last && now >= goal, `${last} to ${now} on the way to ${goal}`)
      last = now
    }
  }
})

test('a follower moves evenly while the camera readings arrive in steps', () => {
  const follow = new Follow(NOISE_AND_MOVES)
  const speeds: number[] = []
  let last = 0
  for (let i = 0; i < 240; i++) {
    if (i % 4 === 0) follow.aim(i * 0.2, 1 / 30)
    const now = follow.step(1 / 120)
    if (i > 120) speeds.push(now - last)
    last = now
  }
  const [slowest, fastest] = [Math.min(...speeds), Math.max(...speeds)]
  assert.ok(fastest / slowest < 1.02, `between ${slowest} and ${fastest} a frame`)
})

test('a follower moves much the same at any frame rate', () => {
  const run = (rate: number) => {
    const follow = new Follow(NOISE_AND_MOVES)
    follow.aim(4, 1 / 30)
    for (let i = 0; i < rate * 0.15; i++) follow.step(1 / rate)
    return follow.value
  }
  assert.ok(run(60) > 1.5 && Math.abs(run(60) - run(240)) < 0.35, `${run(60)} at 60, ${run(240)} at 240`)
})

/** Lets the view settle, and says where it put the eye and how far it turned. */
function rest(view: PointerView, looking = 1) {
  let eye = view.eyeAt(0.016, scale.screen, 1, looking)
  for (let i = 0; i < 200; i++) eye = view.eyeAt(0.016, scale.screen, 1, looking)
  return { eye: { ...eye }, turn: { ...view.turn } }
}

test('the mouse looks towards the pointer and leans the other way to see further round', () => {
  const mouse = new PointerView()
  mouse.lookAt(1, -1)
  const { eye, turn } = rest(mouse)
  assert.ok(turn.x > 0.7 && turn.y < -0.35, JSON.stringify(turn))
  assert.ok(eye.x < -0.2 && eye.y > 0.1, JSON.stringify(eye))
  const still = rest(mouse, 0)
  assert.ok(Math.abs(still.turn.x) < 1e-6 && still.eye.x < -0.2)
  mouse.lookAt(0.2, 0)
  assert.ok(rest(mouse).turn.x < 0.13, 'too lively near the middle')
})

test('tilting a phone starts from how it is held, and turning its right edge away looks right', () => {
  const phone = new PointerView()
  phone.tilt(45, 0)
  assert.ok(Math.abs(rest(phone).turn.x) < 0.001)
  phone.tilt(45, 20)
  assert.ok(rest(phone).turn.x > 0.3 && rest(phone).eye.x < -0.2)
})
