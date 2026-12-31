/** Wraps MediaPipe's face landmarker down to what we need: where the eyes are and which way the head faces. */

import { FaceLandmarker } from '@mediapipe/tasks-vision'
import { estimateEyes, type EyeEstimate } from '../parallax/eyes.ts'

export type Detector = {
  /** `time` is in ms and has to increase from call to call. */
  detect(image: ImageBitmap | HTMLVideoElement, width: number, height: number, time: number): EyeEstimate | null
  close(): void
}

type Files = { modelUrl: string; loaderUrl: string; wasmUrl: string }

export async function createDetector({ modelUrl, loaderUrl, wasmUrl }: Files, canvas?: OffscreenCanvas): Promise<Detector> {
  const landmarker = await FaceLandmarker.createFromOptions(
    { wasmLoaderPath: loaderUrl, wasmBinaryPath: wasmUrl },
    {
      // The processor is quick enough for one face, and leaves the graphics chip to the view.
      baseOptions: { modelAssetPath: modelUrl, delegate: 'CPU' },
      canvas,
      runningMode: 'VIDEO',
      numFaces: 1,
      minFaceDetectionConfidence: 0.5,
      minFacePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
      outputFacialTransformationMatrixes: true,
    },
  )
  let previous = 0
  return {
    detect(image, width, height, time) {
      previous = Math.max(previous + 1, Math.round(time))
      const { faceLandmarks, facialTransformationMatrixes } = landmarker.detectForVideo(image, previous)
      const face = faceLandmarks[0]
      return face ? estimateEyes(face, facialTransformationMatrixes[0]?.data, width, height) : null
    },
    close: () => landmarker.close(),
  }
}
