/**
 * The inside of the Cupola: a round window ahead with six angled windows around it, seen from the
 * middle of the module. Built in code from a handful of dimensions. The screen is the z = 0 plane
 * and the whole room sits just behind it.
 */

import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { INNER, INNER_Z, OUTER, OUTER_Z, PANE_Z, ROUND_WINDOW } from './cabin.ts'
import { labelTexture, smudgeTexture, wearTexture } from './textures.ts'

const WALL = 0.085
const SIDES = 6

export type Cupola = {
  group: THREE.Group
  /** Smudges on the glass that light up when the sun shines across them. */
  setGlass(sun: THREE.Vector3, strength: number): void
  dispose(): void
}

type Point = [number, number]

/** Shrinks a convex outline inwards by `inset` and rounds its corners. */
function insetPath<T extends THREE.Path>(path: T, corners: Point[], inset: number, radius: number): T {
  const n = corners.length
  const moved: Point[] = []
  for (let i = 0; i < n; i++) {
    const [px, py] = corners[(i + n - 1) % n]!
    const [x, y] = corners[i]!
    const [nx, ny] = corners[(i + 1) % n]!
    const a = Math.hypot(x - px, y - py)
    const b = Math.hypot(nx - x, ny - y)
    const u: Point = [(x - px) / a, (y - py) / a]
    const v: Point = [(nx - x) / b, (ny - y) / b]
    // Inward normals for a counter-clockwise outline, then where the two moved edges meet.
    const n1: Point = [-u[1], u[0]]
    const n2: Point = [-v[1], v[0]]
    const k = inset / (1 + n1[0] * n2[0] + n1[1] * n2[1])
    moved.push([x + (n1[0] + n2[0]) * k, y + (n1[1] + n2[1]) * k])
  }
  for (let i = 0; i < n; i++) {
    const [px, py] = moved[(i + n - 1) % n]!
    const [x, y] = moved[i]!
    const [nx, ny] = moved[(i + 1) % n]!
    const a = Math.hypot(x - px, y - py)
    const b = Math.hypot(nx - x, ny - y)
    const r = Math.min(radius, a / 2.2, b / 2.2)
    const from: Point = [x - ((x - px) / a) * r, y - ((y - py) / a) * r]
    const to: Point = [x + ((nx - x) / b) * r, y + ((ny - y) / b) * r]
    if (i === 0) path.moveTo(...from)
    else path.lineTo(...from)
    if (r > 0) path.quadraticCurveTo(x, y, ...to)
  }
  path.closePath()
  return path
}

/** Points each normal straight at or away from the axis, so a ring does not show its flat pieces up close. */
function shadeRound(geometry: THREE.BufferGeometry): void {
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  for (let i = 0; i < position.count; i++) {
    const [x, y, nx, ny] = [position.getX(i), position.getY(i), normal.getX(i), normal.getY(i)]
    const tilt = (Math.hypot(nx, ny) * Math.sign(nx * x + ny * y)) / Math.hypot(x, y)
    normal.setXYZ(i, x * tilt, y * tilt, normal.getZ(i))
  }
}

const hexagon = (apothem: number): Point[] =>
  Array.from({ length: SIDES }, (_, i) => {
    const angle = (i * Math.PI) / 3
    const r = apothem / Math.cos(Math.PI / 6)
    return [Math.cos(angle) * r, Math.sin(angle) * r]
  })

