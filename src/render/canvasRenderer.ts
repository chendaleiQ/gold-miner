import type { GameState } from '../types/game'
import { tip } from '../engine/physics'
import { beam, cart, drawItem, miner, oval, path, rect, star, type Ctx } from './art'

const dark = '#382131'
function landscape(c: Ctx, title: boolean) {
  const floor = title ? 486 : 132
  const sky = c.createLinearGradient(0, 0, 0, floor)
  sky.addColorStop(0, '#dc5965')
  sky.addColorStop(0.48, '#ff9954')
  sky.addColorStop(1, '#ffdf81')
  c.fillStyle = sky
  c.fillRect(0, 0, 960, floor)
  const sx = title ? 728 : 672,
    sy = floor * 0.52,
    radius = floor * 0.32
  for (let i = 3; i > 0; i--)
    oval(c, sx, sy, radius * (1 + i * 0.22), radius * (1 + i * 0.22), '#ffe57633')
  oval(c, sx, sy, radius, radius, '#fff2a9')
  for (let i = 0; i < 12; i++) {
    const x = ((i * 331) % 1010) - 30,
      y = (0.09 + ((i * 19) % 48) * 0.01) * floor
    const w = (40 + ((i * 11) % 80)) * (title ? 1.35 : 0.78)
    oval(c, x, y, w, w * 0.035, '#ffdfa581')
    oval(c, x + w * 0.25, y - 4, w * 0.61, w * 0.035, '#ffdf9888')
  }
  c.save()
  c.scale(1, floor / 200)
  for (let i = 0; i < 3; i++) {
    const y = 133 + i * 22
    const hue = ['#ee8a51', '#c95643', '#843d43'][i]
    const shadow = ['#e4784a', '#ac4841', '#70303e'][i]
    path(c, [0, y, 130, y - 12, 400, y + 8, 680, y - 10, 960, y, 960, 201, 0, 201], hue)
    for (let j = 0; j < 7; j++) {
      const x = j * 170 - 40 + ((i * 137 + j * 37) % 110)
      const height = y - (25 + ((j * 13 + i * 31) % 64)) * (Math.abs(x - 500) / 600 + 0.35)
      path(
        c,
        [
          x - 93,
          y + 10,
          x - 34,
          height + 18,
          x - 29,
          height + 4,
          x - 16,
          height + 4,
          x - 13,
          height,
          x + 20,
          height,
          x + 25,
          height + 25,
          x + 34,
          height + 31,
          x + 36,
          y - 18,
          x + 90,
          y + 13,
        ],
        hue,
      )
      path(
        c,
        [
          x - 80,
          y + 6,
          x - 34,
          height + 18,
          x - 29,
          height + 4,
          x - 16,
          height + 4,
          x - 13,
          height,
          x - 7,
          height,
          x - 13,
          height + 26,
          x - 8,
          y - 10,
        ],
        shadow,
      )
      path(c, [x + 4, height + 9, x + 10, height + 13, x + 18, y - 9, x + 4, y - 19], shadow)
    }
  }
  c.restore()
  for (const [x, h] of [
    [40, 51],
    [104, 23],
    [274, 25],
    [809, 49],
    [911, 32],
    [938, 66],
  ]) {
    c.save()
    c.translate(x, floor)
    c.scale((h / 50) * (title ? 2 : 1), (h / 50) * (title ? 2 : 1))
    rect(c, -4, -50, 8, 52, 4, '#553142')
    for (const i of [-1, 1])
      path(c, [0, -17 + i * 4, i * 12, -21 + i * 4, i * 12, -32 + i * 4], '', '#553142', 6)
    c.restore()
  }
  // Trestle railway
  const by = floor - (title ? 57 : 20)
  for (let x = 0; x < 960; x += 54) {
    path(c, [x, floor, x, by, x + 54, floor, x + 54, by, x, floor], '', '#5f3140', title ? 7 : 3)
  }
  rect(c, 0, by, 960, title ? 9 : 4, 0, '#54273a')
  if (!title) {
    for (const x of [350, 532]) beam(c, x, 41, 14, 91)
    path(c, [342, 79, 377, 38, 513, 38, 551, 79], '', '#642d25', 9)
    path(c, [320, 47, 361, 12, 530, 12, 574, 47], '#a7362a', dark, 4)
    path(c, [334, 41, 364, 16, 528, 16, 559, 41], '#e36a33')
    for (let x = 373; x < 530; x += 26) path(c, [x, 16, x + (x - 448) * 0.21, 40], '', '#b44b29', 4)
    beam(c, 320, 40, 253, 11)
    beam(c, 302, 121, 282, 12)
    cart(c, 234, 122, 0.48, 1)
    path(c, [565, 51, 565, 73], '', dark, 2)
    rect(c, 558, 70, 14, 21, 3, '#ffbd37', dark)
    rect(c, 561, 74, 8, 12, 2, '#fffaa2')
  }
  const soil = c.createLinearGradient(0, floor, 0, 640)
  soil.addColorStop(0, '#9b4731')
  soil.addColorStop(0.5, '#65303a')
  soil.addColorStop(1, '#321d32')
  c.fillStyle = soil
  c.fillRect(0, floor, 960, 640 - floor)
  for (let i = 0; i < 7; i++) {
    const points: number[] = []
    for (let x = 0; x <= 960; x += 24)
      points.push(x, floor + 34 + i * 83 + Math.sin(x * 0.012 + i) * 17 + Math.sin(x * 0.03) * 6)
    path(c, [...points, 960, 650, 0, 650], '#2a102418')
    path(c, points, '', '#ffc1760d', 4)
  }
  let seed = 59
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 1200; i++) {
    const x = rand() * 960,
      y = floor + rand() * 510,
      r = rand() ** 4 * 11 + 1
    oval(c, x, y, r, r * 0.52, i % 2 ? '#270e221e' : '#ffb45a13')
    if (r > 8)
      path(c, [x - r, y, x - r * 0.35, y - r * 0.52, x + r * 0.7, y - r * 0.38], '', '#ffcb8c17', 1.5)
  }
  for (let i = 0; i < 960; i += 23) {
    const h = rand() * 13 + 8
    path(c, [i, floor, i + 25, floor, i + 20, floor + h, i + 8, floor + h + 5, i, floor + h], '#5a2830')
    path(
      c,
      [i, floor, i + 25, floor, i + 20, floor + h * 0.6, i + 8, floor + h * 0.6 + 4, i, floor + h * 0.6],
      '#c56832',
    )
  }
  rect(c, 0, floor - 3, 960, 7, 0, '#ffb94f')
  if (title) {
    rect(c, 0, floor + 10, 960, 150, 0, '#23172a88')
    beam(c, -8, 471, 976, 14)
  }
}

