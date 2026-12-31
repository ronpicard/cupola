import { useEffect, useRef, useState } from 'react'
import type { Viewer, ViewerState } from '../Viewer.ts'
import { Icon, type IconName } from './icons.tsx'
import { LOOKING, STRENGTH, type Settings } from './settings.ts'

type Props = {
  viewer: Viewer
  state: ViewerState
  settings: Settings
  hidden: boolean
  fullscreen: boolean | null
  onSettings(change: Partial<Settings>): void
  onFullscreen(): void
  onHelp(): void
}

function Tool({ icon, name, onClick, pressed, expanded }: { icon: IconName; name: string; onClick(): void; pressed?: boolean; expanded?: boolean }) {
  return (
    <button className="tool" onClick={onClick} aria-label={name} title={name} aria-pressed={pressed} aria-expanded={expanded}>
      <Icon name={icon} />
    </button>
  )
}

/** The strip along the bottom: where you are, the time of day, and the tools. */
export function Controls({ viewer, state, settings, hidden, fullscreen, onSettings, onFullscreen, onHelp }: Props) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  // While a finger is on the slider it leads and the orbit follows, so the two never fight.
  const [dragging, setDragging] = useState<number | null>(null)
  const { place, moment, lap } = state.report
  const fraction = dragging ?? lap - Math.floor(lap)

  useEffect(() => {
    if (!open) return
    const away = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !root.current?.contains(event.target as Node)) setOpen(false)
    }
    window.addEventListener('pointerdown', away)
    window.addEventListener('keydown', away)
    return () => {
      window.removeEventListener('pointerdown', away)
      window.removeEventListener('keydown', away)
    }
  }, [open])

  return (
    <div className={hidden && !open ? 'controls hushed' : 'controls'} ref={root}>
      {open && (
        <div className="panel" role="group" aria-label="Settings">
          <label className="field">
            <span>Movement</span>
            <input
              type="range"
              {...STRENGTH}
              value={settings.strength}
              aria-valuetext={`${Math.round(settings.strength * 100)} percent`}
              onChange={(event) => onSettings({ strength: event.target.valueAsNumber })}
            />
          </label>
          {state.camera && (
            <label className="field">
              <span>Turn and tilt</span>
              <input
                type="range"
                {...LOOKING}
                value={settings.looking}
                aria-valuetext={settings.looking ? `${Math.round(settings.looking * 100)} percent` : 'off'}
                onChange={(event) => onSettings({ looking: event.target.valueAsNumber })}
              />
            </label>
          )}
          <label className="check">
            <input type="checkbox" checked={settings.orbiting} onChange={(event) => onSettings({ orbiting: event.target.checked })} />
            <span>Keep orbiting</span>
          </label>
          {state.camera && (
            <label className="check">
              <input type="checkbox" checked={settings.showCamera} onChange={(event) => onSettings({ showCamera: event.target.checked })} />
              <span>Show camera picture</span>
            </label>
          )}
          <button
            className="switch"
            onClick={() => {
              setOpen(false)
              void (state.camera ? viewer.usePointer() : viewer.useCamera())
            }}
          >
            {state.camera ? 'Turn off camera' : 'Turn on camera'}
          </button>
        </div>
      )}
      <p className="place">
        <span>Passing over</span> {place}
      </p>
      <label className="daylight">
        <span>{moment}</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.002}
          value={fraction}
          aria-label="Time of day"
          aria-valuetext={`${moment}, over ${place}`}
          onChange={(event) => {
            setDragging(event.target.valueAsNumber)
            viewer.seek(event.target.valueAsNumber)
          }}
          onPointerUp={() => setTimeout(() => setDragging(null), 1600)}
          onKeyUp={() => setTimeout(() => setDragging(null), 1600)}
          onBlur={() => setDragging(null)}
        />
      </label>
      <div className="tools">
        <Tool icon="recenter" name={viewer.touch ? 'Recenter' : 'Recenter (C)'} onClick={() => viewer.recenter()} />
        <Tool icon={state.sound ? 'soundOn' : 'soundOff'} name={viewer.touch ? 'Sound' : 'Sound (M)'} pressed={state.sound} onClick={() => viewer.setSound(!state.sound)} />
        {fullscreen !== null && <Tool icon={fullscreen ? 'shrink' : 'expand'} name={viewer.touch ? 'Full screen' : 'Full screen (F)'} pressed={fullscreen} onClick={onFullscreen} />}
        <Tool icon="settings" name="Settings" expanded={open} onClick={() => setOpen(!open)} />
        <Tool icon="help" name="Help" onClick={onHelp} />
      </div>
    </div>
  )
}
