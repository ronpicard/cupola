/**
 * Joins the pieces: the 3D engine asks this class where the viewer's eye is, and it answers from
 * the camera, the mouse or the phone's tilt. The page reads its state and calls its methods.
 */

import { HeadView, type HeadStatus } from './parallax/headView.ts'
import type { EyeEstimate } from './parallax/eyes.ts'
import { PointerView } from './parallax/pointerView.ts'
import { cmPerCssPixel, type Size, type Vec3 } from './parallax/projection.ts'
import { CameraError, type CameraProblem } from './tracking/camera.ts'
import { FaceTracker, type TrackerStage } from './tracking/faceTracker.ts'
import type { Options } from './ui/options.ts'
import type { Settings } from './ui/settings.ts'
import { CabinSound } from './ui/sound.ts'
import { Engine, type EngineReport } from './world/Engine.ts'
import type { Stance } from './world/viewpoint.ts'

export type ViewerState = {
  /** The first picture is ready to show. */
  ready: boolean
  /** The 3D view could not start at all. */
  broken: boolean
  /** How the visitor chose to look around, or null while the welcome card is up. */
  mode: 'camera' | 'pointer' | null
  /** What the camera is doing, or null when it is off. */
  camera: TrackerStage | null
  head: HeadStatus
  problem: CameraProblem | null
  /** The phone is reporting its tilt. */
  tilting: boolean
  sound: boolean
  report: EngineReport
}

type OrientationEventType = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<PermissionState> }

/** How long the viewer takes to float from the cabin up to the window. */
const ARRIVE_SECONDS = 3.2

const smooth = (t: number) => t * t * (3 - 2 * t)

export class Viewer {
  readonly touch: boolean
  state: ViewerState
  /** Set by the camera picture while it is on screen. */
  onEyes: ((eyes: EyeEstimate | null) => void) | null = null

