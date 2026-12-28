import { MINERS, MINER_ORDER, isValidMinerId, type MinerId } from '../config/miners'

export const META_STORAGE_KEY = 'gold-miner-meta-v1'

export type AchievementId =
  | 'blast_pro'
  | 'chest_hunter'
  | 'combo_six'
  | 'fever_triple'
  | 'level_five'
  | 'boss_slayer'
  | 'synergy_awaken'
  | 'contract_clear'

export interface MetaProgress {
  totalBlasts: number
  totalChests: number
  bestLevel: number
  bestCombo: number
  bestRunFevers: number
  bestRunBlasts: number
  bossesDefeated: number
  synergiesAwakened: number
  contractsCleared: number
  unlockedAchievements: AchievementId[]
  unlockedMiners: MinerId[]
  selectedMiner: MinerId
}

export interface MetaDelta {
  blasts?: number
  chests?: number
  level?: number
  combo?: number
  runFevers?: number
  runBlasts?: number
  bossesDefeated?: number
  synergiesAwakened?: number
  contractsCleared?: number
  selectedMiner?: MinerId
}

export interface MetaUpdateResult {
  meta: MetaProgress
  newlyUnlockedMiners: MinerId[]
  newlyUnlockedAchievements: AchievementId[]
}

export interface AchievementDef {
  id: AchievementId
  name: string
  icon: string
  description: string
  check: (meta: MetaProgress) => boolean
}

export const ACHIEVEMENTS: Record<AchievementId, AchievementDef> = {
  blast_pro: {
    id: 'blast_pro',
    name: '爆破专家',
    icon: '🧨',
    description: '累计引爆 15 次',
    check: (m) => m.totalBlasts >= 15,
  },
  chest_hunter: {
    id: 'chest_hunter',
    name: '寻宝猎人',
    icon: '🎁',
    description: '累计开启 10 个宝箱或福袋',
    check: (m) => m.totalChests >= 10,
  },
  combo_six: {
    id: 'combo_six',
    name: '一气呵成',
    icon: '⚡',
    description: '达成 6 连击',
    check: (m) => m.bestCombo >= 6,
  },
  fever_triple: {
    id: 'fever_triple',
    name: '狂热不息',
    icon: '🔥',
    description: '单局触发 3 次狂热',
    check: (m) => m.bestRunFevers >= 3,
  },
  level_five: {
    id: 'level_five',
    name: '深入矿井',
    icon: '⛏️',
    description: '抵达第 5 关',
    check: (m) => m.bestLevel >= 5,
  },
  boss_slayer: {
    id: 'boss_slayer',
    name: '矿井征服者',
    icon: '🏆',
    description: '击败第 10 关 Boss',
    check: (m) => m.bossesDefeated >= 1,
  },
  synergy_awaken: {
    id: 'synergy_awaken',
    name: '协同觉醒',
    icon: '✨',
    description: '首次激活任意协同',
    check: (m) => m.synergiesAwakened >= 1,
  },
  contract_clear: {
    id: 'contract_clear',
    name: '说到做到',
    icon: '📜',
    description: '首次完成合约',
    check: (m) => m.contractsCleared >= 1,
  },
}

export const ACHIEVEMENT_ORDER: readonly AchievementId[] = Object.keys(
  ACHIEVEMENTS,
) as AchievementId[]

type MetaStorage = Pick<Storage, 'getItem' | 'setItem'> | null

export function defaultMeta(): MetaProgress {
  return {
    totalBlasts: 0,
    totalChests: 0,
    bestLevel: 0,
    bestCombo: 0,
    bestRunFevers: 0,
    bestRunBlasts: 0,
    bossesDefeated: 0,
    synergiesAwakened: 0,
    contractsCleared: 0,
    unlockedAchievements: [],
    unlockedMiners: MINER_ORDER.filter((id) => MINERS[id].defaultUnlocked),
    selectedMiner: 'veteran',
  }
}

