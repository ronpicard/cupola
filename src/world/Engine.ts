/**
 * Owns the renderer and the frame loop. Each frame: ask where the viewer's eye is, skew the camera
 * so the screen acts as a window, move the station along its orbit, then draw the inside, the
 * outside and the glow.
 */

import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'

import { screenInWorld, windowFrustum, type Size, type Vec3 } from '../parallax/projection.ts'
import { OPENING, OUTER, PANE_Z } from './cabin.ts'
import { createCupola } from './cupola.ts'
import { createEarth } from './earth.ts'
import { createExterior } from './exterior.ts'
import { createInterior } from './interior.ts'
import { createFloaters } from './floaters.ts'
import { nudge, step, type Body, type Held, type Room } from './floatPhysics.ts'
import { hitEarth, latLon, momentAt, orbitAt, scale, spaceAhead, sunlightAt, swing, type OrbitMoment, type OrbitState } from './orbit.ts'
import { placeName } from './places.ts'
import { FrameWatch, QUALITY } from './quality.ts'
import { RESTING, outlookFrom, type Outlook, type Stance } from './viewpoint.ts'

// Thin sunlit edges against black space are far brighter than the screen can show, and averaging
// them shimmers. Capping surface brightness calms them; the sun itself is drawn separately.
THREE.ShaderChunk.opaque_fragment = `outgoingLight = min(outgoingLight, vec3(2.6));\n${THREE.ShaderChunk.opaque_fragment}`

const NEAR = 0.04
const FAR = 200
const MAX_FRAME_SECONDS = 1 / 15
/** Something held stays at least this far in front of the viewer. */
const REACH = 0.3
/** Seconds for one trip round the Earth. The real station takes 92 minutes. */
export const LAP_SECONDS = 540

export type EngineReport = { place: string; moment: OrbitMoment; lap: number }

export type EngineOptions = {
  startLap: number
  /** Index into QUALITY, or null to choose and adapt. */
  quality: number | null
  touch: boolean
  /** Where the viewer is, for the frame at `now`. */
  stance(now: number, dt: number, screen: Size): Readonly<Stance>
  onReport(report: EngineReport): void
  onBump(strength: number): void
}

const FINAL_FRAGMENT = /* glsl */ `
uniform sampler2D uScene;
uniform sampler2D uGlow;
uniform float uExposure;
uniform float uTime;
varying vec2 vUv;

// ACES filmic curve, as fitted by Stephen Hill.
const mat3 ACES_IN = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
const mat3 ACES_OUT = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec3 c = (texture2D(uScene, vUv).rgb + texture2D(uGlow, vUv).rgb) * uExposure;
  vec2 q = vUv - 0.5;
  c *= 1.0 - dot(q, q) * 0.38;
  c = ACES_IN * c;
  vec3 a = c * (c + 0.0245786) - 0.000090537;
  vec3 b = c * (0.983729 * c + 0.4329510) + 0.238081;
  c = clamp(ACES_OUT * (a / b), 0.0, 1.0);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  // A grain of noise hides banding in the dark gradients of the sky.
  float n = hash(gl_FragCoord.xy + fract(uTime) * 91.7) + hash(gl_FragCoord.yx + fract(uTime) * 37.1) - 1.0;
  gl_FragColor = vec4(c + n / 255.0 * 1.2, 1.0);
}
`

export class Engine {
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera()
  private readonly options: EngineOptions
  private readonly canvas: HTMLCanvasElement

  private readonly cupola = createCupola()
  private readonly interior = createInterior()
  private readonly exterior = createExterior()
  private readonly floaters
  private readonly earth

  private readonly sun = new THREE.DirectionalLight(0xffffff, 0)
  private readonly shine = new THREE.HemisphereLight(0x9cc0ff, 0x6b6256, 0)
  private readonly lamp = new THREE.SpotLight(0xffdfb8, 0, 5.6, 0.62, 0.5, 1.6)
  private readonly fill = new THREE.PointLight(0xbfd2ff, 0, 4.2, 1.6)
  private environment: THREE.WebGLRenderTarget | null = null

