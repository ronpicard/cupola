/** Loads the maps and feeds the sky pass: the Earth, its atmosphere, the sun and the stars. */

import * as THREE from 'three'
import type { OrbitState, V3 } from './orbit.ts'
import { ALTITUDE, add, dot, hitEarth, scale } from './orbit.ts'
import { EARTH_FRAGMENT, EARTH_VERTEX, STAR_FRAGMENT, STAR_VERTEX } from './earthShader.ts'
import { createNoiseTexture } from './textures.ts'

export type MapSize = '2k' | '4k' | '8k'
type MapName = 'day' | 'night' | 'clouds'

const asset = (path: string) => `${import.meta.env.BASE_URL}${path}`

export type Earth = {
  /** Add to the main scene; draws behind everything. */
  objects: THREE.Object3D[]
  /**
   * `seen` is `state` swung round to where the viewer looks. The light goes by `state`, so it holds steady.
   * `space` is how much of the view has turned to empty space, from 0 to 1.
   */
  update(state: OrbitState, seen: OrbitState, space: number, camera: THREE.PerspectiveCamera, time: number, pixelScale: number): void
  /** 0 to 1: how bright the ground in view is. Drives exposure and light coming in. */
  daylight: number
  /** Loads the starter maps, then resolves. */
  load(): Promise<void>
  /** Swaps in sharper maps when they arrive. */
  sharpen(size: MapSize): Promise<void>
  dispose(): void
}

const STARS_BY_DAY = 0.8

function blackbody(bv: number): [number, number, number] {
  // Colour index to a soft tint: blue-white through white to amber.
  const t = Math.max(-0.3, Math.min(1.8, bv))
  if (t < 0.4) {
    const k = (0.4 - t) / 0.7
    return [1 - 0.32 * k, 1 - 0.16 * k, 1]
  }
  const k = (t - 0.4) / 1.4
  return [1, 1 - 0.3 * k, 1 - 0.62 * k]
}

