import * as THREE from 'three'

// Every texture is drawn here, so the room loads no pictures.
let seed = 7
export const random = () => {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}

export function paint(width, height, draw, { repeat, data = false } = {}) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  draw(context, width, height)
  const texture = new THREE.CanvasTexture(canvas)
  if (!data) texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  if (repeat) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping
    texture.repeat.set(...repeat)
  }
  texture.redraw = () => {
    draw(context, width, height)
    texture.needsUpdate = true
  }
  return texture
}

export const grain = (c, w, h, amount, count) => {
  for (let i = 0; i < count; i++) {
    c.fillStyle = `rgba(${random() > 0.5 ? '255,255,255' : '0,0,0'},${random() * amount})`
    c.fillRect(random() * w, random() * h, 1 + random() * 2, 1 + random() * 2)
  }
}

function strands(c, x, y, w, h, tone, count) {
  c.save()
  c.beginPath()
  c.rect(x, y, w, h)
  c.clip()
  for (let i = 0; i < count; i++) {
    const at = y + random() * h
    c.strokeStyle = `rgba(${tone},${0.04 + random() * 0.12})`
    c.lineWidth = 0.5 + random() * 1.8
    c.beginPath()
    c.moveTo(x, at)
    c.bezierCurveTo(
      x + w * 0.3,
      at + (random() - 0.5) * 9,
      x + w * 0.6,
      at + (random() - 0.5) * 9,
      x + w,
      at + (random() - 0.5) * 5,
    )
    c.stroke()
  }
  c.restore()
}

export const floor = () =>
  paint(2048, 2048, (c, w, h) => {
    const rows = 16
    const tall = h / rows
    for (let row = 0; row < rows; row++) {
      let x = -random() * 500
      while (x < w) {
        const long = 420 + random() * 380
        const l = 56 + random() * 11
        c.fillStyle = `hsl(${27 + random() * 5} ${38 + random() * 9}% ${l}%)`
        c.fillRect(x, row * tall, long, tall)
        strands(c, x, row * tall, long, tall, '96,56,24', 26)
        c.fillStyle = 'rgba(60,32,14,.55)'
        c.fillRect(x, row * tall, 2.5, tall)
        x += long
      }
      c.fillStyle = 'rgba(60,32,14,.5)'
      c.fillRect(0, row * tall, w, 2.5)
      c.fillStyle = 'rgba(255,235,205,.16)'
      c.fillRect(0, row * tall + 2.5, w, 1.5)
    }
  })

export const wood = (hue = 27, light = 42) =>
  paint(512, 256, (c, w, h) => {
    c.fillStyle = `hsl(${hue} 42% ${light}%)`
    c.fillRect(0, 0, w, h)
    strands(c, 0, 0, w, h, '50,24,8', 130)
    strands(c, 0, 0, w, h, '255,214,160', 40)
  })

export const plaster = (colour) =>
  paint(1024, 1024, (c, w, h) => {
    c.fillStyle = colour
    c.fillRect(0, 0, w, h)
    for (let i = 0; i < 260; i++) {
      const [x, y, r] = [random() * w, random() * h, 40 + random() * 120]
      const g = c.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, `rgba(${random() > 0.5 ? '255,255,255' : '40,50,40'},.03)`)
      g.addColorStop(1, 'rgba(0,0,0,0)')
      c.fillStyle = g
      c.fillRect(x - r, y - r, r * 2, r * 2)
    }
    grain(c, w, h, 0.05, 22000)
  })

export const weave = (colour, repeat) =>
  paint(
    256,
    256,
    (c, w, h) => {
      c.fillStyle = colour
      c.fillRect(0, 0, w, h)
      for (let y = 0; y < h; y += 8) {
        for (let x = 0; x < w; x += 8) {
          c.fillStyle =
            (x / 8 + y / 8) % 2
              ? `rgba(255,255,255,${0.05 + random() * 0.08})`
              : `rgba(0,0,0,${0.05 + random() * 0.09})`
          c.fillRect(x, y, 8, 8)
        }
      }
    },
    { repeat },
  )

export const rug = () =>
  paint(1024, 1024, (c, w) => {
    const m = w / 2
    const rings = [
      ['#e9dcc3', 512],
      ['#c96f4a', 470],
      ['#e9dcc3', 440],
      ['#e3b65f', 330],
      ['#e9dcc3', 306],
      ['#5f7f73', 170],
      ['#e9dcc3', 146],
    ]
    for (const [colour, r] of rings) {
      c.fillStyle = colour
      c.beginPath()
      c.arc(m, m, r, 0, 7)
      c.fill()
    }
    c.fillStyle = '#c96f4a'
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2
      c.beginPath()
      c.arc(m + Math.cos(a) * 385, m + Math.sin(a) * 385, 15, 0, 7)
      c.fill()
    }
    for (let i = 0; i < 26000; i++) {
      const a = random() * 7
      const r = Math.sqrt(random()) * 512
      const [x, y] = [m + Math.cos(a) * r, m + Math.sin(a) * r]
      c.strokeStyle = `rgba(${random() > 0.5 ? '255,250,235' : '60,40,25'},${random() * 0.16})`
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(x + random() * 9 - 4, y + random() * 9 - 4)
      c.stroke()
    }
  })

