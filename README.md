# Cupola

Cupola turns your screen into a way into a space station. Turn on your camera and the page follows your head: turn, nod or tilt it and you look around the station, move aside and you see round things, lean in and you get closer. There is something in every direction, from the solar wings and docked ships outside the windows to the racks, the laptop, the lettuce and the guitar inside. A few things have drifted loose and float by the glass. Try the [live page](https://ronpicard.github.io/cupola/) on a computer or a phone.

![The Earth and a waving astronaut through the round window of a space station, with a rubber duck, a camera, a drill and candy floating by the side windows](docs/cupola.jpg)

## What you can do

- Look out of the windows and around the cabin by moving, turning, nodding or tilting your head, with the camera on. Lean in to get closer. Closing one eye makes the depth look more real.
- Look around without a camera by moving the mouse, using the arrow keys, tilting a phone or dragging a finger. Scroll to lean in.
- Click, drag or throw anything that floats: the duck, the camera, the pen, the candy, the drill and the drops of water.
- Drag the time of day slider through a whole orbit, from sunrise over the horizon to city lights and aurora at night. Left alone, the station goes round the Earth in nine minutes.
- Turn on the sound of the cabin, set how strongly the view follows you, or show the camera picture to check what it sees.

| Key | Action |
| --- | --- |
| `C` | Recenter the view |
| `F` | Full screen |
| `M` | Sound |
| `V` | Show the camera picture |
| Arrow keys | Look around without the camera |

## Your camera

The video never leaves your device. Each frame is checked for where your eyes are and which way your head points, and then dropped. Nothing is recorded, stored or sent, and the page's security policy limits it to its own address.

If the view will not follow you on an Apple camera, turn off Center Stage. It keeps your face in the middle of the picture, so the page cannot tell that you moved.

## How it works

- [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) finds your eyes in each camera frame, in a worker so it never holds up the drawing. It fits a model of a head to your whole face, which also gives the way you are facing.
- From your eyes and the way you face, the page works out where your neck is. A turning head swings the eyes aside, which would otherwise count as a move as well as a turn.
- The result is steadied while you are still. When you move, the view glides from each measurement to the next, and moving and turning keep in step. It never guesses ahead, so it does not swing past you and come back. It follows about an eighth of a second behind.
- The 3D camera sits where your eye is, and its view is skewed so that its edges always meet the edges of your screen. That makes the screen a hole into the station rather than a picture of it.
- The station is one solid world. The cabin, the windows, the floating things and everything outside keep their places, and only you move. You start a little way back from the round window, with most of the window bay in view, and only your own movement takes you from there.
- Moving is in proportion to you. Ten centimetres of head moves the Earth ten centimetres across the screen, so it keeps pace with you the way the Moon does from a car, while nearer things slip past it. You see about 70 degrees of the station on a laptop, and leaning in by a third takes that to about 90.
- Turning your head turns the screen with it, as if you were holding it up and looking around through it. You have to keep the real screen in sight, so the view gains on your head as it turns, up to twice its speed, and a turn of 30 degrees looks about 40 degrees round. The first few degrees are ignored, so glancing about the screen moves nothing.
- A shader draws the Earth: sunlight scattering through the air, cloud shadows, glare off the sea, city lights, airglow and aurora. The sky holds 9,096 stars in their real places.
- The rendering cost steps down by itself when frames come slowly or unevenly.

## Project layout

```text
src/parallax/  eye position, smoothing and the window projection, with no DOM or three.js
src/tracking/  opening the camera and finding the face
src/world/     the three.js engine, the Earth, the station, the floating things and their physics
src/ui/        React components, settings and sound
src/Viewer.ts  joins the parts together
public/        maps, stars, models and the face tracking model
```

## Development

Requires Node 22.12 or newer.

| Command | Purpose |
| --- | --- |
| `npm install` | Install dependencies |
| `npm run dev` | Start the dev server |
| `npm test` | Run the unit tests |
| `npm run build` | Type-check and build for production |
| `npm run preview` | Preview the production build |

These can be added to the address: `?at=sunrise`, `day`, `sunset` or `night` sets the starting light, `?quality=high`, `medium` or `low` fixes the rendering cost, and `?eye=x,y,z` fixes the viewpoint.

Every push to `main` is tested, built and published to GitHub Pages by `.github/workflows/deploy.yml`.

## Credits

- Earth by day: [Blue Marble Next Generation](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/), NASA Earth Observatory (Reto Stöckli)
- Earth at night: [Black Marble 2016](https://earthobservatory.nasa.gov/images/144898/earth-at-night-black-marble-2016-color-maps), NASA Earth Observatory (Joshua Stevens), using Suomi NPP VIIRS data from Miguel Román, NASA GSFC
- Clouds: [Solar System Scope](https://www.solarsystemscope.com/textures/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), resized and converted to grayscale
- Milky Way: [Deep Star Maps 2020](https://svs.gsfc.nasa.gov/4851), NASA/Goddard Space Flight Center Scientific Visualization Studio, using Gaia DR2 data (ESA/Gaia/DPAC)
- Stars: Yale Bright Star Catalogue, 5th edition (Hoffleit and Warren, 1991)
- Astronaut and pistol grip tool: [NASA 3D Resources](https://github.com/nasa/NASA-3D-Resources), compressed. NASA does not endorse this project
- Face tracking: [MediaPipe](https://github.com/google-ai-edge/mediapipe) and its Face Landmarker model, Apache License 2.0
- Typeface: [B612](https://github.com/polarsys/b612), SIL Open Font License 1.1

Everything else in the scene is made in code.

## License

[MIT](LICENSE) for the code. The bundled imagery, models and font keep the terms above.
