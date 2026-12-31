/** What the page and the face tracking worker say to each other. */

import type { EyeEstimate } from '../parallax/eyes.ts'

export type ToWorker = { type: 'load'; modelUrl: string; loaderUrl: string; wasmUrl: string } | { type: 'frame'; image: ImageBitmap; time: number }

export type FromWorker =
  | { type: 'ready' }
  | { type: 'failed'; reason: string }
  | { type: 'eyes'; eyes: EyeEstimate | null; time: number; took: number }
