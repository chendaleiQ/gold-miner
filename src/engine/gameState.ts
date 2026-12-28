import { itemBounds, LANDSCAPE, remapItem } from '../config/world'
import { SHOP_ITEMS } from '../config/items'
import { biomeForLevel, levelSeconds, rollLevelEvent } from '../config/biomes'
import {
  dailyBiome,
  dailyDraft,
  dailyEvent,
  dailyMiner,
  dailyContract,
  dailyRelicDraft,
  randomStream,
} from '../config/daily'
import { RELICS, RELIC_ORDER, isValidRelicId } from '../config/bosses'
import { rollContract } from '../config/contracts'
import { completesSynergy } from '../config/synergies'
import { PERKS, rollPerkChoices } from '../config/perks'
import { generateEndlessLevel, LEVELS, populateLevel } from '../config/levels'
import type {
  GameState,
  HighScoreRecord,
  Hook,
  MinerId,
  RelicId,
  PerkId,
  PlayerUpgrades,
  ShopItemId,
  WorldProfile,
} from '../types/game'
import {
  REST,
  tip,
  updateHookMovement,
  updateMovingItems,
  spawnBoss,
  clampBoss,
  updateBoss,
} from './physics'

export { castUltimate } from './physics'
export { getBeijingDayString } from '../config/daily'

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
    mode: 'classic',
    dailyDay: null,
    dailyRunId: null,
    biome: 'gold_valley',
    levelEvent: 'none',
    minerId: 'veteran',
    relics: {},
    relicChoices: [],
    activeContract: null,
    offeredContract: null,
    ultimateCharge: 0,
    ultimateRemaining: 0,
    ultimateDuration: 0,
    ultimateFlash: 0,
    boss: null,
    bossDefeated: false,
    bossesDefeatedCount: 0,
    contractsClearedCount: 0,
    runFevers: 0,
    runBlasts: 0,
    runChests: 0,
    newlyAwakenedSynergies: [],
    perks: {},
    perkChoices: [],
    combo: 0,
    maxCombo: 0,
    feverMeter: 0,
    feverRemaining: 0,
    feverDuration: 0,
    magnetArcs: [],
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

function initMiner(s: GameState, minerId: MinerId) {
  s.minerId = minerId
  if (minerId === 'veteran') s.dynamiteCount = 2
  if (minerId === 'demolitionist') s.perks.tnt_salvage = 1
  if (minerId === 'treasure_hunter') s.perks.laser_sight = 1
}

export function startNewGame(s: GameState, rng = Math.random, minerId: MinerId = 'veteran') {
  const highScore = s.highScore
  Object.assign(s, createInitialState(s.world), { highScore, seed: Math.floor(rng() * 2 ** 32) })
  initMiner(s, minerId)
  startLevel(s, 1)
}

export function startDailyChallenge(world: WorldProfile, dayString: string) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(dayString) ||
    new Date(dayString).toISOString().slice(0, 10) !== dayString
  )
    throw new RangeError('Invalid day')
  const s = createInitialState(world)
  s.mode = 'daily'
  s.dailyDay = dayString
  initMiner(s, dailyMiner(dayString))
  startLevel(s, 1)
  return s
}