export function createEarth(renderer: THREE.WebGLRenderer, viewSteps: number): Earth {
  const loader = new THREE.TextureLoader()
  const maxSize = renderer.capabilities.maxTextureSize
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
  const pixel = (value: number) => {
    const t = new THREE.DataTexture(new Uint8Array([value, value, value, 255]), 1, 1)
    t.needsUpdate = true
    return t
  }
  const noise = createNoiseTexture()
  const uniforms = {
    uInverseProjection: { value: new THREE.Matrix4() },
    uWindowToEarth: { value: new THREE.Matrix3() },
    uOrigin: { value: new THREE.Vector3() },
    uSun: { value: new THREE.Vector3() },
    uEarthAngle: { value: 0 },
    uTime: { value: 0 },
    uStars: { value: 1 },
    uCityLights: { value: 1 },
    uAurora: { value: 1 },
    uDay: { value: pixel(20) as THREE.Texture },
    uNight: { value: pixel(0) as THREE.Texture },
    uClouds: { value: pixel(0) as THREE.Texture },
    uMilkyWay: { value: pixel(0) as THREE.Texture },
    uNoise: { value: noise },
  }
  const triangle = new THREE.BufferGeometry()
  triangle.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
  const material = new THREE.ShaderMaterial({
    vertexShader: EARTH_VERTEX,
    fragmentShader: EARTH_FRAGMENT,
    uniforms,
    defines: { VIEW_STEPS: viewSteps },
    depthWrite: false,
    depthFunc: THREE.LessEqualDepth,
    toneMapped: false,
  })
  const planet = new THREE.Mesh(triangle, material)
  planet.frustumCulled = false
  // Opaque so the water droplets can refract it, but last so the station hides what it covers.
  planet.renderOrder = 100

  const starUniforms = {
    uSkyToWindow: { value: new THREE.Matrix3() },
    uOriginWindow: { value: new THREE.Vector3() },
    uPixelScale: { value: 1 },
    uStars: uniforms.uStars,
  }
  const starMaterial = new THREE.ShaderMaterial({
    vertexShader: STAR_VERTEX,
    fragmentShader: STAR_FRAGMENT,
    uniforms: starUniforms,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  })
  const starGeometry = new THREE.BufferGeometry()
  starGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3))
  starGeometry.setAttribute('aMagnitude', new THREE.BufferAttribute(new Float32Array([20]), 1))
  starGeometry.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(3), 3))
  const stars = new THREE.Points(starGeometry, starMaterial)
  stars.frustumCulled = false
  stars.renderOrder = 101

  let disposed = false

  async function loadMap(name: MapName, size: MapSize): Promise<void> {
    const texture = await loader.loadAsync(asset(`earth/${name}-${size}.webp`))
    if (disposed) return texture.dispose()
    texture.wrapS = THREE.RepeatWrapping
    texture.anisotropy = anisotropy
    if (name === 'day') texture.colorSpace = THREE.SRGBColorSpace
    // One channel is enough for these and takes a quarter of the memory.
    else texture.format = THREE.RedFormat
    // Upload now, while nothing is animating, rather than mid-glance.
    renderer.initTexture(texture)
    const slot = name === 'day' ? uniforms.uDay : name === 'night' ? uniforms.uNight : uniforms.uClouds
    const old = slot.value
    slot.value = texture
    old.dispose()
  }

  async function loadStars(): Promise<void> {
    const response = await fetch(asset('sky/stars.bin'))
    if (!response.ok) throw new Error(`Star catalogue failed to load (${response.status})`)
    const data = new DataView(await response.arrayBuffer())
    const count = data.byteLength / 8
    const position = new Float32Array(count * 3)
    const magnitude = new Float32Array(count)
    const color = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      const ra = (data.getUint16(i * 8, true) / 100) * (Math.PI / 180)
      const dec = (data.getInt16(i * 8 + 2, true) / 300) * (Math.PI / 180)
      position.set([Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)], i * 3)
      magnitude[i] = data.getInt16(i * 8 + 4, true) / 1000
      color.set(blackbody(data.getInt16(i * 8 + 6, true) / 1000), i * 3)
    }
    if (disposed) return
    starGeometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
    starGeometry.setAttribute('aMagnitude', new THREE.BufferAttribute(magnitude, 1))
    starGeometry.setAttribute('aColor', new THREE.BufferAttribute(color, 3))
  }

  async function loadMilkyWay(): Promise<void> {
    const texture = await loader.loadAsync(asset('sky/milky-way.webp'))
    if (disposed) return texture.dispose()
    texture.wrapS = THREE.RepeatWrapping
    texture.colorSpace = THREE.SRGBColorSpace
    uniforms.uMilkyWay.value.dispose()
    uniforms.uMilkyWay.value = texture
  }

  const earth: Earth = {
    objects: [planet, stars],
    daylight: 0,
    update(state, seen, space, camera, time, pixelScale) {
      uniforms.uInverseProjection.value.copy(camera.projectionMatrixInverse)
      const { right: r, up: u, back: k } = seen
      uniforms.uWindowToEarth.value.set(r[0], u[0], k[0], r[1], u[1], k[1], r[2], u[2], k[2])
      uniforms.uOrigin.value.set(...(state.position as [number, number, number]))
      uniforms.uSun.value.set(...(state.sun as [number, number, number]))
      uniforms.uEarthAngle.value = state.earthAngle
      uniforms.uTime.value = time

      // Brightness of the patch of ground below the middle of the window and just beyond it.
      const ahead: V3 = scale(state.back, -1)
      const below = add(ahead, scale(state.up, -0.3))
      const n = Math.hypot(...below)
      const near = hitEarth(state.position, scale(below, 1 / n))
      const far = hitEarth(state.position, ahead)
      const lit = (p: V3 | null) => (p ? Math.max(0, Math.min(1, (dot(p, state.sun) + 0.06) / 0.5)) : 0)
      earth.daylight = (lit(near) + lit(far)) / 2

      // Stars drown in the glare of the lit ground, until the viewer looks away from it.
      uniforms.uStars.value = Math.max(space * STARS_BY_DAY, 1 - earth.daylight * 5)
      uniforms.uCityLights.value = 1
      uniforms.uAurora.value = 1

      const c = Math.cos(state.earthAngle)
      const s = Math.sin(state.earthAngle)
      // Window axes expressed in the sky frame are the rows that take a sky direction to the window.
      const row = (v: V3): V3 => [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]]
      const [a, b, d] = [row(r), row(u), row(k)]
      starUniforms.uSkyToWindow.value.set(a[0], a[1], a[2], b[0], b[1], b[2], d[0], d[1], d[2])
      const o = state.position
      starUniforms.uOriginWindow.value.set(dot(o, r), dot(o, u), dot(o, k))
      starUniforms.uPixelScale.value = pixelScale
    },
    async load() {
      await Promise.all([loadMap('day', '2k'), loadMap('night', '2k'), loadMap('clouds', '2k'), loadStars(), loadMilkyWay()])
    },
    async sharpen(size) {
      const fits = size === '8k' && maxSize < 8192 ? '4k' : size
      if (fits === '2k') return
      await Promise.all([loadMap('day', fits), loadMap('clouds', fits), loadMap('night', fits)])
    },
    dispose() {
      disposed = true
      for (const t of [uniforms.uDay, uniforms.uNight, uniforms.uClouds, uniforms.uMilkyWay]) t.value.dispose()
      noise.dispose()
      triangle.dispose()
      material.dispose()
      starGeometry.dispose()
      starMaterial.dispose()
    },
  }
  return earth
}

export { ALTITUDE }
