import { useEffect, useRef } from 'react'
import type { CameraProblem } from '../tracking/camera.ts'
import { Icon } from './icons.tsx'

const PROBLEMS: Record<CameraProblem, { title: string; fix: string }> = {
  denied: { title: 'The camera is blocked', fix: 'Allow it for this site in your browser’s address bar or settings, then try again.' },
  embedded: { title: 'The camera can’t open here', fix: 'This page is showing inside another page, which blocks the camera. It works in a tab of its own.' },
  missing: { title: 'No camera found', fix: 'Connect one and try again.' },
  busy: { title: 'The camera is busy', fix: 'Another app or tab may be using it. Close that, then try again.' },
  insecure: { title: 'The camera can’t open here', fix: 'Browsers only share the camera with secure pages. Open this page’s https address.' },
  unsupported: { title: 'The camera can’t open here', fix: 'This browser doesn’t share cameras with web pages.' },
  tracker: { title: 'The face tracker didn’t load', fix: 'Check your connection, then try again.' },
  ended: { title: 'The camera stopped', fix: 'It was turned off or disconnected.' },
}

type Props = {
  problem: CameraProblem | null
  touch: boolean
  onCamera(): void
  onPointer(): void
}

/** The cue card that greets a visitor, and explains when the camera will not open. */
export function Welcome({ problem, touch, onCamera, onPointer }: Props) {
  const heading = useRef<HTMLHeadingElement>(null)
  const trouble = problem && PROBLEMS[problem]
  useEffect(() => {
    if (problem) heading.current?.focus()
  }, [problem])

  return (
    <section className="card welcome" aria-labelledby="welcome-title">
      <h1 id="welcome-title" ref={heading} tabIndex={-1}>
        {trouble ? trouble.title : 'Cupola'}
      </h1>
      <div className="card-body">
        {trouble ? (
          <p>{trouble.fix}</p>
        ) : (
          <>
            <p>Your screen is a way into a space station, and all of it moves as you do.</p>
            <ul className="how">
              <li>
                <Icon name="head" />
                <span>Move, turn or tilt your head to look out of the windows and around the cabin. Lean in to get closer.</span>
              </li>
              <li>
                <Icon name="camera" />
                <span>You need a camera, so the page can follow your head. The video stays on this device.</span>
              </li>
            </ul>
          </>
        )}
        {problem === 'embedded' ? (
          <a className="button" href={window.location.href} target="_blank" rel="noopener">
            Open in a new tab
          </a>
        ) : (
          <button className="button" onClick={onCamera}>
            {trouble ? 'Try again' : 'Turn on camera'}
          </button>
        )}
        <button className="instead" onClick={onPointer}>
          {touch ? 'No camera? Tilt to look around' : 'No camera? Use the mouse'}
        </button>
      </div>
    </section>
  )
}