export function startLevel(s: GameState, level = s.level) {
  const day = s.mode === 'daily' ? s.dailyDay : null
  const key = `${day ?? s.seed}:${level}`
  const layout = randomStream(`${key}:layout`)
  const config = LEVELS[level - 1] ?? generateEndlessLevel(level, day ? layout : undefined)
  const previous = s.level === level - 1 ? s.levelEvent : undefined
  if (s.phase !== 'shop') s.upgrades = emptyUpgrades()
  s.boss = spawnBoss(level, s.world)
  s.bossDefeated = false
  s.relicChoices = []
  s.newlyAwakenedSynergies = []
  s.offeredContract = null
  s.ultimateRemaining = s.ultimateDuration = s.ultimateFlash = 0
  if (s.minerId === 'demolitionist') s.dynamiteCount++
  s.phase = s.resumePhase = 'levelIntro'
  s.levelStartScore = s.money
  s.introLeft = 1.8
  s.level = level
  s.levelName = config.name
  if (day) s.seed = Math.floor(randomStream(`${key}:mystery`)() * 2 ** 32)
  s.biome = day ? dailyBiome(day, level) : biomeForLevel(level)
  s.levelEvent = day
    ? dailyEvent(day, level)
    : rollLevelEvent(level, randomStream(`${key}:event`), previous)
  if (s.levelEvent === 'fever_fiesta') s.feverMeter = 50
  s.timeLeft = levelSeconds(
    s.levelEvent,
    s.perks.time_hourglass,
    s.biome,
    s.perks.clockwork_overdrive,
    s.relics.chrono_prism,
  )
  if (s.activeContract === 'greed_pact') s.timeLeft = Math.max(15, s.timeLeft - 12)
  const delta = s.levelEvent === 'treasure_bonus' ? 0 : config.targetDelta
  s.target = s.money + Math.round(delta * (s.activeContract === 'all_in_vault' ? 1.25 : 1))
  s.items = populateLevel(
    config,
    s.levelEvent,
    randomStream(`${key}:chests`),
    !!day && layout() < 0.5,
    s.minerId === 'treasure_hunter' ? randomStream(`${key}:treasure`) : undefined,
  )
  if (s.world.orientation !== LANDSCAPE.orientation) {
    for (const item of s.items) remapItem(item, LANDSCAPE, s.world)
  }
  s.hook = newHook(s.world)
  s.offers = []
  s.perkChoices = []
  s.magnetArcs = []
  s.survey = s.shake = s.throwing = 0
  s.hitStop = s.goalBannerLeft = 0
  s.goalCelebrated = s.levelEvent === 'treasure_bonus'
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
  if (s.boss) {
    s.boss.x *= sx
    s.boss.y = world.surface + (s.boss.y - from.surface) * sy
    s.boss.vx *= world.moleSpeed / from.moleSpeed
    clampBoss(s.boss, world)
  }
  for (const p of [...s.popups, ...s.particles, ...s.magnetArcs]) {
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

function openShop(s: GameState, rng: () => number) {
  s.phase = 'shop'
  s.perkChoices = []
  s.upgrades = emptyUpgrades()
  s.offers = generateShopOffers(
    s.level,
    s.mode === 'daily' ? randomStream(`${s.dailyDay}:${s.level}:shop`) : rng,
  )
  s.offeredContract =
    s.mode === 'daily'
      ? dailyContract(s.dailyDay ?? '', s.level + 1)
      : rollContract(s.level + 1, rng)
  const vip = s.perks.shop_vip ?? 0
  const percent = [100, 82, 68, 55][vip]
  const divisor = s.levelEvent === 'black_market' ? 200 : 100
  for (const offer of s.offers)
    offer.price = Math.max(15, Math.round((offer.price * percent) / divisor))
  if (vip >= 2) s.dynamiteCount++
}

export function enterShop(s: GameState, rng = Math.random) {
  if (s.phase !== 'levelClear') return
  if (s.bossDefeated) {
    const draft = s.mode === 'daily' ? dailyRelicDraft(s.dailyDay ?? '', s.level) : RELIC_ORDER
    s.relicChoices = draft.filter((id) => (s.relics[id] ?? 0) < RELICS[id].maxStack)
    if (s.relicChoices.length) {
      s.phase = 'relicPick'
      return
    }
    s.bossDefeated = false
  }
  offerPerks(s, rng)
}

export function pickRelic(s: GameState, id: RelicId, rng = Math.random): boolean {
  if (s.phase !== 'relicPick' || !isValidRelicId(id) || !s.relicChoices.includes(id)) return false
  const stacks = s.relics[id] ?? 0
  if (stacks >= RELICS[id].maxStack) return false
  s.relics[id] = stacks + 1
  s.relicChoices = []
  s.bossDefeated = false
  s.sounds.push('relicPick')
  offerPerks(s, rng)
  return true
}

export function signContract(s: GameState): boolean {
  if (s.phase !== 'shop' || !s.offeredContract || s.activeContract) return false
  s.activeContract = s.offeredContract
  s.offeredContract = null
  s.sounds.push('contractSign')
  return true
}

function offerPerks(s: GameState, rng: () => number) {
  s.perkChoices =
    s.mode === 'daily'
      ? dailyDraft(s.dailyDay ?? '', s.level, s.perks)
      : rollPerkChoices(s.perks, rng)
  if (s.perkChoices.length) s.phase = 'perkPick'
  else openShop(s, rng)
}

export function pickPerk(s: GameState, id: PerkId, rng = Math.random) {
  if (s.phase !== 'perkPick' || !Object.hasOwn(PERKS, id) || !s.perkChoices.includes(id))
    return false
  const current = s.perks[id] ?? 0
  if (current >= PERKS[id].max) return false
  s.newlyAwakenedSynergies = completesSynergy(s.perks, id)
  s.perks[id] = current + 1
  s.sounds.push('perkPick')
  if (s.newlyAwakenedSynergies.length) s.sounds.push('synergyAwaken')
  openShop(s, rng)
  return true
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
  s.ultimateFlash = Math.max(0, s.ultimateFlash - dt)
  s.shake = Math.max(0, s.shake - dt)
  s.throwing = Math.max(0, s.throwing - dt)
  for (const p of s.particles) {
    p.life -= dt
    if (p.type === 'shockwave') continue
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.vy += (p.type === 'smoke' ? -120 : 350) * dt
  }
  for (const p of s.magnetArcs) p.life -= dt
  s.magnetArcs = s.magnetArcs.filter((p) => p.life > 0)
  for (const p of s.popups) {
    p.life -= dt
    p.y -= dt * 48
  }
  s.particles = s.particles.filter((p) => p.life > 0)
  s.popups = s.popups.filter((p) => p.life > 0)
}

function grantInterest(s: GameState) {
  const rank = s.perks.interest_vault
  if (!rank) return
  const surplus = Math.max(0, s.money - s.target)
  const bonus = Math.min(
    [0, 1500, 3000, 5000][rank],
    Math.round((surplus * [0, 10, 18, 26][rank]) / 100),
  )
  if (!bonus) return
  s.money += bonus
  s.earned += bonus
  s.popups.push({
    x: s.hook.origin.x,
    y: s.world.surface + 88,
    life: 2,
    color: '#ffe665',
    text: `复利红利 +$${bonus}`,
  })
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
  if (s.phase === 'levelClear' || s.phase === 'gameOver' || s.phase === 'dailyComplete')
    animateEffects(s, dt)
  if (s.phase !== 'playing') return
  const freeze = Math.min(s.ultimateRemaining, dt)
  s.ultimateRemaining -= freeze
  dt = Math.min(dt, s.timeLeft + freeze)
  const seconds = Math.ceil(s.timeLeft)
  s.timeLeft = Math.max(0, s.timeLeft - (dt - freeze))
  animateEffects(s, dt)
  s.goalBannerLeft = Math.max(0, s.goalBannerLeft - dt)
  // Freeze only movement. The clock, input and sparks stay live on impact.
  const frozen = Math.min(s.hitStop, dt)
  s.hitStop -= frozen
  dt -= frozen
  // Hit stop and time freeze overlap. Only the latter speeds up hook travel.
  const fastTime = Math.max(0, freeze - frozen)
  const worldTime = dt - fastTime
  if (worldTime > 0) {
    updateMovingItems(s.items, worldTime, s.world)
    updateBoss(s, worldTime)
  }
  const feverTime = Math.min(s.feverRemaining, dt)
  s.feverRemaining -= feverTime
  const collected = s.collected
  const checkpoint = updateHookMovement(s, dt, s.world, feverTime, fastTime)
  const reachedTarget = s.money >= s.target
  const mineExhausted =
    !s.boss &&
    s.hook.state === 'swinging' &&
    !s.hook.grabbedItem &&
    !s.items.some((i) => i.active && (reachedTarget || i.kind !== 'tnt'))
  const finished = !s.timeLeft || mineExhausted
  if (finished) {
    if (reachedTarget) {
      const profit = Math.max(0, s.money - s.levelStartScore)
      grantInterest(s)
      if (s.activeContract) s.contractsClearedCount++
      if (s.activeContract === 'all_in_vault') {
        const bonus = Math.min(Math.round(profit * 0.8), 15000 + s.level * 1500)
        s.money += bonus
        s.earned += bonus
        s.popups.push({
          ...s.hook.origin,
          y: s.world.surface + 136,
          life: 2,
          color: '#ffe665',
          text: `契约分红 +$${bonus}`,
        })
      }
    }
    s.activeContract = null
    s.boss = null
  }
  if (s.mode === 'classic' && s.earned > s.highScore.score) {
    s.highScore = { score: s.earned, level: s.level }
    saveHighScore(s.highScore)
  }
  if (finished) {
    s.phase = reachedTarget ? 'levelClear' : s.mode === 'daily' ? 'dailyComplete' : 'gameOver'
    s.sounds.push(reachedTarget ? 'clear' : 'over')
    return true
  }
  if (reachedTarget && !s.goalCelebrated) {
    s.goalCelebrated = true
    s.goalBannerLeft = 2.4
    s.sounds.push('goal')
  }
  if (Math.ceil(s.timeLeft) < seconds && s.timeLeft <= 10) s.sounds.push('tick')
  return checkpoint || collected !== s.collected
}
