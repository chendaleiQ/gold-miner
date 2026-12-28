import type { BossState, GameState, MineItemKind } from '../types/game'
import { shieldStones } from '../config/bosses'
import { ITEMS } from '../config/items'

export type Ctx = CanvasRenderingContext2D
const ink = '#392031'
const tau = Math.PI * 2

export function path(c: Ctx, points: number[], fill: string, stroke = '', width = 2) {
  c.beginPath()
  c.moveTo(points[0], points[1])
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1])
  if (fill) {
    c.closePath()
    c.fillStyle = fill
    c.fill()
  }
  if (stroke) {
    c.strokeStyle = stroke
    c.lineWidth = width
    c.stroke()
  }
}

export function oval(
  c: Ctx,
  x: number,
  y: number,
  rx: number,
  ry: number,
  fill: string,
  stroke = '',
  width = 2,
) {
  c.beginPath()
  c.ellipse(x, y, rx, ry, 0, 0, tau)
  c.fillStyle = fill
  c.fill()
  if (stroke) {
    c.strokeStyle = stroke
    c.lineWidth = width
    c.stroke()
  }
}

export function rect(
  c: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  fill: string,
  stroke = '',
  width = 2,
) {
  c.beginPath()
  c.roundRect(x, y, w, h, radius)
  c.fillStyle = fill
  c.fill()
  if (stroke) {
    c.strokeStyle = stroke
    c.lineWidth = width
    c.stroke()
  }
}

export function star(c: Ctx, x: number, y: number, r: number, color = '#fff9d2') {
  c.save()
  c.translate(x, y)
  c.scale(r, r)
  path(c, [0, -1.3, 0.19, -0.21, 1, 0, 0.19, 0.21, 0, 1.3, -0.19, 0.21, -1, 0, -0.19, -0.21], color)
  c.restore()
}

function gem(c: Ctx, y = 0, scale = 1) {
  c.save()
  c.translate(0, y)
  c.scale(scale, scale)
  const { color, highlight } = ITEMS.diamond
  path(c, [-19, -4, -10, -14, 10, -14, 19, -4, 0, 16], color, '#183153', 3)
  path(c, [-17, -4, -10, -13, -6, -4, 6, -4, 10, -13, 17, -4], highlight)
  path(c, [-17, -4, -6, -4, 0, 14], '#009ac8')
  path(c, [6, -4, 17, -4, 0, 14], '#1377bf')
  path(c, [-6, -4, 0, -13, 6, -4, 0, 12], '#a6ffff')
  path(c, [-16, -4, 16, -4], '', '#fff', 1.6)
  c.restore()
}

