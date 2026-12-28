import { itemBounds, LANDSCAPE, remapItem } from '../config/world'
import { SHOP_ITEMS } from '../config/items'
import { biomeForLevel, levelSeconds, rollLevelEvent } from '../config/biomes'
import {
  dailyBiome,
  dailyDraft,
  dailyShopStream,
  dailyEvent,
  dailyMiner,
  dailyContract,
  dailyRelicDraft,
  randomStream,
} from '../config/daily'
import { BOSS_STEP, RELICS, RELIC_ORDER, isValidRelicId } from '../config/bosses'
import { rollContract } from '../config/contracts'
import { completesSynergy } from '../config/synergies'
import { PERKS, rollPerkChoices } from '../config/perks'
import {
  generateEndlessLevel,
  LEVELS,
  populateLevel,
  round50,
  targetDeltaForLevel,
} from '../config/levels'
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
  refreshJammer,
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
    shopRerolls: 0,
    perkRerolls: 0,
    shopPerkOffer: null,
    comboShieldCharges: 0,
    bountyVoucherActive: false,
    jammerActive: false,
    hookFlightTime: 0,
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
  if (s.phase !== 'shop') resetBoosts(s)
  s.shopRerolls = s.perkRerolls = s.hookFlightTime = 0
  s.shopPerkOffer = null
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
  if (s.levelEvent === 'fever_fiesta' && !s.feverRemaining) s.feverMeter = 50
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
  refreshJammer(s)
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
  const pool = SHOP_ITEMS.slice(1).filter(
    ({ id }) => level >= 2 || (id !== 'combo_shield' && id !== 'bounty_voucher'),
  )
  const scale = Math.max(1, targetDeltaForLevel(level) / 1100)
  const priceScale = level <= 5 ? 1 + (scale - 1) * ((level - 1) / 5) ** 2 : scale
  const selected = [SHOP_ITEMS[0]]
  while (selected.length < 4) {
    const index = Math.min(pool.length - 1, Math.floor(rng() * pool.length))
    selected.push(...pool.splice(index, 1))
  }
  return selected.map((o) => ({
    ...o,
    purchased: false,
    price: Math.round((o.price * priceScale * (0.9 + rng() * 0.2)) / 5) * 5,
  }))
}

function resetBoosts(s: GameState) {
  s.upgrades = emptyUpgrades()
  s.comboShieldCharges = 0
  s.bountyVoucherActive = false
}

const VIP_PERCENT = [100, 82, 68, 55]

function discounted(s: GameState, price: number, floor: number) {
  const percent = VIP_PERCENT[s.perks.shop_vip ?? 0]
  return Math.max(
    floor,
    Math.round((price * percent) / (s.levelEvent === 'black_market' ? 200 : 100)),
  )
}

export function ownsShopItem(s: GameState, id: ShopItemId) {
  if (id === 'dynamite') return false
  if (id === 'combo_shield') return s.comboShieldCharges > 0
  if (id === 'bounty_voucher') return s.bountyVoucherActive
  return s.upgrades[id]
}

function stockShop(s: GameState, rng: () => number) {
  const offers = generateShopOffers(s.level, rng)
  for (const offer of offers) {
    offer.price = discounted(s, offer.price, 15)
    offer.purchased = ownsShopItem(s, offer.id)
  }
  s.offers = offers
}

function openShop(s: GameState, rng: () => number) {
  s.phase = 'shop'
  s.perkChoices = []
  resetBoosts(s)
  s.shopRerolls = 0
  const day = s.mode === 'daily' ? s.dailyDay : null
  stockShop(s, day ? randomStream(`${day}:${s.level}:shop`) : rng)
  s.offeredContract = day ? dailyContract(day, s.level + 1) : rollContract(s.level + 1, rng)
  s.shopPerkOffer = null
  if (s.level >= 3) {
    const [id] = rollPerkChoices(
      s.perks,
      day ? dailyShopStream(day, s.level, 'shop_perk', 0) : rng,
      1,
    )
    const base = round50(Math.max(700, targetDeltaForLevel(s.level + 1) * 0.45))
    if (id) s.shopPerkOffer = { id, price: discounted(s, base, 150), bought: false }
  }
  if ((s.perks.shop_vip ?? 0) >= 2) s.dynamiteCount++
}

export function getShopRerollCost(s: GameState): number {
  const base = round50(Math.max(150, targetDeltaForLevel(s.level + 1) * 0.12))
  return discounted(s, base * (s.shopRerolls + 1), 25)
}

export function rerollShop(s: GameState, rng = Math.random): boolean {
  const cost = getShopRerollCost(s)
  if (s.phase !== 'shop' || s.money < cost) return false
  s.money -= cost
  s.shopRerolls++
  if (s.mode === 'daily') rng = dailyShopStream(s.dailyDay!, s.level, 'shop_reroll', s.shopRerolls)
  const dynamite = s.offers.find((o) => o.id === 'dynamite')
  stockShop(s, rng)
  if (dynamite) s.offers[0] = dynamite
  if (!s.activeContract) s.offeredContract = rollContract(s.level + 1, rng)
  s.sounds.push('reroll')
  return true
}

