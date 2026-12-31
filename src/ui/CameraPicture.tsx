import { useEffect, useRef, type RefObject } from 'react'
import type { Viewer } from '../Viewer.ts'

/** The camera's own picture, mirrored, with a dot on each eye. The video always stays in the page
 * because some browsers pause one that is removed; it is simply hidden when not wanted. */
export function CameraPicture({ video, viewer, visible }: { video: RefObject<HTMLVideoElement | null>; viewer: Viewer | null; visible: boolean }) {
  const left = useRef<HTMLSpanElement>(null)
  const right = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!viewer || !visible) return
    viewer.onEyes = (eyes) => {
      for (const [dot, eye] of [[left.current, eyes?.left], [right.current, eyes?.right]] as const) {
        if (!dot) continue
        dot.hidden = !eye
        if (eye) {
          dot.style.left = `${(1 - eye.x) * 100}%`
          dot.style.top = `${eye.y * 100}%`
        }
      }
    }
    return () => {
      viewer.onEyes = null
    }
  }, [viewer, visible])

  return (
    <div className={visible ? 'camera-picture' : 'camera-picture away'} aria-hidden="true">
      <video ref={video} muted playsInline />
      <span ref={left} hidden />
      <span ref={right} hidden />
    </div>
  )
}