export function drawItem(
  c: Ctx,
  kind: MineItemKind,
  x: number,
  y: number,
  radius: number,
  t: number,
  motion?: { vx: number; active: boolean; iceIntact?: boolean },
) {
  const { color, highlight } = ITEMS[kind]
  const shine = Math.max(0, Math.sin(t * 3.7 + x * 0.13)) ** 5
  c.save()
  c.translate(x, y)
  c.scale(radius / 18, radius / 18)
  oval(c, 0, 5, 17, 14, '#260f2644')
  if (kind === 'cursed_rock') {
    path(c, [-18, 4, -13, -11, -2, -18, 13, -12, 18, 2, 10, 15, -7, 17], color, '#0e081c', 3)
    path(c, [-17, 4, -12, -10, -2, -16, 11, -12, -4, -8], '#584171')
    path(c, [-6, 15, 6, 7, 16, 1, 10, 14], '#3e285c')
    c.shadowColor = '#bd23ff'
    c.shadowBlur = 7 + 3 * Math.sin(t * 4)
    path(c, [-3, -16, 2, -8, -3, -2, 4, 4, 0, 15], '', highlight, 2.6)
    path(c, [-15, 2, -9, -3, -3, -2, 8, -5, 14, -1], '', '#fcbeff', 1.6)
    path(c, [-11, 2, -4, 5, -7, 8, -11, 7], '#fb8afe')
    path(c, [11, 2, 4, 5, 7, 8, 11, 7], '#fb8afe')
  } else if (kind === 'jammer_ore') {
    const pulse = Math.sin(t * 6)
    c.setLineDash([5, 5])
    c.lineDashOffset = -t * 22
    oval(c, 0, 0, 23 + pulse, 23 + pulse, '#11dfff13', color, 1.8)
    c.setLineDash([])
    c.shadowBlur = 9 + 4 * pulse
    c.shadowColor = color
    path(c, [0, -19, 15, -7, 13, 9, 0, 18, -13, 9, -15, -7], color, '#092040', 3)
    path(c, [0, -17, 14, -6, 12, 8, 0, 17], highlight)
    path(c, [-14, -6, -5, -5, 0, 17, -12, 8], '#1071b4')
    path(c, [14, -6, 6, -4, 0, 17, 12, 8], '#a71b61')
    path(c, [5, -13, -8, 2, -1, 2, -5, 13, 8, -3, 1, -3], '#fff', '#263751', 1.3)
  } else if (kind.startsWith('gold') || kind.startsWith('rock')) {
    const gold = kind.startsWith('gold')
    c.rotate(Math.sin(x) * 0.23)
    const shade = gold ? '#e47510' : '#4c435c'
    path(
      c,
      [-19, 3, -14, -10, -4, -17, 9, -15, 17, -5, 19, 7, 10, 16, -6, 17, -16, 12],
      color,
      ink,
      2.5,
    )
    path(c, [-18, 3, -13, -9, -4, -16, 9, -14, 1, -9, -8, -7, -11, 1], highlight)
    path(c, [-18, 3, -11, 1, -5, 11, 9, 8, 16, -5, 18, 7, 10, 15, -6, 16, -15, 11], shade)
    path(c, [-5, 11, 9, 8, 17, 6, 10, 14], gold ? '#ffcc26' : '#635b70')
    path(c, [1, -9, 8, -14, 15, -5, 10, 0], gold ? '#ffda3a' : '#93899c')
    if (gold) {
      path(c, [-13, -8, -4, -15, 3, -14, -5, -11], '#fffcd1')
      path(c, [-9, -1, -5, -6, -2, -4, -6, 0], '#fff59e')
      star(c, 9, -11, 3 + shine * 7)
    } else {
      path(c, [2, -15, -3, -5, 4, -3, -3, 7, 0, -1, -6, -3], '#44384a')
      oval(c, 9, 4, 2, 1.5, shade)
      oval(c, -10, 2, 1.4, 1, shade)
    }
  } else if (kind === 'diamond') {
    gem(c)
    star(c, 9, -11, 4 + shine * 10)
  } else if (kind === 'mythril') {
    path(c, [-17, 7, -13, -8, -2, -18, 12, -12, 18, 3, 7, 16, -9, 15], color, '#302454', 3)
    path(c, [-16, 7, -12, -8, -2, -16, -5, -3], highlight)
    path(c, [-5, -3, -2, -16, 11, -11, 6, -4], '#c8cbff')
    path(c, [-16, 7, -5, -3, 6, -4, 4, 9], '#edeaff')
    path(c, [6, -4, 11, -11, 17, 3, 6, 15, 4, 9], '#7350c9')
    path(c, [-15, 8, 4, 9, 6, 15, -9, 14], '#5545a4')
    star(c, 6, -5, 5 + 8 * shine, '#fff')
    star(c, -10, 8, 5 - 3 * shine, '#ffd6ff')
  } else if (kind === 'frozen_chest' || kind === 'mimic_chest') {
    const mimic = kind === 'mimic_chest'
    const struggling = mimic && motion?.active === false
    const bite = Math.sin(t * (struggling ? 22 : 4))
    if (mimic) c.rotate(bite * (struggling ? 0.16 : 0.04))
    rect(c, -16, -7, 32, 21, 4, color, ink, 2.5)
    for (const x of [-13, 9]) rect(c, x, -6, 4, 19, 1, '#ffba3a', ink, 1)
    rect(c, -16, -7, 32, 12, 3, ink)
    c.save()
    c.translate(0, mimic ? -2 - bite * 2 : 0)
    rect(c, -17, -13, 34, 12, 5, color, ink, 2)
    rect(c, -17, -5, 34, 4, 1, '#ffb938', ink, 1)
    if (mimic) {
      for (const side of [-1, 1]) {
        c.save()
        c.scale(side, 1)
        path(c, [5, 0, 11, 0, 7, 6], '#fffcd9')
        c.shadowColor = '#ff9800'
        c.shadowBlur = 8
        path(c, [2, -8, 12, -12, 9, -6, 4, -6], '#ffe954')
        c.restore()
      }
    }
    c.restore()
    if (mimic) oval(c, 0, 5, 4, 2 + bite, '#ff6981')
    else {
      rect(c, -5, -5, 10, 11, 2, '#ffdd65', ink, 1.5)
      oval(c, 0, 0, 1.6, 2.5, ink)
      if (motion?.iceIntact !== false) {
        path(
          c,
          [-19, 8, -18, -10, -10, -18, 12, -17, 19, -7, 18, 12, 9, 18, -13, 16],
          '#6ce9ffab',
          '#d6ffff',
          2,
        )
        path(c, [-17, 0, -16, -9, -9, -16, 5, -15], '#efffff')
        path(c, [-8, 15, 1, 4, -3, 0, 7, -9], '', '#fff', 1.3)
      }
      star(c, 13, -11, 4 + shine * 5, highlight)
    }
  } else if (kind === 'tnt') {
    c.rotate(-0.12)
    path(c, [0, -15, 2, -24, 10, -27], '', ink, 3)
    star(c, 10, -27, 5 + shine * 4, '#ffb42e')
    star(c, 10, -27, 3)
    rect(c, -15, -17, 30, 35, 6, color, ink, 2.5)
    rect(c, -11, -14, 5, 28, 2, highlight)
    for (const yy of [-15, 10]) rect(c, -17, yy, 34, 5, 2, '#675269', ink, 1.5)
    rect(c, -15, -6, 30, 13, 1, '#ffedb0')
    c.font = '900 12px sans-serif'
    c.textAlign = 'center'
    c.fillStyle = '#ad2325'
    c.fillText('TNT', 0, 5)
  } else if (kind === 'mystery_bag') {
    path(
      c,
      [-5, -10, -11, -19, -2, -17, 8, -20, 5, -10, 14, 0, 16, 11, 10, 17, -11, 17, -17, 10, -14, 0],
      color,
      ink,
      2.5,
    )
    oval(c, -3, 4, 11, 11, highlight)
    rect(c, -8, -12, 16, 5, 2, '#c94037', ink, 1.5)
    c.fillStyle = '#702b25'
    c.textAlign = 'center'
    c.font = '900 23px sans-serif'
    c.fillText('?', 0, 13)
  } else {
    c.scale(motion && motion.vx < 0 ? -1 : 1, 1)
    const gait = motion?.active ? Math.sin(t * 14) : 0
    for (const side of [-1, 1])
      oval(c, side * 9 + gait * side * 3, 12 + gait * side * 2, 6, 4, highlight, ink)
    c.translate(0, Math.abs(gait) * -2)
    oval(c, -1, 1, 18, 13, color, ink)
    oval(c, -2, -9, 5, 5, '#ff9b85', ink)
    oval(c, 10, 4, 10, 7, highlight, ink, 1.5)
    oval(c, 19, 1, 4, 3, '#ff6276', ink, 1.3)
    oval(c, 6, -4, 3, 4, ink)
    oval(c, 7, -5, 1, 1, 'white')
    oval(c, -9, 6, 5, 3, highlight, ink, 1)
    if (kind === 'mole_diamond') {
      gem(c, -15, 0.68)
      star(c, -5, -21, 3 + shine * 5)
    }
  }
  c.restore()
}

