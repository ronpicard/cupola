/** What floats outside the glass: solar wings, a docked capsule, the robotic arm and a spacewalker. */

import * as THREE from 'three'
import { ASTRONAUT_HEIGHT, createAstronaut, type Astronaut } from './astronaut.ts'
import { blanketTexture, solarTexture } from './textures.ts'

export type Exterior = {
  group: THREE.Group
  /** Hands over the astronaut model once it has loaded. */
  setAstronaut(source: THREE.Object3D): void
  /** `daylight` runs from 0 on the night side to 1. */
  update(time: number, sun: THREE.Vector3, daylight: number): void
  dispose(): void
}

export function createExterior(): Exterior {
  const group = new THREE.Group()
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
  const panel = keep(new THREE.MeshStandardMaterial({ map: cells, roughness: 0.32, metalness: 0.35, side: THREE.DoubleSide }))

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

  // --- Truss with two pairs of solar wings, far off to the left -------------------------------
  const wings: THREE.Group[] = []
  {
    const truss = new THREE.Group()
    truss.position.set(-9.5, 5.4, -23)
    truss.rotation.set(0.12, 0.5, -0.1)
    group.add(truss)
    const half = 9
    const corner = 0.55
    const struts: [THREE.Vector3, THREE.Vector3][] = []
    for (const [y, z] of [[corner, corner], [corner, -corner], [-corner, corner], [-corner, -corner]] as const) struts.push([v(-half, y, z), v(half, y, z)])
    for (let x = -half; x < half; x += 1.5) {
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

    const sheet = new THREE.PlaneGeometry(2.3, 10.5, 1, 1)
    const sheetUv = sheet.getAttribute('uv')
    for (let i = 0; i < sheetUv.count; i++) sheetUv.setY(i, sheetUv.getY(i) * 1.2)
    keep(sheet)
    for (const x of [-7.6, -2.4, 6.8]) {
      const wing = new THREE.Group()
      wing.position.x = x
      truss.add(wing)
      wings.push(wing)
      for (const up of [1, -1]) {
        for (const side of [1, -1]) {
          const blanketMesh = new THREE.Mesh(sheet, panel)
          blanketMesh.position.set(side * 1.42, up * 6.6, 0)
          wing.add(blanketMesh)
          const bar = add(new THREE.BoxGeometry(2.4, 0.14, 0.1), gold, wing)
          bar.position.set(side * 1.42, up * 11.9, 0)
          const base = add(new THREE.BoxGeometry(2.4, 0.22, 0.2), plain, wing)
          base.position.set(side * 1.42, up * 1.3, 0)
        }
        tube(v(0, up * 0.5, 0), v(0, up * 12, 0), 0.11, gold, wing, 8)
      }
    }
    // Two white radiators stand edge-on between the wings.
    for (const x of [-5, 2.2]) {
      const radiator = add(new THREE.BoxGeometry(2.6, 5.2, 0.06), plain, truss)
      radiator.position.set(x, -3.2, 0.7)
      radiator.rotation.x = 0.5
    }
  }

  // --- A module overhead with a capsule docked to its end -------------------------------------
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
  }

  // --- The robotic arm, reaching in from the right to hold the spacewalker's foot plate --------
  const crew = new THREE.Group()
  let astronaut: Astronaut | null = null
  const arm = new THREE.Group()
  group.add(arm)
  const hand = v(0.42, -1.36, -6.9)
  {
    const shoulder = v(6.2, -3.6, -9.8)
    const elbow = v(3.9, 0.05, -8.2)
    const wrist = v(1.08, -1.62, -7.05)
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
  // A work light on the arm, so the spacewalker does not vanish at night.
  const work = new THREE.PointLight(0xfff0dc, 0, 5, 1.7)
  work.position.copy(hand).add(v(-0.9, 1.7, 1.5))
  group.add(work)

  return {
    group,
    setAstronaut(source) {
      astronaut = createAstronaut(source)
      crew.add(astronaut.model)
    },
    update(time, sun, daylight) {
      work.intensity = 5.5 * (1 - daylight)
      const t = time
      astronaut?.update(time)
      // Everything outside drifts by a hair, so the view is never frozen.
      crew.rotation.set(Math.sin(t * 0.21) * 0.035, -0.55 + Math.sin(t * 0.13) * 0.07, Math.sin(t * 0.17) * 0.03)
      arm.rotation.y = Math.sin(t * 0.08) * 0.0035
      // Solar wings turn about their masts to follow the sun, as far as they can.
      const toSun = Math.atan2(sun.x, sun.z) - 0.5
      for (const wing of wings) wing.rotation.y = Math.max(-0.95, Math.min(0.95, Math.atan(Math.tan(toSun)))) * 0.8 + 0.25
    },
    dispose() {
      astronaut?.dispose()
      for (const d of disposables) d.dispose()
    },
  }
}