export function isMinerUnlocked(meta: MetaProgress, minerId: MinerId): boolean {
  return meta.unlockedMiners.includes(minerId)
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0
}

function add(total: number, increment?: number): number {
  return Math.min(Number.MAX_SAFE_INTEGER, total + count(increment))
}

function normalize(raw: Partial<MetaProgress>): MetaProgress {
  const meta = defaultMeta()
  for (const key of Object.keys(meta) as (keyof MetaProgress)[]) {
    if (key === 'unlockedAchievements' || key === 'unlockedMiners' || key === 'selectedMiner')
      continue
    meta[key] = count(raw[key])
  }
  const earned = Array.isArray(raw.unlockedAchievements) ? raw.unlockedAchievements : []
  meta.unlockedAchievements = ACHIEVEMENT_ORDER.filter(
    (id) => earned.includes(id) || ACHIEVEMENTS[id].check(meta),
  )
  const miners = Array.isArray(raw.unlockedMiners) ? raw.unlockedMiners : []
  const eligible: Record<MinerId, boolean> = {
    veteran: true,
    demolitionist: ACHIEVEMENTS.blast_pro.check(meta) || meta.bestRunBlasts >= 3,
    treasure_hunter: ACHIEVEMENTS.chest_hunter.check(meta) || ACHIEVEMENTS.level_five.check(meta),
    flash_miner: ACHIEVEMENTS.fever_triple.check(meta) || ACHIEVEMENTS.combo_six.check(meta),
  }
  meta.unlockedMiners = MINER_ORDER.filter((id) => eligible[id] || miners.includes(id))
  if (isValidMinerId(raw.selectedMiner) && isMinerUnlocked(meta, raw.selectedMiner)) {
    meta.selectedMiner = raw.selectedMiner
  }
  return meta
}

export function loadMeta(storage?: MetaStorage): MetaProgress {
  try {
    const store = storage === undefined ? globalThis.localStorage : storage
    const raw = JSON.parse(store?.getItem(META_STORAGE_KEY) ?? 'null')
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) return normalize(raw)
  } catch {
    // Accessing localStorage itself can throw in restricted environments.
  }
  return defaultMeta()
}

export function saveMeta(meta: MetaProgress, storage?: MetaStorage): boolean {
  try {
    const store = storage === undefined ? globalThis.localStorage : storage
    if (!store) return false
    store.setItem(META_STORAGE_KEY, JSON.stringify(meta))
    return true
  } catch {
    return false
  }
}

export function applyMetaDelta(delta: MetaDelta, storage?: MetaStorage): MetaUpdateResult {
  const before = loadMeta(storage)
  const meta = normalize({
    ...before,
    totalBlasts: add(before.totalBlasts, delta.blasts),
    totalChests: add(before.totalChests, delta.chests),
    bestLevel: Math.max(before.bestLevel, count(delta.level)),
    bestCombo: Math.max(before.bestCombo, count(delta.combo)),
    bestRunFevers: Math.max(before.bestRunFevers, count(delta.runFevers)),
    bestRunBlasts: Math.max(before.bestRunBlasts, count(delta.runBlasts)),
    bossesDefeated: add(before.bossesDefeated, delta.bossesDefeated),
    synergiesAwakened: add(before.synergiesAwakened, delta.synergiesAwakened),
    contractsCleared: add(before.contractsCleared, delta.contractsCleared),
  })
  if (delta.selectedMiner && isMinerUnlocked(meta, delta.selectedMiner)) {
    meta.selectedMiner = delta.selectedMiner
  }
  saveMeta(meta, storage)
  return {
    meta,
    newlyUnlockedMiners: meta.unlockedMiners.filter((id) => !isMinerUnlocked(before, id)),
    newlyUnlockedAchievements: meta.unlockedAchievements.filter(
      (id) => !before.unlockedAchievements.includes(id),
    ),
  }
}

export function recordRunEvent(event: MetaDelta, storage?: MetaStorage): MetaUpdateResult {
  return applyMetaDelta(event, storage)
}
