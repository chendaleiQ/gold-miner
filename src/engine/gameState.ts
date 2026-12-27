import { SHOP_ITEMS } from '../config/items'
import { generateEndlessLevel, LEVELS } from '../config/levels'
import type { GameState, HighScoreRecord, Hook, PlayerUpgrades, ShopItemId } from '../types/game'
import { REST, updateHookMovement, updateMovingItems, WORLD } from './physics'

const KEY = 'sunset-miners.record.v1'
export function loadHighScore(): HighScoreRecord {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (Number.isSafeInteger(r?.score) && r.score >= 0 && Number.isSafeInteger(r.level) && r.level > 0)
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
const newHook = (): Hook => ({
  origin: { x: 480, y: 132 },
  angle: Math.PI / 2,
  direction: 1,
  state: 'swinging',
  length: REST,
  grabbedItem: null,
})

export function createInitialState(): GameState {
  return {
    phase: 'title',
    highScore: loadHighScore(),
    hook: newHook(),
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
    shake: 0,
    throwing: 0,
    sounds: [],
  }
}

export function startNewGame(s: GameState, rng = Math.random) {
  const highScore = s.highScore
  Object.assign(s, createInitialState(), { highScore, seed: Math.floor(rng() * 2 ** 32) })
  startLevel(s, 1)
}

export function startLevel(s: GameState, level = s.level) {
  const config = LEVELS[level - 1] ?? generateEndlessLevel(level)
  if (s.phase !== 'shop') s.upgrades = emptyUpgrades()
  s.phase = 'levelIntro'
  s.introLeft = 1.8
  s.level = level
  s.levelName = config.name
  s.timeLeft = config.seconds
  s.target = s.money + config.targetDelta
  s.items = config.items.map((i) => ({ ...i }))
  s.hook = newHook()
  s.offers = []
  s.survey = s.shake = s.throwing = 0
  s.particles = []
  s.popups = []
  s.sounds = []
}

export function togglePause(s: GameState) {
  if (s.phase === 'playing') s.phase = 'paused'
  else if (s.phase === 'paused') s.phase = 'playing'
}

export function generateShopOffers(level: number, rng = Math.random) {
  const pool = SHOP_ITEMS.slice(1)
  const selected = [SHOP_ITEMS[0]]
  while (selected.length < 4) selected.push(...pool.splice(Math.floor(rng() * pool.length), 1))
  return selected.map((o) => ({
    ...o,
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
  if (s.phase !== 'shop' || !offer || s.money < offer.price || (id !== 'dynamite' && s.upgrades[id]))
    return false
  s.money -= offer.price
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

export function tickGame(s: GameState, dt: number) {
  if (!Number.isFinite(dt) || dt <= 0) return
  if (s.phase === 'levelIntro') {
    s.introLeft -= dt
    if (s.introLeft <= 0) s.phase = 'playing'
    return
  }
  if (s.phase === 'levelClear' || s.phase === 'gameOver') animateEffects(s, dt)
  if (s.phase !== 'playing') return
  dt = Math.min(dt, s.timeLeft)
  const seconds = Math.ceil(s.timeLeft)
  s.timeLeft = Math.max(0, s.timeLeft - dt)
  animateEffects(s, dt)
  updateMovingItems(s.items, dt, WORLD)
  updateHookMovement(s, dt, WORLD)
  if (s.earned > s.highScore.score) {
    s.highScore = { score: s.earned, level: s.level }
    saveHighScore(s.highScore)
  }
  if (s.money >= s.target) {
    s.phase = 'levelClear'
    s.sounds.push('clear')
  } else if (
    !s.timeLeft ||
    (!s.hook.grabbedItem && !s.items.some((i) => i.active && i.kind !== 'tnt'))
  ) {
    s.phase = 'gameOver'
    s.sounds.push('over')
  } else if (Math.ceil(s.timeLeft) < seconds && s.timeLeft <= 10) s.sounds.push('tick')
}