// Local coordinates are relative to the miner's boots.
export function miner(c: Ctx, x: number, y: number, scale: number, t: number, s: GameState) {
  const greeting = s.phase === 'title' || s.phase === 'levelClear'
  const strain = (s.hook.grabbedItem?.weight ?? 0) > 2
  const reach = s.hook.state === 'extending'
  const lift = s.throwing > 0 || greeting
  const bounce = Math.sin(t * (strain ? 18 : 3)) * (strain ? 1.7 : 1.2)
  c.save()
  c.translate(x, y)
  c.scale(scale, scale)
  const beard = '#9a3f22',
    skin = '#ffb26e',
    hat = '#148b8a'
  for (const i of [-1, 1]) rect(c, i * 14 - 12, -13, 25, 14, 5, '#482437', ink, 3)
  c.translate(reach ? 4 : strain ? -3 : 0, bounce)
  rect(c, -24, -52, 48, 41, 10, '#24627a', ink, 3)
  rect(c, -22, -25, 44, 7, 2, '#733725', ink)
  rect(c, -6, -26, 12, 9, 2, '#ffc336', ink)
  for (const side of [-1, 1]) {
    c.save()
    c.translate(side * 20, -43)
    c.rotate(
      side *
        (lift && side === 1
          ? -2.35 + Math.sin(t * 5) * 0.32
          : strain
            ? -1.4
            : reach
              ? -1.65
              : -0.56),
    )
    rect(c, -9, -5, 18, 27, 8, '#d64c28', ink, 3)
    rect(c, -10, 11, 20, 8, 2, '#ffe09b', ink)
    oval(c, 0, 25, 11, 10, '#ed872e', ink, 3)
    oval(c, -7, 21, 5, 5, '#ffb349', ink, 1.5)
    c.restore()
  }
  c.translate(0, bounce * 0.5)
  oval(c, -28, -63, 7, 10, skin, ink, 3)
  oval(c, 28, -63, 7, 10, skin, ink, 3)
  oval(c, 0, -64, 30, 31, skin, ink, 3)
  path(
    c,
    [
      -29, -62, -20, -55, -10, -54, 0, -50, 15, -55, 29, -64, 28, -44, 21, -34, 19, -38, 10, -27, 8,
      -31, -2, -24, -13, -31, -14, -28, -25, -39, -30, -49,
    ],
    beard,
    ink,
    3,
  )
  oval(c, 1, -47, 11, greeting ? 8 : 4, '#511e29')
  rect(c, -7, -51, 16, 4, 2, '#fff5d6')
  if (greeting) oval(c, 2, -43, 5, 2, '#fb7669')
  for (const i of [-1, 1]) {
    const ex = i * 12
    oval(c, i * 20, -59, 5, 3, '#f48855')
    if (strain || t % 4 > 3.86) path(c, [ex - i * 3, -65, ex + i * 3, -67], '', ink, 3)
    else {
      oval(c, ex, -66, 3.5, 5, ink)
      oval(c, ex + 1, -68, 1.3, 1.3, '#fff')
    }
    path(c, [ex - i * 5, strain ? -70 : -76, ex + i * 5, -75], '', '#783222', 4)
    oval(c, i * 10, -54, 13, 5, '#de6529', '#833521', 1.2)
  }
  oval(c, 0, -59, 8, 6, '#ff9161', '#9d4327', 1.7)
  oval(c, -2, -61, 3.5, 1.5, '#ffdaa0')
  c.save()
  c.beginPath()
  c.rect(-36, -112, 72, 31)
  c.clip()
  oval(c, 0, -84, 31, 25, hat, ink, 3)
  c.restore()
  path(c, [-27, -88, -22, -98, -10, -104, -16, -93], '#6bdbb6')
  rect(c, -7, -110, 14, 29, 5, '#42b9aa', ink)
  rect(c, -36, -86, 72, 9, 4, '#1cad9d', ink, 3)
  path(c, [-31, -83, 29, -83], '', '#8fefbe', 2)
  oval(c, 0, -90, 13, 13, '#ffab25', ink, 3)
  oval(c, 0, -90, 9, 9, '#fff28b', '#bb581d', 1.5)
  oval(c, -2, -92, 5, 5, '#fff')
  c.restore()
}

