/** Small textures painted in code: noise, painted metal, solar cells, fabric and printed labels. */

import * as THREE from 'three'

/** Repeatable random numbers so the scene looks the same on every visit. */
export function random(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Tiling value noise with a few octaves, different in each colour channel. Centred near 0.5. */
export function createNoiseTexture(size = 512): THREE.DataTexture {
  const rand = random(11)
  const data = new Uint8Array(size * size * 4)
  for (let channel = 0; channel < 3; channel++) {
    const field = new Float32Array(size * size)
    let weight = 0.5
    let total = 0
    for (let cells = 8; cells <= 128; cells *= 2) {
      const grid = Float32Array.from({ length: cells * cells }, () => rand())
      for (let y = 0; y < size; y++) {
        const gy = (y / size) * cells
        const y0 = Math.floor(gy)
        const fy = gy - y0
        const sy = fy * fy * (3 - 2 * fy)
        for (let x = 0; x < size; x++) {
          const gx = (x / size) * cells
          const x0 = Math.floor(gx)
          const fx = gx - x0
          const sx = fx * fx * (3 - 2 * fx)
          const at = (i: number, j: number) => grid[((j + cells) % cells) * cells + ((i + cells) % cells)]!
          const top = at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx
          const low = at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx
          field[y * size + x]! += (top * (1 - sy) + low * sy) * weight
        }
      }
      total += weight
      weight *= 0.62
    }
    for (let i = 0; i < field.length; i++) {
      const v = (field[i]! / total - 0.5) * 1.7 + 0.5
      data[i * 4 + channel] = Math.max(0, Math.min(255, v * 255))
    }
  }
  for (let i = 3; i < data.length; i += 4) data[i] = 255
  const texture = new THREE.DataTexture(data, size, size)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

export function paint(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void, color = true): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const g = canvas.getContext('2d')
  if (!g) throw new Error('This browser cannot draw 2D canvases')
  draw(g)
  const texture = new THREE.CanvasTexture(canvas)
  if (color) texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

/** Greyscale wear for painted metal: speckle, smears and hairline scratches. */
export function wearTexture(seed: number, contrast = 1): THREE.CanvasTexture {
  const rand = random(seed)
  const texture = paint(512, 512, (g) => {
    g.fillStyle = '#8c8c8c'
    g.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 90; i++) {
      const x = rand() * 512
      const y = rand() * 512
      const r = 20 + rand() * 90
      const shade = rand() > 0.5 ? 255 : 0
      const blot = g.createRadialGradient(x, y, 0, x, y, r)
      blot.addColorStop(0, `rgba(${shade},${shade},${shade},${0.07 * contrast})`)
      blot.addColorStop(1, `rgba(${shade},${shade},${shade},0)`)
      g.fillStyle = blot
      g.fillRect(x - r, y - r, r * 2, r * 2)
    }
    for (let i = 0; i < 5200; i++) {
      const shade = rand() > 0.5 ? 255 : 0
      g.fillStyle = `rgba(${shade},${shade},${shade},${rand() * 0.1 * contrast})`
      g.fillRect(rand() * 512, rand() * 512, 1 + rand() * 1.5, 1 + rand() * 1.5)
    }
    for (let i = 0; i < 46; i++) {
      const x = rand() * 512
      const y = rand() * 512
      const a = rand() * Math.PI
      const l = 10 + rand() * 60
      g.strokeStyle = `rgba(255,255,255,${(0.05 + rand() * 0.18) * contrast})`
      g.lineWidth = 0.5 + rand() * 0.6
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l)
      g.stroke()
    }
  }, false)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  return texture
}

export type LabelStyle = { background?: string; ink?: string; border?: string; size?: number }

/** A printed placard. Width and height are in the same units as the mesh it goes on. */
export function labelTexture(lines: string[], width: number, height: number, style: LabelStyle = {}): THREE.CanvasTexture {
  const w = 512
  const h = Math.round((w * height) / width)
  return paint(w, h, (g) => {
    g.fillStyle = style.background ?? '#e9e6dc'
    g.fillRect(0, 0, w, h)
    if (style.border) {
      g.strokeStyle = style.border
      g.lineWidth = 12
      g.strokeRect(6, 6, w - 12, h - 12)
    }
    g.fillStyle = style.ink ?? '#1b1c1f'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    const size = style.size ?? (h / (lines.length + 0.7)) * 0.8
    g.font = `700 ${size}px B612, Helvetica, Arial, sans-serif`
    lines.forEach((line, i) => g.fillText(line, w / 2, (h * (i + 0.85)) / (lines.length + 0.7), w * 0.9))
  })
}

