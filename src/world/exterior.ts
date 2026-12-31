/**
 * What is outside the glass. The station wraps most of the way round, so there is something to find
 * from every angle: solar wings along the truss to the left, modules and a porch for the robotic arm
 * to the right, a cargo ship arriving overhead and a small satellite below.
 */

import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { ASTRONAUT_HEIGHT, createAstronaut, type Astronaut } from './astronaut.ts'
import { PANE_Z } from './cabin.ts'
import type { V3 } from './orbit.ts'
import { blanketTexture, solarTexture } from './textures.ts'

export type Exterior = {
  group: THREE.Group
  /** Hands over the astronaut model once it has loaded. */
  setAstronaut(source: THREE.Object3D): void
  /** `sun` is its direction from the window, and `daylight` runs from 0 on the night side to 1. */
  update(time: number, sun: V3, daylight: number): void
  dispose(): void
}

/**
 * The parts below are laid out small and then grown about the window, which leaves the picture from
 * there alone but puts everything as far away as its size says. On a laptop or desktop screen that
 * makes the spacewalker about as tall as the person looking at them.
 */
const LIFE_SIZE = 2.2
/** How fast the work lights dim with distance. */
const LIGHT_FADE = 1.7

export function createExterior(): Exterior {
  const group = new THREE.Group()
  group.scale.setScalar(LIFE_SIZE)
  group.position.z = PANE_Z * (1 - LIFE_SIZE)
  const disposables: { dispose(): void }[] = []
  const keep = <T extends { dispose(): void }>(item: T): T => {
    disposables.push(item)
    return item
  }
  const blanket = keep(blanketTexture())
  const cells = keep(solarTexture())
  const white = keep(new THREE.MeshStandardMaterial({ map: blanket, roughness: 0.62, metalness: 0.08, bumpMap: blanket, bumpScale: 1.2 }))
  const plain = keep(new THREE.MeshStandardMaterial({ color: 0xd8d6cf, roughness: 0.5, metalness: 0.15 }))
  const grey = keep(new THREE.MeshStandardMaterial({ color: 0x7c7f85, roughness: 0.42, metalness: 0.8 }))
  const dark = keep(new THREE.MeshStandardMaterial({ color: 0x1a1b1f, roughness: 0.6, metalness: 0.3 }))
  const gold = keep(new THREE.MeshStandardMaterial({ color: 0xc08a3a, roughness: 0.38, metalness: 0.85 }))
  const foil = keep(new THREE.MeshStandardMaterial({ color: 0xd09a48, roughness: 0.34, metalness: 0.85, bumpMap: blanket, bumpScale: 5 }))
  const panel = keep(new THREE.MeshStandardMaterial({ map: cells, roughness: 0.32, metalness: 0.35, side: THREE.DoubleSide }))
  /** Cabin light behind the station's own windows. */
  const lit = keep(new THREE.MeshStandardMaterial({ color: 0x15120e, emissive: 0xffc890, roughness: 0.3 }))

  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D) => {
    const mesh = new THREE.Mesh(keep(geometry), material)
    parent.add(mesh)
    return mesh
  }
  /** A cylinder between two points. */
  const tube = (a: THREE.Vector3, b: THREE.Vector3, radius: number, material: THREE.Material, parent: THREE.Object3D, segments = 20) => {
    const length = a.distanceTo(b)
    const geometry = new THREE.CylinderGeometry(radius, radius, length, segments)
    const uv = geometry.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(radius * 6)), (uv.getY(i) * length) / 1.6)
    const mesh = add(geometry, material, parent)
    mesh.position.copy(a).add(b).multiplyScalar(0.5)
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())
    return mesh
  }
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

  // --- The truss: from far behind the modules, past the viewer's left shoulder ------------------
  const wings: THREE.Group[] = []
  {
    const truss = new THREE.Group()
    truss.position.set(-9.5, 6.3, -23)
    truss.rotation.set(0.12, 0.5, -0.1)
    group.add(truss)
    const [from, to] = [-57, 21]
    const corner = 0.55
    const struts: [THREE.Vector3, THREE.Vector3][] = []
    for (const [y, z] of [[corner, corner], [corner, -corner], [-corner, corner], [-corner, -corner]] as const) struts.push([v(from, y, z), v(to, y, z)])
    for (let x = from; x < to; x += 1.5) {
      for (const s of [corner, -corner]) {
        struts.push([v(x, -corner, s), v(x + 1.5, corner, s)], [v(x, s, -corner), v(x + 1.5, s, corner)], [v(x, -corner, s), v(x, corner, s)], [v(x, s, -corner), v(x, s, corner)])
      }
    }
    const strutGeometry = keep(new THREE.CylinderGeometry(0.045, 0.045, 1, 6))
    const mesh = new THREE.InstancedMesh(strutGeometry, plain, struts.length)
    disposables.push(mesh)
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    struts.forEach(([a, b], i) => {
      q.setFromUnitVectors(v(0, 1, 0), b.clone().sub(a).normalize())
      m.compose(a.clone().add(b).multiplyScalar(0.5), q, v(1, a.distanceTo(b), 1))
      mesh.setMatrixAt(i, m)
    })
    truss.add(mesh)

    // Every wing is the same, so its parts are joined by material and shared.
    const sheets: THREE.BufferGeometry[] = []
    const golden: THREE.BufferGeometry[] = []
    const painted: THREE.BufferGeometry[] = []
    for (const up of [1, -1]) {
      for (const side of [1, -1]) {
        const sheet = new THREE.PlaneGeometry(2.3, 10.5)
        const uv = sheet.getAttribute('uv')
        for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 1.2)
        sheets.push(sheet.translate(side * 1.42, up * 6.6, 0))
        golden.push(new THREE.BoxGeometry(2.4, 0.14, 0.1).translate(side * 1.42, up * 11.9, 0))
        painted.push(new THREE.BoxGeometry(2.4, 0.22, 0.2).translate(side * 1.42, up * 1.3, 0))
      }
      golden.push(new THREE.CylinderGeometry(0.11, 0.11, 11.5, 8).translate(0, up * 6.25, 0))
    }
    const parts = ([[sheets, panel], [golden, gold], [painted, plain]] as const).map(([pieces, material]) => {
      const joined = keep(mergeGeometries(pieces))
      for (const piece of pieces) piece.dispose()
      return [joined, material] as const
    })
    for (const x of [-53.5, -48, -37.5, -32, -21.5, -16, -7.6, -2.4, 6.8]) {
      const wing = new THREE.Group()
      wing.position.x = x
      truss.add(wing)
      wings.push(wing)
      for (const [geometry, material] of parts) wing.add(new THREE.Mesh(geometry, material))
    }
    // The far end meets the rest of the station in a small hub.
    const hub = add(new THREE.CylinderGeometry(1.1, 1.1, 3.4, 40), white, truss)
    hub.position.x = to + 0.9
    for (const y of [-1.7, 0, 1.7]) {
      const band = add(new THREE.TorusGeometry(1.12, 0.05, 10, 48), grey, truss)
      band.position.set(to + 0.9, y, 0)
      band.rotation.x = Math.PI / 2
    }
    // White radiators hang between the wings.
    for (const x of [-42.7, -26.7, -11.8, -5, 2.2]) {
      const radiator = add(new THREE.BoxGeometry(2.6, 5.2, 0.06), plain, truss)
      radiator.position.set(x, -3.2, 0.7)
      radiator.rotation.x = 0.5
    }
  }

  // --- Modules: one overhead with a capsule on its end, meeting two more at a node -------------
  {
    const module = new THREE.Group()
    module.position.set(4.7, 3.15, -8.2)
    module.rotation.set(-0.18, 0.42, 0.24)
    group.add(module)
    tube(v(0, 0, 0), v(6, 0, 0), 1.35, white, module, 48)
    for (const x of [0.05, 2, 4, 5.95]) {
      const band = add(new THREE.TorusGeometry(1.36, 0.045, 10, 60), grey, module)
      band.position.x = x
      band.rotation.y = Math.PI / 2
    }
    tube(v(-0.55, 0, 0), v(0, 0, 0), 0.82, grey, module, 40)
    tube(v(-0.72, 0, 0), v(-0.55, 0, 0), 0.68, dark, module, 40)
    // The capsule: a blunt cone, a trunk and a nose ring.
    const cone = add(new THREE.CylinderGeometry(0.62, 1.12, 1.35, 48), plain, module)
    cone.rotation.z = -Math.PI / 2
    cone.position.x = -1.42
    tube(v(-3.1, 0, 0), v(-2.1, 0, 0), 1.12, white, module, 48)
    tube(v(-3.14, 0, 0), v(-3.08, 0, 0), 1.06, dark, module, 40)
    for (const a of [0.6, 1.5, 2.4]) {
      const port = add(new THREE.CircleGeometry(0.13, 28), dark, module)
      port.position.set(-1.5, Math.cos(a) * 0.93, Math.sin(a) * 0.93)
      port.lookAt(module.localToWorld(v(-1.1, Math.cos(a) * 3, Math.sin(a) * 3)))
    }
    for (const a of [0.2, 1.1, 2.0]) {
      const rail = tube(v(0.7, Math.cos(a) * 1.45, Math.sin(a) * 1.45), v(1.7, Math.cos(a) * 1.45, Math.sin(a) * 1.45), 0.024, gold, module, 8)
      rail.castShadow = false
    }
    tube(v(3, 0.6, 1.2), v(3.2, 1.5, 2.2), 0.03, grey, module, 8)
    const dish = add(new THREE.SphereGeometry(0.42, 32, 12, 0, Math.PI * 2, 0, 0.9), plain, module)
    dish.position.set(3.2, 1.2, 2.0)
    dish.rotation.set(2.2, 0.3, 0.4)
    ;(dish.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide

    /** A pressurised module between two points, banded at each end and along its length. */
    const hull = (a: THREE.Vector3, b: THREE.Vector3, radius: number, bands: number) => {
      const along = b.clone().sub(a).normalize()
      tube(a, b, radius, white, module, 48)
      for (let i = 0; i <= bands; i++) {
        const band = add(new THREE.TorusGeometry(radius + 0.01, 0.045, 10, 60), grey, module)
        band.position.copy(a).lerp(b, 0.008 + (i / bands) * 0.984)
        band.quaternion.setFromUnitVectors(v(0, 0, 1), along)
      }
    }
    const node = v(7.7, 0, 0)
    hull(v(6.25, 0, 0), v(9.2, 0, 0), 1.42, 2)
    tube(v(5.95, 0, 0), v(6.25, 0, 0), 0.95, dark, module, 40)
    // One comes past the viewer on the right, close enough to look in at its windows.
    tube(node, v(7.7, 0, 1.75), 0.95, dark, module, 40)
    hull(v(7.7, 0, 1.75), v(7.7, 0, 9.2), 1.42, 4)
    tube(v(7.7, 0, 9.2), v(7.7, 0, 9.6), 0.8, grey, module, 40)
    for (const z of [2.75, 4.6, 6.5, 8.3]) {
      for (const a of [Math.PI + 0.55, Math.PI - 0.35]) {
        const out = v(Math.cos(a), Math.sin(a), 0)
        const pane = add(new THREE.CircleGeometry(0.24, 36), lit, module)
        const rim = add(new THREE.TorusGeometry(0.27, 0.05, 10, 40), grey, module)
        for (const part of [pane, rim]) {
          part.position.set(7.7, 0, z).addScaledVector(out, 1.44)
          part.quaternion.setFromUnitVectors(v(0, 0, 1), out)
        }
      }
      const a = Math.PI + 0.1
      tube(v(7.7 + Math.cos(a) * 1.53, Math.sin(a) * 1.53, z - 0.55), v(7.7 + Math.cos(a) * 1.53, Math.sin(a) * 1.53, z + 0.55), 0.024, gold, module, 8)
    }
    // A freighter is docked at its far end, for those who look right round over their shoulder.
    tube(v(7.7, 0, 9.6), v(7.7, 0, 9.95), 0.62, dark, module, 40)
    hull(v(7.7, 0, 9.95), v(7.7, 0, 13.6), 1.05, 2)
    tube(v(7.7, 0, 13.6), v(7.7, 0, 14.9), 0.95, foil, module, 40)
    for (const side of [1, -1]) {
      tube(v(7.7, side * 0.9, 14.3), v(7.7, side * 1.5, 14.3), 0.05, gold, module, 8)
      const fan = add(new THREE.CircleGeometry(1.9, 10), panel, module)
      const hoop = add(new THREE.TorusGeometry(1.9, 0.04, 6, 10), gold, module)
      for (const part of [fan, hoop]) {
        part.position.set(7.7, side * 3.4, 14.3)
        part.rotation.y = -Math.PI / 2 - 0.5
      }
    }
    // The other hangs down to hold the arm's porch.
    tube(node, v(7.7, -1.75, 0), 0.95, dark, module, 40)
    hull(v(7.7, -1.75, 0), v(7.7, -8.6, 0), 1.35, 3)
    tube(v(7.7, -8.6, 0), v(7.7, -8.95, 0), 0.8, grey, module, 40)
  }

  // --- The porch: an open shelf of experiments that the arm stands on ---------------------------
  {
    const porch = new THREE.Group()
    porch.position.set(9.1, -4.35, -10.5)
    porch.rotation.set(0.05, 0.12, 0.05)
    group.add(porch)
    add(new THREE.BoxGeometry(6.6, 0.55, 2.7), white, porch)
    for (const z of [-1.36, 1.36]) {
      const rail = add(new THREE.BoxGeometry(6.7, 0.12, 0.05), gold, porch)
      rail.position.set(0, 0.2, z)
    }
    for (const [x, z, w, h, d, material] of [
      [-0.9, -0.5, 1.0, 1.0, 1.1, foil],
      [0.55, 0.45, 1.2, 0.75, 1.0, white],
      [0.5, -0.75, 0.8, 1.3, 0.7, dark],
      [2.1, -0.2, 1.1, 1.1, 1.6, white],
    ] as const) {
      const box = add(new THREE.BoxGeometry(w, h, d), material, porch)
      box.position.set(x, 0.275 + h / 2, z)
    }
    const mast = tube(v(0.5, 1.5, -0.75), v(0.5, 2.6, -0.75), 0.03, grey, porch, 8)
    mast.castShadow = false
    const horn = add(new THREE.ConeGeometry(0.2, 0.3, 24, 1, true), dark, porch)
    horn.position.set(0.5, 2.7, -0.75)
    horn.rotation.z = 2.4
  }

  // --- A cargo ship arriving overhead, with its two round solar arrays spread -------------------
  const cargo = new THREE.Group()
  const cargoAt = v(-3.4, 8.3, -9.6)
  {
    group.add(cargo)
    tube(v(0, 0, 0), v(2.5, 0, 0), 0.82, white, cargo, 48)
    tube(v(-0.95, 0, 0), v(0, 0, 0), 0.74, gold, cargo, 40)
    tube(v(-1.0, 0, 0), v(-0.95, 0, 0), 0.6, dark, cargo, 40)
    tube(v(2.5, 0, 0), v(2.72, 0, 0), 0.5, grey, cargo, 40)
    for (const x of [0, 1.25, 2.5]) {
      const band = add(new THREE.TorusGeometry(0.825, 0.03, 10, 60), grey, cargo)
      band.position.x = x
      band.rotation.y = Math.PI / 2
    }
    const nozzle = add(new THREE.CylinderGeometry(0.12, 0.3, 0.45, 28, 1, true), dark, cargo)
    nozzle.rotation.z = -Math.PI / 2
    nozzle.position.x = -1.2
    ;(nozzle.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide
    for (const side of [1, -1]) {
      tube(v(-0.5, 0, side * 0.7), v(-0.5, 0, side * 1.15), 0.04, gold, cargo, 8)
      const fan = add(new THREE.CircleGeometry(1.15, 10), panel, cargo)
      fan.position.set(-0.5, 0, side * 2.3)
      fan.rotation.set(Math.PI / 2 - 0.35, 0, 0)
      const hoop = add(new THREE.TorusGeometry(1.15, 0.025, 6, 10), gold, cargo)
      hoop.position.copy(fan.position)
      hoop.rotation.copy(fan.rotation)
    }
  }

  // --- A small satellite tumbling along below ---------------------------------------------------
  const satellite = new THREE.Group()
  {
    satellite.position.set(-4.4, -6.4, -8.6)
    group.add(satellite)
    add(new THREE.BoxGeometry(0.36, 0.56, 0.36), gold, satellite)
    for (const side of [1, -1]) {
      const sheet = new THREE.PlaneGeometry(1.0, 0.46)
      const uv = sheet.getAttribute('uv')
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i) * 0.12)
      add(sheet, panel, satellite).position.x = side * 0.7
    }
    tube(v(0, 0.28, 0), v(0.1, 0.85, 0), 0.012, plain, satellite, 6)
    tube(v(0, -0.28, 0), v(-0.1, -0.85, 0), 0.012, plain, satellite, 6)
  }

  // --- The robotic arm, reaching in from the right to hold the spacewalker's foot plate --------
  const crew = new THREE.Group()
  let astronaut: Astronaut | null = null
  const arm = new THREE.Group()
  group.add(arm)
  const hand = v(0.42, -1.22, -6.9)
  {
    const shoulder = v(6.2, -3.6, -9.8)
    const elbow = v(3.9, 0.05, -8.2)
    const wrist = v(1.08, -1.48, -7.05)
    for (const [a, b] of [[shoulder, elbow], [elbow, wrist]] as const) {
      const direction = b.clone().sub(a).normalize()
      tube(a, b, 0.15, white, arm, 28)
      for (const t of [0.12, 0.5, 0.88]) {
        const p = a.clone().lerp(b, t)
        tube(p.clone().addScaledVector(direction, -0.05), p.clone().addScaledVector(direction, 0.05), 0.172, grey, arm, 28)
      }
    }
    for (const [p, r] of [[elbow, 0.26], [wrist, 0.2], [shoulder, 0.3]] as const) {
      const joint = add(new THREE.SphereGeometry(r, 32, 20), plain, arm)
      joint.position.copy(p)
      const hub = tube(p.clone().add(v(-0.1, 0.1, r)), p.clone().add(v(0.1, -0.1, -r)), r * 0.72, grey, arm, 28)
      hub.castShadow = false
    }
    tube(wrist, hand, 0.1, plain, arm, 24)
    const end = add(new THREE.CylinderGeometry(0.15, 0.15, 0.2, 28), grey, arm)
    end.position.copy(hand)
    const footPlate = add(new THREE.BoxGeometry(0.62, 0.035, 0.42), gold, arm)
    footPlate.position.copy(hand).add(v(-0.08, 0.12, 0))
  }
  crew.position.copy(hand).add(v(-0.1, 0.14 + ASTRONAUT_HEIGHT / 2, 0))
  group.add(crew)
  // Work lights on the arm and over the porch, so neither the spacewalker nor the station vanishes at night.
  const lights = ([[hand.clone().add(v(-0.9, 1.7, 1.5)), 5, 5.5], [v(7.4, -0.6, -7.6), 12, 7]] as const).map(([position, reach, power]) => {
    const light = new THREE.PointLight(0xfff0dc, 0, reach * LIFE_SIZE, LIGHT_FADE)
    light.position.copy(position)
    group.add(light)
    return { light, power: power * Math.pow(LIFE_SIZE, LIGHT_FADE) }
  })

  return {
    group,
    setAstronaut(source) {
      astronaut = createAstronaut(source)
      crew.add(astronaut.model)
    },
    update(time, sun, daylight) {
      for (const { light, power } of lights) light.intensity = power * (1 - daylight)
      lit.emissiveIntensity = 1.5 - daylight * 1.1
      const t = time
      astronaut?.update(time)
      // Everything outside drifts by a hair, so the view is never frozen.
      crew.rotation.set(Math.sin(t * 0.21) * 0.035, -0.55 + Math.sin(t * 0.13) * 0.07, Math.sin(t * 0.17) * 0.03)
      arm.rotation.y = Math.sin(t * 0.08) * 0.0035
      cargo.position.set(cargoAt.x + Math.sin(t * 0.05) * 0.3, cargoAt.y + Math.sin(t * 0.07) * 0.12, cargoAt.z)
      cargo.rotation.set(0.5 + Math.sin(t * 0.06) * 0.03, 0.75, 0.12 + Math.sin(t * 0.09) * 0.02)
      satellite.rotation.set(t * 0.05 + 0.4, t * 0.09 + 0.6, 0.5)
      // Solar wings turn about their masts to follow the sun, as far as they can.
      const toSun = Math.atan2(sun[0], sun[2]) - 0.5
      for (const wing of wings) wing.rotation.y = Math.max(-0.95, Math.min(0.95, Math.atan(Math.tan(toSun)))) * 0.8 + 0.25
    },
    dispose() {
      astronaut?.dispose()
      for (const d of disposables) d.dispose()
    },
  }
}