export function getPerkRerollCost(s: GameState): number {
  return round50(Math.max(200, targetDeltaForLevel(s.level + 1) * 0.15)) * (s.perkRerolls + 1)
}

export function canRerollPerks(s: GameState): boolean {
  return (
    s.phase === 'perkPick' &&
    (Object.keys(PERKS) as PerkId[]).some(
      (id) => !s.perkChoices.includes(id) && (s.perks[id] ?? 0) < PERKS[id].max,
    )
  )
}

export function rerollPerks(s: GameState, rng = Math.random): boolean {
  if (!canRerollPerks(s)) return false
  const cost = getPerkRerollCost(s)
  if (s.money < cost) return false
  if (s.mode === 'daily')
    rng = dailyShopStream(s.dailyDay!, s.level, 'perk_reroll', s.perkRerolls + 1)
  const deck = rollPerkChoices(s.perks, rng, Object.keys(PERKS).length)
  if (!deck.length) return false
  const previous = new Set(s.perkChoices)
  deck.sort((a, b) => Number(previous.has(a)) - Number(previous.has(b)))
  s.perkChoices = deck.slice(0, 3)
  s.money -= cost
  s.perkRerolls++
  s.sounds.push('reroll')
  return true
}

function grantPerk(s: GameState, id: PerkId) {
  s.newlyAwakenedSynergies = completesSynergy(s.perks, id)
  s.perks[id] = (s.perks[id] ?? 0) + 1
  if (s.newlyAwakenedSynergies.length) s.sounds.push('synergyAwaken')
}

export function buyShopPerk(s: GameState): boolean {
  const offer = s.shopPerkOffer
  if (
    s.phase !== 'shop' ||
    !offer ||
    offer.bought ||
    s.money < offer.price ||
    (s.perks[offer.id] ?? 0) >= PERKS[offer.id].max
  )
    return false
  s.money -= offer.price
  offer.bought = true
  grantPerk(s, offer.id)
  if (offer.id === 'shop_vip') {
    const previous = VIP_PERCENT[s.perks.shop_vip! - 1]
    const divisor = s.levelEvent === 'black_market' ? 200 : 100
    for (const item of s.offers) {
      if (ownsShopItem(s, item.id) || item.price <= 15) continue
      // Stock is rolled in $5 increments. Recover that price even from an old save
      // so rounding the previous discount doesn't compound on the next tier.
      const base = Math.round((item.price * divisor) / (5 * previous)) * 5
      item.price = discounted(s, base, 15)
    }
  }
  s.sounds.push('purchase')
  return true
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
  s.perkRerolls = 0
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
  s.sounds.push('perkPick')
  grantPerk(s, id)
  openShop(s, rng)
  return true
}

export function buyShopItem(s: GameState, id: ShopItemId) {
  const offer = s.offers.find((o) => o.id === id)
  if (s.phase !== 'shop' || !offer || s.money < offer.price || ownsShopItem(s, id)) return false
  s.money -= offer.price
  offer.purchased = true
  if (id === 'dynamite') s.dynamiteCount++
  else if (id === 'combo_shield') s.comboShieldCharges += 2
  else if (id === 'bounty_voucher') s.bountyVoucherActive = true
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
  if (!s.boss) return tickPlaying(s, dt)

  // Resolve each hook contact before the boss can act on the next frame.
  const elapsed = (s.boss.simAccum ?? 0) + dt
  const steps = Math.floor(elapsed / BOSS_STEP + 1e-9)
  const remainder = Math.max(0, elapsed - steps * BOSS_STEP)
  s.boss.simAccum = remainder
  let checkpoint = false
  for (let i = 0; i < steps && s.phase === 'playing'; i++) {
    if (tickPlaying(s, BOSS_STEP)) checkpoint = true
  }
  // A saved countdown can end between two fixed steps.
  if (s.phase === 'playing' && remainder > 0 && (!s.boss || s.timeLeft + s.ultimateRemaining <= remainder + 1e-9)) {
    if (tickPlaying(s, remainder)) checkpoint = true
  }
  return checkpoint
}

function tickPlaying(s: GameState, dt: number) {
  const freeze = Math.min(s.ultimateRemaining, dt)
  s.ultimateRemaining -= freeze
  dt = Math.min(dt, s.timeLeft + freeze)
  const seconds = Math.ceil(s.timeLeft)
  s.timeLeft = Math.max(0, s.timeLeft - (dt - freeze))
  // Thousands of 1/60 s deductions can leave a tiny positive balance at timeout.
  if (s.timeLeft < 1e-9) s.timeLeft = 0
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
  if (feverTime && !s.feverRemaining) s.feverMeter = 0
  const collected = s.collected
  const checkpoint = updateHookMovement(s, dt, s.world, feverTime, fastTime)
  const reachedTarget = s.money >= s.target
  const mineExhausted =
    !s.boss &&
    s.hook.state === 'swinging' &&
    !s.hook.grabbedItem &&
    !s.items.some(
      (i) => i.active && i.kind !== 'cursed_rock' && (reachedTarget || i.kind !== 'tnt'),
    )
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
    s.comboShieldCharges = 0
    s.bountyVoucherActive = false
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
