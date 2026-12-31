/**
 * The station module behind and beside the viewer, for when they look away from the windows: racks
 * all round, lamps in the corners, a hatch at each end, and a few things the crew has left out.
 * Everything here stands still, so it is joined up by material and costs only a few draws.
 */

import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { MODULE_BACK, MODULE_FRONT, MODULE_HEIGHT, MODULE_LENGTH } from './cabin.ts'
import { labelTexture, laptopTexture, rackTexture, wearTexture } from './textures.ts'

export type Interior = { group: THREE.Group; dispose(): void }

const RACK = 1.08
/** The corners along the module are cut off at 45 degrees, for lamps above and cables below. */
const CORNER = 0.3
const HATCH = 0.56

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/** Sunlight only falls through the windows, and its shadow map does not reach in here, so it is left out. */
function withoutSun<T extends THREE.Material>(material: T): T {
  material.onBeforeCompile = (shader) => {
    const lights = THREE.ShaderChunk.lights_fragment_begin.replaceAll('NUM_DIR_LIGHTS', '0')
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', lights)
  }
  material.customProgramCacheKey = () => 'without-sun'
  return material
}

export function createInterior(): Interior {
  const group = new THREE.Group()
  const disposables: { dispose(): void }[] = []
  const keep = <T extends { dispose(): void }>(item: T): T => {
    disposables.push(item)
    return item
  }
  const standard = (options: THREE.MeshStandardMaterialParameters) => keep(withoutSun(new THREE.MeshStandardMaterial(options)))
  const wear = keep(wearTexture(17))
  wear.repeat.set(2, 2)

  const pieces = new Map<THREE.Material, THREE.BufferGeometry[]>()
  const put = (geometry: THREE.BufferGeometry, material: THREE.Material, position: THREE.Vector3, turn: THREE.Euler | THREE.Quaternion = new THREE.Euler()) => {
    const q = turn instanceof THREE.Quaternion ? turn : new THREE.Quaternion().setFromEuler(turn)
    const flat = geometry.index ? geometry.toNonIndexed() : geometry
    if (flat !== geometry) geometry.dispose()
    flat.applyMatrix4(new THREE.Matrix4().compose(position, q, v(1, 1, 1)))
    pieces.set(material, [...(pieces.get(material) ?? []), flat])
  }
  const euler = (x: number, y: number, z: number) => new THREE.Euler(x, y, z)

  // Each rack glows faintly by its own colours, which stands in for light bouncing round the room.
  const racks = [101, 202, 303, 404].map((seed) => {
    const map = keep(rackTexture(seed))
    return standard({ map, bumpMap: map, bumpScale: 1.4, roughness: 0.66, metalness: 0.08, emissive: 0xfff1dc, emissiveMap: map, emissiveIntensity: 0.055 })
  })
  const paint = standard({ color: 0xc9c5b8, roughness: 0.7, metalness: 0.05, roughnessMap: wear, bumpMap: wear, bumpScale: 0.3, emissive: 0xc9c0ad, emissiveIntensity: 0.03 })
  const metal = standard({ color: 0xb9bbc0, roughness: 0.38, metalness: 0.9, roughnessMap: wear })
  const dark = standard({ color: 0x17181b, roughness: 0.8 })
  const blue = standard({ color: 0x1d4f94, roughness: 0.42, metalness: 0.5 })
  const webbing = standard({ color: 0x35507d, roughness: 0.95 })
  const fabric = standard({ color: 0xdedbd0, roughness: 0.95, bumpMap: wear, bumpScale: 1.6 })
  const wood = standard({ color: 0xb87333, roughness: 0.34, metalness: 0, roughnessMap: wear })
  const darkWood = standard({ color: 0x3d2413, roughness: 0.4 })
  const red = standard({ color: 0xb3261e, roughness: 0.35 })
  const lamp = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff0d8).multiplyScalar(2.1) }))

  const middle = (MODULE_FRONT + MODULE_BACK) / 2
  const depth = MODULE_BACK - MODULE_FRONT

  /** A rack face `RACK` wide. `share` is how much of the painted height it shows. */
  const rack = (kind: number, width: number, height: number, position: THREE.Vector3, turn: THREE.Euler, share = 1, thick = 0.07) => {
    const geometry = new RoundedBoxGeometry(width, height, thick, 2, 0.012)
    const uv = geometry.getAttribute('uv')
    const from = ((kind * 0.37) % 1) * (1 - share)
    for (let i = 0; i < uv.count; i++) uv.setY(i, from + uv.getY(i) * share)
    put(geometry, racks[kind % racks.length]!, position, turn)
  }
  const label = (lines: string[], w: number, h: number, position: THREE.Vector3, turn: THREE.Euler, style = {}) =>
    put(new THREE.PlaneGeometry(w, h), standard({ map: keep(labelTexture(lines, w, h, style)), roughness: 0.75 }), position, turn)

  // --- Racks behind, above and below, and lockers either side of the windows -------------------
  const tall = 2 * (MODULE_HEIGHT - CORNER)
  for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * (RACK + 0.05)
    rack(i * 3 + 1, RACK, tall, v(x, 0, MODULE_BACK), euler(0, Math.PI, 0))
    rack(i * 5 + 2, RACK, depth - 2 * CORNER, v(x, MODULE_HEIGHT, middle), euler(Math.PI / 2, 0, 0), 0.66)
    rack(i * 7 + 3, RACK, depth - 2 * CORNER, v(x, -MODULE_HEIGHT, middle), euler(-Math.PI / 2, 0, 0), 0.66)
  }
  for (let i = 0; i <= 6; i++) {
    const x = (i - 3) * (RACK + 0.05)
    // Dark gaps with a metal track down the middle, which the crew hang things from.
    put(new THREE.BoxGeometry(0.022, tall, 0.02), metal, v(x, 0, MODULE_BACK - 0.03))
    for (const s of [1, -1]) put(new THREE.BoxGeometry(0.022, 0.02, depth - 2 * CORNER), metal, v(x, s * (MODULE_HEIGHT - 0.03), middle))
  }
  put(new THREE.BoxGeometry(MODULE_LENGTH * 2, tall + 0.2, 0.02), dark, v(0, 0, MODULE_BACK + 0.02))
  for (const s of [1, -1]) put(new THREE.BoxGeometry(MODULE_LENGTH * 2, 0.02, depth), dark, v(0, s * (MODULE_HEIGHT + 0.02), middle))
  for (const side of [1, -1]) rack(side + 6, 0.98, 2.7, v(side * 2.82, 0, MODULE_FRONT + 0.02), euler(0, 0, 0), 0.87, 0.16)

  // --- The four long corners ---------------------------------------------------------------------
  for (const [y, z] of [[1, -1], [1, 1], [-1, -1], [-1, 1]] as const) {
    const at = (x: number, out: number) =>
      v(x, y * (MODULE_HEIGHT - CORNER / 2 - out * Math.SQRT1_2), (z > 0 ? MODULE_BACK : MODULE_FRONT) - z * (CORNER / 2 + out * Math.SQRT1_2))
    const lean = euler(((z > 0 ? 1 : -1) * y * Math.PI) / 4, 0, 0)
    put(new THREE.BoxGeometry(MODULE_LENGTH * 2, CORNER * 1.5, 0.03), paint, at(0, 0), lean)
    for (const x of [-2.55, -0.85, 0.85, 2.55]) {
      if (y > 0) {
        put(new RoundedBoxGeometry(1.16, 0.17, 0.07, 3, 0.02), metal, at(x, 0.03), lean)
        put(new RoundedBoxGeometry(1.08, 0.115, 0.03, 3, 0.012), lamp, at(x, 0.062), lean)
      } else {
        put(new RoundedBoxGeometry(0.05, 0.26, 0.05, 2, 0.01), metal, at(x, 0.03), lean)
      }
    }
    if (y < 0) {
      for (const [i, material] of [webbing, dark, fabric, red].entries()) {
        const points = Array.from({ length: 13 }, (_, k) => {
          const x = -MODULE_LENGTH + (k / 12) * MODULE_LENGTH * 2
          const p = at(x, 0.045 + 0.014 * Math.sin(k * 2.1 + i))
          return p.add(v(0, (i - 1.5) * 0.04, (i - 1.5) * 0.04 * (z > 0 ? 1 : -1) * -y))
        })
        put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 80, i === 3 ? 0.009 : 0.015, 8), material, v(0, 0, 0))
      }
    }
  }

  // --- The ends: an open hatch with a second module beyond it, and a closed one ----------------
  /** A square with well rounded corners, like the station's own hatches. */
  const square = <T extends THREE.Path>(path: T, half: number, corner: number): T => {
    const steps = 12
    for (let i = 0; i < 4; i++) {
      const [cx, cy] = [(i === 0 || i === 3 ? 1 : -1) * (half - corner), (i < 2 ? 1 : -1) * (half - corner)]
      for (let k = 0; k <= steps; k++) {
        const a = (i + k / steps) * (Math.PI / 2)
        const [x, y] = [cx + Math.cos(a) * corner, cy + Math.sin(a) * corner]
        if (i === 0 && k === 0) path.moveTo(x, y)
        else path.lineTo(x, y)
      }
    }
    path.closePath()
    return path
  }
  for (const side of [1, -1]) {
    const turn = euler(0, (-side * Math.PI) / 2, 0)
    const at = (across: number, up: number, out: number) => v(side * (MODULE_LENGTH - out), up, middle + across * side)
    const wall = new THREE.Shape([[-depth / 2, -MODULE_HEIGHT], [depth / 2, -MODULE_HEIGHT], [depth / 2, MODULE_HEIGHT], [-depth / 2, MODULE_HEIGHT]].map(([x, y]) => new THREE.Vector2(x, y)))
    wall.holes.push(square(new THREE.Path(), HATCH, 0.17))
    put(new THREE.ExtrudeGeometry(wall, { depth: 0.1, bevelEnabled: false }), paint, at(0, 0, 0), turn)
    const frame = (inner: number, outer: number, thick: number, out: number, material: THREE.Material) => {
      const shape = square(new THREE.Shape(), outer, 0.17 + outer - HATCH)
      shape.holes.push(square(new THREE.Path(), inner, 0.17 + inner - HATCH))
      put(new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2 }), material, at(0, 0, out), turn)
    }
    frame(HATCH, HATCH + 0.12, 0.04, 0.1, metal)
    frame(HATCH - 0.02, HATCH + 0.03, 0.02, 0.145, dark)
    for (const across of [-1, 1]) {
      rack(side * 2 + across + 5, 0.5, 2.5, at(across * 1.0, 0, 0.12), turn, 0.8, 0.06)
      put(new THREE.CylinderGeometry(0.0125, 0.0125, 0.62, 12), blue, at(across * (HATCH + 0.18), 0, 0.17))
      for (const up of [-0.31, 0.31]) put(new RoundedBoxGeometry(0.05, 0.05, 0.075, 3, 0.012), blue, at(across * (HATCH + 0.18), up, 0.14), turn)
    }
    label(side > 0 ? ['LABORATORY'] : ['AIRLOCK'], 0.42, 0.075, at(0, HATCH + 0.2, 0.102), turn, { background: '#1d4f94', ink: '#f4f1e8' })

    if (side < 0) {
      put(new THREE.ExtrudeGeometry(square(new THREE.Shape(), HATCH - 0.01, 0.16), { depth: 0.05, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2 }), paint, at(0, 0, 0), turn)
      for (const a of [0, 1, 2, 3]) put(new RoundedBoxGeometry(0.3, 0.05, 0.03, 2, 0.01), metal, at(Math.cos((a * Math.PI) / 2 + 0.785) * 0.36, Math.sin((a * Math.PI) / 2 + 0.785) * 0.36, 0.07), new THREE.Quaternion().setFromEuler(turn).multiply(new THREE.Quaternion().setFromAxisAngle(v(0, 0, 1), (a * Math.PI) / 2 + 0.785)))
      put(new THREE.TorusGeometry(0.15, 0.022, 14, 48), metal, at(0, 0, 0.065), turn)
      put(new THREE.CircleGeometry(0.145, 40), dark, at(0, 0, 0.066), turn)
      put(new THREE.TorusGeometry(0.085, 0.011, 10, 36), blue, at(0.3, -0.02, 0.12), turn)
      put(new THREE.CylinderGeometry(0.012, 0.012, 0.09, 10), metal, at(0.3, -0.02, 0.09), new THREE.Quaternion().setFromEuler(euler(0, 0, Math.PI / 2)))
    } else {
      // Far enough in to look like the start of somewhere else.
      const reach = 3.8
      for (let i = 0; i < 3; i++) {
        const x = MODULE_LENGTH + 0.75 + i * 1.12
        for (const [k, [y, z, rx, ry]] of ([[0, 1, 0, Math.PI], [0, -1, 0, 0], [1, 0, Math.PI / 2, 0], [-1, 0, -Math.PI / 2, 0]] as const).entries()) rack(i + k * 2 + 1, RACK, 1.7, v(x, y * 1.02, middle + z * 1.02), euler(rx, ry, 0), 0.55)
      }
      for (const [y, z] of [[1, 1], [1, -1]] as const) put(new THREE.BoxGeometry(reach - 0.5, 0.07, 0.07), lamp, v(MODULE_LENGTH + reach / 2 + 0.1, y * 0.9, middle + z * 0.9))
      put(new THREE.PlaneGeometry(2.2, 2.2), paint, v(MODULE_LENGTH + reach, 0, middle), turn)
      put(new THREE.TorusGeometry(0.42, 0.04, 14, 60), metal, v(MODULE_LENGTH + reach - 0.03, 0, middle), turn)
      put(new THREE.CircleGeometry(0.4, 48), dark, v(MODULE_LENGTH + reach - 0.02, 0, middle), turn)
    }
  }

  // --- Things the crew keep by the windows ------------------------------------------------------
  const wallZ = MODULE_FRONT
  const rail = (from: THREE.Vector3, to: THREE.Vector3, out: THREE.Vector3) => {
    const lift = (p: THREE.Vector3, d: number) => p.clone().addScaledVector(out, d)
    put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([from, lift(from, 0.05), lift(from.clone().lerp(to, 0.06), 0.068), lift(from.clone().lerp(to, 0.94), 0.068), lift(to, 0.05), to]), 60, 0.0125, 12), blue, v(0, 0, 0))
  }
  for (const side of [1, -1]) rail(v(side * 2.12, -0.75, wallZ), v(side * 2.12, 0.75, wallZ), v(0, 0, 1))
  for (const x of [-1.7, 0, 1.7]) {
    rail(v(x - 0.4, MODULE_HEIGHT - 0.04, 0.9), v(x + 0.4, MODULE_HEIGHT - 0.04, 0.9), v(0, -1, 0))
    rail(v(x - 0.4, -MODULE_HEIGHT + 0.04, 0.9), v(x + 0.4, -MODULE_HEIGHT + 0.04, 0.9), v(0, 1, 0))
    rail(v(x - 0.4, 0.55, MODULE_BACK - 0.04), v(x + 0.4, 0.55, MODULE_BACK - 0.04), v(0, 0, -1))
  }
  {
    // A laptop on a bent arm, turned towards whoever is at the window.
    const screen = keep(laptopTexture())
    const lit = keep(new THREE.MeshBasicMaterial({ map: screen, color: new THREE.Color(1.15, 1.15, 1.15) }))
    const hinge = v(1.72, -0.3, 0.2)
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.12, -1.02, 0.03, 'YXZ'))
    const local = (x: number, y: number, z: number) => v(x, y, z).applyQuaternion(turn).add(hinge)
    const flat = turn.clone().multiply(new THREE.Quaternion().setFromAxisAngle(v(1, 0, 0), -1.35))
    put(new RoundedBoxGeometry(0.36, 0.235, 0.012, 3, 0.005), dark, local(0, 0.118, 0), turn)
    put(new THREE.PlaneGeometry(0.33, 0.206), lit, local(0, 0.12, 0.0068), turn)
    put(new RoundedBoxGeometry(0.36, 0.25, 0.018, 3, 0.006), dark, local(0, -0.028, 0.122), flat)
    put(new THREE.PlaneGeometry(0.31, 0.11), metal, local(0, -0.0155, 0.1), flat)
    put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([v(1.95, -0.62, wallZ), v(1.93, -0.6, 0.1), v(1.86, -0.48, 0.16), local(0, -0.03, 0.03)]), 40, 0.014, 10), metal, v(0, 0, 0))
    put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([local(-0.17, -0.02, 0.05), v(1.66, -0.62, 0.12), v(1.82, -0.95, 0.03), v(2.0, -1.3, wallZ + 0.02)]), 50, 0.006, 8), dark, v(0, 0, 0))
  }
  {
    // The guitar. There has been one up there for years.
    const origin = v(-1.82, -0.12, wallZ + 0.1)
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1, 0.42, 0.3, 'YXZ'))
    const local = (x: number, y: number, z: number) => v(x, y, z).applyQuaternion(turn).add(origin)
    const body = new THREE.Shape()
    body.moveTo(0, -0.27)
    body.bezierCurveTo(0.24, -0.27, 0.21, -0.05, 0.125, 0)
    body.bezierCurveTo(0.17, 0.06, 0.15, 0.2, 0, 0.2)
    body.bezierCurveTo(-0.15, 0.2, -0.17, 0.06, -0.125, 0)
    body.bezierCurveTo(-0.21, -0.05, -0.24, -0.27, 0, -0.27)
    put(new THREE.ExtrudeGeometry(body, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 3, curveSegments: 28 }), wood, local(0, 0, -0.04), turn)
    put(new THREE.CircleGeometry(0.048, 40), dark, local(0, 0.045, 0.0395), turn)
    put(new THREE.TorusGeometry(0.053, 0.004, 8, 48), darkWood, local(0, 0.045, 0.039), turn)
    put(new RoundedBoxGeometry(0.12, 0.018, 0.012, 2, 0.004), darkWood, local(0, -0.12, 0.043), turn)
    put(new RoundedBoxGeometry(0.036, 0.42, 0.02, 3, 0.006), darkWood, local(0, 0.31, 0.045), turn)
    put(new RoundedBoxGeometry(0.06, 0.11, 0.016, 3, 0.006), wood, local(0, 0.56, 0.04), turn)
    for (let i = 0; i < 6; i++) put(new THREE.CylinderGeometry(0.0009, 0.0009, 0.64, 5), metal, local((i - 2.5) * 0.0055, 0.2, 0.0585), turn)
    for (const s of [1, -1]) for (let i = 0; i < 3; i++) put(new THREE.CylinderGeometry(0.0055, 0.0055, 0.03, 10), metal, local(s * 0.036, 0.53 + i * 0.03, 0.04), turn.clone().multiply(new THREE.Quaternion().setFromAxisAngle(v(0, 0, 1), Math.PI / 2)))
    put(new RoundedBoxGeometry(0.5, 0.045, 0.012, 2, 0.004), webbing, local(0, -0.045, 0.05), turn)
  }
  // Soft bags of supplies under a net of straps, and more on the far wall.
  for (const [x, y, z, w, h, d, tilt] of [
    [-1.72, -1.12, wallZ + 0.15, 0.52, 0.3, 0.28, 0.06], [-2.2, -1.2, wallZ + 0.14, 0.4, 0.36, 0.26, -0.05], [1.62, 1.2, wallZ + 0.13, 0.46, 0.28, 0.24, -0.08],
    [-1.2, -0.75, MODULE_BACK - 0.2, 0.62, 0.42, 0.34, 0.05], [-1.85, -0.8, MODULE_BACK - 0.18, 0.5, 0.36, 0.3, -0.07], [-1.5, -0.38, MODULE_BACK - 0.17, 0.56, 0.32, 0.28, 0.03],
  ] as const) {
    put(new RoundedBoxGeometry(w, h, d, 5, 0.06), fabric, v(x, y, z), euler(0, 0, tilt))
    for (const s of [-0.26, 0.26]) put(new RoundedBoxGeometry(0.036, h + 0.01, d + 0.01, 3, 0.03), webbing, v(x + Math.cos(tilt) * s * w, y + Math.sin(tilt) * s * w, z), euler(0, 0, tilt))
  }
  {
    // The garden: a small open box of lettuce under a pink lamp.
    const origin = v(2.05, 0.7, wallZ + 0.17)
    const turn = new THREE.Quaternion().setFromEuler(euler(0, -0.75, 0))
    const local = (x: number, y: number, z: number) => v(x, y, z).applyQuaternion(turn).add(origin)
    const pink = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff7ae0).multiplyScalar(1.7) }))
    const lit = standard({ color: 0x9a6f98, roughness: 0.8, emissive: 0xb04a9c, emissiveIntensity: 0.32 })
    const leaves = [0x5f9c35, 0x7bb244, 0x8a4a52].map((color) => standard({ color, roughness: 0.6, side: THREE.DoubleSide, emissive: new THREE.Color(color).lerp(new THREE.Color(0xd060b8), 0.35), emissiveIntensity: 0.3 }))
    put(new RoundedBoxGeometry(0.46, 0.05, 0.24, 3, 0.012), paint, local(0, 0.2, 0), turn)
    put(new RoundedBoxGeometry(0.46, 0.07, 0.24, 3, 0.012), paint, local(0, -0.165, 0), turn)
    put(new THREE.BoxGeometry(0.44, 0.33, 0.012), lit, local(0, 0.02, -0.11), turn)
    for (const s of [1, -1]) put(new RoundedBoxGeometry(0.012, 0.35, 0.03, 2, 0.004), metal, local(s * 0.222, 0.02, 0.1), turn)
    for (const z of [-0.05, 0.04]) put(new THREE.BoxGeometry(0.4, 0.008, 0.028), pink, local(0, 0.172, z), turn)
    put(new THREE.BoxGeometry(0.42, 0.012, 0.2), dark, local(0, -0.13, 0), turn)
    for (let plant = 0; plant < 5; plant++) {
      for (let i = 0; i < 13; i++) {
        // Older leaves lie lower and further out. A turn of 137.5 degrees each time keeps them apart.
        const age = i / 12
        const long = 0.075 + 0.06 * Math.sin(age * 2.4 + 0.5)
        const leaf = new THREE.PlaneGeometry(1, long, 6, 8)
        const p = leaf.getAttribute('position')
        for (let k = 0; k < p.count; k++) {
          const up = p.getY(k) / long + 0.5
          const across = p.getX(k) * 2
          const half = 0.034 * Math.pow(Math.sin(Math.PI * Math.min(0.97, up * 0.8 + 0.14)), 0.7)
          const frill = 0.006 * Math.abs(across) * Math.sin(up * 19 + across * 2 + i)
          p.setXYZ(k, across * half, up * long * (1 - 0.25 * age * up), 0.012 * across * across - up * up * long * 0.55 * age + frill)
        }
        leaf.computeVertexNormals()
        const spin = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.15 - 0.75 * age, i * 2.4 + plant, 0, 'YXZ'))
        put(leaf, leaves[plant % 3]!, local((plant - 2) * 0.082, -0.125, (plant % 2) * 0.05 - 0.02), turn.clone().multiply(spin))
      }
    }
    // Fire extinguisher, by the hatch on the other side.
    put(new THREE.CapsuleGeometry(0.075, 0.3, 8, 24), red, v(-2.42, 0.55, wallZ + 0.22))
    put(new THREE.CylinderGeometry(0.026, 0.034, 0.08, 16), dark, v(-2.42, 0.81, wallZ + 0.22))
    for (const y of [0.46, 0.66]) put(new THREE.TorusGeometry(0.079, 0.006, 8, 32), metal, v(-2.42, y, wallZ + 0.22), euler(Math.PI / 2, 0, 0))
  }

  for (const [material, list] of pieces) {
    const joined = keep(mergeGeometries(list))
    for (const piece of list) piece.dispose()
    const mesh = new THREE.Mesh(joined, material)
    mesh.receiveShadow = false
    group.add(mesh)
  }

  // Lamps over each end of the module. The one that shines on the windows belongs to the engine.
  for (const x of [-2.1, 2.1]) {
    const light = new THREE.PointLight(0xffecd2, 4.2, 5.4, 1.5)
    light.position.set(x, 1.15, 1.25)
    group.add(light)
  }

  return {
    group,
    dispose() {
      for (const d of disposables) d.dispose()
    },
  }
}
