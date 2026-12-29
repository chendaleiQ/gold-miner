import { hasSynergy } from '../config/synergies'
import { BIOMES } from '../config/biomes'
import type { BiomeId, GameState, WorldProfile } from '../types/game'
import { tip } from '../engine/physics'
import { beam, cart, drawBoss, drawItem, miner, oval, path, rect, star, type Ctx } from './art'

const dark = '#382131'

export const SHAFT_TIMBER_PALETTES = {
  gold_valley: {
    base: '#4b2220',
    face: '#642d25',
    grain: '#3a1719',
    highlight: '#8c4832',
    iron: '#3b2b34',
    bolt: '#a68b7c',
  },
  crystal_cavern: {
    base: '#2c2447',
    face: '#3e3361',
    grain: '#1e1834',
    highlight: '#65548f',
    iron: '#2a2b44',
    bolt: '#9f93c7',
  },
  frost_tomb: {
    base: '#243b52',
    face: '#33546e',
    grain: '#192b3d',
    highlight: '#7cb8d4',
    iron: '#2a3a4a',
    bolt: '#b9e8f7',
  },
  lava_core: {
    base: '#2d1419',
    face: '#451d20',
    grain: '#1c0b0e',
    highlight: '#7a3126',
    iron: '#2b1e24',
    bolt: '#c47852',
  },
} as const satisfies Record<
  BiomeId,
  {
    base: string
    face: string
    grain: string
    highlight: string
    iron: string
    bolt: string
  }
>

function drawShaftTimber(c: Ctx, width: number, height: number, floor: number, biome: BiomeId) {
  const pal = SHAFT_TIMBER_PALETTES[biome]
  const postW = 12
  const beamY = floor + 4
  const beamH = 9
  const shaftTop = beamY + beamH
  const shaftH = Math.max(0, height - beamY)
  const gusset = 22

  c.save()
  // Soft inner shadow cast by the timber frame onto the earth walls
  c.fillStyle = '#14091433'
  c.fillRect(postW, shaftTop, 3, Math.max(0, height - shaftTop))
  c.fillRect(width - postW - 3, shaftTop, 3, Math.max(0, height - shaftTop))
  c.fillRect(postW, shaftTop, Math.max(0, width - postW * 2), 3)

  // Left & right vertical mine-shaft timber support posts
  for (const side of [0, 1] as const) {
    const x = side === 0 ? 0 : width - postW
    const innerEdge = side === 0 ? postW - 2 : x
    c.fillStyle = pal.base
    c.fillRect(x, beamY, postW, shaftH)
    c.fillStyle = pal.face
    c.fillRect(side === 0 ? x + 3 : x + 2, beamY, postW - 5, shaftH)
    c.fillStyle = pal.highlight
    c.fillRect(innerEdge, shaftTop, 1.5, Math.max(0, height - shaftTop))
    // Subtle deterministic wood grain striations
    c.fillStyle = pal.grain
    c.fillRect(x + 4, shaftTop, 1, Math.max(0, height - shaftTop))
    c.fillRect(x + 8, shaftTop + 18, 1, Math.max(0, height - shaftTop - 18))
    // Iron strap bands and nails along each vertical post
    for (let y = shaftTop + 56; y < height - 24; y += 116) {
      c.fillStyle = pal.iron
      c.fillRect(x, y, postW, 7)
      oval(c, x + 3.5, y + 3.5, 1.1, 1.1, pal.bolt)
      oval(c, x + postW - 3.5, y + 3.5, 1.1, 1.1, pal.bolt)
    }
  }

  // Thin horizontal timber support crossbeam directly underneath the surface floor line
  c.fillStyle = pal.base
  c.fillRect(0, beamY, width, beamH)
  c.fillStyle = pal.face
  c.fillRect(0, beamY + 1.5, width, beamH - 3.5)
  c.fillStyle = pal.highlight
  c.fillRect(0, beamY + 1, width, 1.2)
  c.fillStyle = pal.grain
  c.fillRect(postW, beamY + 4.5, Math.max(0, width - postW * 2), 1)
  c.fillRect(postW, beamY + 7.5, Math.max(0, width - postW * 2), 1.5)

  // Deterministic iron bracket straps along the horizontal crossbeam
  for (let x = 96; x < width - 72; x += 140) {
    c.fillStyle = pal.iron
    c.fillRect(x, beamY, 6, beamH)
    oval(c, x + 3, beamY + 2.5, 1, 1, pal.bolt)
    oval(c, x + 3, beamY + beamH - 2.5, 1, 1, pal.bolt)
  }

  // Compact corner gusset braces tucked at the top-left and top-right underground junctions
  path(
    c,
    [
      postW,
      shaftTop,
      postW + gusset,
      shaftTop,
      postW + gusset - 6,
      shaftTop + 6,
      postW + 6,
      shaftTop + gusset - 6,
      postW,
      shaftTop + gusset,
    ],
    pal.face,
    pal.base,
    1.8,
  )
  path(
    c,
    [
      width - postW,
      shaftTop,
      width - postW - gusset,
      shaftTop,
      width - postW - gusset + 6,
      shaftTop + 6,
      width - postW - 6,
      shaftTop + gusset - 6,
      width - postW,
      shaftTop + gusset,
    ],
    pal.face,
    pal.base,
    1.8,
  )

  // Corner iron joinery plates at post-beam intersections
  for (const x of [0, width - postW]) {
    c.fillStyle = pal.iron
    c.fillRect(x, beamY, postW, beamH)
    oval(c, x + 3.5, beamY + beamH / 2, 1.2, 1.2, pal.bolt)
    oval(c, x + postW - 3.5, beamY + beamH / 2, 1.2, 1.2, pal.bolt)
  }
  c.restore()
}

