import type { GameState, Hook, MineItem, Point, WorldProfile } from '../types/game'
import { randomStream } from '../config/daily'
import { MAX_FEVER_DURATION } from '../config/perks'
import { LANDSCAPE, patrolBounds } from '../config/world'

export const WORLD = LANDSCAPE
export const REST = 40
export const MIN_ANGLE = WORLD.minAngle
export const MAX_ANGLE = Math.PI - MIN_ANGLE

export function updateHookPendulum(hook: Hook, dt: number, world = WORLD) {
  if (hook.state !== 'swinging') return
  const arc = Math.PI - 2 * world.minAngle
  const offset = hook.angle - world.minAngle
  const travel =
    ((hook.direction > 0 ? offset : 2 * arc - offset) + dt * world.swingSpeed) % (2 * arc)
  hook.direction = travel < arc ? 1 : -1
  hook.angle = world.minAngle + Math.min(travel, 2 * arc - travel)
}

export function launchHook(state: GameState) {
  if (state.phase !== 'playing' || state.hook.state !== 'swinging') return false
  state.hook.state = 'extending'
  state.hasLaunched = true
  state.sounds.push('launch')
  return true
}

export function tip(h: Hook): Point {
  return {
    x: h.origin.x + h.length * Math.cos(h.angle),
    y: h.origin.y + h.length * Math.sin(h.angle),
  }
}

function popup(s: GameState, p: Point, text: string, color = '#ffe665') {
  s.popups.push({
    x: Math.max(63, Math.min(s.world.width - 63, p.x)),
    y: p.y,
    text,
    color,
    life: 1.15,
  })
}

function burst(s: GameState, p: Point, effect: 'explosion' | 'collect' | 'gold' | 'gem' | 'ice') {
  const explosion = effect === 'explosion'
  const impact = effect === 'gold' || effect === 'gem' || effect === 'ice'
  const colors =
    effect === 'gem' || effect === 'ice'
      ? ['#fff', '#8bffff', '#6bbcff']
      : ['#fff', '#fff790', '#ffb523']
  const count = explosion ? 35 : impact ? 30 : 19
  for (let i = 0; i < count; i++) {
    const angle = i * 2.4
    const speed = (45 + ((i * 43) % 118)) * (explosion ? 1.6 : 1)
    const smoke = explosion && i % 3 === 0
    const duration = smoke ? 0.85 : 0.32 + (i % 7) * 0.052
    s.particles.push({
      x: p.x + (impact ? 18 * Math.cos(angle) : 0),
      y: p.y + (impact ? 18 * Math.sin(angle) : 0),
      vx: speed * Math.cos(angle),
      vy: speed * Math.sin(angle) - 50,
      type: smoke ? 'smoke' : explosion ? 'fire' : effect === 'ice' ? 'shard' : 'spark',
      color: smoke
        ? '#776070'
        : explosion
          ? ['#fff188', '#ff6724', '#ffb323'][i % 3]
          : impact
            ? colors[i % 3]
            : '#ffed86',
      life: duration,
      duration,
      size: explosion ? 8 + (i % 13) : 3 + (i % 5),
    })
  }
  if (explosion) {
    s.shake = 0.34
    popup(s, p, '轰！', '#fff6d5')
  }
}

function credit(s: GameState, value: number) {
  s.money += value
  s.earned += value
}

function itemValue(s: GameState, item: MineItem, value = item.value) {
  const k = item.kind
  const gold = k.startsWith('gold_')
  const diamond = k === 'diamond' || k === 'mole_diamond'
  const gem = diamond || k === 'mythril'
  const chest = k === 'frozen_chest' || k === 'mimic_chest'
  if (gold || gem) value *= 1 + 0.12 * (s.perks.gold_mastery ?? 0)
  if (gold && s.biome === 'gold_valley') value *= 1.1
  if (gem && s.biome === 'crystal_cavern') value *= 1.15
  if (k === 'frozen_chest' && s.biome === 'frost_tomb') value *= 1.15
  if (chest && s.perks.frost_breaker === 2) value *= 1.4

  if (s.levelEvent === 'golden_blitz') value *= 1.6
  if (s.levelEvent === 'diamond_rush' && diamond) value *= 1.8
  if (s.levelEvent === 'heavy_vein' && (gold || k === 'mythril')) value *= 1.45
  if (s.levelEvent === 'chest_vault' && (chest || k === 'mystery_bag')) value *= 1.5
  if (s.levelEvent === 'black_market') value *= 1.2
  return value
}

