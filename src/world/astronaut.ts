/**
 * Brings NASA's rigid astronaut model to life. The model has no skeleton, so the arms are bent in
 * the vertex shader: points past each shoulder turn about it, and points past the elbow turn again.
 */

import * as THREE from 'three'

/** Standing height in world units, before the arms move. */
export const ASTRONAUT_HEIGHT = 2.05

const BEND = /* glsl */ `
uniform vec2 uUpperArm;
uniform vec2 uForearm;
const vec2 SHOULDER = vec2(0.30, 0.545);
const float ELBOW = 0.60;
vec2 turnAbout(vec2 p, vec2 pivot, float angle) {
  vec2 d = p - pivot;
  float c = cos(angle);
  float s = sin(angle);
  return pivot + vec2(d.x * c - d.y * s, d.x * s + d.y * c);
}
/* Bends in the plane of the body. xy is a point when isPoint is 1 and a direction when it is 0. */
vec2 bendArm(vec2 p, vec2 rest, float isPoint) {
  float side = rest.x < 0.0 ? -1.0 : 1.0;
  // Legs and hips reach just as far sideways, so only bend what sits at arm height.
  float out_ = abs(rest.x) * step(0.2, rest.y);
  float upper = (side < 0.0 ? uUpperArm.x : uUpperArm.y) * side * smoothstep(0.23, 0.38, out_);
  float fore = (side < 0.0 ? uForearm.x : uForearm.y) * side * smoothstep(0.52, 0.68, out_);
  p = turnAbout(p, vec2(side * ELBOW, SHOULDER.y) * isPoint, fore);
  return turnAbout(p, vec2(side * SHOULDER.x, SHOULDER.y) * isPoint, upper);
}
`

export type Astronaut = { model: THREE.Group; update(time: number): void; dispose(): void }

/** Flattens the loaded model into plain geometry, standing upright and centred on the origin. */
export function createAstronaut(source: THREE.Object3D): Astronaut {
  source.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(source)
  const centre = box.getCenter(new THREE.Vector3())
  const s = ASTRONAUT_HEIGHT / (box.max.y - box.min.y)
  const place = new THREE.Matrix4().makeScale(s, s, s).multiply(new THREE.Matrix4().makeTranslation(-centre.x, -centre.y, -centre.z))
  const uniforms = { uUpperArm: { value: new THREE.Vector2() }, uForearm: { value: new THREE.Vector2() } }
  const model = new THREE.Group()
  const disposables: { dispose(): void }[] = []

  source.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    const from = node.geometry as THREE.BufferGeometry
    const geometry = new THREE.BufferGeometry()
    geometry.setIndex(from.getIndex())
    for (const name of ['position', 'normal', 'uv'] as const) {
      const attribute = from.getAttribute(name)
      if (!attribute) continue
      // The file stores compact integers; the bend needs real distances.
      const values = new Float32Array(attribute.count * attribute.itemSize)
      for (let i = 0; i < attribute.count; i++) for (let k = 0; k < attribute.itemSize; k++) values[i * attribute.itemSize + k] = attribute.getComponent(i, k)
      geometry.setAttribute(name, new THREE.BufferAttribute(values, attribute.itemSize))
    }
    geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(place, node.matrixWorld))

    const original = node.material as THREE.MeshStandardMaterial
    const visor = original.name === 'astnt1_2'
    const material = visor
      ? new THREE.MeshPhysicalMaterial({ color: 0xffb347, metalness: 1, roughness: 0.12, clearcoat: 1, envMapIntensity: 2.4 })
      : new THREE.MeshStandardMaterial({ color: 0xffffff, map: original.map, metalness: 0, roughness: 0.82 })
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${BEND}`)
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal.xy = bendArm(objectNormal.xy, position.xy, 0.0);')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.xy = bendArm(transformed.xy, position.xy, 1.0);')
    }
    const mesh = new THREE.Mesh(geometry, material)
    mesh.frustumCulled = false
    model.add(mesh)
    disposables.push(geometry, material)
    if (original.map) disposables.push(original.map)
  })

  return {
    model,
    update(time) {
      // A wave every so often, with a rest in between. Weightless arms float up on their own.
      const cycle = time % 13
      const raise = THREE.MathUtils.smoothstep(cycle, 1, 2.6) * (1 - THREE.MathUtils.smoothstep(cycle, 7.4, 9.4))
      const sway = Math.sin(time * 0.6)
      uniforms.uUpperArm.value.set(-0.62 + sway * 0.05 + raise * 0.95, -0.72 - sway * 0.04)
      uniforms.uForearm.value.set(0.5 + raise * (0.75 + Math.sin(time * 5.2) * 0.34), 0.62 + sway * 0.06)
    },
    dispose() {
      for (const d of disposables) d.dispose()
    },
  }
}