function landscape(c: Ctx, title: boolean, world: WorldProfile, biome: BiomeId) {
  const { width, height, surface } = world
  const portrait = world.orientation === 'portrait'
  const floor = title ? (portrait ? 588 : 486) : surface
  const sky = c.createLinearGradient(0, 0, 0, floor)
  sky.addColorStop(0, '#dc5965')
  sky.addColorStop(0.48, '#ff9954')
  sky.addColorStop(1, '#ffdf81')
  c.fillStyle = sky
  c.fillRect(0, 0, width, floor)
  const sx = width * (title ? 0.76 : portrait ? 0.8 : 0.7),
    sy = floor * (portrait && title ? 0.66 : 0.52),
    radius = floor * (portrait && title ? 0.18 : 0.32)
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
  c.scale(width / 960, floor / 200)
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
    c.translate((x * width) / 960, floor)
    c.scale((h / 50) * (title ? 2 : 1), (h / 50) * (title ? 2 : 1))
    rect(c, -4, -50, 8, 52, 4, '#553142')
    for (const i of [-1, 1])
      path(c, [0, -17 + i * 4, i * 12, -21 + i * 4, i * 12, -32 + i * 4], '', '#553142', 6)
    c.restore()
  }
  // Trestle railway
  const by = floor - (title ? 57 : 20)
  for (let x = 0; x < width; x += 54) {
    path(c, [x, floor, x, by, x + 54, floor, x + 54, by, x, floor], '', '#5f3140', title ? 7 : 3)
  }
  rect(c, 0, by, width, title ? 9 : 4, 0, '#54273a')
  if (!title) {
    c.save()
    c.translate(width / 2 - 480, floor - 132)
    for (const x of [350, 532]) beam(c, x, 41, 14, 91)
    path(c, [342, 79, 377, 38, 513, 38, 551, 79], '', '#642d25', 9)
    path(c, [320, 47, 361, 12, 530, 12, 574, 47], '#a7362a', dark, 4)
    path(c, [334, 41, 364, 16, 528, 16, 559, 41], '#e36a33')
    for (let x = 373; x < 530; x += 26) path(c, [x, 16, x + (x - 448) * 0.21, 40], '', '#b44b29', 4)
    beam(c, 320, 40, 253, 11)
    beam(c, 302, 121, 282, 12)
    cart(c, portrait ? 259 : 234, 122, 0.48, 1)
    path(c, [565, 51, 565, 73], '', dark, 2)
    rect(c, 558, 70, 14, 21, 3, '#ffbd37', dark)
    rect(c, 561, 74, 8, 12, 2, '#fffaa2')
    c.restore()
  }
  const soil = c.createLinearGradient(0, floor, 0, height)
  const palette = BIOMES[biome]
  palette.soil.forEach((color, i) => soil.addColorStop(i / 2, color))
  c.fillStyle = soil
  c.fillRect(0, floor, width, height - floor)
  for (let i = 0; i < (height - floor) / 83; i++) {
    const points: number[] = []
    for (let x = 0; x <= width + 24; x += 24)
      points.push(x, floor + 34 + i * 83 + Math.sin(x * 0.012 + i) * 17 + Math.sin(x * 0.03) * 6)
    path(c, [...points, width, height, 0, height], '#2a102418')
    path(c, points, '', '#ffc1760d', 4)
  }
  let seed = 59
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 1200; i++) {
    const x = rand() * width,
      y = floor + rand() * (height - floor),
      r = rand() ** 4 * 11 + 1
    oval(c, x, y, r, r * 0.52, i % 2 ? '#270e221e' : '#ffb45a13')
    if (r > 8)
      path(
        c,
        [x - r, y, x - r * 0.35, y - r * 0.52, x + r * 0.7, y - r * 0.38],
        '',
        '#ffcb8c17',
        1.5,
      )
  }
  for (let i = 0; i < width; i += 23) {
    const h = rand() * 13 + 8
    path(
      c,
      [i, floor, i + 25, floor, i + 20, floor + h, i + 8, floor + h + 5, i, floor + h],
      '#5a2830',
    )
    path(
      c,
      [
        i,
        floor,
        i + 25,
        floor,
        i + 20,
        floor + h * 0.6,
        i + 8,
        floor + h * 0.6 + 4,
        i,
        floor + h * 0.6,
      ],
      '#c56832',
    )
  }
  rect(c, 0, floor - 3, width, 7, 0, palette.accent)
  if (!title) drawShaftTimber(c, width, height, floor, biome)
  for (let x = 9; x < width; x += 28 + rand() * 34) {
    const h = 20 + rand() * 38
    if (biome === 'crystal_cavern') {
      path(
        c,
        [x - 13, height, x - 7, height - h * 0.7, x + 8, height - h, x + 12, height],
        '#885dba80',
      )
      path(c, [x, height, x + 8, height - h, x + 12, height], '#f0caff77')
    } else if (biome === 'frost_tomb') {
      path(c, [x - 12, floor + 4, x + 10, floor + 4, x, floor + h], '#83e9ffb0')
      path(c, [x - 12, floor + 4, x - 5, floor + 4, x, floor + h], '#deffffbd')
    } else if (biome === 'lava_core') {
      const fissure = [
        x,
        height,
        x - 11,
        height - h * 0.4,
        x + 6,
        height - h * 0.7,
        x + 3,
        height - h,
      ]
      path(c, fissure, '', '#e9372066', 9)
      path(c, fissure, '', '#ff9a4fbd', 2)
    }
  }
  if (title) {
    rect(c, 0, floor + 10, width, height - floor, 0, '#23172a88')
    beam(c, -8, floor - 15, width + 16, 14)
  }
}