export function createCupola(): Cupola {
  const group = new THREE.Group()
  const disposables: { dispose(): void }[] = []
  const keep = <T extends { dispose(): void }>(item: T): T => {
    disposables.push(item)
    return item
  }

  const wear = keep(wearTexture(3))
  wear.repeat.set(1.7, 1.7)
  const fineWear = keep(wearTexture(9, 1.6))
  fineWear.repeat.set(3, 3)
  const smudges = keep(smudgeTexture())

  const paint = keep(new THREE.MeshStandardMaterial({ color: 0xbdb8aa, roughness: 0.72, metalness: 0.05, roughnessMap: wear, bumpMap: wear, bumpScale: 0.35 }))
  const frame = keep(new THREE.MeshStandardMaterial({ color: 0x9d9a92, roughness: 0.62, metalness: 0.35, roughnessMap: fineWear, bumpMap: fineWear, bumpScale: 0.25 }))
  const metal = keep(new THREE.MeshStandardMaterial({ color: 0xb9bbc0, roughness: 0.36, metalness: 0.95, roughnessMap: fineWear }))
  const bolt = keep(new THREE.MeshStandardMaterial({ color: 0x8d8f94, roughness: 0.32, metalness: 1 }))
  const rubber = keep(new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.85 }))
  const blue = keep(new THREE.MeshStandardMaterial({ color: 0x1d4f94, roughness: 0.42, metalness: 0.55 }))
  const velcro = keep(new THREE.MeshStandardMaterial({ color: 0x3b4a63, roughness: 1 }))
  const strapMaterial = keep(new THREE.MeshStandardMaterial({ color: 0x35507d, roughness: 0.95 }))

  const glassUniforms = {
    uSmudges: { value: smudges },
    uSun: { value: new THREE.Vector3(0, 0, 1) },
    uStrength: { value: 0 },
  }
  const glass = keep(
    new THREE.ShaderMaterial({
      uniforms: glassUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv2;
        varying vec3 vNormal2;
        varying vec3 vView;
        void main() {
          vUv2 = position.xy * 0.66 + 0.5;
          vNormal2 = normalize(mat3(modelMatrix) * normal);
          vec4 world = modelMatrix * vec4(position, 1.0);
          vView = cameraPosition - world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uSmudges;
        uniform vec3 uSun;
        uniform float uStrength;
        varying vec2 vUv2;
        varying vec3 vNormal2;
        varying vec3 vView;
        void main() {
          vec3 view = normalize(vView);
          vec3 n = normalize(vNormal2);
          if (dot(n, view) < 0.0) n = -n;
          float dirt = texture2D(uSmudges, vUv2).r;
          // Dust scatters sunlight mostly forwards: brightest when looking towards the sun.
          float towards = max(dot(-view, uSun), 0.0);
          float scatter = 0.008 + 0.05 * pow(towards, 3.0) + 0.55 * pow(towards, 24.0);
          float fresnel = pow(1.0 - max(dot(n, view), 0.0), 5.0);
          vec3 cabin = vec3(0.030, 0.027, 0.022) * (0.25 + fresnel * 3.0);
          gl_FragColor = vec4(vec3(1.0, 0.95, 0.88) * dirt * scatter * uStrength + cabin * 0.35, 1.0);
        }`,
    }),
  )

  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D, shadow = true) => {
    const mesh = new THREE.Mesh(keep(geometry), material)
    mesh.castShadow = shadow
    mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }
  const plate = (shape: THREE.Shape, depth: number, z: number, material: THREE.Material, parent: THREE.Object3D, bevel = 0.006, round = false) => {
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: Math.max(depth - bevel * 2, 0.001), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: round ? 120 : 40 })
    geometry.translate(0, 0, z + bevel)
    if (round) shadeRound(geometry)
    return add(geometry, material, parent)
  }

  const boltGeometry = keep(new THREE.CylinderGeometry(0.0085, 0.0095, 0.007, 6))
  boltGeometry.rotateX(Math.PI / 2)
  const washerGeometry = keep(new THREE.CylinderGeometry(0.0135, 0.0135, 0.003, 20))
  washerGeometry.rotateX(Math.PI / 2)
  const bolts = (points: Point[], z: number, parent: THREE.Object3D) => {
    const heads = new THREE.InstancedMesh(boltGeometry, bolt, points.length)
    const washers = new THREE.InstancedMesh(washerGeometry, metal, points.length)
    const m = new THREE.Matrix4()
    points.forEach(([x, y], i) => {
      m.makeRotationZ(i * 1.7).setPosition(x, y, z + 0.005)
      heads.setMatrixAt(i, m)
      m.makeTranslation(x, y, z + 0.0015)
      washers.setMatrixAt(i, m)
    })
    heads.receiveShadow = washers.receiveShadow = true
    disposables.push(heads, washers)
    parent.add(heads, washers)
  }
  const along = (a: Point, b: Point, count: number, pad: number): Point[] =>
    Array.from({ length: count }, (_, i) => {
      const t = pad + ((1 - 2 * pad) * i) / Math.max(count - 1, 1)
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
    })
  const label = (lines: string[], w: number, h: number, parent: THREE.Object3D, style = {}) => {
    const map = keep(labelTexture(lines, w, h, style))
    const mesh = add(new THREE.PlaneGeometry(w, h), keep(new THREE.MeshStandardMaterial({ map, roughness: 0.75 })), parent, false)
    return mesh
  }

  // --- The round window straight ahead -------------------------------------------------------
  const front = new THREE.Group()
  front.position.z = INNER_Z
  group.add(front)
  {
    const shape = insetPath(new THREE.Shape(), hexagon(INNER + 0.03), 0, 0)
    shape.holes.push(new THREE.Path().absarc(0, 0, ROUND_WINDOW + 0.035, 0, Math.PI * 2, true))
    plate(shape, WALL, -WALL, paint, front)

    // A raised retaining ring, a dark seal and two deeper rings step down to the glass.
    const ringShape = (inner: number, outer: number) => {
      const s = new THREE.Shape()
      s.absarc(0, 0, outer, 0, Math.PI * 2, false)
      s.holes.push(new THREE.Path().absarc(0, 0, inner, 0, Math.PI * 2, true))
      return s
    }
    plate(ringShape(ROUND_WINDOW, ROUND_WINDOW + 0.072), 0.022, 0, frame, front, 0.005, true)
    plate(ringShape(ROUND_WINDOW - 0.004, ROUND_WINDOW + 0.04), WALL + 0.02, -WALL - 0.02, frame, front, 0.003, true)
    plate(ringShape(ROUND_WINDOW - 0.014, ROUND_WINDOW + 0.01), 0.012, -0.052, rubber, front, 0.003, true)
    plate(ringShape(ROUND_WINDOW - 0.02, ROUND_WINDOW + 0.02), 0.014, -WALL - 0.03, metal, front, 0.003, true)
    bolts(Array.from({ length: 24 }, (_, i): Point => {
      const a = ((i + 0.5) / 24) * Math.PI * 2
      return [Math.cos(a) * (ROUND_WINDOW + 0.045), Math.sin(a) * (ROUND_WINDOW + 0.045)]
    }), 0.022, front)
    const pane = add(new THREE.CircleGeometry(ROUND_WINDOW, 72), glass, front, false)
    pane.position.z = PANE_Z - INNER_Z
    pane.renderOrder = 200

    // Corner hardware between the round window and the hexagon.
    hexagon(INNER).forEach(([x, y], i) => {
      const angle = Math.atan2(y, x)
      const spot = new THREE.Group()
      spot.position.set(x * 0.865, y * 0.865, 0)
      spot.rotation.z = angle - Math.PI / 2
      front.add(spot)
      if (i % 2 === 0) {
        const knob = add(new THREE.CylinderGeometry(0.021, 0.024, 0.026, 28), rubber, spot)
        knob.rotation.x = Math.PI / 2
        knob.position.z = 0.013
        const mark = add(new THREE.BoxGeometry(0.004, 0.02, 0.003), paint, spot, false)
        mark.position.set(0, 0.009, 0.027)
      } else {
        const patch = add(new RoundedBoxGeometry(0.052, 0.03, 0.006, 2, 0.002), velcro, spot, false)
        patch.position.z = 0.003
      }
    })
  }

  // --- Six angled windows --------------------------------------------------------------------
  const innerHalf = INNER * Math.tan(Math.PI / 6)
  const outerHalf = OUTER * Math.tan(Math.PI / 6)
  const slant = Math.hypot(OUTER - INNER, OUTER_Z - INNER_Z)
  const outline: Point[] = [[-innerHalf, 0], [innerHalf, 0], [outerHalf, slant], [-outerHalf, slant]]

  for (let i = 0; i < SIDES; i++) {
    const angle = Math.PI / 6 + (i * Math.PI) / 3
    const d = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0)
    const x = new THREE.Vector3(Math.sin(angle), -Math.cos(angle), 0)
    const y = d.clone().multiplyScalar(OUTER - INNER).setZ(OUTER_Z - INNER_Z).normalize()
    const z = new THREE.Vector3().crossVectors(x, y)
    const side = new THREE.Group()
    side.matrixAutoUpdate = false
    side.matrix.makeBasis(x, y, z).setPosition(d.x * INNER, d.y * INNER, INNER_Z)
    group.add(side)

    const wall = insetPath(new THREE.Shape(), outline, 0.0, 0)
    wall.holes.push(insetPath(new THREE.Path(), [...outline].reverse(), -0.098, 0.05))
    plate(wall, WALL, -WALL, paint, side)

    const rim = insetPath(new THREE.Shape(), outline, 0.062, 0.06)
    rim.holes.push(insetPath(new THREE.Path(), [...outline].reverse(), -0.094, 0.05))
    plate(rim, 0.018, 0, frame, side, 0.004)

    const seal = insetPath(new THREE.Shape(), outline, 0.088, 0.05)
    seal.holes.push(insetPath(new THREE.Path(), [...outline].reverse(), -0.108, 0.045))
    plate(seal, 0.012, -0.05, rubber, side, 0.003)

    const outerRing = insetPath(new THREE.Shape(), outline, 0.085, 0.05)
    outerRing.holes.push(insetPath(new THREE.Path(), [...outline].reverse(), -0.112, 0.045))
    plate(outerRing, 0.014, -WALL - 0.014, metal, side, 0.003)

    const pane = add(new THREE.ShapeGeometry(insetPath(new THREE.Shape(), outline, 0.09, 0.05), 12), glass, side, false)
    pane.position.z = -0.055
    pane.renderOrder = 200

    const c = outline.map(([px, py], k): Point => {
      const [cx, cy] = [0, slant / 2]
      const s = k < 2 ? 0.8 : 0.875
      return [cx + (px - cx) * s, cy + (py - cy) * 0.865]
    })
    bolts([...along(c[0]!, c[1]!, 6, 0.06), ...along(c[1]!, c[2]!, 7, 0.09), ...along(c[2]!, c[3]!, 9, 0.04), ...along(c[3]!, c[0]!, 7, 0.09)], 0.018, side)

    const tag = label([`WINDOW ${i + 1}`], 0.085, 0.02, side)
    tag.position.set(0, slant - 0.031, 0.0016)
    tag.rotation.z = Math.PI
  }

  // --- Ribs where the windows meet -----------------------------------------------------------
  for (const [cx, cy] of hexagon(1)) {
    const a = new THREE.Vector3(cx * INNER, cy * INNER, INNER_Z)
    const b = new THREE.Vector3(cx * OUTER, cy * OUTER, OUTER_Z)
    const length = a.distanceTo(b)
    const rib = new THREE.Group()
    const y = b.clone().sub(a).normalize()
    const outward = new THREE.Vector3(cx, cy, 0).normalize()
    const x = new THREE.Vector3().crossVectors(y, outward).normalize()
    const z = new THREE.Vector3().crossVectors(x, y)
    rib.matrixAutoUpdate = false
    rib.matrix.makeBasis(x, y, z).setPosition(a.clone().add(b).multiplyScalar(0.5))
    group.add(rib)
    const beam = add(new RoundedBoxGeometry(0.074, length + 0.03, 0.05, 4, 0.012), paint, rib)
    beam.position.z = 0
    const cap = add(new RoundedBoxGeometry(0.04, length - 0.08, 0.016, 3, 0.006), metal, rib)
    cap.position.z = z.z > 0 ? 0.03 : -0.03
    const face = z.z > 0 ? 1 : -1
    const holder = new THREE.Group()
    if (face < 0) holder.rotation.y = Math.PI
    rib.add(holder)
    bolts(along([0, -length / 2 + 0.07], [0, length / 2 - 0.07], 6, 0), 0.038, holder)
  }

  // --- The ring around the opening, closest to the viewer -------------------------------------
  {
    const shape = new THREE.Shape()
    shape.absarc(0, 0, 3.6, 0, Math.PI * 2, false)
    shape.holes.push(insetPath(new THREE.Path(), hexagon(OUTER - 0.02).reverse(), 0, 0.05))
    const ring = plate(shape, 0.07, OUTER_Z - 0.03, paint, group, 0.01)
    ring.castShadow = true
    const lip = insetPath(new THREE.Shape(), hexagon(OUTER + 0.06), 0, 0.06)
    lip.holes.push(insetPath(new THREE.Path(), hexagon(OUTER - 0.028).reverse(), 0, 0.05))
    plate(lip, 0.02, OUTER_Z + 0.035, frame, group, 0.006)

    for (let i = 0; i < SIDES; i++) {
      const angle = Math.PI / 6 + (i * Math.PI) / 3
      const spot = new THREE.Group()
      spot.rotation.z = angle - Math.PI / 2
      const radius = OUTER + 0.16
      spot.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, OUTER_Z + 0.04)
      group.add(spot)
      // Blue handrails, like the ones crews use to hold themselves still.
      const curve = new THREE.CatmullRomCurve3(
        [[-0.24, 0], [-0.235, 0.045], [-0.2, 0.062], [0, 0.064], [0.2, 0.062], [0.235, 0.045], [0.24, 0]].map(([px, pz]) => new THREE.Vector3(px, 0, pz)),
      )
      add(new THREE.TubeGeometry(curve, 48, 0.0125, 12), blue, spot)
      for (const px of [-0.24, 0.24]) {
        const foot = add(new RoundedBoxGeometry(0.06, 0.042, 0.012, 3, 0.004), blue, spot)
        foot.position.set(px, 0, 0.005)
      }
      const tag = label([`SHUTTER ${i + 1}`, 'OPEN  /  CLOSE'], 0.13, 0.046, spot, { border: '#1b1c1f' })
      tag.position.set(0, 0.075, 0.0012)
    }
  }

  // --- A cable and a strap that break up the symmetry -----------------------------------------
  {
    const [v0x, v0y] = hexagon(1)[4]!
    const cable = new THREE.CatmullRomCurve3([
      new THREE.Vector3(v0x * 1.22, v0y * 1.18, -0.05),
      new THREE.Vector3(v0x * 1.05 + 0.05, v0y * 1.03, -0.2),
      new THREE.Vector3(v0x * 0.9 + 0.075, v0y * 0.93, -0.42),
      new THREE.Vector3(v0x * 0.78 + 0.05, v0y * 0.8, -0.63),
      new THREE.Vector3(v0x * 0.68 + 0.062, v0y * 0.71, -0.86),
      new THREE.Vector3(v0x * 0.6 + 0.08, v0y * 0.61, -0.95),
    ])
    add(new THREE.TubeGeometry(cable, 90, 0.0085, 10), rubber, group)
    for (const t of [0.22, 0.47, 0.72]) {
      const p = cable.getPoint(t)
      const clip = add(new RoundedBoxGeometry(0.034, 0.02, 0.026, 2, 0.004), strapMaterial, group)
      clip.position.copy(p)
      clip.lookAt(p.clone().add(cable.getTangent(t)))
    }
  }

  return {
    group,
    setGlass(sun, strength) {
      glassUniforms.uSun.value.copy(sun)
      glassUniforms.uStrength.value = strength
    },
    dispose() {
      for (const d of disposables) d.dispose()
    },
  }
}