export function beam(c: Ctx, x: number, y: number, w: number, h: number) {
  rect(c, x, y, w, h, 2, '#a35330', ink, 3)
  rect(c, x + 2, y + 1, w - 4, 3, 1, '#ef9950')
  for (const offset of [6, w - 6]) oval(c, x + offset, y + h / 2, 2, 2, ink)
}

export function cart(c: Ctx, x: number, y: number, scale: number, t: number) {
  c.save()
  c.translate(x, y)
  c.scale(scale, scale)
  for (const i of [-40, 40]) {
    oval(c, i, 0, 16, 16, '#57506a', ink, 4)
    oval(c, i, 0, 8, 8, '#9e94a0', ink, 3)
    oval(c, i, 0, 3, 3, ink)
  }
  path(c, [-78, -75, 78, -75, 58, -10, -58, -10], '#5e5263', ink, 5)
  for (let i = 0; i < 3; i++) {
    const w = 70 - i * 6
    path(
      c,
      [-w, -68 + i * 18, w, -68 + i * 18, w - 5, -51 + i * 18, -w + 5, -51 + i * 18],
      i === 0 ? '#d57a38' : '#aa4f2b',
      ink,
      2,
    )
  }
  for (const i of [-46, 46]) {
    rect(c, i - 6, -71, 12, 57, 2, '#857f91', ink, 2)
    for (const yy of [-62, -26]) oval(c, i, yy, 2.7, 2.7, ink)
  }
  c.save()
  c.beginPath()
  c.rect(-91, -153, 182, 81)
  c.clip()
  for (let i = 0; i < 5; i++)
    drawItem(c, 'gold_large', i * 28 - 56, -78 - (2 - Math.abs(i - 2)) * 14, 22 + (i % 2) * 7, t)
  drawItem(c, 'diamond', 16, -83, 23, t)
  c.restore()
  rect(c, -82, -80, 164, 13, 3, '#827b8d', ink, 4)
  rect(c, -78, -78, 156, 4, 1, '#cebfbb')
  c.restore()
}

