// Shared with the Node 24 server. Runtime imports need explicit extensions.
import { ITEMS, SHOP_ITEMS } from '../config/items.ts'
import { levelName } from '../config/levels.ts'
import { LANDSCAPE, PORTRAIT } from '../config/world.ts'
import type {
  GamePhase,
  Hook,
  MineItem,
  PlayerUpgrades,
  ResumePhase,
  ShopItem,
  SlotId,
  WorldProfile,
} from '../types/game'

type SavedPhase = Exclude<GamePhase, 'title' | 'gameOver'>
type SavedItem = MineItem & { id: number; facing: number; patrolMinX: number; patrolMaxX: number }
export interface SaveSlotSnapshot {
  version: 1
  slotId: SlotId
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

const count = (n: number) => Number.isSafeInteger(n) && n >= 0
const between = (n: number, min: number, max: number) => Number.isFinite(n) && n >= min && n <= max
const phases: SavedPhase[] = ['levelIntro', 'playing', 'paused', 'shop', 'levelClear']

export function validRecord(score: unknown, level: unknown) {
  return (
    typeof score === 'number' &&
    count(score) &&
    score <= 10_000_000 &&
    typeof level === 'number' &&
    Number.isInteger(level) &&
    level >= 1 &&
    level <= 9999
  )
}

export function validSnapshot(value: unknown, slot: SlotId): value is SaveSlotSnapshot {
  const s = value as SaveSlotSnapshot
  if (
    s?.version !== 1 ||
    ![1, 2, 3].includes(slot) ||
    s.slotId !== slot ||
    !count(s.savedAt) ||
    !['portrait', 'landscape'].includes(s.worldProfile) ||
    !phases.includes(s.phase) ||
    !['levelIntro', 'playing'].includes(s.resumePhase) ||
    ((s.phase === 'playing' || s.phase === 'levelIntro') && s.resumePhase !== s.phase) ||
    typeof s.hasLaunched !== 'boolean' ||
    (s.goalCelebrated !== undefined && typeof s.goalCelebrated !== 'boolean') ||
    typeof s.levelName !== 'string' ||
    !/^[\p{L}\p{N} ]{1,40}$/u.test(s.levelName) ||
    !validRecord(s.score, s.level) ||
    !validRecord(s.earned, s.level) ||
    ![s.targetScore, s.levelStartScore, s.collected, s.survey, s.seed, s.dynamiteCount].every(
      count,
    ) ||
    s.targetScore < 1 ||
    s.seed > 0xffffffff ||
    s.survey > 7 ||
    !between(s.timeRemaining, 0, 60) ||
    !between(s.introTimer, 0, 1.8) ||
    !SHOP_ITEMS.every(({ id }) => id === 'dynamite' || typeof s.upgrades?.[id] === 'boolean')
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
  const s = value
  const { strength, clover, rock_book, diamond_polish } = s.upgrades
  const { state, origin, angle, direction, length, grabbedItemId, angularVelocity } = s.hook
  return {
    version: 1,
    slotId: slot,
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
    timeRemaining: s.timeRemaining,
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
