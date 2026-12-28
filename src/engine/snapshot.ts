// Shared with the Node 24 server. Runtime imports need explicit extensions.
import {
  BIOMES,
  biomeForLevel,
  LEVEL_EVENTS,
  levelSeconds,
  uncappedLevelSeconds,
  MAX_LEVEL_SECONDS,
} from '../config/biomes.ts'
import {
  BOSS_STEP,
  RELICS,
  RELIC_ORDER,
  isBossLevel,
  bossKindForLevel,
  bossHpForLevel,
  isValidRelicId,
  shieldAnglesForLevel,
} from '../config/bosses.ts'
import { MINERS, ULTIMATES, isValidMinerId } from '../config/miners.ts'
import { isValidContractId } from '../config/contracts.ts'
import { MAX_FEVER_DURATION, PERKS } from '../config/perks.ts'
import { ITEMS, SHOP_ITEMS } from '../config/items.ts'
import { levelName } from '../config/levels.ts'
import { LANDSCAPE, PORTRAIT } from '../config/world.ts'
import type {
  BiomeId,
  RunAbilities,
  GamePhase,
  LevelEvent,
  PerkId,
  Perks,
  Hook,
  MineItem,
  PlayerUpgrades,
  ResumePhase,
  ShopItem,
  SlotId,
  WorldProfile,
} from '../types/game'

type SavedPhase = Exclude<GamePhase, 'title' | 'gameOver' | 'dailyComplete'>
type SavedItem = MineItem & { id: number; facing: number; patrolMinX: number; patrolMaxX: number }
export interface RunProgress extends Partial<RunAbilities> {
  version: 1
  biome?: BiomeId
  levelEvent?: LevelEvent
  perks?: Perks
  perkChoices?: PerkId[]
  combo?: number
  maxCombo?: number
  feverMeter?: number
  feverRemaining?: number
  feverDuration?: number
  hitStop?: number
  savedAt: number
  worldProfile: WorldProfile['orientation']
  phase: SavedPhase
  resumePhase: ResumePhase
  level: number
  levelName: string
  score: number
  targetScore: number
  levelStartScore: number
  earned: number
  collected: number
  survey: number
  seed: number
  timeRemaining: number
  introTimer: number
  dynamiteCount: number
  upgrades: PlayerUpgrades
  items: SavedItem[]
  hook: Omit<Hook, 'grabbedItem'> & { grabbedItemId: number | null; angularVelocity: number }
  shopOffers: Required<ShopItem>[]
  hasLaunched: boolean
  goalCelebrated?: boolean
}

export interface SaveSlotSnapshot extends RunProgress {
  mode?: 'classic'
  slotId: SlotId
}

export interface DailySnapshot extends RunProgress {
  mode: 'daily'
  slotId: null
}

const count = (n: number) => Number.isSafeInteger(n) && n >= 0
const between = (n: number, min: number, max: number) => Number.isFinite(n) && n >= min && n <= max
const phases: SavedPhase[] = [
  'levelIntro',
  'playing',
  'paused',
  'shop',
  'levelClear',
  'perkPick',
  'relicPick',
]

export const LEADERBOARD_MAX_SCORE = 10_000_000
const SNAPSHOT_MAX_SCORE = 1_000_000_000

export function validRecord(score: unknown, level: unknown) {
  return (
    typeof score === 'number' &&
    count(score) &&
    score <= LEADERBOARD_MAX_SCORE &&
    typeof level === 'number' &&
    Number.isInteger(level) &&
    level >= 1 &&
    level <= 9999
  )
}

