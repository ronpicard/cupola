/** The loose things drifting around the Cupola. Several start out in front of the glass. */

import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { Size } from '../parallax/projection.ts'
import { body, type Body } from './floatPhysics.ts'
import { paint, random, wearTexture } from './textures.ts'

export type Floaters = {
  group: THREE.Group
  bodies: Body[]
  /** Drawn separately because it bends the finished picture behind it. */
  water: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[]
  pickables: THREE.Object3D[]
  bodyOf(object: THREE.Object3D, instance?: number): Body | null
  setTool(model: THREE.Object3D): void
  /** Brings everything along as the viewer floats up to the window. `arrived` runs 0 to 1. */
  follow(arrived: number, view: WindowView): void
  sync(time: number): void
  dispose(): void
}

/** What the viewer sees from their starting place at the window. */
export type WindowView = {
  pane: Size
  /** Depth of the middle of the screen, and how far in front of it the eye is. */
  z: number
  distance: number
}

/** At the window things are seen from closer than in the welcome picture, so they are drawn a little smaller. */
const SIZE_AT_WINDOW = 0.86

/**
 * Where something floats at the window: across and up as a share of the way to the edge of the
 * view, and how far in front of the glass. Around the rim, so the middle stays clear, and close to
 * the glass, because what is nearer to the viewer swings across the view as they move.
 */
type Perch = readonly [across: number, up: number, ahead: number]

const CANDY_COLORS = [0xd8262c, 0xf28c1b, 0xf6cf1f, 0x2f9e44, 0x1f6fd1, 0x7a4527]
const CANDY_COUNT = 12

const euler = (x: number, y: number, z: number): Body['rotation'] => {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z))
  return [q.x, q.y, q.z, q.w]
}