function winch(c: Ctx, s: GameState, t: number) {
  miner(c, 427, 123, 0.82, t, s)
  rect(c, 447, 116, 66, 12, 3, '#754029', dark)
  oval(c, 480, 104, 28, 28, '#8c4b31', dark, 4)
  c.save()
  c.translate(480, 104)
  c.rotate(s.hook.length * 0.042)
  oval(c, 0, 0, 22, 22, '#cf793a', dark, 2)
  for (let i = 0; i < 6; i++) {
    c.rotate(Math.PI / 3)
    rect(c, -3, -21, 6, 21, 2, '#803d29')
    oval(c, 0, -24, 1.6, 1.6, '#ffe59f')
  }
  oval(c, 0, 0, 9, 9, '#b4a39a', dark, 2)
  oval(c, 0, 0, 4, 4, dark)
  c.restore()
  const h = s.hook,
    p = tip(h),
    item = h.grabbedItem
  if (s.throwing > 0) {
    const u = 1 - s.throwing / 0.38
    c.save()
    c.translate(466 + u * 46, 86 - 55 * Math.sin(Math.PI * u) + u * 54)
    c.rotate(u * 7)
    rect(c, -4, -10, 8, 20, 2, '#fc4931', dark)
    rect(c, -4, -2, 8, 5, 0, '#ffe884')
    star(c, 1, -14, 5)
    c.restore()
  }
  const rope = [480, 124, 480, 132, p.x, p.y]
  path(c, rope, '', dark, 5)
  path(c, rope, '', '#edb66c', 2.4)
  if (item) drawItem(c, item.kind, p.x, p.y, item.radius, t, item)
  c.save()
  c.translate(p.x, p.y)
  c.rotate(h.angle - Math.PI / 2)
  const r = item?.radius ?? 12
  const spread = item ? r * 0.63 : h.state === 'extending' ? 18 : 11
  for (const sign of [-1, 1]) {
    c.save()
    c.scale(sign, 1)
    const claw = [0, -r - 8, r + 3, -r * 0.45, r + 4, 4, spread, r * 0.71]
    path(c, claw, '', dark, 7)
    path(c, claw, '', '#d6d9db', 4)
    path(c, [spread, r * 0.71, spread - 3, r * 0.61], '', '#fff5c5', 2)
    c.restore()
  }
  oval(c, 0, -r - 7, 6, 6, '#cf793a', dark)
  oval(c, 0, -r - 7, 2, 2, '#fff1ba')
  c.restore()
}

