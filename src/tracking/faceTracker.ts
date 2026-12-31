/**
 * Camera in, eye positions out. Frames go from the camera to a worker on the same device and are
 * dropped as soon as the eyes have been found. Nothing is recorded, stored or sent anywhere.
 */

import moduleLoaderUrl from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url'
import moduleWasmUrl from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url'
import type { EyeEstimate } from '../parallax/eyes.ts'
import { CameraError, openCamera, type CameraProblem } from './camera.ts'
import type { FromWorker, ToWorker } from './messages.ts'

export type TrackerStage = 'asking' | 'loading' | 'running'

export type TrackerEvents = {
  onStage(stage: TrackerStage): void
  /** `time` is when the camera captured the frame, on the page's clock. */
  onEyes(eyes: EyeEstimate | null, time: number): void
  onEnded(problem: CameraProblem): void
}

/** A frame at a time goes in; answers come back through the callback. */
type Finder = { find(video: HTMLVideoElement, time: number): Promise<void>; close(): void }
type Answer = (eyes: EyeEstimate | null, time: number, took: number) => void

const absolute = (path: string) => new URL(path, document.baseURI).href
const modelUrl = () => absolute(`${import.meta.env.BASE_URL}tracking/face_landmarker.task`)

function workerFinder(answer: Answer): Promise<Finder> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./faceWorker.ts', import.meta.url), { type: 'module' })
    const send = (message: ToWorker, transfer: Transferable[] = []) => worker.postMessage(message, transfer)
    const fail = (reason: string) => {
      worker.terminate()
      reject(new Error(reason))
    }
    worker.onerror = (event) => fail(event.message || 'The worker did not start')
    worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      if (data.type === 'eyes') answer(data.eyes, data.time, data.took)
      else if (data.type === 'failed') fail(data.reason)
      else
        resolve({
          async find(video, time) {
            const image = await createImageBitmap(video)
            send({ type: 'frame', image, time }, [image])
          },
          close: () => worker.terminate(),
        })
    }
    send({ type: 'load', modelUrl: modelUrl(), loaderUrl: absolute(moduleLoaderUrl), wasmUrl: absolute(moduleWasmUrl) })
  })
}

/** For browsers whose workers cannot run the tracker: the same work on the page's own thread. */
async function pageFinder(answer: Answer): Promise<Finder> {
  const [{ createDetector }, loader, wasm] = await Promise.all([
    import('./detector.ts'),
    import('@mediapipe/tasks-vision/vision_wasm_internal.js?url'),
    import('@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'),
  ])
  const detector = await createDetector({ modelUrl: modelUrl(), loaderUrl: absolute(loader.default), wasmUrl: absolute(wasm.default) })
  return {
    async find(video, time) {
      const began = performance.now()
      const eyes = detector.detect(video, video.videoWidth, video.videoHeight, time)
      answer(eyes, time, performance.now() - began)
    },
    close: () => detector.close(),
  }
}

export class FaceTracker {
  private readonly events: TrackerEvents
  private readonly video: HTMLVideoElement
  private stream: MediaStream | null = null
  private finder: Finder | null = null
  private stopped = false
  private busy = false
  private waiting: number | null = null
  private handle = 0
  /** Smoothed time to find a face, in ms. */
  cost = 0

  /** `video` has to stay in the page: some browsers stop playing one that is not. */
  constructor(video: HTMLVideoElement, events: TrackerEvents) {
    this.video = video
    this.events = events
  }

  /** Asks for the camera and starts tracking. Rejects with a CameraError. */
  async start(): Promise<void> {
    this.events.onStage('asking')
    // The tracker is a big download, so fetch it while the visitor is reading the prompt.
    const loading = workerFinder(this.answer).catch((error: unknown) => {
      console.warn('Tracking on the page instead of a worker:', error)
      return pageFinder(this.answer)
    })
    loading.catch(() => undefined)
    let stream: MediaStream
    try {
      stream = await openCamera()
    } catch (error) {
      void loading.then((finder) => finder.close(), () => undefined)
      throw error
    }
    if (this.stopped) {
      for (const track of stream.getTracks()) track.stop()
      void loading.then((finder) => finder.close(), () => undefined)
      return
    }
    this.stream = stream
    stream.getVideoTracks()[0]?.addEventListener('ended', () => {
      if (this.stopped) return
      this.stop()
      this.events.onEnded('ended')
    })
    this.events.onStage('loading')
    this.video.srcObject = stream
    try {
      const [finder] = await Promise.all([loading, this.video.play()])
      if (this.stopped) return finder.close()
      this.finder = finder
    } catch (error) {
      if (this.stopped) return
      this.stop()
      throw new CameraError('tracker', error)
    }
    this.events.onStage('running')
    this.watch()
  }

  stop(): void {
    this.stopped = true
    if ('cancelVideoFrameCallback' in this.video) this.video.cancelVideoFrameCallback(this.handle)
    else cancelAnimationFrame(this.handle)
    for (const track of this.stream?.getTracks() ?? []) track.stop()
    this.stream = null
    this.video.srcObject = null
    this.finder?.close()
    this.finder = null
  }

  private watch(): void {
    if (this.stopped) return
    if ('requestVideoFrameCallback' in this.video) {
      this.handle = this.video.requestVideoFrameCallback((now, frame) => {
        // The capture time is what matters, but only trust it when it is on our clock.
        const captured = frame.captureTime
        this.offer(captured !== undefined && captured <= now && now - captured < 400 ? captured : now)
        this.watch()
      })
    } else {
      let seen = -1
      const poll = (now: number) => {
        if (this.stopped) return
        this.handle = requestAnimationFrame(poll)
        if (this.video.currentTime === seen) return
        seen = this.video.currentTime
        this.offer(now)
      }
      this.handle = requestAnimationFrame(poll)
    }
  }

  /** Hands over the newest frame, or remembers it if the last one is still being worked on. */
  private offer(time: number): void {
    if (this.busy) {
      this.waiting = time
      return
    }
    if (!this.finder || this.video.readyState < 2) return
    this.busy = true
    this.waiting = null
    this.finder.find(this.video, time).catch((error: unknown) => {
      this.busy = false
      if (!this.stopped) console.warn('A camera frame was skipped:', error)
    })
  }

  private readonly answer: Answer = (eyes, time, took) => {
    this.busy = false
    if (this.stopped) return
    this.cost += (took - this.cost) * (this.cost ? 0.1 : 1)
    this.events.onEyes(eyes, time)
    if (this.waiting !== null) this.offer(this.waiting)
  }
}
