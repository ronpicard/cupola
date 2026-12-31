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