const box = (c, x, y, w, h, r, colour) => {
  c.fillStyle = colour
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  c.fill()
}

/** A dashboard, for the screen on the desk. */
export const dashboard = (clock) =>
  paint(768, 480, (c, w, h) => {
    box(c, 0, 0, w, h, 0, '#f4efe6')
    box(c, 0, 0, 118, h, 0, '#27463f')
    for (let i = 0; i < 5; i++)
      box(c, 22, 78 + i * 46, i === 0 ? 76 : 58, 14, 7, i === 0 ? '#f0b95e' : '#7fa197')
    c.fillStyle = '#27332f'
    c.font = '600 30px system-ui, sans-serif'
    c.fillText('My Deck', 146, 54)
    const { hours, minutes } = clock()
    c.fillStyle = '#c4603c'
    c.textAlign = 'right'
    c.fillText([hours, minutes].map((n) => String(n).padStart(2, '0')).join(':'), w - 26, 54)
    c.textAlign = 'left'
    box(c, 146, 80, 288, 180, 18, '#fff')
    for (let i = 0; i < 4; i++) {
      box(c, 166, 104 + i * 37, 20, 20, 6, i < 2 ? '#4f8a78' : '#dfe5df')
      box(c, 200, 108 + i * 37, [180, 140, 196, 120][i], 12, 6, i < 2 ? '#c9d3cd' : '#6d7a74')
    }
    box(c, 452, 80, 290, 180, 18, '#fff')
    for (let i = 0; i < 7; i++)
      box(
        c,
        478 + i * 36,
        236 - [50, 84, 66, 110, 92, 128, 104][i],
        22,
        [50, 84, 66, 110, 92, 128, 104][i],
        6,
        i === 5 ? '#e08a4f' : '#8fb5a7',
      )
    box(c, 146, 278, 596, 176, 18, '#fff')
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 15; x++)
        box(
          c,
          168 + x * 37,
          300 + y * 35,
          27,
          25,
          6,
          ['#e3ebe6', '#bcd3c9', '#8fb5a7', '#4f8a78'][(x * 7 + y * 5 + x * y) % 4],
        )
  })

/** `clock` gives the time as `{ hours, minutes }`. */
export const clock = (clock) =>
  paint(512, 512, (c, w) => {
    const m = w / 2
    const { hours, minutes } = clock()
    c.fillStyle = '#fbf6ea'
    c.fillRect(0, 0, w, w)
    const hand = (turn, from, to, width, colour) => {
      const a = turn * Math.PI * 2 - Math.PI / 2
      c.strokeStyle = colour
      c.lineWidth = width
      c.lineCap = 'round'
      c.beginPath()
      c.moveTo(m + Math.cos(a) * from, m + Math.sin(a) * from)
      c.lineTo(m + Math.cos(a) * to, m + Math.sin(a) * to)
      c.stroke()
    }
    for (let i = 0; i < 12; i++) hand(i / 12, 188, i % 3 ? 204 : 212, i % 3 ? 7 : 13, '#4c4038')
    const past = minutes / 60
    hand(((hours % 12) + past) / 12, 0, 108, 18, '#33302b')
    hand(past, 0, 164, 12, '#c4603c')
  })

/** What is outside the window. The sky changes and the hills stay. */
export const view = (top, bottom, hills, extra) =>
  paint(512, 512, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h * 0.75)
    g.addColorStop(0, top)
    g.addColorStop(1, bottom)
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
    extra?.(c, w, h)
    hills.forEach((colour, i) => {
      c.fillStyle = colour
      c.beginPath()
      c.moveTo(0, h)
      for (let x = 0; x <= w; x += 8)
        c.lineTo(x, h * (0.5 + i * 0.13) + Math.sin(x / (70 - i * 12) + i * 2) * (30 - i * 6))
      c.lineTo(w, h)
      c.fill()
    })
    const pine = (x, y, s) => {
      c.fillStyle = hills[3]
      for (let k = 0; k < 3; k++) {
        c.beginPath()
        c.moveTo(x, y - s * (1.5 - k * 0.35))
        c.lineTo(x - s * (0.28 + k * 0.14), y - s * (0.85 - k * 0.38))
        c.lineTo(x + s * (0.28 + k * 0.14), y - s * (0.85 - k * 0.38))
        c.fill()
      }
    }
    for (const [x, y, s] of [
      [60, 430, 60],
      [120, 455, 80],
      [210, 440, 52],
      [330, 460, 74],
      [395, 440, 58],
      [462, 462, 86],
    ])
      pine(x, y, s)
  })

export const soft = () =>
  paint(256, 256, (c, w) => {
    const g = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2)
    g.addColorStop(0, 'rgba(0,0,0,1)')
    g.addColorStop(0.45, 'rgba(0,0,0,.55)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    c.fillStyle = g
    c.fillRect(0, 0, w, w)
  })