export class CanvasRenderer {
  private c: Ctx
  private background = document.createElement('canvas')
  private cover?: boolean
  private scale = 1
  private time = 0
  constructor(private canvas: HTMLCanvasElement) {
    this.c = canvas.getContext('2d')!
    this.resize()
  }
  resize() {
    this.scale = Math.min(window.devicePixelRatio || 1, 3) * Math.max(1, this.canvas.clientWidth / 960)
    this.canvas.width = this.background.width = Math.round(960 * this.scale)
    this.canvas.height = this.background.height = Math.round(640 * this.scale)
    this.cover = undefined
  }
  draw(s: GameState, dt: number) {
    const c = this.c,
      cover = s.phase === 'title'
    if (s.phase !== 'paused' && s.phase !== 'shop' && s.phase !== 'gameOver') this.time += dt
    const t = this.time
    if (this.cover !== cover) {
      const bg = this.background.getContext('2d')!
      bg.setTransform(this.scale, 0, 0, this.scale, 0, 0)
      bg.lineJoin = bg.lineCap = 'round'
      landscape(bg, cover)
      this.cover = cover
    }
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.drawImage(this.background, 0, 0)
    c.setTransform(this.scale, 0, 0, this.scale, 0, 0)
    c.lineJoin = c.lineCap = 'round'
    if (cover) {
      for (let i = 0; i < 5; i++) {
        const x = ((i * 23 + t * 10) % 1100) - 22,
          y = 75 + (i % 3) * 15
        path(c, [x - 9, y - 3, x, y + 1, x + 9, y - 4], '', '#723243', 2.5)
      }
      miner(c, 744, 469, 3.48, t, s)
      cart(c, 606, 451, 1.29, t)
      drawItem(c, 'gold_medium', 848, 452, 22, t)
      drawItem(c, 'gold_small', 879, 461, 14, t)
      for (let i = 0; i < 15; i++)
        star(c, 507 + ((i * 101) % 399), 95 + ((i * 67) % 339), 5 + Math.sin(t * 3 + i * 4) * 5)
      return
    }
    c.translate(Math.sin(t * 143) * s.shake * 20, Math.cos(t * 171) * s.shake * 15)
    for (const i of s.items) if (i.active) drawItem(c, i.kind, i.x, i.y, i.radius, t, i)
    winch(c, s, t)
    for (const p of s.particles) {
      c.globalAlpha = Math.min(1, p.life * 3)
      const r = (p.size * p.life) / p.duration
      if (p.type === 'spark') star(c, p.x, p.y, r, p.color)
      else oval(c, p.x, p.y, r, r, p.color)
    }
    c.textAlign = 'center'
    c.font = '900 25px system-ui'
    for (const p of s.popups) {
      c.globalAlpha = Math.min(1, p.life * 3)
      c.strokeStyle = dark
      c.lineWidth = 6
      c.strokeText(p.text, p.x, p.y)
      c.fillStyle = p.color
      c.fillText(p.text, p.x, p.y)
    }
    c.globalAlpha = 1
    if (s.phase === 'playing' && s.timeLeft <= 10) {
      c.strokeStyle = 'rgba(255,63,43,' + (0.55 + 0.32 * Math.sin(t * 9)) + ')'
      c.lineWidth = 13
      c.strokeRect(0, 0, 960, 640)
    }
  }
}