function feverMultiplier(s: GameState) {
  return s.feverRemaining > 0 ? (s.levelEvent === 'fever_fiesta' ? 2.3 : 2) : 1
}

// Direct catches, magnetic pulls and salvage each settle exactly once.
// Keep the roll index in the existing serialized collection count, separate
// from the mutable mystery-bag seed and the level's layout stream.
function settleItem(s: GameState, p: Point, value: number, prefix = '', color?: string) {
  // Remove floating-point noise at half-dollar ties (e.g. 850 × 1.15).
  let payout = Math.round(value + 1e-8) + 35 * (s.perks.clockwork_overdrive ?? 0)
  const rank = s.perks.crit_hook
  if (rank && payout > 0) {
    const roll =
      s.mode === 'daily'
        ? randomStream(`${s.dailyDay}:${s.level}:crit:${s.collected}`)()
        : Math.random()
    if (roll < [0, 0.16, 0.28, 0.4][rank]) {
      payout *= 2
      popup(s, { x: p.x, y: p.y + 64 }, '暴击 ×2!', '#ffbd31')
      burst(s, p, 'gold')
    }
  }
  if (s.perks.fever_extend && s.feverRemaining > 0) {
    const duration = Math.max(s.feverDuration, s.feverRemaining)
    s.feverDuration = Math.min(MAX_FEVER_DURATION, duration + 0.8)
    s.feverRemaining += s.feverDuration - duration
  }
  if (payout) popup(s, p, prefix + '+$' + payout, color)
  credit(s, payout)
  s.collected++
}

function salvage(s: GameState, item: MineItem) {
  const rank = s.perks.tnt_salvage
  if (!rank || !(item.kind.startsWith('gold_') || item.kind === 'diamond')) return
  const value = itemValue(s, item) * (rank === 1 ? 0.8 : 1.2)
  settleItem(s, { x: item.x, y: item.y + 24 }, value, '回收 ', '#89ffbf')
}

function explode(s: GameState, center: Point) {
  const radius =
    s.world.blast * (s.levelEvent === 'tnt_party' ? 1.35 : 1) * (s.biome === 'lava_core' ? 1.15 : 1)
  const pending = [center]
  s.combo = 0
  s.sounds.push('boom')
  while (pending.length) {
    const p = pending.pop()!
    burst(s, p, 'explosion')
    for (const item of s.items) {
      if (!item.active || Math.hypot(item.x - p.x, item.y - p.y) > radius) continue
      // Mark on discovery. Overlapping blasts never queue or pay an item twice.
      item.active = false
      if (item.kind === 'tnt') pending.push(item)
      else salvage(s, item)
    }
  }
}

export function triggerTntExplosion(s: GameState, item: MineItem) {
  if (item.kind !== 'tnt' || !item.active) return
  item.active = false
  explode(s, item)
}

export function useDynamite(s: GameState) {
  const h = s.hook
  if (s.phase !== 'playing' || h.state !== 'retracting' || !h.grabbedItem || s.dynamiteCount < 1)
    return false
  s.dynamiteCount--
  h.grabbedItem.active = false
  salvage(s, h.grabbedItem)
  h.grabbedItem = null
  s.throwing = 0.38
  if (s.perks.tnt_salvage) explode(s, tip(h))
  else {
    // Preserve the original single-item discard without the demolition perk.
    s.combo = 0
    burst(s, tip(h), 'explosion')
    s.sounds.push('boom')
  }
  return true
}

function startFever(s: GameState) {
  if (s.feverRemaining > 0 || s.feverMeter < 100) return
  s.feverMeter = 0
  s.feverRemaining = s.feverDuration = 8 + 2.5 * (s.perks.fever_extend ?? 0)
  s.sounds.push('feverStart')
  const p = { x: s.hook.origin.x, y: s.world.surface + 88 }
  popup(s, p, `狂热 FEVER ×${feverMultiplier(s)}`, '#fff795')
  burst(s, p, 'gold')
}

function comboValue(s: GameState, value: number, bounty: boolean) {
  const rank = s.perks.combo_master ?? 0
  s.combo++
  s.maxCombo = Math.max(s.maxCombo, s.combo)
  const step = [10, 15, 25, 35][rank]
  const bonus = Math.min(s.combo - 1, 5) * step
  if (s.combo > 1)
    popup(s, { x: s.hook.origin.x - 118, y: s.world.surface + 37 }, s.combo + ' 连击', '#ffbe48')
  const charge = (20 + 5 * rank) * (s.levelEvent === 'fever_fiesta' ? 1.6 : 1)
  s.feverMeter = Math.min(100, s.feverMeter + charge + (bounty ? 20 : 0))
  return ((value * (100 + bonus)) / 100) * feverMultiplier(s)
}