/** Front of a solar wing: a grid of dark cells on copper-coloured film. */
export function solarTexture(): THREE.CanvasTexture {
  const rand = random(5)
  const texture = paint(256, 1024, (g) => {
    g.fillStyle = '#6d4a26'
    g.fillRect(0, 0, 256, 1024)
    const n = 8
    const cell = 256 / n
    for (let y = 0; y < 1024 / cell; y++) {
      for (let x = 0; x < n; x++) {
        const v = rand()
        g.fillStyle = `rgb(${18 + v * 12},${24 + v * 14},${58 + v * 26})`
        g.fillRect(x * cell + 1.4, y * cell + 1.4, cell - 2.8, cell - 2.8)
      }
      if (y % 4 === 0) {
        g.fillStyle = '#b58b4c'
        g.fillRect(0, y * cell - 1.5, 256, 3)
      }
    }
  })
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  return texture
}

/** Quilted thermal blanket for the outside of the station. */
export function blanketTexture(): THREE.CanvasTexture {
  const rand = random(21)
  const texture = paint(512, 512, (g) => {
    g.fillStyle = '#d9d6cd'
    g.fillRect(0, 0, 512, 512)
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        const v = 196 + rand() * 34
        g.fillStyle = `rgb(${v},${v - 2},${v - 9})`
        g.fillRect(x * 128 + 2, y * 128 + 2, 124, 124)
        for (let i = 0; i < 14; i++) {
          g.strokeStyle = `rgba(${rand() > 0.5 ? '255,255,250' : '90,88,84'},${0.07 + rand() * 0.12})`
          g.lineWidth = 1 + rand() * 3
          g.beginPath()
          const px = x * 128 + rand() * 128
          const py = y * 128 + rand() * 128
          g.moveTo(px, py)
          g.quadraticCurveTo(px + rand() * 40 - 20, py + rand() * 40 - 20, px + rand() * 80 - 40, py + rand() * 80 - 40)
          g.stroke()
        }
      }
    }
    g.strokeStyle = 'rgba(70,68,64,.55)'
    g.lineWidth = 2
    for (let i = 0; i <= 4; i++) {
      g.beginPath()
      g.moveTo(i * 128, 0)
      g.lineTo(i * 128, 512)
      g.moveTo(0, i * 128)
      g.lineTo(512, i * 128)
      g.stroke()
    }
  })
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  return texture
}

