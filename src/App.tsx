import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { CameraPicture } from './ui/CameraPicture.tsx'
import { Controls } from './ui/Controls.tsx'
import { Help } from './ui/Help.tsx'
import { readOptions } from './ui/options.ts'
import { loadSettings, saveSettings, type Settings } from './ui/settings.ts'
import { Welcome } from './ui/Welcome.tsx'
import { Viewer, type ViewerState } from './Viewer.ts'

const IDLE_MS = 3200
const HINT_MS = 7000

const nothing = () => () => undefined
const none = () => null

/** One line about what is happening, or what to try next. */
function statusLine(state: ViewerState, touch: boolean, fresh: boolean): string | null {
  if (state.camera === 'asking') return 'Choose Allow when your browser asks about the camera'
  if (state.camera === 'loading') return 'Loading the face tracker'
  if (state.camera === 'running') {
    if (state.head === 'searching') return 'Looking for your face'
    if (state.head === 'calibrating') return 'Hold still for a moment'
    if (state.head === 'lost') return 'Your face is out of view'
    return fresh ? 'Move or turn your head to look around. Lean in to reach the window' : null
  }
  if (state.mode !== 'pointer' || !fresh) return null
  if (!touch) return 'Move the mouse to look around. Scroll to lean in'
  return state.tilting ? 'Tilt your phone to look around' : 'Drag to look around'
}

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const [viewer, setViewer] = useState<Viewer | null>(null)
  const state = useSyncExternalStore(viewer?.subscribe ?? nothing, viewer?.getState ?? none)
  const [settings, setSettings] = useState<Settings>(loadSettings)
  const [help, setHelp] = useState(false)
  const [idle, setIdle] = useState(false)
  const [fresh, setFresh] = useState(false)
  const [fullscreen, setFullscreen] = useState<boolean | null>(() => (document.fullscreenEnabled ? false : null))

  useEffect(() => {
    if (!canvas.current || !video.current) return
    const made = new Viewer(canvas.current, video.current, readOptions(window.location.search), loadSettings())
    setViewer(made)
    if (import.meta.env.DEV) Object.assign(window, { viewer: made })
    return () => made.dispose()
  }, [])

  const change = useCallback(
    (part: Partial<Settings>) => {
      const next = { ...settings, ...part }
      setSettings(next)
      saveSettings(next)
      viewer?.applySettings(next)
    },
    [settings, viewer],
  )

  const toggleFullscreen = useCallback(() => {
    const done = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
    done.catch(() => undefined)
  }, [])
  useEffect(() => {
    const update = () => setFullscreen(document.fullscreenEnabled ? document.fullscreenElement !== null : null)
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [])

  // The controls step aside once nothing has been touched for a few seconds.
  const mode = state?.mode ?? null
  useEffect(() => {
    if (!mode) return
    let timer = 0
    const wake = (event?: Event) => {
      // With the mouse steering, only a visit to the bottom of the screen counts as wanting them.
      if (mode === 'pointer' && event instanceof PointerEvent && event.type === 'pointermove' && event.clientY < window.innerHeight * 0.75) return
      setIdle(false)
      clearTimeout(timer)
      timer = window.setTimeout(() => setIdle(true), IDLE_MS)
    }
    wake()
    const events = ['pointermove', 'pointerdown', 'keydown', 'focusin'] as const
    for (const name of events) window.addEventListener(name, wake)
    return () => {
      clearTimeout(timer)
      for (const name of events) window.removeEventListener(name, wake)
    }
  }, [mode])

  // Each way of looking around explains itself once, when it first starts working.
  const working = state?.camera ? state.head === 'tracking' : mode === 'pointer'
  const explained = useRef(new Set<string>())
  useEffect(() => {
    // A face lost and found again does not need the lesson twice.
    if (!working || !mode || explained.current.has(mode)) return
    explained.current.add(mode)
    setFresh(true)
    const timer = setTimeout(() => setFresh(false), HINT_MS)
    return () => clearTimeout(timer)
  }, [working, mode])

  const showCamera = settings.showCamera
  useEffect(() => {
    if (!viewer || !mode) return
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || help) return
      const onSlider = event.target instanceof HTMLInputElement
      switch (event.key.toLowerCase()) {
        case 'c':
          return viewer.recenter()
        case 'm':
          return viewer.setSound(!viewer.state.sound)
        case 'f':
          return toggleFullscreen()
        case 'v':
          return change({ showCamera: !showCamera })
      }
      if (onSlider) return
      const step = 0.14
      if (event.key === 'ArrowLeft') viewer.lookBy(-step, 0)
      else if (event.key === 'ArrowRight') viewer.lookBy(step, 0)
      else if (event.key === 'ArrowUp') viewer.lookBy(0, step)
      else if (event.key === 'ArrowDown') viewer.lookBy(0, -step)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [viewer, mode, help, showCamera, change, toggleFullscreen])

  const line = viewer && state ? statusLine(state, viewer.touch, fresh) : null
  const welcoming = viewer !== null && state !== null && !state.broken && (state.mode === null || state.problem !== null)

  return (
    <main className={mode && !welcoming && idle && !help ? 'quiet' : undefined}>
      <canvas ref={canvas} className={state?.ready ? 'view open' : 'view'} role="img" aria-label="The Earth seen through the round window of a space station" />
      <CameraPicture video={video} viewer={viewer} visible={state?.camera === 'running' && settings.showCamera} />

      {state?.broken && (
        <section className="card welcome" role="alert">
          <h1>The view can’t start</h1>
          <div className="card-body">
            <p>This page needs WebGL 2, which this browser has turned off or doesn’t support. Try a current version of Chrome, Edge, Firefox or Safari.</p>
          </div>
        </section>
      )}
      {welcoming && <Welcome problem={state.problem} touch={viewer.touch} onCamera={() => void viewer.useCamera()} onPointer={() => void viewer.usePointer()} />}
      <p className={line && !welcoming ? 'status' : 'status away'} role="status">
        {welcoming ? '' : line}
      </p>
      {viewer && state && mode && !welcoming && (
        <Controls viewer={viewer} state={state} settings={settings} hidden={idle} fullscreen={fullscreen} onSettings={change} onFullscreen={toggleFullscreen} onHelp={() => setHelp(true)} />
      )}
      {help && viewer && <Help touch={viewer.touch} onClose={() => setHelp(false)} />}
    </main>
  )
}