function hookEffects(c: Ctx, s: GameState, t: number) {
  const h = s.hook
  const p = tip(h)
  c.save()
  if (s.perks.laser_sight && h.state === 'swinging') {
    const reach = Math.hypot(s.world.width, s.world.height)
    c.setLineDash([1, 13])
    c.lineDashOffset = -t * 20
    path(
      c,
      [p.x, p.y, p.x + reach * Math.cos(h.angle), p.y + reach * Math.sin(h.angle)],
      '',
      '#ffe688dd',
      3.2,
    )
    c.setLineDash([])
  }
  if (s.ultimateFlash > 0) {
    const progress = 1 - s.ultimateFlash / 0.7
    const radius = 24 + 320 * progress
    c.globalAlpha = 1 - progress
    oval(c, p.x, p.y, radius, radius, '#98edff19', '#94faff', 8 - progress * 6)
    oval(c, p.x, p.y, radius - 14, radius - 14, 'transparent', '#fff49f', 2)
    c.globalAlpha = 1
  }
  const electro = s.magnetArcs.length && hasSynergy(s.perks, 'electro_storm')
  for (const arc of s.magnetArcs) {
    c.globalAlpha = Math.min(1, arc.life * 6)
    const line = [arc.x, arc.y]
    for (let i = 1; i < 6; i++) {
      line.push(
        arc.x + ((p.x - arc.x) * i) / 6 + 5 * Math.cos(t * 55 + i * 3),
        arc.y + ((p.y - arc.y) * i) / 6 + 6 * Math.sin(t * 40 + i * 3),
      )
    }
    line.push(p.x, p.y)
    path(c, line, '', electro ? '#26eaff' : '#378aff', electro ? 7 : 5)
    path(c, line, '', electro ? '#ffe376' : '#bbffff', 2)
    if (electro) star(c, arc.x, arc.y, 11, '#ffda55')
  }
  c.globalAlpha = 1
  if (s.feverRemaining > 0) {
    const r = 47 + 6 * Math.sin(t * 10)
    const halo = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, r)
    halo.addColorStop(0, '#fff894df')
    halo.addColorStop(1, '#ffc52c00')
    c.fillStyle = halo
    c.fillRect(p.x - r, p.y - r, 2 * r, 2 * r)
    for (let i = 0; i < 9; i++) {
      const a = t * 3 + i * 2.4
      star(
        c,
        p.x + 0.8 * r * Math.cos(a),
        p.y + 0.8 * r * Math.sin(a),
        4 + 2 * Math.sin(a * 5),
        '#fff192',
      )
    }
  }
  c.restore()
}