export function drawBoss(c: Ctx, boss: BossState, t: number) {
  c.save()
  c.translate(boss.x, boss.y)
  const mole = boss.kind === 'mole_king'
  const lunging = mole && boss.stealCooldown < 1 && !boss.stunTimer
  const aura = c.createRadialGradient(0, 0, 16, 0, 0, 56)
  aura.addColorStop(0, lunging ? '#fff58e' : mole ? '#ffbd4577' : '#ff4a00eb')
  aura.addColorStop(1, '#ff840000')
  c.fillStyle = aura
  c.fillRect(-56, -56, 112, 112)
  if (mole) {
    if (lunging) oval(c, 0, 0, 45 + 3 * Math.sin(t * 15), 38, '#ffcc352a', '#ffe36b', 3)
    drawItem(c, 'mole', 0, 0, boss.radius, t, { vx: boss.vx, active: !boss.stunTimer })
    path(c, [-21, -42, -10, -34, 0, -48, 10, -34, 21, -42, 16, -20, -16, -20], '#ffb629', ink, 3)
    rect(c, -18, -26, 36, 7, 3, '#ffdf53', ink)
    oval(c, 0, -31, 4, 5, '#e4355d', '#fff399')
    star(c, 10, -23, 5)
  } else {
    path(c, [-30, -11, -16, -29, 12, -33, 31, -8, 25, 17, 0, 34, -25, 16], '#ba2d1e', ink, 4)
    path(c, [-30, -11, -16, -29, 12, -33, -4, -14], '#ff8644')
    path(c, [12, -33, 31, -8, 8, 10, -4, -14], '#ff5c11')
    path(c, [-25, 16, -4, -14, 8, 10, 0, 34], '#ffae15')
    path(c, [0, -20, 14, -3, 0, 20, -14, -3], '#fff8a2', '#ffda2d', 4)
    star(c, 0, -3, 9)
    c.setLineDash([3, 7])
    oval(c, 0, 0, boss.radius + 26, boss.radius + 26, 'transparent', '#ffd88d85', 1.5)
    c.setLineDash([])
    for (const stone of shieldStones(boss)) {
      const x = stone.x - boss.x, y = stone.y - boss.y
      oval(c, x, y, stone.radius + 2, stone.radius + 2, '#291429', '#ff9f31', 2)
      drawItem(c, 'rock_small', x, y, stone.radius, t)
      path(c, [x-7,y-5, x,y-8, x+7,y-5, x+5,y+3, x,y+8, x-5,y+3], '#522b36', '#ffe29a', 2)
      path(c, [x,y-5, x+4,y-3, x+3,y+2, x,y+5], '#ffac36')
    }
  }
  if (boss.hitFlash > 0) {
    c.globalAlpha = boss.hitFlash * 3
    oval(c, 0, 0, boss.radius, boss.radius, 'white')
    c.globalAlpha = 1
  }
  const width = boss.maxHp * 13 + 5
  if (!mole) c.translate(0, -21)
  rect(c, -width / 2, -71, width, 15, 7, '#291429', '#ffda85')
  for (let i = 0; i < boss.maxHp; i++)
    rect(c, -width / 2 + 4 + i * 13, -67, 10, 7, 3, i < boss.hp ? '#ff5d43' : '#603a4a')
  c.restore()
}