function validAbilities(s: RunProgress) {
  if (s.minerId !== undefined && !isValidMinerId(s.minerId)) return false
  for (const n of [s.shopRerolls, s.perkRerolls, s.comboShieldCharges])
    if (n !== undefined && !count(n)) return false
  for (const flag of [s.bountyVoucherActive, s.jammerActive])
    if (flag !== undefined && typeof flag !== 'boolean') return false
  if (s.hookFlightTime !== undefined && !between(s.hookFlightTime, 0, MAX_LEVEL_SECONDS))
    return false
  const offer = s.shopPerkOffer
  if (
    offer != null &&
    (s.phase !== 'shop' ||
      s.level < 3 ||
      typeof offer.id !== 'string' ||
      !Object.hasOwn(PERKS, offer.id) ||
      !count(offer.price) ||
      offer.price < 150 ||
      typeof offer.bought !== 'boolean' ||
      (!offer.bought && (s.perks?.[offer.id] ?? 0) >= PERKS[offer.id].max))
  )
    return false
  const { relics = {}, relicChoices = [], boss: b } = s
  if (!relics || typeof relics !== 'object' || Array.isArray(relics)) return false
  for (const [id, stacks] of Object.entries(relics)) {
    if (!isValidRelicId(id) || !count(stacks) || stacks > RELICS[id].maxStack) return false
  }
  if (
    !Array.isArray(relicChoices) ||
    relicChoices.length > RELIC_ORDER.length ||
    (s.phase === 'relicPick') !== relicChoices.length > 0 ||
    (s.phase === 'relicPick' && !s.bossDefeated) ||
    new Set(relicChoices).size !== relicChoices.length ||
    !relicChoices.every((id) => isValidRelicId(id) && (relics[id] ?? 0) < RELICS[id].maxStack)
  )
    return false
  if (s.activeContract != null && !isValidContractId(s.activeContract)) return false
  if (
    s.offeredContract != null &&
    (!isValidContractId(s.offeredContract) || s.activeContract != null || s.phase !== 'shop')
  )
    return false
  const duration = ULTIMATES[MINERS[s.minerId ?? 'veteran'].ultimate].duration
  if (s.ultimateCharge !== undefined && !between(s.ultimateCharge, 0, 100)) return false
  if (s.ultimateDuration !== undefined && !between(s.ultimateDuration, 0, duration)) return false
  if (
    s.ultimateRemaining !== undefined &&
    !between(s.ultimateRemaining, 0, s.ultimateDuration ?? duration)
  )
    return false
  for (const n of [
    s.bossesDefeatedCount,
    s.contractsClearedCount,
    s.runFevers,
    s.runBlasts,
    s.runChests,
  ])
    if (n !== undefined && !count(n)) return false
  if (s.bossDefeated !== undefined && typeof s.bossDefeated !== 'boolean') return false
  if ((b != null || s.bossDefeated) && !isBossLevel(s.level)) return false
  if (b == null) return true
  const w = s.worldProfile === 'portrait' ? PORTRAIT : LANDSCAPE
  return (
    !s.bossDefeated &&
    b.kind === bossKindForLevel(s.level) &&
    b.maxHp === bossHpForLevel(b.kind, s.level) &&
    count(b.hp) &&
    b.hp > 0 &&
    b.hp <= b.maxHp &&
    count(b.bounty) &&
    b.bounty <= SNAPSHOT_MAX_SCORE &&
    between(b.radius, 1, 60) &&
    between(b.x, w.left + b.radius, w.right - b.radius) &&
    between(b.y, w.surface + b.radius, w.bottom - b.radius) &&
    between(b.vx, -1000, 1000) &&
    (b.simAccum === undefined || (between(b.simAccum, 0, BOSS_STEP) && b.simAccum < BOSS_STEP)) &&
    (b.stepRemainder === undefined ||
      (between(b.stepRemainder, 0, BOSS_STEP) && b.stepRemainder < BOSS_STEP)) &&
    between(b.hitFlash, 0, 1) &&
    between(b.stunTimer, 0, 5) &&
    between(b.stealCooldown, 0, 10) &&
    between(b.orbitAngle, 0, Math.PI * 2) &&
    Array.isArray(b.shieldAngles) &&
    (b.kind === 'mole_king'
      ? b.shieldAngles.length === 0
      : b.shieldAngles.length === shieldAnglesForLevel(s.level).length ||
        (s.hookFlightTime === undefined && b.shieldAngles.length === b.hp)) &&
    b.shieldAngles.every((a) => between(a, 0, Math.PI * 2))
  )
}

