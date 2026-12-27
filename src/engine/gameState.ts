import { itemBounds, LANDSCAPE, remapItem } from '../config/world'
import { SHOP_ITEMS } from '../config/items'
import { generateEndlessLevel, LEVELS } from '../config/levels'
import type {
  GameState,
  HighScoreRecord,
  Hook,
  PlayerUpgrades,
  ShopItemId,
  WorldProfile,
} from '../types/game'
import { REST, tip, updateHookMovement, updateMovingItems } from './physics'

const KEY = 'sunset-miners.record.v1'
export function loadHighScore(): HighScoreRecord {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (
      Number.isSafeInteger(r?.score) &&
      r.score >= 0 &&
      Number.isSafeInteger(r.level) &&
      r.level > 0
    )
      return { score: r.score, level: r.level }
  } catch {
    /* Private browsing or a corrupt record. */
  }
  return { score: 0, level: 1 }
}
export function saveHighScore(record: HighScoreRecord) {
  try {
    localStorage.setItem(KEY, JSON.stringify(record))
  } catch {
    /* Keep the session record. */
  }
}

const emptyUpgrades = (): PlayerUpgrades => ({
  strength: false,
  clover: false,
  rock_book: false,
  diamond_polish: false,
})
const newHook = (world: WorldProfile): Hook => ({
  origin: { x: world.width / 2, y: world.surface },
  angle: Math.PI / 2,
  direction: 1,
  state: 'swinging',
  length: REST,
  grabbedItem: null,
})

export function createInitialState(world = LANDSCAPE): GameState {
  return {
    world,
    phase: 'title',
    resumePhase: 'levelIntro',
    activeSlotId: null,
    hasLaunched: false,
    levelStartScore: 0,
    highScore: loadHighScore(),
    hook: newHook(world),
    money: 0,
    earned: 0,
    collected: 0,
    level: 1,
    levelName: '',
    target: 0,
    timeLeft: 0,
    introLeft: 0,
    survey: 0,
    items: [],
    dynamiteCount: 1,
    upgrades: emptyUpgrades(),
    offers: [],
    seed: 1,
    particles: [],
    popups: [],
    hitStop: 0,
    goalCelebrated: false,
    goalBannerLeft: 0,
    shake: 0,
    throwing: 0,
    sounds: [],
  }
}

export function startNewGame(s: GameState, rng = Math.random) {
  const highScore = s.highScore
  Object.assign(s, createInitialState(s.world), { highScore, seed: Math.floor(rng() * 2 ** 32) })
  startLevel(s, 1)
}

export function startLevel(s: GameState, level = s.level) {
  const config = LEVELS[level - 1] ?? generateEndlessLevel(level)
  if (s.phase !== 'shop') s.upgrades = emptyUpgrades()
  s.phase = s.resumePhase = 'levelIntro'
  s.levelStartScore = s.money
  s.introLeft = 1.8
  s.level = level
  s.levelName = config.name
  s.timeLeft = config.seconds
  s.target = s.money + config.targetDelta
  s.items = config.items.map((i) => ({ ...i }))
  if (s.world.orientation !== LANDSCAPE.orientation) {
    for (const item of s.items) remapItem(item, LANDSCAPE, s.world)
  }
  s.hook = newHook(s.world)
  s.offers = []
  s.survey = s.shake = s.throwing = 0
  s.hitStop = s.goalBannerLeft = 0
  s.goalCelebrated = false
  s.particles = []
  s.popups = []
  s.sounds = []
}

export function remapWorld(s: GameState, world: WorldProfile) {
  const from = s.world
  if (from.orientation === world.orientation) return
  s.world = world
  const sx = world.width / from.width
  const sy = (world.height - world.surface) / (from.height - from.surface)
  for (const item of s.items) remapItem(item, from, world)
  for (const p of [...s.popups, ...s.particles]) {
    p.x *= sx
    p.y = world.surface + (p.y - from.surface) * sy
  }

  const h = s.hook
  h.origin = { x: world.width / 2, y: world.surface }
  if (h.state === 'swinging') {
    const progress = (h.angle - from.minAngle) / (Math.PI - 2 * from.minAngle)
    h.angle = world.minAngle + progress * (Math.PI - 2 * world.minAngle)
  } else {
    // Project the moving tip, keeping the same ray through the mapped ore.
    let dx = Math.cos(h.angle) * h.length * sx
    let dy = Math.sin(h.angle) * h.length * sy
    if (h.grabbedItem) {
      const bounds = itemBounds(h.grabbedItem, world)
      dx = Math.max(bounds.left - h.origin.x, Math.min(bounds.right - h.origin.x, dx))
      dy = Math.max(bounds.top - h.origin.y, Math.min(bounds.bottom - h.origin.y, dy))
    }
    h.angle = Math.atan2(dy, dx)
    // REST applies at collection. A projected moving tip may briefly be closer.
    h.length = Math.hypot(dx, dy)
    if (h.grabbedItem) Object.assign(h.grabbedItem, tip(h))
  }
}

