import { useEffect, useRef } from 'react'
import { Icon } from './icons.tsx'

const SOURCE = 'https://github.com/ronpicard/cupola'

export function Help({ touch, onClose }: { touch: boolean; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  return (
    <dialog
      ref={dialog}
      className="card help"
      aria-labelledby="help-title"
      onClose={onClose}
      onClick={(event) => {
        // The dialog's own box is the backdrop; its contents fill the card.
        if (event.target === dialog.current) dialog.current.close()
      }}
    >
      <div className="help-sheet">
        <header>
          <h2 id="help-title">Using the window</h2>
          <button className="card-close" onClick={() => dialog.current?.close()} aria-label="Close help">
            <Icon name="close" />
          </button>
        </header>
        <div className="card-body">
          <ul>
            <li>Move your head as if the station were right behind your screen. Shift to one side to see round things, and lean in to get closer to whatever you are looking at.</li>
            <li>Turn, nod or tilt your head to look that way: out of the other windows, or round the inside of the station. Settings has a slider for how far, or to switch it off.</li>
            <li>Close one eye. The depth looks more real that way, because two eyes together can tell the screen is flat.</li>
            <li>{touch ? 'Tap or drag' : 'Click or drag'} anything that floats.</li>
            <li>If the view sits off to one side, get comfortable and recenter it.</li>
            <li>On an Apple camera, turn off Center Stage. It keeps your face in the middle of the picture, so the view can’t tell that you moved.</li>
          </ul>
          {!touch && (
            <dl className="keys">
              <div><dt>C</dt><dd>Recenter</dd></div>
              <div><dt>F</dt><dd>Full screen</dd></div>
              <div><dt>M</dt><dd>Sound</dd></div>
              <div><dt>V</dt><dd>Camera picture</dd></div>
              <div><dt>Arrows</dt><dd>Look around without the camera</dd></div>
            </dl>
          )}
          <p className="small">
            Earth, night lights, sky and astronaut from NASA imagery and models. Clouds by <a href="https://www.solarsystemscope.com/textures/" target="_blank" rel="noopener">Solar System Scope</a> (CC BY 4.0). <a href={`${SOURCE}#credits`} target="_blank" rel="noopener">Full credits and source</a>
          </p>
        </div>
      </div>
    </dialog>
  )
}