// Shared by the local serializer, legacy hydration and the server's allowlist.
export function copyAbilities(s: Partial<RunAbilities> & { level: number }): RunAbilities {
  const b = s.boss
  const offer = s.shopPerkOffer
  const oldLava = b?.kind === 'lava_core_boss' && s.hookFlightTime === undefined
  return {
    shopRerolls: s.shopRerolls ?? 0,
    perkRerolls: s.perkRerolls ?? 0,
    shopPerkOffer: offer ? { id: offer.id, price: offer.price, bought: offer.bought } : null,
    comboShieldCharges: s.comboShieldCharges ?? 0,
    bountyVoucherActive: s.bountyVoucherActive ?? false,
    jammerActive: s.jammerActive ?? false,
    hookFlightTime: s.hookFlightTime ?? 0,
    minerId: s.minerId ?? 'veteran',
    relics: { ...s.relics },
    relicChoices: [...(s.relicChoices ?? [])],
    activeContract: s.activeContract ?? null,
    offeredContract: s.offeredContract ?? null,
    ultimateCharge: s.ultimateCharge ?? 0,
    ultimateDuration: s.ultimateDuration ?? s.ultimateRemaining ?? 0,
    ultimateRemaining: s.ultimateRemaining ?? 0,
    boss: b
      ? {
          kind: b.kind,
          x: b.x,
          y: b.y,
          radius: b.radius,
          vx: b.vx,
          hp: b.hp,
          maxHp: b.maxHp,
          bounty: b.bounty,
          simAccum: b.simAccum ?? 0,
          stepRemainder: b.stepRemainder ?? 0,
          stunTimer: b.stunTimer,
          stealCooldown: oldLava ? 8 : b.stealCooldown,
          orbitAngle: b.orbitAngle,
          shieldAngles: oldLava ? shieldAnglesForLevel(s.level) : [...b.shieldAngles],
          hitFlash: b.hitFlash,
        }
      : null,
    bossDefeated: s.bossDefeated ?? false,
    bossesDefeatedCount: s.bossesDefeatedCount ?? 0,
    contractsClearedCount: s.contractsClearedCount ?? 0,
    runFevers: s.runFevers ?? 0,
    runBlasts: s.runBlasts ?? 0,
    runChests: s.runChests ?? 0,
  }
}

function savedTimeLimit(s: RunProgress, legacy = false) {
  const seconds = legacy ? uncappedLevelSeconds : levelSeconds
  const duration = seconds(
    s.levelEvent ?? 'none',
    s.perks?.time_hourglass,
    s.biome,
    s.perks?.clockwork_overdrive,
    s.relics?.chrono_prism,
  )
  // A signed contract in the shop only affects the upcoming mine.
  return s.phase !== 'shop' && s.activeContract === 'greed_pact'
    ? Math.max(15, duration - 12)
    : duration
}

function validProgress(s: SaveSlotSnapshot | DailySnapshot) {
  if (s.biome !== undefined && (typeof s.biome !== 'string' || !Object.hasOwn(BIOMES, s.biome)))
    return false
  if (
    s.levelEvent !== undefined &&
    (typeof s.levelEvent !== 'string' || !Object.hasOwn(LEVEL_EVENTS, s.levelEvent))
  )
    return false
  if (
    s.levelEvent === 'treasure_bonus' &&
    (s.level % 5 !== 0 || s.targetScore !== s.levelStartScore)
  )
    return false
  for (const n of [s.combo, s.maxCombo]) {
    if (n !== undefined && (!count(n) || (s.mode !== 'daily' && n > 9999 * 256))) return false
  }
  if (s.maxCombo !== undefined && s.maxCombo < (s.combo ?? 0)) return false
  if (s.feverMeter !== undefined && !between(s.feverMeter, 0, 100)) return false
  if (s.hitStop !== undefined && !between(s.hitStop, 0, 0.055)) return false
  const { perks = {}, perkChoices = [] } = s
  if (!perks || typeof perks !== 'object' || Array.isArray(perks)) return false
  for (const [id, rank] of Object.entries(perks)) {
    if (!Object.hasOwn(PERKS, id) || !count(rank) || rank > PERKS[id as PerkId].max) return false
  }
  const limit = perks.fever_extend ? MAX_FEVER_DURATION : 8
  if (s.feverRemaining !== undefined && !between(s.feverRemaining, 0, limit)) return false
  if (s.feverDuration !== undefined && !between(s.feverDuration, s.feverRemaining ?? 0, limit))
    return false
  return (
    Array.isArray(perkChoices) &&
    perkChoices.length <= 3 &&
    (s.phase === 'perkPick') === perkChoices.length > 0 &&
    new Set(perkChoices).size === perkChoices.length &&
    perkChoices.every(
      (id) =>
        typeof id === 'string' && Object.hasOwn(PERKS, id) && (perks[id] ?? 0) < PERKS[id].max,
    ) &&
    between(s.timeRemaining, 0, savedTimeLimit(s, s.hookFlightTime === undefined))
  )
}