  private readonly target: THREE.WebGLRenderTarget
  private readonly behind: THREE.WebGLRenderTarget
  private readonly bloom: UnrealBloomPass
  /** The picture at one pixel per CSS pixel, for the glow to work from. */
  private readonly small: THREE.WebGLRenderTarget
  private readonly shrink: FullScreenQuad
  private readonly final: FullScreenQuad
  private readonly finalMaterial: THREE.ShaderMaterial

  private quality: number
  private readonly adaptive: boolean
  private readonly watch = new FrameWatch()
  private viewport: Size = { width: 1, height: 1 }
  private screen: Size = { width: 2, height: 1.2 }
  private outlook: Outlook = outlookFrom(RESTING, this.screen)
  private exposure = 1
  private lapValue: number
  private lapTarget: number | null = null
  private running = true
  private frame = 0
  private previous = 0
  private started = 0
  private sinceReport = 1
  private lastReport = ''
  private readonly resize: ResizeObserver

  /** Whether the station keeps moving along its orbit. */
  moving = true

  private held: Held | null = null
  /** How far ahead of the viewer the held thing is. */
  private heldAhead = 0
  /** Where the pointer last was while holding something, in page pixels. */
  private grip = { clientX: 0, clientY: 0 }
  private press: { x: number; y: number; time: number; body: Body; hit: Vec3 } | null = null
  private readonly raycaster = new THREE.Raycaster()