function collect(s: GameState, item: MineItem) {
  const k = item.kind
  const u = s.upgrades
  const origin = s.hook.origin
  let value = item.value
  if (k === 'mystery_bag') {
    s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0
    const roll = s.seed / 4294967296
    if (!u.strength && roll < (u.clover ? 0.35 : 0.12)) {
      u.strength = true
      s.dynamiteCount += s.perks.golden_luck ?? 0
      popup(s, origin, '大力！', '#93ffcc')
    } else value = u.clover ? (roll < 0.75 ? 420 : 700) : roll < 0.75 ? 100 : 320
    s.sounds.push('bonus')
  } else if (k === 'diamond' || k === 'mole_diamond') {
    if (u.diamond_polish) value *= 1.5
    s.survey |= 4
    s.sounds.push('diamond')
  } else if (k === 'rock_small' || k === 'rock_large') {
    const midas = s.perks.midas_touch ?? 0
    if (midas === 3) burst(s, origin, 'gold')
    else s.combo = 0
    value *= [1, 2.2, 3.5, 5][midas]
    if (u.rock_book) value *= 3
    s.survey |= 2
    s.sounds.push('rock')
  } else if (k === 'gold_small' || k === 'gold_medium' || k === 'gold_large') {
    s.survey |= 1
    s.sounds.push(k)
  } else if (k === 'mole') s.sounds.push('gold_small')
  else s.sounds.push('bonus')
  if (k === 'mystery_bag' || k === 'frozen_chest') value *= 1 + 0.4 * (s.perks.golden_luck ?? 0)
  const bounty =
    k === 'mole' || k === 'mole_diamond' || k === 'mimic_chest' ? s.perks.bounty_hunter : 0
  if (bounty) value *= [1, 1.5, 2, 2.6][bounty]
  value = itemValue(s, item, value)
  if (!k.startsWith('rock_') || s.perks.midas_touch === 3) value = comboValue(s, value, !!bounty)
  settleItem(s, origin, value)
  startFever(s)
  if (s.survey === 7) {
    s.survey = 0
    credit(s, 250)
    popup(s, { x: origin.x + 125, y: origin.y + 33 }, '勘探奖 +$250', '#81fff0')
    s.sounds.push('bonus')
  }
  burst(s, origin, 'collect')
}

// Sweep the full return segment, including the last step and rapid mimic tugs.
function pullMagnets(s: GameState, from: number) {
  const rank = s.perks.magnet_claw ?? 0
  const storm = s.levelEvent === 'magnetic_storm'
  const radius = [0, 55, 80, 105][rank] + (storm ? (rank ? 45 : 65) : 0)
  if (!radius) return
  const h = s.hook
  const dx = Math.cos(h.angle),
    dy = Math.sin(h.angle)
  for (const i of s.items) {
    if (!i.active || i === h.grabbedItem || (i.kind !== 'gold_small' && i.kind !== 'diamond'))
      continue
    const x = i.x - h.origin.x,
      y = i.y - h.origin.y
    const along = Math.max(h.length, Math.min(from, x * dx + y * dy))
    if (Math.hypot(x - dx * along, y - dy * along) > radius) continue
    i.active = false
    s.magnetArcs.push({ x: i.x, y: i.y, life: 0.26 })
    const polish = i.kind === 'diamond' && s.upgrades.diamond_polish ? 1.5 : 1
    settleItem(s, i, itemValue(s, i) * polish * feverMultiplier(s), '磁吸 ', '#97fbff')
    s.sounds.push('magnetPull')
  }
}

function retract(s: GameState, distance: number) {
  const h = s.hook
  const from = h.length
  h.length = Math.max(REST, from - distance)
  pullMagnets(s, from)
  if (h.grabbedItem) Object.assign(h.grabbedItem, tip(h))
}

export function tugMimic(s: GameState) {
  const h = s.hook
  if (
    s.phase !== 'playing' ||
    h.state !== 'retracting' ||
    h.grabbedItem?.kind !== 'mimic_chest' ||
    h.length <= REST
  )
    return false
  retract(s, (s.perks.frost_breaker ? 68 : 34) * s.world.travelSpeed)
  s.sounds.push('mimicTug')
  // Collection and level completion always settle on the next physics tick.
  return true
}