export function validSnapshot(value: unknown, slot: SlotId): value is SaveSlotSnapshot {
  const s = value as SaveSlotSnapshot
  return (
    [1, 2, 3].includes(slot) &&
    s?.slotId === slot &&
    (s.mode === undefined || s.mode === 'classic') &&
    validRun(s)
  )
}

function validRun(s: SaveSlotSnapshot | DailySnapshot) {
  if (
    s.version !== 1 ||
    !count(s.savedAt) ||
    !['portrait', 'landscape'].includes(s.worldProfile) ||
    !phases.includes(s.phase) ||
    !['levelIntro', 'playing'].includes(s.resumePhase) ||
    ((s.phase === 'playing' || s.phase === 'levelIntro') && s.resumePhase !== s.phase) ||
    typeof s.hasLaunched !== 'boolean' ||
    (s.goalCelebrated !== undefined && typeof s.goalCelebrated !== 'boolean') ||
    typeof s.levelName !== 'string' ||
    !/^[\p{L}\p{N} ]{1,40}$/u.test(s.levelName) ||
    !count(s.level) ||
    s.level < 1 ||
    (s.mode !== 'daily' && s.level > 9999) ||
    // Deep daily runs can accumulate more than the classic server's save limit.
    ![s.score, s.earned, s.targetScore, s.levelStartScore].every(
      (value) => count(value) && (s.mode === 'daily' || value <= SNAPSHOT_MAX_SCORE),
    ) ||
    ![s.collected, s.survey, s.seed, s.dynamiteCount].every(count) ||
    (s.targetScore < 1 && s.levelEvent !== 'treasure_bonus') ||
    s.seed > 0xffffffff ||
    s.survey > 7 ||
    !validAbilities(s) ||
    !validProgress(s) ||
    !between(s.introTimer, 0, 1.8) ||
    !(['strength', 'clover', 'rock_book', 'diamond_polish'] as const).every(
      (id) => typeof s.upgrades?.[id] === 'boolean',
    )
  )
    return false

  const w = s.worldProfile === 'portrait' ? PORTRAIT : LANDSCAPE
  if (
    !Array.isArray(s.items) ||
    s.items.length > 256 ||
    !s.items.every(
      (i, index) =>
        i?.id === index &&
        typeof i.kind === 'string' &&
        Object.hasOwn(ITEMS, i.kind) &&
        typeof i.active === 'boolean' &&
        (i.iceIntact === undefined ||
          (i.kind === 'frozen_chest' && typeof i.iceIntact === 'boolean')) &&
        (i.kind !== 'frozen_chest' || between(i.value, 750, 1200)) &&
        (i.kind !== 'mimic_chest' || between(i.value, 900, 1400)) &&
        (i.kind !== 'mythril' || i.value === 850) &&
        (i.kind !== 'cursed_rock' || i.value === 0) &&
        (i.kind !== 'jammer_ore' || i.value === 260) &&
        between(i.x, 0, w.width) &&
        between(i.y, w.surface, w.height) &&
        between(i.homeX, 0, w.width) &&
        between(i.radius, 1, 100) &&
        count(i.value) &&
        between(i.weight, 0, 100) &&
        between(i.vx, -1000, 1000) &&
        (!i.vx || ITEMS[i.kind].speed) &&
        i.facing === Math.sign(i.vx) &&
        between(i.patrolMinX, 0, w.width) &&
        between(i.patrolMaxX, 0, w.width),
    )
  )
    return false

  const h = s.hook
  if (
    !h ||
    !['swinging', 'extending', 'retracting'].includes(h.state) ||
    h.origin?.x !== w.width / 2 ||
    h.origin.y !== w.surface ||
    !between(h.angle, 0, Math.PI) ||
    !between(h.length, 0, Math.hypot(w.width, w.height)) ||
    ![1, -1].includes(h.direction) ||
    h.angularVelocity !== h.direction * w.swingSpeed ||
    (h.grabbedItemId !== null &&
      (h.state !== 'retracting' ||
        !count(h.grabbedItemId) ||
        s.items[h.grabbedItemId]?.active !== false))
  )
    return false

  return (
    Array.isArray(s.shopOffers) &&
    s.shopOffers.length === (s.phase === 'shop' ? 4 : 0) &&
    s.shopOffers.every(
      (o) =>
        o &&
        count(o.price) &&
        o.price > 0 &&
        typeof o.purchased === 'boolean' &&
        SHOP_ITEMS.some(
          (base) => base.id === o.id && base.name === o.name && base.description === o.description,
        ),
    ) &&
    new Set(s.shopOffers.map((o) => o.id)).size === s.shopOffers.length
  )
}