export function togglePause(s: GameState) {
  if (s.phase === 'playing' || s.phase === 'levelIntro') {
    s.resumePhase = s.phase
    s.phase = 'paused'
  } else if (s.phase === 'paused') s.phase = s.resumePhase
}

export function generateShopOffers(level: number, rng = Math.random) {
  const pool = SHOP_ITEMS.slice(1)
  const selected = [SHOP_ITEMS[0]]
  while (selected.length < 4) selected.push(...pool.splice(Math.floor(rng() * pool.length), 1))
  return selected.map((o) => ({
    ...o,
    purchased: false,
    price: Math.round((o.price * (0.78 + rng() * 0.4 + Math.min(level, 12) * 0.028)) / 5) * 5,
  }))
}

export function enterShop(s: GameState, rng = Math.random) {
  if (s.phase !== 'levelClear') return
  s.phase = 'shop'
  s.upgrades = emptyUpgrades()
  s.offers = generateShopOffers(s.level, rng)
}

export function buyShopItem(s: GameState, id: ShopItemId) {
  const offer = s.offers.find((o) => o.id === id)
  if (
    s.phase !== 'shop' ||
    !offer ||
    s.money < offer.price ||
    (id !== 'dynamite' && s.upgrades[id])
  )
    return false
  s.money -= offer.price
  offer.purchased = true
  if (id === 'dynamite') s.dynamiteCount++
  else s.upgrades[id] = true
  s.sounds.push('purchase')
  return true
}

export function advanceFromShop(s: GameState) {
  if (s.phase === 'shop') startLevel(s, s.level + 1)
}

function animateEffects(s: GameState, dt: number) {
  s.shake = Math.max(0, s.shake - dt)
  s.throwing = Math.max(0, s.throwing - dt)
  for (const p of s.particles) {
    p.life -= dt
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.vy += (p.type === 'smoke' ? -120 : 350) * dt
  }
  for (const p of s.popups) {
    p.life -= dt
    p.y -= dt * 48
  }
  s.particles = s.particles.filter((p) => p.life > 0)
  s.popups = s.popups.filter((p) => p.life > 0)
}

// Report a save point only after physics, scoring and end-of-level checks settle.
export function tickGame(s: GameState, dt: number) {
  if (!Number.isFinite(dt) || dt <= 0) return
  if (s.phase === 'levelIntro') {
    s.introLeft -= dt
    if (s.introLeft <= 0) {
      s.introLeft = 0
      s.phase = s.resumePhase = 'playing'
      return true
    }
    return
  }
  if (s.phase === 'levelClear' || s.phase === 'gameOver') animateEffects(s, dt)
  if (s.phase !== 'playing') return
  dt = Math.min(dt, s.timeLeft)
  const seconds = Math.ceil(s.timeLeft)
  s.timeLeft = Math.max(0, s.timeLeft - dt)
  animateEffects(s, dt)
  s.goalBannerLeft = Math.max(0, s.goalBannerLeft - dt)
  // Freeze only movement. The clock, input and sparks stay live on impact.
  const frozen = Math.min(s.hitStop, dt)
  s.hitStop -= frozen
  dt -= frozen
  if (dt > 0) updateMovingItems(s.items, dt, s.world)
  const collected = s.collected
  const exploded = updateHookMovement(s, dt, s.world)
  if (s.earned > s.highScore.score) {
    s.highScore = { score: s.earned, level: s.level }
    saveHighScore(s.highScore)
  }
  const reachedTarget = s.money >= s.target
  const mineExhausted =
    s.hook.state === 'swinging' &&
    !s.hook.grabbedItem &&
    !s.items.some((i) => i.active && (reachedTarget || i.kind !== 'tnt'))
  if (!s.timeLeft || mineExhausted) {
    s.phase = reachedTarget ? 'levelClear' : 'gameOver'
    s.sounds.push(reachedTarget ? 'clear' : 'over')
    return true
  }
  if (reachedTarget && !s.goalCelebrated) {
    s.goalCelebrated = true
    s.goalBannerLeft = 2.4
    s.sounds.push('goal')
  }
  if (Math.ceil(s.timeLeft) < seconds && s.timeLeft <= 10) s.sounds.push('tick')
  return exploded || collected !== s.collected
}