export function createFloaters(narrow: boolean): Floaters {
  const group = new THREE.Group()
  const disposables: { dispose(): void }[] = []
  const keep = <T extends { dispose(): void }>(item: T): T => {
    disposables.push(item)
    return item
  }
  const rand = random(42)
  const bodies: Body[] = []
  const items: { object: THREE.Object3D; body: Body }[] = []
  const perches: { body: Body; cabin: Body['home']; radius: number; perch: Perch }[] = []
  const owner = new Map<THREE.Object3D, Body>()

  // On a phone held upright everything moves in towards the middle and spreads vertically.
  const place = (x: number, y: number, z: number) => (narrow ? { x: x * 0.52, y: y * 1.5, z } : { x, y, z })
  const settle = (b: Body, perch: Perch) => perches.push({ body: b, cabin: { ...b.home }, radius: b.radius, perch })
  const float = (object: THREE.Object3D, perch: Perch, options: Parameters<typeof body>[0]) => {
    const b = body({ phase: rand() * 6, spin: { x: (rand() - 0.5) * 0.22, y: (rand() - 0.5) * 0.22, z: (rand() - 0.5) * 0.16 }, ...options })
    bodies.push(b)
    settle(b, perch)
    items.push({ object, body: b })
    object.traverse((child) => {
      owner.set(child, b)
      if (child instanceof THREE.Mesh) child.castShadow = child.receiveShadow = true
    })
    group.add(object)
    return b
  }
  const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(keep(geometry), material)
    m.position.set(x, y, z)
    parent.add(m)
    return m
  }

  const wear = keep(wearTexture(31, 1.2))
  wear.repeat.set(4, 4)
  const chrome = keep(new THREE.MeshStandardMaterial({ color: 0xe2e4e8, roughness: 0.3, metalness: 1, roughnessMap: wear, envMapIntensity: 2.2 }))
  const black = keep(new THREE.MeshStandardMaterial({ color: 0x232427, roughness: 0.5, metalness: 0.2, bumpMap: wear, bumpScale: 0.3, envMapIntensity: 1.8 }))
  const grip = keep(new THREE.MeshStandardMaterial({ color: 0x151517, roughness: 0.85, bumpMap: wear, bumpScale: 1.5, envMapIntensity: 1.6 }))
  const lensGlass = keep(new THREE.MeshPhysicalMaterial({ color: 0x0a0d1a, roughness: 0.04, metalness: 0, clearcoat: 1, iridescence: 0.9, iridescenceIOR: 1.8, envMapIntensity: 2.2 }))

  // --- A pen, well in front of the glass -------------------------------------------------------
  {
    const pen = new THREE.Group()
    const profile = [[0, -0.095], [0.0016, -0.094], [0.003, -0.086], [0.0052, -0.07], [0.0064, -0.05], [0.0066, 0.008], [0.0072, 0.009], [0.0072, 0.013], [0.0066, 0.014], [0.0066, 0.075], [0.0052, 0.082], [0.0036, 0.083], [0.0034, 0.092], [0, 0.0935]]
    mesh(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 40), chrome, pen)
    const clip = mesh(new RoundedBoxGeometry(0.0034, 0.05, 0.0016, 3, 0.0007), chrome, pen, 0, 0.05, 0.0092)
    clip.rotation.x = -0.02
    mesh(new RoundedBoxGeometry(0.0034, 0.004, 0.005, 2, 0.0008), chrome, pen, 0, 0.074, 0.0072)
    pen.scale.setScalar(1.25)
    float(pen, [0.16, -0.86, 0.16], { home: place(-0.19, -0.16, 0.5), radius: 0.055, rotation: euler(0.65, 0.3, -0.95), wander: 0.018, mass: 0.12, spin: { x: 0.04, y: 0.02, z: 0.09 } })
  }

  // --- Sweets, scattered in depth from behind the glass to close to your face ------------------
  const candyMaterial = keep(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.22 }))
  const candyGeometry = keep(new THREE.SphereGeometry(0.0165, 36, 24))
  candyGeometry.scale(1, 0.56, 1)
  const candies = new THREE.InstancedMesh(candyGeometry, candyMaterial, CANDY_COUNT)
  candies.castShadow = candies.receiveShadow = true
  candies.frustumCulled = false
  const candyBodies: Body[] = []
  for (let i = 0; i < CANDY_COUNT; i++) {
    const t = i / (CANDY_COUNT - 1)
    const angle = i * 2.4
    const r = 0.07 + 0.13 * rand()
    const home = place(0.33 + Math.cos(angle) * r * 0.75, -0.02 + Math.sin(angle) * r * 1.25, 0.62 - t * 0.95)
    // Nearer ones sit closer to the middle so the edge of the screen never cuts them off.
    const near = 1 - Math.max(0, home.z) * 0.55
    const b = body({ home: { x: home.x * near, y: home.y * near, z: home.z }, radius: 0.0165, mass: 0.05, wander: 0.025, phase: rand() * 6, rotation: euler(rand() * 6, rand() * 6, 0), spin: { x: rand() - 0.5, y: rand() - 0.5, z: rand() - 0.5 } })
    bodies.push(b)
    candyBodies.push(b)
    settle(b, [0.72 + Math.cos(angle) * r * 1.6, 0.12 + Math.sin(angle) * r * 2.6, 0.04 + t * 0.1])
    candies.setColorAt(i, new THREE.Color(CANDY_COLORS[i % CANDY_COLORS.length]))
  }
  disposables.push(candies)
  group.add(candies)

  // --- The camera every crew member takes to this window ---------------------------------------
  {
    const camera = new THREE.Group()
    mesh(new RoundedBoxGeometry(0.15, 0.092, 0.052, 5, 0.012), black, camera)
    mesh(new RoundedBoxGeometry(0.034, 0.094, 0.072, 5, 0.012), grip, camera, -0.062, -0.001, 0.008)
    mesh(new RoundedBoxGeometry(0.062, 0.036, 0.056, 5, 0.011), black, camera, 0.006, 0.055, 0.002)
    mesh(new RoundedBoxGeometry(0.03, 0.02, 0.012, 3, 0.004), grip, camera, 0.006, 0.055, -0.03)
    const hot = mesh(new THREE.BoxGeometry(0.02, 0.003, 0.022), chrome, camera, 0.006, 0.0742, 0.002)
    hot.castShadow = false
    const dial = mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 0.011, 36), black, camera, 0.055, 0.05, 0)
    dial.rotation.y = 0.3
    mesh(new THREE.CylinderGeometry(0.0062, 0.0062, 0.006, 24), chrome, camera, -0.06, 0.049, 0.022)
    const barrel = (r1: number, r2: number, length: number, z: number, material: THREE.Material) => {
      const m = mesh(new THREE.CylinderGeometry(r2, r1, length, 56, 1), material, camera, 0.012, -0.004, z)
      m.rotation.x = Math.PI / 2
      return m
    }
    barrel(0.034, 0.034, 0.012, 0.031, chrome)
    barrel(0.036, 0.036, 0.03, 0.051, black)
    barrel(0.0385, 0.0385, 0.026, 0.08, grip)
    barrel(0.0365, 0.0365, 0.012, 0.099, black)
    barrel(0.0385, 0.041, 0.034, 0.121, black)
    const gold = keep(new THREE.MeshStandardMaterial({ color: 0xc79a3f, roughness: 0.35, metalness: 0.9 }))
    barrel(0.0373, 0.0373, 0.0022, 0.1035, gold)
    const front = mesh(new THREE.SphereGeometry(0.05, 48, 16, 0, Math.PI * 2, 0, 0.78), lensGlass, camera, 0.012, -0.004, 0.0985)
    front.rotation.x = Math.PI / 2
    const screen = keep(new THREE.MeshPhysicalMaterial({ color: 0x050608, roughness: 0.12, clearcoat: 1 }))
    mesh(new RoundedBoxGeometry(0.075, 0.052, 0.003, 2, 0.001), screen, camera, 0.012, -0.012, -0.0265)
    const strapCurve = new THREE.CatmullRomCurve3([[-0.077, 0.03, 0], [-0.12, 0.05, 0.02], [-0.15, 0.0, 0.05], [-0.11, -0.075, 0.03], [-0.02, -0.105, -0.01], [0.08, -0.1, -0.04], [0.14, -0.04, -0.03], [0.12, 0.035, -0.01], [0.077, 0.03, 0]].map(([x, y, z]) => new THREE.Vector3(x, y, z)))
    const strapShape = new THREE.Shape([new THREE.Vector2(-0.0009, -0.008), new THREE.Vector2(0.0009, -0.008), new THREE.Vector2(0.0009, 0.008), new THREE.Vector2(-0.0009, 0.008)])
    mesh(new THREE.ExtrudeGeometry(strapShape, { steps: 110, extrudePath: strapCurve, bevelEnabled: false }), grip, camera)
    camera.scale.setScalar(1.5)
    float(camera, [0.84, -0.74, 0.12], { home: place(0.6, -0.27, -0.24), radius: 0.125, rotation: euler(0.18, -0.85, 0.2), wander: 0.02, mass: 2.4 })
  }

  // --- The rubber duck: a crew's traditional zero-g indicator is a small toy on a string ---------
  {
    const duck = new THREE.Group()
    const yellow = keep(new THREE.MeshPhysicalMaterial({ color: 0xf7c017, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.4 }))
    const orange = keep(new THREE.MeshPhysicalMaterial({ color: 0xec6a12, roughness: 0.45, clearcoat: 0.3 }))
    const eye = keep(new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.15 }))
    const white = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 }))
    const shell = new THREE.SphereGeometry(0.05, 56, 40)
    const p = shell.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      let [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]
      // Flatten the bottom, stretch the body and flick the tail up.
      y *= y < 0 ? 0.7 : 0.82
      z *= 1.28
      const tail = Math.max(0, -z / 0.064 - 0.45)
      y += tail * tail * 0.095
      x *= 1 - tail * 0.62
      p.setXYZ(i, x, y, z)
    }
    shell.computeVertexNormals()
    mesh(shell, yellow, duck)
    mesh(new THREE.SphereGeometry(0.0345, 48, 32), yellow, duck, 0, 0.056, 0.028)
    const neck = mesh(new THREE.SphereGeometry(0.03, 40, 24), yellow, duck, 0, 0.03, 0.024)
    neck.scale.set(1, 0.7, 1)
    for (const s of [1, -1]) {
      const wing = mesh(new THREE.SphereGeometry(0.028, 36, 24), yellow, duck, s * 0.043, 0.006, -0.008)
      wing.scale.set(0.42, 0.68, 1.18)
      wing.rotation.set(-0.35, s * 0.16, 0)
      mesh(new THREE.SphereGeometry(0.0068, 24, 16), white, duck, s * 0.0158, 0.066, 0.0545).scale.set(0.9, 1.1, 0.6)
      mesh(new THREE.SphereGeometry(0.0044, 24, 16), eye, duck, s * 0.0168, 0.0662, 0.0578).scale.set(0.9, 1.1, 0.6)
    }
    const bill = mesh(new THREE.SphereGeometry(0.0145, 36, 20), orange, duck, 0, 0.0525, 0.062)
    bill.scale.set(1.12, 0.36, 1.05)
    const lower = mesh(new THREE.SphereGeometry(0.012, 36, 20), orange, duck, 0, 0.0475, 0.0595)
    lower.scale.set(1, 0.3, 0.95)
    duck.scale.setScalar(1.18)
    float(duck, [-0.8, -0.68, 0.12], { home: place(-0.5, -0.27, -0.16), radius: 0.088, rotation: euler(0.22, 0.7, 0.24), wander: 0.02, mass: 0.7 })
  }

  // --- A checklist card ------------------------------------------------------------------------
  {
    const card = new THREE.Group()
    const page = keep(
      paint(512, 704, (g) => {
        g.fillStyle = '#f3f0e6'
        g.fillRect(0, 0, 512, 704)
        g.fillStyle = '#1d4f94'
        g.fillRect(0, 0, 512, 92)
        g.fillStyle = '#fff'
        g.font = '700 40px B612, Helvetica, Arial, sans-serif'
        g.fillText('WINDOW TIME', 34, 60)
        const rows = ['Open the shutters', 'Move your head', 'Lean in close', 'Nudge the duck', 'Find the aurora', 'Wave at home']
        rows.forEach((row, i) => {
          const y = 168 + i * 82
          g.strokeStyle = '#1b1c1f'
          g.lineWidth = 4
          g.strokeRect(36, y - 30, 34, 34)
          g.fillStyle = '#1b1c1f'
          g.font = '400 33px B612, Helvetica, Arial, sans-serif'
          g.fillText(row, 94, y)
          if (i < 1) {
            g.strokeStyle = '#c22a22'
            g.lineWidth = 7
            g.beginPath()
            g.moveTo(40, y - 14)
            g.lineTo(52, y)
            g.lineTo(78, y - 38)
            g.stroke()
          }
        })
      }),
    )
    const paperMaterial = keep(new THREE.MeshStandardMaterial({ map: page, roughness: 0.86 }))
    const edge = keep(new THREE.MeshStandardMaterial({ color: 0xe9e6da, roughness: 0.9 }))
    const sheet = new THREE.PlaneGeometry(0.15, 0.206, 12, 12)
    const sp = sheet.getAttribute('position')
    for (let i = 0; i < sp.count; i++) sp.setZ(i, Math.pow(sp.getX(i) / 0.075, 2) * 0.004)
    sheet.computeVertexNormals()
    const back = sheet.clone()
    back.rotateY(Math.PI)
    const bp = back.getAttribute('position')
    for (let i = 0; i < bp.count; i++) bp.setZ(i, -bp.getZ(i) - 0.0008)
    back.computeVertexNormals()
    mesh(sheet, paperMaterial, card)
    mesh(back, edge, card)
    const ring = mesh(new THREE.TorusGeometry(0.011, 0.0013, 10, 36), chrome, card, -0.058, 0.099, 0.004)
    ring.rotation.set(0.5, 1.1, 0)
    float(card, [-1.04, 0.3, 0.12], { home: place(-0.68, 0.24, -0.42), radius: 0.12, rotation: euler(-0.16, 0.42, 0.14), wander: 0.02, mass: 0.35, spin: { x: 0.01, y: 0.02, z: 0.012 } })
  }

  const toolHolder = new THREE.Group()
  float(toolHolder, [1.08, 0.42, 0.12], { home: place(0.63, 0.24, -0.46), radius: 0.12, rotation: euler(0.3, 0.9, -0.5), wander: 0.02, mass: 2 })

  // --- Water, which pulls itself into wobbling balls ----------------------------------------------
  const water: Floaters['water'] = []
  const waterBodies: Body[] = []
  for (const [x, y, z, r, perch] of [
    [-0.115, 0.075, 0.2, 0.054, [-0.7, 0.62, 0.12]],
    [-0.03, 0.135, 0.3, 0.015, [-0.5, 0.78, 0.15]],
    [-0.185, 0.0, 0.33, 0.0105, [-0.82, 0.36, 0.16]],
  ] as const) {
    const geometry = keep(new THREE.IcosahedronGeometry(1, r > 0.03 ? 24 : 10))
    const material = keep(
      new THREE.ShaderMaterial({
        uniforms: { uScene: { value: null as THREE.Texture | null }, uTime: { value: 0 }, uSeed: { value: x * 40 }, uWobble: { value: 0.03 }, uSun: { value: new THREE.Vector3() }, uSunColor: { value: new THREE.Color() } },
        toneMapped: false,
        vertexShader: /* glsl */ `
          uniform float uTime;
          uniform float uSeed;
          uniform float uWobble;
          varying vec3 vNormal2;
          varying vec3 vWorld;
          varying vec3 vCentre;
          varying float vRadius;
          float lobe(vec3 p) {
            float t = uTime;
            return sin(p.x * 2.6 + t * 1.9 + uSeed) * 0.5 + sin(p.y * 3.1 - t * 1.5 + uSeed * 1.3) * 0.45 + sin(p.z * 2.8 + p.x * 1.4 + t * 1.2) * 0.4;
          }
          void main() {
            vec3 p = normalize(position);
            vec3 a = normalize(abs(p.y) < 0.9 ? cross(p, vec3(0.0, 1.0, 0.0)) : cross(p, vec3(1.0, 0.0, 0.0)));
            vec3 b = cross(p, a);
            float e = 0.05;
            float h = lobe(p) * uWobble;
            float ha = lobe(normalize(p + a * e)) * uWobble;
            float hb = lobe(normalize(p + b * e)) * uWobble;
            vec3 n = normalize(p - a * (ha - h) / e - b * (hb - h) / e);
            vNormal2 = normalize(mat3(modelMatrix) * n);
            vec4 world = modelMatrix * vec4(p * (1.0 + h), 1.0);
            vWorld = world.xyz;
            vCentre = modelMatrix[3].xyz;
            vRadius = length(modelMatrix[0].xyz);
            gl_Position = projectionMatrix * viewMatrix * world;
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D uScene;
          uniform vec3 uSun;
          uniform vec3 uSunColor;
          uniform mat4 projectionMatrix;
          varying vec3 vNormal2;
          varying vec3 vWorld;
          varying vec3 vCentre;
          varying float vRadius;
          vec3 behind(vec3 from, vec3 dir) {
            // Where this bent ray lands in the picture behind, a little beyond the windows.
            float ahead = -(viewMatrix * vec4(dir, 0.0)).z;
            vec3 far = from + dir * (2.2 / max(ahead, 0.22));
            vec4 clip = projectionMatrix * viewMatrix * vec4(far, 1.0);
            vec2 uv = clip.xy / clip.w * 0.5 + 0.5;
            // Fold at the edges rather than smearing the border pixels.
            uv = abs(uv);
            uv = 1.0 - abs(1.0 - uv);
            return texture2D(uScene, clamp(uv, 0.003, 0.997)).rgb;
          }
          void main() {
            vec3 n = normalize(vNormal2);
            vec3 view = normalize(vWorld - cameraPosition);
            vec3 color = vec3(0.0);
            // Red, green and blue bend by slightly different amounts.
            for (int i = 0; i < 3; i++) {
              float ior = 1.325 + float(i) * 0.008;
              vec3 inside = refract(view, n, 1.0 / ior);
              float t = max(-2.0 * dot(vWorld - vCentre, inside), 0.0);
              vec3 exitPoint = vWorld + inside * t;
              vec3 m = normalize(vCentre - exitPoint);
              vec3 outside = refract(inside, m, ior);
              if (dot(outside, outside) < 0.01) outside = reflect(inside, m);
              // A true ball lens shrinks the whole room into a bead. Easing the bend keeps it reading as water.
              color[i] = behind(exitPoint, normalize(mix(view, outside, 0.3 + 0.45 * pow(1.0 - max(dot(-view, n), 0.0), 2.0))))[i];
            }
            float facing = max(dot(-view, n), 0.0);
            float fresnel = 0.02 + 0.98 * pow(1.0 - facing, 5.0);
            vec3 bounce = reflect(view, n);
            // Reflections of the cabin behind the viewer: a broad soft lamp and a warm wall.
            vec3 room = vec3(0.05, 0.047, 0.042) + vec3(0.9, 0.86, 0.78) * smoothstep(0.80, 0.93, dot(bounce, normalize(vec3(-0.35, 0.75, 0.6)))) + vec3(0.35, 0.36, 0.4) * smoothstep(0.90, 0.97, dot(bounce, normalize(vec3(0.7, -0.1, 0.7))));
            color = mix(color * 0.97, room, clamp(fresnel, 0.0, 1.0));
            color += room * 0.03;
            float spark = pow(max(dot(bounce, uSun), 0.0), 900.0) * 60.0 + pow(max(dot(refract(view, n, 0.75), uSun), 0.0), 160.0) * 1.6;
            color += uSunColor * spark;
            gl_FragColor = vec4(color, 1.0);
          }`,
      }),
    )
    const drop = new THREE.Mesh(geometry, material)
    drop.scale.setScalar(r)
    const b = body({ home: place(x, y, z), radius: r, mass: Math.pow(r * 10, 3) + 0.02, wander: 0.022, phase: rand() * 6 })
    bodies.push(b)
    settle(b, perch)
    waterBodies.push(b)
    water.push(drop)
    owner.set(drop, b)
  }

  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const pos = new THREE.Vector3()
  const size = new THREE.Vector3(1, 1, 1)
  let placed = ''

  return {
    group,
    bodies,
    water,
    pickables: [...items.map((i) => i.object), candies, ...water],
    bodyOf(object, instance) {
      if (object === candies) return instance === undefined ? null : (candyBodies[instance] ?? null)
      let node: THREE.Object3D | null = object
      while (node) {
        const b = owner.get(node)
        if (b) return b
        node = node.parent
      }
      return null
    },
    setTool(model) {
      const b = items.find((i) => i.object === toolHolder)!.body
      toolHolder.add(model)
      model.traverse((child) => owner.set(child, b))
    },
    follow(arrived, { pane, z, distance }) {
      const key = `${arrived} ${pane.width} ${pane.height}`
      if (key === placed) return
      placed = key
      const scale = 1 + (SIZE_AT_WINDOW - 1) * arrived
      size.setScalar(scale)
      for (const { object } of items) object.scale.setScalar(scale)
      for (const { body: b, cabin, radius, perch: [across, up, ahead] } of perches) {
        const narrowing = 1 - ahead / distance
        const [x, y] = [(across * narrowing * pane.width) / 2, (up * narrowing * pane.height) / 2]
        const home = { x: cabin.x + (x - cabin.x) * arrived, y: cabin.y + (y - cabin.y) * arrived, z: cabin.z + (z + ahead - cabin.z) * arrived }
        // Carried along with the move, and left to drift from there.
        b.position.x += home.x - b.home.x
        b.position.y += home.y - b.home.y
        b.position.z += home.z - b.home.z
        b.home = home
        b.radius = radius * scale
      }
      water.forEach((drop, i) => drop.scale.setScalar(waterBodies[i]!.radius))
    },
    sync(time) {
      for (const { object, body: b } of items) {
        object.position.set(b.position.x, b.position.y, b.position.z)
        object.quaternion.set(...b.rotation)
      }
      candyBodies.forEach((b, i) => {
        m.compose(pos.set(b.position.x, b.position.y, b.position.z), q.set(...b.rotation), size)
        candies.setMatrixAt(i, m)
      })
      candies.instanceMatrix.needsUpdate = true
      candies.computeBoundingSphere()
      water.forEach((drop, i) => {
        const b = waterBodies[i]!
        drop.position.set(b.position.x, b.position.y, b.position.z)
        const speed = Math.hypot(b.velocity.x, b.velocity.y, b.velocity.z)
        drop.material.uniforms.uTime!.value = time
        drop.material.uniforms.uWobble!.value = Math.min(0.02 + speed * 0.12, 0.09)
      })
    },
    dispose() {
      for (const d of disposables) d.dispose()
    },
  }
}