// Never copy the input object or its children wholesale, even after validation.
export function parseSnapshot(value: unknown, slot: SlotId): SaveSlotSnapshot | null {
  if (!validSnapshot(value, slot)) return null
  return { ...cleanProgress(value), mode: 'classic', slotId: slot }
}

export function parseDailySnapshot(value: unknown): DailySnapshot | null {
  const s = value as DailySnapshot
  if (s?.mode !== 'daily' || s.slotId !== null || !validRun(s)) return null
  // Daily saves have no legacy format. Missing gameplay fields would silently
  // reroll progress or reset buffs on resume.
  if (
    s.items.some((item) => item.kind === 'frozen_chest' && typeof item.iceIntact !== 'boolean') ||
    s.biome === undefined ||
    s.levelEvent === undefined ||
    s.perks === undefined ||
    s.feverDuration === undefined ||
    s.feverRemaining === undefined ||
    s.feverMeter === undefined ||
    s.combo === undefined ||
    s.maxCombo === undefined ||
    s.hitStop === undefined
  )
    return null
  return { ...cleanProgress(s), mode: 'daily', slotId: null }
}

function cleanProgress(s: RunProgress): RunProgress {
  const { strength, clover, rock_book, diamond_polish } = s.upgrades
  const { state, origin, angle, direction, length, grabbedItemId, angularVelocity } = s.hook
  return {
    version: 1,
    ...copyAbilities(s),
    jammerActive: s.items.some((i) => i.active && i.kind === 'jammer_ore'),
    biome: s.biome ?? biomeForLevel(s.level),
    levelEvent: s.levelEvent ?? 'none',
    perks: { ...s.perks },
    perkChoices: [...(s.perkChoices ?? [])],
    combo: s.combo ?? 0,
    maxCombo: s.maxCombo ?? s.combo ?? 0,
    feverMeter: s.feverMeter ?? 0,
    feverRemaining: s.feverRemaining ?? 0,
    feverDuration: s.feverDuration ?? (s.feverRemaining ? Math.max(8, s.feverRemaining) : 0),
    hitStop: s.hitStop ?? 0,
    savedAt: s.savedAt,
    worldProfile: s.worldProfile,
    phase: s.phase,
    resumePhase: s.resumePhase,
    level: s.level,
    levelName: levelName(s.level),
    score: s.score,
    targetScore: s.targetScore,
    levelStartScore: s.levelStartScore,
    earned: s.earned,
    collected: s.collected,
    survey: s.survey,
    seed: s.seed,
    timeRemaining: Math.min(s.timeRemaining, savedTimeLimit(s)),
    introTimer: s.introTimer,
    dynamiteCount: s.dynamiteCount,
    hasLaunched: s.hasLaunched,
    goalCelebrated: s.goalCelebrated,
    upgrades: { strength, clover, rock_book, diamond_polish },
    hook: {
      state,
      origin: { x: origin.x, y: origin.y },
      angle,
      direction,
      length,
      grabbedItemId,
      angularVelocity,
    },
    items: s.items.map((i) => ({
      id: i.id,
      kind: i.kind,
      ...(i.kind === 'frozen_chest' ? { iceIntact: i.iceIntact ?? i.active } : {}),
      x: i.x,
      y: i.y,
      radius: i.radius,
      weight: i.weight,
      value: i.value,
      active: i.active,
      vx: i.vx,
      homeX: i.homeX,
      facing: i.facing,
      patrolMinX: i.patrolMinX,
      patrolMaxX: i.patrolMaxX,
    })),
    shopOffers: s.shopOffers.map(({ id, name, description, price, purchased }) => ({
      id,
      name,
      description,
      price,
      purchased,
    })),
  }
}