export function updateHookMovement(
  s: GameState,
  dt: number,
  bounds: WorldProfile,
  feverTime = Math.min(dt, s.feverRemaining),
) {
  const h = s.hook
  if (s.phase !== 'playing' || dt <= 0) return
  startFever(s)
  const liveliness = s.levelEvent === 'magnetic_storm' ? 1.12 : 1
  if (h.state === 'swinging') return updateHookPendulum(h, dt * liveliness, bounds)
  const travel =
    (dt + 0.65 * feverTime) *
    bounds.travelSpeed *
    liveliness *
    (s.biome === 'lava_core' ? 1.1 : 1) *
    Math.min(2.4, 1 + 0.06 * (s.perks.clockwork_overdrive ?? 0)) *
    [1, 1.18, 1.34, 1.5][s.perks.turbo_winch ?? 0] *
    (s.levelEvent === 'golden_blitz' ? 1.3 : 1)
  if (h.state === 'retracting') {
    const item = h.grabbedItem
    // Both upgrades only reduce the drag term, so a loaded hook stays below 490.
    const drag =
      (s.upgrades.strength ? 0.26 : 0.95) * [1, 0.75, 0.55, 0.35][s.perks.heavy_lifter ?? 0]
    const speed = item ? 490 / (1 + item.weight * drag) : 870
    const struggle = item?.kind === 'mimic_chest' ? 0.82 + 0.18 * Math.sin(s.timeLeft * 13) : 1
    retract(s, travel * speed * struggle)
    if (h.length === REST) {
      h.grabbedItem = null
      h.state = 'swinging'
      h.angle = Math.max(bounds.minAngle, Math.min(Math.PI - bounds.minAngle, h.angle))
      if (item) collect(s, item)
    }
    return
  }

  // Sweep the entire tip segment, choosing the first contact even on long frames.
  const dx = Math.cos(h.angle),
    dy = Math.sin(h.angle)
  const side = dx > 0 ? bounds.right : bounds.left
  const limit = Math.min(
    (bounds.bottom - h.origin.y) / dy,
    Math.abs(dx) < 1e-9 ? Infinity : (side - h.origin.x) / dx,
  )
  let end = Math.min(limit, h.length + 560 * travel)
  let hit: MineItem | null = null
  for (const item of s.items) {
    if (!item.active) continue
    const x = item.x - h.origin.x,
      y = item.y - h.origin.y
    const along = dx * x + dy * y
    const reach = (item.radius + 5) * [1, 1.22, 1.4][s.perks.wide_claw ?? 0]
    const chord2 = reach ** 2 - (dy * x - dx * y) ** 2
    if (chord2 < 0) continue
    const half = Math.sqrt(chord2)
    if (along + half < h.length || along - half > end) continue
    end = Math.max(h.length, along - half)
    hit = item
  }
  h.length = end
  if (end >= limit || hit) h.state = 'retracting'
  if (!hit && end >= limit) s.combo = 0
  if (hit?.kind === 'frozen_chest' && hit.iceIntact) {
    hit.iceIntact = false
    credit(s, 100)
    burst(s, hit, 'ice')
    popup(s, hit, '破冰 +$100', '#acf6ff')
    s.sounds.push('iceShatter')
    if (!s.perks.frost_breaker) return true
  }
  if (hit?.kind === 'tnt') {
    triggerTntExplosion(s, hit)
    return true
  }
  if (hit) {
    if (hit.kind.startsWith('rock_') && s.perks.midas_touch !== 3) s.combo = 0
    hit.active = false
    h.grabbedItem = hit
    Object.assign(hit, tip(h))
    s.sounds.push('grab')
    const gem = hit.kind === 'diamond' || hit.kind === 'mole_diamond' || hit.kind === 'mythril'
    if (gem || hit.kind === 'gold_medium' || hit.kind === 'gold_large') {
      s.hitStop = 0.055
      s.shake = Math.max(s.shake, 0.13)
      burst(s, hit, gem ? 'gem' : 'gold')
    }
  }
}

export function updateMovingItems(items: MineItem[], dt: number, bounds: WorldProfile) {
  for (const item of items) {
    if (!item.active || !item.vx) continue
    const { min, max } = patrolBounds(item, bounds)
    item.x += dt * item.vx
    if (item.x >= max || item.x <= min) {
      item.x = Math.max(min, Math.min(max, item.x))
      item.vx = item.x === min ? Math.abs(item.vx) : -Math.abs(item.vx)
    }
  }
}