  private readonly listeners = new Set<() => void>()
  private readonly canvas: HTMLCanvasElement
  private readonly video: HTMLVideoElement
  private readonly options: Options
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)')
  private readonly sound = new CabinSound()
  private readonly head = new HeadView()
  private readonly pointer = new PointerView()
  private readonly eye: Vec3 = { x: 0, y: 0, z: 1 }
  private readonly turn = { x: 0, y: 0, tilt: 0 }
  private engine: Engine | null = null
  private tracker: FaceTracker | null = null
  private settings: Settings
  /** 0 follows the pointer, 1 the head. It glides between them. */
  private follow = 0
  private sway = 1
  /** 0 is back in the cabin, 1 at the window. */
  private arrival = 0
  private wakeLock: WakeLockSentinel | null = null
  private disposed = false

  constructor(canvas: HTMLCanvasElement, video: HTMLVideoElement, options: Options, settings: Settings) {
    this.canvas = canvas
    this.video = video
    this.options = options
    this.settings = settings
    this.touch = matchMedia('(pointer: coarse)').matches
    this.state = {
      ready: false,
      broken: false,
      mode: null,
      camera: null,
      head: 'searching',
      problem: null,
      tilting: false,
      sound: false,
      report: { place: '', moment: 'Day', lap: options.start },
    }
    try {
      this.engine = new Engine(canvas, {
        startLap: options.start,
        quality: options.quality,
        touch: this.touch,
        stance: (now, dt, screen) => this.stanceAt(now, dt, screen),
        onReport: (report) => this.set({ report }),
        onBump: (strength) => this.sound.bump(strength),
      })
    } catch (error) {
      console.error('The 3D view could not start:', error)
      this.state.broken = true
      return
    }
    this.applySettings(settings)
    window.addEventListener('pointermove', this.onPointerMove)
    canvas.addEventListener('wheel', this.onWheel, { passive: false })
    document.addEventListener('visibilitychange', this.onVisibility)
    void this.open(this.engine)
  }

  private async open(engine: Engine): Promise<void> {
    try {
      await engine.load()
    } catch (error) {
      console.error('The view did not load:', error)
      if (!this.disposed) this.set({ broken: true })
      return
    }
    if (this.disposed) return
    engine.start()
    this.set({ ready: true })
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  readonly getState = (): ViewerState => this.state

  private set(change: Partial<ViewerState>): void {
    const keys = Object.keys(change) as (keyof ViewerState)[]
    if (keys.every((key) => this.state[key] === change[key])) return
    this.state = { ...this.state, ...change }
    for (const listener of this.listeners) listener()
  }

  // --- Where the eye is ------------------------------------------------------------------------

  private stanceAt(now: number, dt: number, screen: Size): Stance {
    const { eye, turn } = this
    if (this.calm.matches) this.arrival = 1
    else if (this.state.mode !== null) this.arrival = Math.min(1, this.arrival + dt / ARRIVE_SECONDS)
    if (this.options.eye) return { eye: this.options.eye, turn, arrived: smooth(this.arrival) }
    const { strength } = this.settings
    // The welcome picture stays put while the mouse goes to its buttons.
    const looking = this.state.mode === null ? 0 : this.settings.looking * smooth(this.arrival)
    const viewport = { width: this.canvas.clientWidth, height: this.canvas.clientHeight }
    const display = { width: window.screen.width, density: window.devicePixelRatio }
    const screenHeightCm = Math.max(4, viewport.height * cmPerCssPixel(viewport, this.touch, display))

    // Drift a little until the visitor takes over, and again while waiting to see a face.
    const idle = !this.calm.matches && (this.state.mode === null || (this.state.camera !== null && this.state.head === 'searching'))
    this.sway += ((idle ? 1 : 0) - this.sway) * (1 - Math.exp(-dt / 0.9))
    const byHand = this.pointer.eyeAt(dt, screen, strength, looking, this.sway, now)
    const byHead = this.head.eyeAt(now, dt, { screenHeightCm, screen, strength, looking })

    const { status } = this.head
    this.set({ head: status })
    const following = this.tracker !== null && (status === 'tracking' || status === 'lost')
    this.follow += Math.sign((following ? 1 : 0) - this.follow) * Math.min(dt / 0.6, Math.abs((following ? 1 : 0) - this.follow))
    const mix = smooth(this.follow)
    eye.x = byHand.x + (byHead.x - byHand.x) * mix
    eye.y = byHand.y + (byHead.y - byHand.y) * mix
    eye.z = byHand.z + (byHead.z - byHand.z) * mix
    for (const axis of ['x', 'y', 'tilt'] as const) turn[axis] = this.pointer.turn[axis] + (this.head.turn[axis] - this.pointer.turn[axis]) * mix
    return { eye, turn, arrived: smooth(this.arrival) }
  }

  // --- Ways to look around ---------------------------------------------------------------------

  /** Turns the camera on. Call from a click so the browser shows its prompt. */
  async useCamera(): Promise<void> {
    if (this.tracker) return
    this.pointer.recenter()
    this.head.recenter()
    const tracker = new FaceTracker(this.video, {
      onStage: (camera) => this.tracker === tracker && this.set({ camera }),
      onEyes: (eyes, time) => {
        this.head.sample(eyes?.position ?? null, time, eyes?.turn)
        this.onEyes?.(eyes)
      },
      onEnded: (problem) => this.closeCamera(problem),
    })
    this.tracker = tracker
    this.set({ mode: 'camera', problem: null, head: 'searching' })
    try {
      await tracker.start()
      if (this.tracker === tracker) void this.keepAwake()
    } catch (error) {
      if (this.tracker !== tracker) return
      console.warn('The camera did not start:', error)
      this.closeCamera(error instanceof CameraError ? error.problem : 'tracker')
    }
  }

  /** Mouse on a computer, tilt or a dragging finger on a phone. */
  async usePointer(): Promise<void> {
    this.closeCamera(null)
    this.pointer.recenter()
    this.set({ mode: 'pointer', problem: null })
    if (!this.touch || typeof DeviceOrientationEvent === 'undefined') return
    try {
      // iPhones ask first, and only straight after a tap.
      const permission = await (DeviceOrientationEvent as OrientationEventType).requestPermission?.()
      if (permission === 'denied') return
    } catch {
      return
    }
    if (!this.disposed && this.state.mode === 'pointer') window.addEventListener('deviceorientation', this.onTilt)
  }

  private closeCamera(problem: CameraProblem | null): void {
    window.removeEventListener('deviceorientation', this.onTilt)
    this.tracker?.stop()
    this.tracker = null
    this.head.recenter()
    void this.wakeLock?.release().catch(() => undefined)
    this.wakeLock = null
    this.set({ camera: null, problem, tilting: false, head: 'searching' })
  }

  /** Makes wherever the viewer is now the middle. */
  recenter(): void {
    this.head.recenter()
    this.pointer.recenter()
  }

  /** Arrow keys, for looking around without a mouse. */
  lookBy(dx: number, dy: number): void {
    if (!this.tracker) this.pointer.lookBy(dx, dy)
  }

  leanBy(amount: number): void {
    if (!this.tracker) this.pointer.leanBy(amount)
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (this.tracker || this.state.tilting || this.engine?.holding) return
    if (event.pointerType === 'mouse') {
      this.pointer.lookAt((event.clientX / window.innerWidth) * 2 - 1, 1 - (event.clientY / window.innerHeight) * 2)
    } else if (event.target === this.canvas) {
      // A finger pulls the view along with it.
      this.pointer.lookBy((-event.movementX / window.innerWidth) * 2.4, (event.movementY / window.innerHeight) * 2.4)
    }
  }

  private readonly onWheel = (event: WheelEvent): void => {
    event.preventDefault()
    this.leanBy(Math.max(-0.2, Math.min(0.2, -event.deltaY * 0.0016)))
  }

  private readonly onTilt = (event: DeviceOrientationEvent): void => {
    if (event.beta === null || event.gamma === null) return
    this.set({ tilting: true })
    this.pointer.tilt(event.beta, event.gamma, screen.orientation?.angle ?? 0)
  }

  // --- Everything else -------------------------------------------------------------------------

  applySettings(settings: Settings): void {
    this.settings = settings
    if (this.engine) this.engine.moving = settings.orbiting
  }

  /** `fraction` runs 0 to 1 from one sunrise to the next. */
  seek(fraction: number): void {
    this.engine?.seek(fraction)
  }

  setSound(on: boolean): void {
    this.sound.set(on)
    this.set({ sound: on })
  }

  /** With hands off the screen, a phone would otherwise dim and lock. */
  private async keepAwake(): Promise<void> {
    try {
      const lock = await navigator.wakeLock?.request('screen')
      if (!lock) return
      if (this.tracker) this.wakeLock = lock
      else void lock.release()
    } catch {
      // Low battery mode can refuse. The view works either way.
    }
  }

  private readonly onVisibility = (): void => {
    if (document.visibilityState === 'visible' && this.tracker) void this.keepAwake()
  }

  dispose(): void {
    this.disposed = true
    this.closeCamera(null)
    this.sound.dispose()
    window.removeEventListener('pointermove', this.onPointerMove)
    this.canvas.removeEventListener('wheel', this.onWheel)
    document.removeEventListener('visibilitychange', this.onVisibility)
    this.engine?.dispose()
  }
}