  constructor(canvas: HTMLCanvasElement, options: EngineOptions) {
    this.canvas = canvas
    this.options = options
    this.lapValue = options.startLap
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false, depth: false })
    this.renderer.toneMapping = THREE.NoToneMapping
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.autoClear = false
    this.adaptive = options.quality === null
    this.quality = options.quality ?? (options.touch ? 1 : 0)

    this.floaters = createFloaters()
    this.earth = createEarth(this.renderer, options.touch ? 11 : 16)
    this.camera.matrixAutoUpdate = true

    this.scene.add(this.cupola.group, this.interior.group, this.exterior.group, this.floaters.group, ...this.floaters.water, ...this.earth.objects)
    this.addLights()

    const float = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter } as const
    this.target = new THREE.WebGLRenderTarget(4, 4, { ...float, samples: QUALITY[this.quality]!.samples, resolveDepthBuffer: false })
    this.behind = new THREE.WebGLRenderTarget(4, 4, float)
    this.small = new THREE.WebGLRenderTarget(4, 4, { ...float, depthBuffer: false })
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.26, 0.6, 1.7)
    this.finalMaterial = new THREE.ShaderMaterial({
      uniforms: { uScene: { value: this.target.texture }, uGlow: { value: null }, uExposure: { value: 1 }, uTime: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: FINAL_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    })
    this.final = new FullScreenQuad(this.finalMaterial)
    this.shrink = new FullScreenQuad(new THREE.MeshBasicMaterial({ map: this.target.texture, depthTest: false, depthWrite: false, toneMapped: false }))

    this.resize = new ResizeObserver(() => this.layout())
    this.resize.observe(canvas)
    this.layout()

    canvas.addEventListener('pointerdown', this.onDown)
    canvas.addEventListener('pointermove', this.onMove)
    window.addEventListener('pointerup', this.onUp)
    window.addEventListener('pointercancel', this.onUp)
  }

  private addLights(): void {
    this.sun.castShadow = true
    const size = QUALITY[this.quality]!.shadowSize
    this.sun.shadow.mapSize.set(size, size)
    this.sun.shadow.bias = -0.0004
    this.sun.shadow.normalBias = 0.006
    this.sun.shadow.radius = 2.2
    const s = this.sun.shadow.camera
    s.left = s.bottom = -1.75
    s.right = s.top = 1.75
    s.near = 0.1
    s.far = 9
    this.sun.target.position.set(0, 0, -0.4)
    this.shine.position.set(0, -0.45, -1)
    // The cabin lamp is over the viewer's left shoulder, so floating things throw shadows ahead of them.
    this.lamp.position.set(-1.15, 1.55, 2.3)
    this.lamp.target.position.set(0, 0, -0.9)
    this.lamp.castShadow = true
    this.lamp.shadow.mapSize.set(size, size)
    this.lamp.shadow.camera.near = 1
    this.lamp.shadow.camera.far = 6
    this.lamp.shadow.bias = -0.0006
    this.lamp.shadow.normalBias = 0.01
    this.lamp.shadow.radius = 4
    this.fill.position.set(1.7, -0.6, 1.6)
    this.scene.add(this.sun, this.sun.target, this.shine, this.lamp, this.lamp.target, this.fill)

    // Reflections come from a simple cabin: two soft lamps behind the viewer and the blue Earth ahead.
    const room = new THREE.Scene()
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: number, power: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }))
      m.position.set(x, y, z)
      room.add(m)
    }
    box(14, 14, 14, 0, 0, 0, 0x2a2824, 0.5)
    box(3.4, 0.5, 0.2, -1.6, 4.2, 4.4, 0xffe9cc, 13)
    box(3.4, 0.5, 0.2, 2.4, 4.6, 2.2, 0xffe9cc, 9)
    box(0.5, 3, 0.2, 5, 0, 4, 0xc9dbff, 5)
    box(9, 4.5, 0.2, 0, -3, -6, 0x5e8fd8, 1.5)
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.environment = pmrem.fromScene(room, 0.03)
    pmrem.dispose()
    room.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose()
        ;(o.material as THREE.Material).dispose()
      }
    })
    this.scene.environment = this.environment.texture
  }

  /** Loads what the first picture needs. The sharper maps follow on their own. */
  async load(): Promise<void> {
    const models = this.loadModels().catch((error: unknown) => console.warn('Some models did not load:', error))
    await Promise.all([this.earth.load(), models])
    this.renderer.compile(this.scene, this.camera)
    void this.earth.sharpen(QUALITY[this.quality]!.maps).catch((error: unknown) => console.warn('Sharper maps did not load:', error))
  }

  private async loadModels(): Promise<void> {
    const loader = new GLTFLoader()
    const base = import.meta.env.BASE_URL
    const fit = (object: THREE.Object3D, height: number) => {
      const box = new THREE.Box3().setFromObject(object)
      const size = box.getSize(new THREE.Vector3())
      const centre = box.getCenter(new THREE.Vector3())
      const s = height / Math.max(size.x, size.y, size.z)
      object.position.sub(centre).multiplyScalar(s)
      object.scale.multiplyScalar(s)
      const holder = new THREE.Group()
      holder.add(object)
      return holder
    }
    const [astronaut, tool] = await Promise.all([loader.loadAsync(`${base}models/astronaut.glb`), loader.loadAsync(`${base}models/power-tool.glb`)])
    if (!this.running) return
    this.exterior.setAstronaut(astronaut.scene)
    const drill = fit(tool.scene, 0.25)
    drill.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true
    })
    this.floaters.setTool(drill)
  }

  start(): void {
    this.previous = this.started = performance.now()
    this.frame = requestAnimationFrame(this.tick)
  }

  get lap(): number {
    return this.lapValue
  }

  /** Glides to a place in the current lap. `fraction` runs 0 to 1 from sunrise to sunrise. */
  seek(fraction: number, instant = false): void {
    const base = Math.floor(this.lapValue)
    if (instant) {
      this.lapValue = base + fraction
      this.lapTarget = null
      return
    }
    // Go the short way round.
    let to = base + fraction
    if (to - this.lapValue > 0.5) to -= 1
    if (to - this.lapValue < -0.5) to += 1
    this.lapTarget = to
  }

  private layout(): void {
    const width = Math.max(1, this.canvas.clientWidth)
    const height = Math.max(1, this.canvas.clientHeight)
    this.viewport = { width, height }
    this.screen = screenInWorld(this.viewport)
    this.floaters.arrange(outlookFrom(RESTING, this.screen))
    const q = QUALITY[this.quality]!
    const ratio = Math.min(window.devicePixelRatio || 1, q.pixelRatio)
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(width, height, false)
    const w = Math.round(width * ratio)
    const h = Math.round(height * ratio)
    if (this.target.samples !== q.samples) {
      this.target.samples = q.samples
      this.target.dispose()
    }
    this.target.setSize(w, h)
    this.behind.setSize(Math.round(w * 0.42), Math.round(h * 0.42))
    // Sized by the page rather than the screen's own pixels, so the glow looks as wide on every screen.
    this.small.setSize(width, height)
    this.bloom.setSize(width, height)
    this.finalMaterial.uniforms.uGlow!.value = q.bloom ? this.bloom.renderTargetsHorizontal[0]!.texture : null
  }

  private stepDown(): void {
    if (!this.adaptive || this.quality >= QUALITY.length - 1) return
    this.quality++
    const size = QUALITY[this.quality]!.shadowSize
    for (const { shadow } of [this.sun, this.lamp]) {
      if (shadow.mapSize.x === size) continue
      shadow.mapSize.set(size, size)
      shadow.map?.dispose()
      shadow.map = null
    }
    this.layout()
  }

  private readonly tick = (now: number): void => {
    if (!this.running) return
    this.frame = requestAnimationFrame(this.tick)
    const elapsed = (now - this.previous) / 1000
    this.previous = now
    if (elapsed <= 0) return
    if (this.watch.frame(elapsed, this.quality)) this.stepDown()
    this.draw(now, Math.min(elapsed, MAX_FRAME_SECONDS))
  }

  private draw(now: number, dt: number): void {
    const time = (now - this.started) / 1000

    if (this.lapTarget !== null) {
      const gap = this.lapTarget - this.lapValue
      this.lapValue += gap * (1 - Math.exp(-dt / 0.55))
      if (Math.abs(gap) < 0.0004) this.lapTarget = null
    } else if (this.moving) this.lapValue += dt / LAP_SECONDS
    const orbit = orbitAt(this.lapValue)

    const stance = this.options.stance(now, dt, this.screen)
    this.aim(stance)
    const seen = swing(orbit, this.outlook.facing)
    this.light(orbit, dt)
    this.earth.update(orbit, seen, this.spaceIn(seen), this.camera, time, this.renderer.getPixelRatio())
    this.simulate(time, dt)
    this.exterior.update(time, orbit.sunInWindow, this.earth.daylight)

    const { renderer, scene, camera } = this
    // Once at low resolution without the droplets, for them to bend, then for real. The sharp
    // picture is drawn in one go: every return to it costs as much as smoothing all its edges again.
    const { water } = this.floaters
    for (const drop of water) drop.visible = false
    renderer.setRenderTarget(this.behind)
    renderer.clear()
    renderer.render(scene, camera)
    renderer.shadowMap.autoUpdate = false
    for (const drop of water) {
      drop.visible = true
      drop.material.uniforms.uScene!.value = this.behind.texture
    }
    renderer.setRenderTarget(this.target)
    renderer.clear()
    renderer.render(scene, camera)
    renderer.shadowMap.autoUpdate = true
    if (QUALITY[this.quality]!.bloom) {
      renderer.setRenderTarget(this.small)
      this.shrink.render(renderer)
      this.bloom.render(renderer, this.small, this.small, dt, false)
    }

    this.finalMaterial.uniforms.uExposure!.value = this.exposure
    this.finalMaterial.uniforms.uTime!.value = time
    renderer.setRenderTarget(null)
    this.final.render(renderer)

    this.sinceReport += dt
    if (this.sinceReport > 0.25) {
      this.sinceReport = 0
      const middle = hitEarth(orbit.position, scale(orbit.back, -1))
      const { lat, lon } = middle ? latLon(middle) : { lat: 0, lon: 0 }
      const report = { place: placeName(lat, lon), moment: momentAt(this.lapValue), lap: this.lapValue }
      const key = `${report.place}|${report.moment}|${(((this.lapValue % 1) + 1) % 1).toFixed(3)}`
      if (key !== this.lastReport) {
        this.lastReport = key
        this.options.onReport(report)
      }
    }
  }

  /**
   * The heart of it: put the camera at the viewer's eye and skew the view through the screen. When
   * the head turns, the screen comes round with it, so the whole station moves across it as one.
   */
  private aim(stance: Readonly<Stance>): void {
    this.outlook = outlookFrom(stance, this.screen)
    const { eye, facing, seat, pane } = this.outlook
    const f = windowFrustum(seat, pane, NEAR)
    const [right, up, back] = [facing.right, facing.up, facing.back].map((axis) => new THREE.Vector3(...axis)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3]
    this.camera.position.set(eye.x, eye.y, eye.z)
    this.camera.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, back))
    this.camera.projectionMatrix.makePerspective(f.left, f.right, f.top, f.bottom, NEAR, FAR)
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert()
    this.camera.updateMatrixWorld()
  }

  /** How much of the view is empty space, going by what is behind the middle of the screen. */
  private spaceIn({ position, right, up, back }: OrbitState): number {
    const { seat } = this.outlook
    const gaze = new THREE.Vector3(-seat.x, -seat.y, -seat.z).normalize()
    const at = (i: 0 | 1 | 2) => right[i] * gaze.x + up[i] * gaze.y + back[i] * gaze.z
    return spaceAhead(position, [at(0), at(1), at(2)])
  }

  private light(orbit: ReturnType<typeof orbitAt>, dt: number): void {
    const lit = sunlightAt(orbit)
    const [x, y, z] = orbit.sunInWindow
    this.sun.position.set(x, y, z).multiplyScalar(4.5).add(this.sun.target.position)
    this.sun.intensity = 6.2 * lit
    // Sunlight that grazes the atmosphere arrives orange.
    this.sun.color.setRGB(1, 0.55 + 0.41 * lit, 0.25 + 0.65 * lit)
    const day = this.earth.daylight
    this.shine.intensity = 0.05 + day * 2.1
    this.lamp.intensity = 17 - day * 5
    this.fill.intensity = 1.5
    this.scene.environmentIntensity = 0.34 + day * 0.22
    const sunDir = new THREE.Vector3(x, y, z)
    this.cupola.setGlass(sunDir, lit * 1.3)
    for (const drop of this.floaters.water) {
      ;(drop.material.uniforms.uSun!.value as THREE.Vector3).copy(sunDir)
      ;(drop.material.uniforms.uSunColor!.value as THREE.Color).copy(this.sun.color).multiplyScalar(lit)
    }
    // Like an eye adjusting: open up at night, close down over bright cloud.
    const wanted = 1.25 - day * 0.62
    this.exposure += (wanted - this.exposure) * (1 - Math.exp(-dt / 0.6))
  }

  private readonly room: Room = {
    minZ: PANE_Z + 0.02,
    maxZ: 0.82,
    radiusAt: (z) => {
      if (z < -0.08) return Math.max(0.5 + (z + 0.95) * 0.7, OPENING)
      // Past the windows the module opens out, and the viewer can turn to see what drifted there.
      return OUTER
    },
  }

  private simulate(time: number, dt: number): void {
    this.carry()
    const { bodies } = this.floaters
    const steps = dt > 1 / 45 ? 2 : 1
    for (let i = 0; i < steps; i++) step(bodies, this.room, this.held, time, dt / steps, this.outlook.eye)
    this.floaters.sync(time)
  }

  // --- Poking things ---------------------------------------------------------------------------

  private aimRay(event: { clientX: number; clientY: number }): void {
    const rect = this.canvas.getBoundingClientRect()
    // A point on the screen is the same point in the world, so the ray is simply eye to finger.
    const { seat, pane } = this.outlook
    const x = ((event.clientX - rect.left) / rect.width - 0.5) * pane.width
    const y = (0.5 - (event.clientY - rect.top) / rect.height) * pane.height
    const direction = new THREE.Vector3(x - seat.x, y - seat.y, -seat.z).normalize().applyQuaternion(this.camera.quaternion)
    this.raycaster.set(this.camera.position, direction)
    this.raycaster.near = 0
    this.raycaster.far = 6
  }

  private pick(event: PointerEvent): { body: Body; hit: THREE.Vector3 } | null {
    this.aimRay(event)
    const first = this.raycaster.intersectObjects(this.floaters.pickables, true)[0]
    if (first) {
      const body = this.floaters.bodyOf(first.object, first.instanceId)
      if (body) return { body, hit: first.point }
    }
    // Small things are hard to hit exactly, on a phone above all: accept a near miss.
    const slack = event.pointerType === 'mouse' ? 0.012 : 0.035
    const ray = this.raycaster.ray
    let best: { body: Body; hit: THREE.Vector3 } | null = null
    let nearest = Infinity
    for (const body of this.floaters.bodies) {
      const p = new THREE.Vector3(body.position.x, body.position.y, body.position.z)
      const gap = ray.distanceToPoint(p) - Math.min(body.radius, 0.05)
      const distance = p.distanceTo(ray.origin)
      if (gap < slack && distance < nearest) {
        nearest = distance
        best = { body, hit: ray.closestPointToPoint(p, new THREE.Vector3()) }
      }
    }
    return best
  }

  private readonly onDown = (event: PointerEvent): void => {
    if (event.button !== 0 || this.held) return
    const found = this.pick(event)
    if (!found) return
    const { body, hit } = found
    this.press = { x: event.clientX, y: event.clientY, time: performance.now(), body, hit: { x: hit.x, y: hit.y, z: hit.z } }
    this.heldAhead = this.camera.worldToLocal(new THREE.Vector3(body.position.x, body.position.y, body.position.z)).z * -1
    this.held = { body, target: { ...body.position } }
    this.grip = { clientX: event.clientX, clientY: event.clientY }
    this.canvas.setPointerCapture(event.pointerId)
    this.canvas.style.cursor = 'grabbing'
    event.stopPropagation()
  }

  private readonly onMove = (event: PointerEvent): void => {
    if (!this.held) {
      if (event.pointerType === 'mouse') this.canvas.style.cursor = this.pick(event) ? 'grab' : ''
      return
    }
    this.grip = { clientX: event.clientX, clientY: event.clientY }
  }

  /** Keeps what is held under the pointer, whether the pointer or the viewer moved. */
  private carry(): void {
    if (!this.held) return
    this.aimRay(this.grip)
    const { origin, direction } = this.raycaster.ray
    const forward = this.camera.getWorldDirection(new THREE.Vector3())
    const reach = Math.max(this.heldAhead, REACH) / Math.max(direction.dot(forward), 0.2)
    // It goes with the viewer until it meets the glass.
    const { minZ } = this.room
    const toGlass = direction.z < 0 ? (minZ + this.held.body.radius - origin.z) / direction.z : Infinity
    Object.assign(this.held.target, origin.clone().addScaledVector(direction, Math.min(reach, toGlass)))
  }

  private letGo(): void {
    this.held = null
    this.press = null
    this.canvas.style.cursor = ''
  }

  private readonly onUp = (event: PointerEvent): void => {
    if (!this.held || !this.press) return
    const { body, hit, x, y, time } = this.press
    const quick = performance.now() - time < 260 && Math.hypot(event.clientX - x, event.clientY - y) < 7
    this.letGo()
    if (quick) {
      const d = this.raycaster.ray.direction
      nudge(body, hit, { x: d.x, y: d.y, z: d.z }, 0.42)
      this.options.onBump(0.5)
    } else this.options.onBump(Math.min(1, Math.hypot(body.velocity.x, body.velocity.y) * 0.8))
  }

  /** True while the pointer has hold of something, so it should not also steer the view. */
  get holding(): boolean {
    return this.held !== null
  }

  dispose(): void {
    this.running = false
    cancelAnimationFrame(this.frame)
    this.resize.disconnect()
    this.canvas.removeEventListener('pointerdown', this.onDown)
    this.canvas.removeEventListener('pointermove', this.onMove)
    window.removeEventListener('pointerup', this.onUp)
    window.removeEventListener('pointercancel', this.onUp)
    this.cupola.dispose()
    this.interior.dispose()
    this.exterior.dispose()
    this.floaters.dispose()
    this.earth.dispose()
    this.environment?.dispose()
    this.target.dispose()
    this.behind.dispose()
    this.small.dispose()
    ;(this.shrink.material as THREE.Material).dispose()
    this.shrink.dispose()
    this.bloom.dispose()
    this.final.dispose()
    this.finalMaterial.dispose()
    this.sun.dispose()
    this.lamp.dispose()
    this.renderer.dispose()
  }
}