/** Haze, dust and fine scratches on the glass, white on black. */
export function smudgeTexture(): THREE.CanvasTexture {
  const rand = random(77)
  const texture = paint(1024, 1024, (g) => {
    g.fillStyle = '#000'
    g.fillRect(0, 0, 1024, 1024)
    for (let i = 0; i < 26; i++) {
      const x = rand() * 1024
      const y = rand() * 1024
      const r = 50 + rand() * 170
      const haze = g.createRadialGradient(x, y, 0, x, y, r)
      haze.addColorStop(0, `rgba(255,255,255,${0.05 + rand() * 0.07})`)
      haze.addColorStop(1, 'rgba(255,255,255,0)')
      g.fillStyle = haze
      g.fillRect(x - r, y - r, r * 2, r * 2)
    }
    for (let i = 0; i < 150; i++) {
      const x = rand() * 1024
      const y = rand() * 1024
      const a = rand() * Math.PI
      const l = 6 + rand() * 60
      g.strokeStyle = `rgba(255,255,255,${rand() * 0.2})`
      g.lineWidth = 0.5
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l)
      g.stroke()
    }
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(255,255,255,${rand() * 0.5})`
      g.fillRect(rand() * 1024, rand() * 1024, 1 + rand(), 1 + rand())
    }
  }, false)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  return texture
}

/** The face of an equipment rack: lockers, vents, switches and soft bags, darker into its edges. */
export function rackTexture(seed: number): THREE.CanvasTexture {
  const rand = random(seed)
  const [W, H] = [512, 1408]
  const pick = <T,>(from: readonly T[]): T => from[Math.floor(rand() * from.length)]!
  return paint(W, H, (g) => {
    g.fillStyle = '#8f8c84'
    g.fillRect(0, 0, W, H)
    const words = ['STOWAGE', 'AIR', 'WATER', 'POWER', 'CREW', 'TOOLS', 'MEDICAL', 'DATA', 'FILTERS', 'SAMPLES', 'FOOD', 'SPARES'] as const
    const text = (label: string, x: number, y: number, size: number, ink: string) => {
      g.fillStyle = ink
      g.font = `700 ${size}px B612, Helvetica, Arial, sans-serif`
      g.fillText(label, x, y)
    }
    const cell = (x: number, y: number, w: number, h: number) => {
      const kind = h < 120 ? pick(['vent', 'switches', 'locker'] as const) : pick(['locker', 'locker', 'vent', 'switches', 'sockets', 'bag', 'screen'] as const)
      const tone = kind === 'bag' ? pick([214, 206, 226]) : 196 + rand() * 30
      const face = g.createLinearGradient(x, y, x, y + h)
      face.addColorStop(0, `rgb(${tone + 8},${tone + 6},${tone - 3})`)
      face.addColorStop(1, `rgb(${tone - 12},${tone - 14},${tone - 24})`)
      g.fillStyle = '#26262a'
      g.fillRect(x + 1, y + 1, w - 2, h - 2)
      g.fillStyle = face
      g.beginPath()
      g.roundRect(x + 5, y + 5, w - 10, h - 10, kind === 'bag' ? 22 : 7)
      g.fill()
      g.strokeStyle = 'rgba(255,255,255,.5)'
      g.lineWidth = 2
      g.beginPath()
      g.moveTo(x + 14, y + 7)
      g.lineTo(x + w - 14, y + 7)
      g.stroke()
      if (kind !== 'bag') {
        for (const [sx, sy] of [[16, 16], [w - 16, 16], [16, h - 16], [w - 16, h - 16]] as const) {
          g.fillStyle = '#6d6c69'
          g.beginPath()
          g.arc(x + sx, y + sy, 4.5, 0, 7)
          g.fill()
          g.fillStyle = 'rgba(255,255,255,.4)'
          g.fillRect(x + sx - 3, y + sy - 0.8, 6, 1.6)
        }
      }
      const [cx, cy] = [x + w / 2, y + h / 2]
      if (kind === 'locker') {
        g.fillStyle = '#55565a'
        g.beginPath()
        g.roundRect(cx - 26, y + h - 44, 52, 16, 6)
        g.fill()
        g.fillStyle = '#b9bbbf'
        g.beginPath()
        g.roundRect(cx - 21, y + h - 41, 42, 7, 3)
        g.fill()
        g.fillStyle = '#f1eee4'
        g.fillRect(x + 32, y + 26, Math.min(104, w - 60), 26)
        text(pick(words), x + 38, y + 45, 15, '#1b1c1f')
        if (rand() > 0.5) {
          g.fillStyle = pick(['#2b5ca6', '#3b4a63', '#c9a227', '#b0432f'])
          g.fillRect(x + w - 62, y + 28, 30, 20)
        }
      } else if (kind === 'vent') {
        for (let i = 0; i < Math.floor((h - 60) / 13); i++) {
          g.fillStyle = '#1c1d20'
          g.beginPath()
          g.roundRect(x + 34, y + 32 + i * 13, w - 68, 6.5, 3)
          g.fill()
        }
      } else if (kind === 'switches') {
        const across = Math.max(2, Math.floor((w - 50) / 44))
        const down = Math.max(1, Math.floor((h - 44) / 52))
        for (let i = 0; i < across; i++) {
          for (let j = 0; j < down; j++) {
            const [px, py] = [x + 36 + i * 44, y + 32 + j * 52]
            g.fillStyle = '#3a3b40'
            g.fillRect(px, py, 26, 26)
            g.fillStyle = '#d6d7da'
            g.fillRect(px + 9, py + (rand() > 0.5 ? 3 : 12), 8, 11)
            g.fillStyle = rand() > 0.82 ? '#ffb43c' : rand() > 0.4 ? '#58e07c' : '#30332f'
            g.fillRect(px + 8, py + 31, 10, 4)
          }
        }
      } else if (kind === 'sockets') {
        for (let i = 0; i < 4; i++) {
          const [px, py] = [x + w * (0.3 + 0.4 * (i % 2)), y + h * (0.34 + 0.34 * Math.floor(i / 2))]
          for (const [r, c] of [[24, '#77787c'], [18, '#c4c5c8'], [12, '#1a1a1d']] as const) {
            g.fillStyle = c
            g.beginPath()
            g.arc(px, py, r, 0, 7)
            g.fill()
          }
        }
      } else if (kind === 'screen') {
        g.fillStyle = '#0c1418'
        g.fillRect(x + 32, y + 32, w - 64, h - 84)
        for (let i = 0; i < Math.floor((h - 110) / 17); i++) {
          g.fillStyle = `rgba(${rand() > 0.7 ? '255,190,90' : '120,220,235'},.75)`
          g.fillRect(x + 42, y + 44 + i * 17, (w - 90) * (0.25 + rand() * 0.75), 5)
        }
        text(pick(words), x + 34, y + h - 26, 15, '#1b1c1f')
      } else {
        g.strokeStyle = 'rgba(90,88,82,.5)'
        g.lineWidth = 2
        g.setLineDash([7, 5])
        g.strokeRect(x + 22, y + 22, w - 44, h - 44)
        g.setLineDash([])
        g.fillStyle = '#35507d'
        for (const s of w > 300 ? [0.25, 0.75] : [0.5]) g.fillRect(x + w * s - 11, y + 5, 22, h - 10)
        g.fillStyle = '#ece9df'
        g.fillRect(cx - 44, cy - 16, 88, 32)
        text(pick(words), cx - 38, cy + 6, 15, '#1b1c1f')
      }
    }
    for (let y = 8; y < H - 60; ) {
      const h = Math.min(pick([96, 150, 208, 208, 280]), H - 8 - y)
      const columns = h > 190 ? pick([1, 1, 2]) : pick([1, 2, 2, 3])
      for (let i = 0; i < columns; i++) cell(8 + ((W - 16) * i) / columns, y, (W - 16) / columns, h)
      y += h
    }
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = `rgba(${rand() > 0.5 ? '255,255,255' : '40,36,30'},${rand() * 0.07})`
      g.fillRect(rand() * W, rand() * H, 1 + rand() * 2, 1 + rand() * 2)
    }
    // Corners of a room gather shadow.
    for (const [x0, y0, x1, y1] of [[0, 0, 60, 0], [W, 0, W - 60, 0], [0, 0, 0, 170], [0, H, 0, H - 170]] as const) {
      const shade = g.createLinearGradient(x0, y0, x1, y1)
      shade.addColorStop(0, 'rgba(18,15,12,.5)')
      shade.addColorStop(1, 'rgba(18,15,12,0)')
      g.fillStyle = shade
      g.fillRect(0, 0, W, H)
    }
  })
}

/** A crew laptop's screen: the track over the ground, and rows of readings. */
export function laptopTexture(): THREE.CanvasTexture {
  const rand = random(63)
  return paint(640, 400, (g) => {
    g.fillStyle = '#08141d'
    g.fillRect(0, 0, 640, 400)
    g.fillStyle = '#123247'
    g.fillRect(0, 0, 640, 34)
    g.font = '700 17px B612, Helvetica, Arial, sans-serif'
    g.fillStyle = '#d9f1ff'
    g.fillText('GROUND TRACK', 14, 23)
    g.strokeStyle = 'rgba(120,190,220,.22)'
    g.lineWidth = 1
    for (let i = 0; i <= 12; i++) g.strokeRect(16 + i * 34.6, 50, 34.6, 0.01), g.strokeRect(16 + i * 34.6, 50, 0.01, 236)
    for (let i = 0; i <= 6; i++) g.strokeRect(16, 50 + i * 39.3, 415, 0.01)
    for (const [shift, ink] of [[0, '#ffcf6b'], [0.7, 'rgba(255,207,107,.45)'], [1.4, 'rgba(255,207,107,.25)']] as const) {
      g.strokeStyle = ink
      g.lineWidth = 3
      g.beginPath()
      for (let i = 0; i <= 80; i++) g.lineTo(16 + (i / 80) * 415, 168 + Math.sin((i / 80) * Math.PI * 2 + shift) * 86)
      g.stroke()
    }
    g.fillStyle = '#fff'
    g.beginPath()
    g.arc(224, 168, 7, 0, 7)
    g.fill()
    for (let i = 0; i < 12; i++) {
      g.fillStyle = 'rgba(150,215,240,.75)'
      g.fillRect(452, 58 + i * 19, 40 + rand() * 60, 7)
      g.fillStyle = rand() > 0.8 ? '#ffb43c' : '#6fe39a'
      g.fillRect(572, 58 + i * 19, 48, 7)
    }
    g.strokeStyle = '#6fe39a'
    g.lineWidth = 2
    g.beginPath()
    for (let i = 0; i <= 120; i++) g.lineTo(16 + i * 5, 340 + Math.sin(i * 0.33) * 14 + (rand() - 0.5) * 16)
    g.stroke()
  })
}
