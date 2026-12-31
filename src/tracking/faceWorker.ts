/** Runs the face tracker on its own thread so that finding a face never delays drawing a frame. */

import { createDetector, type Detector } from './detector.ts'
import type { FromWorker, ToWorker } from './messages.ts'

const say = (message: FromWorker) => postMessage(message)
let detector: Detector | null = null

onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  if (data.type === 'load') {
    try {
      // Named outright: the library's own check wrongly rules this out in Chrome on iPhones.
      detector = await createDetector(data, new OffscreenCanvas(1, 1))
      say({ type: 'ready' })
    } catch (error) {
      say({ type: 'failed', reason: String(error) })
    }
    return
  }
  const { image, time } = data
  const began = performance.now()
  let eyes = null
  try {
    eyes = detector?.detect(image, image.width, image.height, time) ?? null
  } catch (error) {
    // One bad frame is not worth stopping for.
    console.warn('A camera frame could not be read:', error)
  } finally {
    image.close()
  }
  say({ type: 'eyes', eyes, time, took: performance.now() - began })
}