function winch(c: Ctx, s: GameState, t: number) {
  const { origin } = s.hook
  c.save()
  c.translate(origin.x - 480, origin.y - 132)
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
  c.restore()
  hookEffects(c, s, t)
  const rope = [origin.x, origin.y - 8, origin.x, origin.y, p.x, p.y]
  path(c, rope, '', dark, 5)
  path(c, rope, '', '#edb66c', 2.4)
  if (item) drawItem(c, item.kind, p.x, p.y, item.radius, t, item)
  c.save()
  if (item?.kind === 'mimic_chest') {
    const x = Math.max(64, Math.min(s.world.width - 64, p.x))
    const y = p.y - 38 + Math.sin(t * 10) * 3
    rect(c, x - 56, y - 23, 112, 29, 10, '#421832ed', '#ffcb56')
    c.textAlign = 'center'
    c.font = 'bold 17px system-ui'
    c.fillStyle = '#ffed95'
    c.fillText('连点拔河 ↑', x, y - 2)
  }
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
  private terrain?: BiomeId | 'title'
  private scale = 1
  private time = 0
  constructor(
    private canvas: HTMLCanvasElement,
    world: WorldProfile,
  ) {
    this.c = canvas.getContext('2d')!
    this.resize(world)
  }
  resize(world: WorldProfile) {
    // Size the backing buffers from viewport width only. Address bar changes
    // affect the CSS layout without clearing the current frame or cached terrain.
    const portrait = world.orientation === 'portrait'
    const cssWidth = Math.min(window.innerWidth, portrait ? 660 : 1080)
    const dpr = Math.min(window.devicePixelRatio || 1, 3)
    const scale = Math.max(1, ((dpr * cssWidth) / world.width) * (portrait ? 1.2 : 1))
    const width = Math.round(world.width * scale)
    const height = Math.round(world.height * scale)
    // Reassigning canvas dimensions clears both buffers, even at the same size.
    if (width === this.background.width && height === this.background.height) return
    this.scale = scale
    this.canvas.width = this.background.width = width
    this.canvas.height = this.background.height = height
    this.terrain = undefined
  }
  draw(s: GameState, dt: number) {
    const c = this.c,
      cover = s.phase === 'title'
    if (
      cover ||
      s.phase === 'playing' ||
      s.phase === 'levelIntro' ||
      s.phase === 'levelClear' ||
      s.phase === 'dailyComplete'
    )
      this.time += dt
    const t = this.time
    const terrain = cover ? 'title' : s.biome
    if (this.terrain !== terrain) {
      const bg = this.background.getContext('2d')!
      bg.setTransform(this.scale, 0, 0, this.scale, 0, 0)
      bg.lineJoin = bg.lineCap = 'round'
      landscape(bg, cover, s.world, cover ? 'gold_valley' : s.biome)
      this.terrain = terrain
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
      if (s.world.orientation === 'portrait') {
        miner(c, 312, 571, 2.68, t, s)
        cart(c, 149, 555, 1.18, t)
        drawItem(c, 'gold_medium', 438, 554, 23, t)
        drawItem(c, 'gold_small', 473, 563, 14, t)
        for (let i = 0; i < 12; i++)
          star(c, 47 + ((i * 101) % 452), 260 + ((i * 67) % 267), 4 + Math.sin(t * 3 + i * 4) * 4)
        return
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
    const frozen = s.ultimateRemaining > 0
    for (const i of s.items)
      if (i.active) drawItem(c, i.kind, i.x, i.y, i.radius, frozen && i.vx ? 0 : t, i)
    if (s.boss) drawBoss(c, s.boss, frozen ? 0 : t)
    winch(c, s, t)
    for (const p of s.particles) {
      c.globalAlpha = Math.min(1, p.life * 3)
      const r = (p.size * p.life) / p.duration
      if (p.type === 'shockwave') {
        const radius = p.size - r
        oval(c, p.x, p.y, radius, radius, 'transparent', p.color, 5)
      } else if (p.type === 'spark') star(c, p.x, p.y, r, p.color)
      else if (p.type === 'shard') {
        c.save()
        c.translate(p.x, p.y)
        c.rotate(p.life * 10 + p.vx)
        path(c, [-r, r, 0, -2 * r, r * 0.6, 0], p.color, '#ecffff', 1)
        c.restore()
      } else oval(c, p.x, p.y, r, r, p.color)
    }
    c.textAlign = 'center'
    c.font = '900 25px system-ui'
    for (const p of s.popups) {
      c.globalAlpha = Math.min(1, p.life * 3)
      c.strokeStyle = dark
      c.lineWidth = 6
      // Long penalty messages remain readable even on a side-wall miss.
      const margin = Math.min(s.world.width / 2, c.measureText(p.text).width / 2 + 6)
      const x = Math.max(margin, Math.min(s.world.width - margin, p.x))
      c.strokeText(p.text, x, p.y)
      c.fillStyle = p.color
      c.fillText(p.text, x, p.y)
    }
    c.globalAlpha = 1
    const fever = s.feverRemaining > 0
    if (s.phase === 'playing' && (frozen || fever || s.timeLeft <= 10)) {
      const { width, height } = s.world
      c.setTransform(this.scale, 0, 0, this.scale, 0, 0)
      // Align the flash with the exact second used by the HUD and tick sound.
      if (frozen) {
        c.fillStyle = '#79cfff21'
        c.fillRect(0, 0, width, height)
      }
      const color = frozen ? '#8cfaff' : fever ? '#ffcc24' : '#ff4127'
      c.globalAlpha = frozen
        ? 0.66
        : fever
          ? 0.42 + 0.13 * Math.sin(t * 7)
          : 0.18 + 0.29 * Math.max(0, Math.cos(s.timeLeft * Math.PI * 2)) ** 2
      for (const horizontal of [true, false]) {
        const edge = c.createLinearGradient(0, 0, horizontal ? width : 0, horizontal ? 0 : height)
        edge.addColorStop(0, color)
        edge.addColorStop(0.09, color + '00')
        edge.addColorStop(0.91, color + '00')
        edge.addColorStop(1, color)
        c.fillStyle = edge
        c.fillRect(0, 0, width, height)
      }
      c.globalAlpha = 1
    }
  }
}
