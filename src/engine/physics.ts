import type { BossState, GameState, Hook, MineItem, Point, WorldProfile } from '../types/game'
import { hasSynergy } from '../config/synergies'
import { MINERS, ULTIMATES } from '../config/miners'
import { BOSS_STEP, bossHpForLevel, bossKindForLevel, bossRewardForLevel, isBossLevel } from '../config/bosses'
import { ITEMS } from '../config/items'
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
    s.shake = Math.max(s.shake, 0.34)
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
  if (s.minerId === 'demolitionist') value *= 0.92
  if (s.minerId === 'treasure_hunter' && (chest || k === 'mystery_bag')) value *= 1.2
  if (s.activeContract === 'greed_pact') value *= 1.65
  value *= 1 + 0.3 * (s.relics.dragon_drill ?? 0)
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

function chargeMultiplier(s: GameState) {
  return 1 + 0.3 * (s.relics.chrono_prism ?? 0)
}

function chargeUltimate(s: GameState, amount: number) {
  s.ultimateCharge = Math.min(100, s.ultimateCharge + amount * chargeMultiplier(s))
}

function feverMultiplier(s: GameState) {
  return s.feverRemaining > 0 ? (s.levelEvent === 'fever_fiesta' ? 2.3 : 2) : 1
}

// Direct catches, magnetic pulls and salvage each settle exactly once.
// Keep the roll index in the existing serialized collection count, separate
// from the mutable mystery-bag seed and the level's layout stream.
function settleItem(
  s: GameState,
  p: Point,
  value: number,
  prefix = '',
  color?: string,
  jackpot = false,
) {
  // Remove floating-point noise at half-dollar ties (e.g. 850 × 1.15).
  let payout = Math.round(value + 1e-8) + 35 * (s.perks.clockwork_overdrive ?? 0)
  const chance =
    [0, 0.16, 0.28, 0.4][s.perks.crit_hook ?? 0] +
    (s.activeContract === 'glass_hook' ? 0.35 : 0) +
    (s.feverRemaining > 0 && hasSynergy(s.perks, 'eternal_fever') ? 0.15 : 0) +
    (jackpot ? 0.35 : 0)
  if (chance && payout > 0) {
    const roll =
      s.mode === 'daily'
        ? randomStream(`${s.dailyDay}:${s.level}:crit:${s.collected}`)()
        : Math.random()
    if (roll < chance) {
      const factor = (jackpot ? 3 : 2) + 0.5 * (s.relics.midas_crown ?? 0)
      payout = Math.round(payout * factor)
      chargeUltimate(s, 15)
      popup(s, { x: p.x, y: p.y + 64 }, `${jackpot ? '点金' : ''}暴击 ×${factor}!`, '#ffbd31')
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
  chargeUltimate(s, 12)
  s.collected++
}

function salvage(s: GameState, item: MineItem) {
  const rank = s.perks.tnt_salvage
  if (!rank || !(item.kind.startsWith('gold_') || item.kind === 'diamond')) return
  const value = itemValue(s, item) * (rank === 1 ? 0.8 : 1.2)
  settleItem(s, { x: item.x, y: item.y + 24 }, value, '回收 ', '#89ffbf')
}

function blastRadius(s: GameState) {
  return (
    s.world.blast * (s.levelEvent === 'tnt_party' ? 1.35 : 1) * (s.biome === 'lava_core' ? 1.15 : 1)
  )
}

function shatterRock(s: GameState, item: MineItem, factor: number) {
  item.active = false
  burst(s, item, factor ? 'gold' : 'collect')
  if (factor) {
    const payout = Math.round(item.value * factor)
    credit(s, payout)
    popup(s, item, `碎金 +$${payout}`)
  }
}

function explode(s: GameState, center: Point) {
  const radius = blastRadius(s)
  const chain = hasSynergy(s.perks, 'chain_nuke')
  const pending = [center]
  s.combo = 0
  s.sounds.push('boom')
  while (pending.length) {
    const p = pending.pop()!
    s.runBlasts++
    burst(s, p, 'explosion')
    if (chain)
      s.particles.push({
        type: 'shockwave',
        x: p.x,
        y: p.y,
        vx: 0,
        vy: 0,
        color: '#ffea94',
        size: radius * 1.25,
        life: 0.34,
        duration: 0.34,
      })
    for (const item of s.items) {
      if (!item.active || item === s.hook.grabbedItem) continue
      const distance = Math.hypot(item.x - p.x, item.y - p.y)
      if (chain && item.kind.startsWith('rock_') && distance <= radius * 1.25) {
        shatterRock(s, item, 1.5)
        continue
      }
      if (distance > radius) continue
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
  const p = tip(h)
  if (s.boss && Math.hypot(s.boss.x - p.x, s.boss.y - p.y) <= blastRadius(s) + s.boss.radius)
    hitBoss(s)
  if (s.perks.tnt_salvage) explode(s, p)
  else {
    // Preserve the original single-item discard without the demolition perk.
    s.combo = 0
    s.runBlasts++
    burst(s, p, 'explosion')
    s.sounds.push('boom')
  }
  return true
}

function startFever(s: GameState) {
  if (s.feverRemaining > 0 || s.feverMeter < 100) return
  s.feverMeter = 0
  s.feverRemaining = s.feverDuration = 8 + 2.5 * (s.perks.fever_extend ?? 0)
  s.runFevers++
  chargeUltimate(s, 25)
  s.sounds.push('feverStart')
  const p = { x: s.hook.origin.x, y: s.world.surface + 88 }
  popup(s, p, `狂热 FEVER ×${feverMultiplier(s)}`, '#fff795')
  burst(s, p, 'gold')
}

function comboValue(s: GameState, value: number, bounty: boolean, rock = false) {
  const rank = s.perks.combo_master ?? 0
  const hyper = s.activeContract === 'hyper_swing'
  s.combo += (rock ? 0 : 1) + (hyper ? 1 : 0)
  s.maxCombo = Math.max(s.maxCombo, s.combo)
  const crown = s.relics.midas_crown ?? 0
  const step = [10, 15, 25, 35][rank] + Math.max(0, crown - 1) * 10
  const bonus = Math.min(s.combo - 1, crown ? 8 : 5) * step
  if (s.combo > 1)
    popup(s, { x: s.hook.origin.x - 118, y: s.world.surface + 37 }, s.combo + ' 连击', '#ffbe48')
  const base = rock ? 0 : (20 + 5 * rank) * (s.levelEvent === 'fever_fiesta' ? 1.6 : 1)
  const charge =
    (base + (bounty ? 20 : 0) + (hyper ? 25 : 0)) *
    chargeMultiplier(s) *
    (s.minerId === 'flash_miner' ? 1.2 : 1)
  s.feverMeter = Math.min(100, s.feverMeter + charge)
  if (rock) return value
  return ((value * (100 + bonus)) / 100) * feverMultiplier(s)
}

function collect(s: GameState, item: MineItem, origin: Point = s.hook.origin) {
  const k = item.kind
  const u = s.upgrades
  if (k === 'mystery_bag' || k === 'frozen_chest' || k === 'mimic_chest') s.runChests++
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
  const rock = k.startsWith('rock_')
  value = comboValue(s, value, !!bounty, rock && s.perks.midas_touch !== 3)
  settleItem(s, origin, value, '', undefined, rock && hasSynergy(s.perks, 'midas_jackpot'))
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
  const electro = hasSynergy(s.perks, 'electro_storm')
  const radius = [0, 55, 80, 105][rank] + (electro ? 40 : 0) + (storm ? (rank ? 45 : 65) : 0)
  if (!radius) return
  const h = s.hook
  const dx = Math.cos(h.angle),
    dy = Math.sin(h.angle)
  for (const i of s.items) {
    if (
      !i.active ||
      i === h.grabbedItem ||
      (i.kind !== 'gold_small' && i.kind !== 'diamond' && !(electro && i.kind === 'gold_medium'))
    )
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
  fastTime = Math.min(dt, s.ultimateRemaining),
) {
  const h = s.hook
  if (s.phase !== 'playing' || dt <= 0) return
  startFever(s)
  const liveliness = s.levelEvent === 'magnetic_storm' ? 1.12 : 1
  if (h.state === 'swinging')
    return updateHookPendulum(
      h,
      dt * liveliness * (s.activeContract === 'hyper_swing' ? 1.45 : 1),
      bounds,
    )
  const travel =
    (dt + 0.65 * feverTime + 0.5 * (fastTime + 0.65 * Math.min(fastTime, feverTime))) *
    (s.minerId === 'flash_miner' ? 1.2 : 1) *
    bounds.travelSpeed *
    liveliness *
    (s.biome === 'lava_core' ? 1.1 : 1) *
    Math.min(2.4, 1 + 0.06 * (s.perks.clockwork_overdrive ?? 0)) *
    [1, 1.18, 1.34, 1.5][s.perks.turbo_winch ?? 0] *
    (s.levelEvent === 'golden_blitz' ? 1.3 : 1)
  if (h.state === 'retracting') {
    const item = h.grabbedItem
    // Only reduce drag. Even a maxed drill never gives a heavy item negative weight.
    const drag =
      (s.upgrades.strength ? 0.26 : 0.95) *
      Math.max(0, 1 - 0.25 * (s.relics.dragon_drill ?? 0)) *
      [1, 0.75, 0.55, 0.35][s.perks.heavy_lifter ?? 0]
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
  const contact = (item: MineItem | BossState) => {
    const x = item.x - h.origin.x,
      y = item.y - h.origin.y
    const along = dx * x + dy * y
    const reach = (item.radius + 5) * [1, 1.22, 1.4][s.perks.wide_claw ?? 0]
    const chord2 = reach ** 2 - (dy * x - dx * y) ** 2
    if (chord2 < 0) return false
    const half = Math.sqrt(chord2)
    if (along + half < h.length || along - half > end) return false
    end = Math.max(h.length, along - half)
    return true
  }
  let hit: MineItem | null = null
  const pierce = s.feverRemaining > 0 && hasSynergy(s.perks, 'eternal_fever')
  for (const item of s.items) {
    if (!item.active || (pierce && item.kind.startsWith('rock_'))) continue
    if (contact(item)) hit = item
  }
  const bossHit = s.boss && contact(s.boss)
  h.length = end
  if (end >= limit || hit || bossHit) h.state = 'retracting'
  if (bossHit) {
    h.grabbedItem = null
    hitBoss(s)
    return true
  }
  if (!hit && end >= limit) {
    s.combo = 0
    if (s.activeContract === 'glass_hook') s.feverMeter = 0
    if (s.minerId === 'flash_miner') s.feverMeter = Math.max(0, s.feverMeter - 15)
  }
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

export function spawnBoss(level: number, world: WorldProfile): BossState | null {
  if (!isBossLevel(level)) return null
  const kind = bossKindForLevel(level)
  const mole = kind === 'mole_king'
  const hp = bossHpForLevel(kind, level)
  return {
    kind,
    x: world.width / 2,
    y: world.surface + (world.bottom - world.surface) * (mole ? 0.68 : 0.77),
    radius: mole ? 34 : 33,
    vx: (mole ? 112 : 65) * world.moleSpeed,
    hp,
    maxHp: hp,
    bounty: bossRewardForLevel(level),
    stepRemainder: 0,
    stunTimer: 0,
    stealCooldown: mole ? 6 : 0,
    orbitAngle: 0,
    shieldAngles: mole ? [] : Array.from({ length: hp }, (_, i) => (i * 2 * Math.PI) / hp),
    hitFlash: 0,
  }
}

export function clampBoss(b: BossState, w: WorldProfile) {
  const margin = b.radius + 22
  b.x = Math.max(w.left + margin, Math.min(w.right - margin, b.x))
  b.y = Math.max(w.surface + margin + 20, Math.min(w.bottom - margin, b.y))
}

export function updateBoss(s: GameState, dt: number) {
  const b = s.boss
  if (!b || !Number.isFinite(dt) || dt <= 0) return
  // Keep patrol, lunges and timers on the same clock across frames and saves.
  const elapsed = (b.stepRemainder ?? 0) + dt
  const steps = Math.floor(elapsed / BOSS_STEP + 1e-9)
  b.stepRemainder = Math.max(0, elapsed - steps * BOSS_STEP)
  for (let i = 0; i < steps; i++) stepBoss(s, b, BOSS_STEP)
}

function stepBoss(s: GameState, b: BossState, dt: number) {
  b.hitFlash = Math.max(0, b.hitFlash - dt)
  const stun = Math.min(dt, b.stunTimer)
  b.stunTimer -= stun
  dt -= stun
  if (dt <= 0) return
  if (b.kind === 'mole_king') {
    b.stealCooldown = Math.max(0, b.stealCooldown - dt)
    if (!b.stealCooldown) {
      // Zero cooldown means a lunge is in progress, including after a reload.
      let nearest: MineItem | undefined
      let distance = Infinity
      for (const item of s.items) {
        if (!item.active || item === s.hook.grabbedItem || !item.kind.startsWith('gold_')) continue
        const d = Math.hypot(item.x - b.x, item.y - b.y)
        if (d < distance) {
          nearest = item
          distance = d
        }
      }
      if (nearest) {
        const step = 440 * s.world.moleSpeed * dt
        const progress = Math.min(1, step / Math.max(1, distance))
        b.x += (nearest.x - b.x) * progress
        b.y += (nearest.y - b.y) * progress
        clampBoss(b, s.world)
        if (distance <= step + b.radius + nearest.radius) {
          nearest.active = false
          b.bounty += nearest.value
          popup(s, b, `偷金 +$${nearest.value}`, '#ffa86b')
          b.stealCooldown = 7
        }
        return
      }
      b.stealCooldown = 7
    }
  } else b.orbitAngle = (b.orbitAngle + dt * 1.7) % (Math.PI * 2)
  const next = b.x + b.vx * dt
  b.x = next
  clampBoss(b, s.world)
  if (next !== b.x) b.vx *= -1
}

function hitBoss(s: GameState) {
  const b = s.boss
  if (!b) return
  b.hp--
  b.shieldAngles.pop()
  b.hitFlash = 0.22
  b.stunTimer = 0.8
  chargeUltimate(s, 15)
  s.sounds.push('bossHit')
  const kind = b.kind === 'mole_king' ? 'gold_medium' : b.hp % 2 ? 'diamond' : 'mythril'
  const value = ITEMS[kind].value
  const name = kind === 'gold_medium' ? '金块' : kind === 'diamond' ? '钻石' : '秘银'
  credit(s, value)
  popup(s, b, `${name} +$${value}`)
  burst(s, b, kind === 'gold_medium' ? 'gold' : 'gem')
  s.shake = Math.max(s.shake, 0.16)
  if (b.hp > 0) return
  credit(s, b.bounty)
  popup(s, { x: b.x, y: b.y - 48 }, `首领赏金 +$${b.bounty}`, '#fffaaa')
  s.boss = null
  s.bossDefeated = true
  s.bossesDefeatedCount++
  s.sounds.push('bossDefeat')
  s.shake = 0.5
}

export function castUltimate(s: GameState): boolean {
  if (s.phase !== 'playing' || s.ultimateCharge < 100 || s.ultimateRemaining > 0) return false
  const id = MINERS[s.minerId].ultimate
  s.ultimateCharge = 0
  s.ultimateRemaining = s.ultimateDuration = ULTIMATES[id].duration
  s.ultimateFlash = 0.7
  s.sounds.push('ultimateCast')
  if (id === 'time_freeze') return true
  const p = tip(s.hook)
  if (id === 'magnet_pulse') {
    for (const item of s.items) {
      if (
        !item.active ||
        item === s.hook.grabbedItem ||
        !['gold_small', 'gold_medium', 'diamond', 'mystery_bag'].includes(item.kind)
      )
        continue
      if ([p, s.hook.origin].every(({ x, y }) => Math.hypot(item.x - x, item.y - y) > 240)) continue
      item.active = false
      s.magnetArcs.push({ x: item.x, y: item.y, life: 0.26 })
      collect(s, item, item)
    }
  } else {
    const payout = s.perks.midas_touch || hasSynergy(s.perks, 'chain_nuke') ? 1 : 0
    for (const item of s.items) {
      if (!item.active || item === s.hook.grabbedItem) continue
      if (item.kind.startsWith('rock_')) shatterRock(s, item, payout)
      if (item.kind === 'frozen_chest' && item.iceIntact) {
        item.iceIntact = false
        burst(s, item, 'ice')
      }
    }
    s.shake = 0.34
    hitBoss(s)
  }
  return true
}
