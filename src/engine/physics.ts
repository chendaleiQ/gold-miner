import type { GameState, Hook, MineItem, Point, WorldProfile } from '../types/game'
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

function burst(s: GameState, p: Point, effect: 'explosion' | 'collect' | 'gold' | 'gem') {
  const explosion = effect === 'explosion'
  const impact = effect === 'gold' || effect === 'gem'
  const colors = effect === 'gem' ? ['#fff', '#8bffff', '#6bbcff'] : ['#fff', '#fff790', '#ffb523']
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
      type: smoke ? 'smoke' : explosion ? 'fire' : 'spark',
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

export function triggerTntExplosion(state: GameState, tntItem: MineItem) {
  if (tntItem.kind !== 'tnt' || !tntItem.active) return
  const pending = [tntItem]
  const visited = new Set<MineItem>()
  state.sounds.push('boom')
  while (pending.length) {
    const barrel = pending.pop()!
    if (visited.has(barrel)) continue
    visited.add(barrel)
    barrel.active = false
    burst(state, barrel, 'explosion')
    for (const item of state.items) {
      if (!item.active || Math.hypot(item.x - barrel.x, item.y - barrel.y) > state.world.blast)
        continue
      if (item.kind === 'tnt') pending.push(item)
      item.active = false
    }
  }
}

export function useDynamite(s: GameState) {
  const h = s.hook
  if (s.phase !== 'playing' || h.state !== 'retracting' || !h.grabbedItem || s.dynamiteCount < 1)
    return false
  s.dynamiteCount--
  h.grabbedItem.active = false
  h.grabbedItem = null
  s.throwing = 0.38
  burst(s, tip(h), 'explosion')
  s.sounds.push('boom')
  return true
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
      popup(s, origin, '大力！', '#93ffcc')
    } else value = u.clover ? (roll < 0.75 ? 420 : 700) : roll < 0.75 ? 100 : 320
    s.sounds.push('bonus')
  } else if (k === 'diamond' || k === 'mole_diamond') {
    if (u.diamond_polish) value *= 1.5
    s.survey |= 4
    s.sounds.push('diamond')
  } else if (k === 'rock_small' || k === 'rock_large') {
    if (u.rock_book) value *= 3
    s.survey |= 2
    s.sounds.push('rock')
  } else if (k === 'gold_small' || k === 'gold_medium' || k === 'gold_large') {
    s.survey |= 1
    s.sounds.push(k)
  } else s.sounds.push('gold_small')
  if (value) popup(s, origin, '+$' + value)
  if (s.survey === 7) {
    s.survey = 0
    value += 250
    popup(s, { x: origin.x + 125, y: origin.y + 33 }, '勘探奖 +$250', '#81fff0')
    s.sounds.push('bonus')
  }
  s.money += value
  s.earned += value
  s.collected++
  burst(s, origin, 'collect')
}

export function updateHookMovement(s: GameState, dt: number, bounds: WorldProfile) {
  const h = s.hook
  if (s.phase !== 'playing' || dt <= 0) return
  if (h.state === 'swinging') return updateHookPendulum(h, dt, bounds)
  if (h.state === 'retracting') {
    const item = h.grabbedItem
    const speed = item ? 490 / (1 + item.weight * (s.upgrades.strength ? 0.26 : 0.95)) : 870
    h.length = Math.max(REST, h.length - dt * speed * bounds.travelSpeed)
    if (item) Object.assign(item, tip(h))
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
  let end = Math.min(limit, h.length + dt * 560 * bounds.travelSpeed)
  let hit: MineItem | null = null
  for (const item of s.items) {
    if (!item.active) continue
    const x = item.x - h.origin.x,
      y = item.y - h.origin.y
    const along = dx * x + dy * y
    const chord2 = (item.radius + 5) ** 2 - (dy * x - dx * y) ** 2
    if (chord2 < 0) continue
    const half = Math.sqrt(chord2)
    if (along + half < h.length || along - half > end) continue
    end = Math.max(h.length, along - half)
    hit = item
  }
  h.length = end
  if (end >= limit || hit) h.state = 'retracting'
  if (hit?.kind === 'tnt') {
    triggerTntExplosion(s, hit)
    return true
  }
  if (hit) {
    hit.active = false
    h.grabbedItem = hit
    Object.assign(hit, tip(h))
    s.sounds.push('grab')
    const gem = hit.kind === 'diamond' || hit.kind === 'mole_diamond'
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
