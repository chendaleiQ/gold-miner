export type BossKind = 'mole_king' | 'lava_core_boss'
export type RelicId = 'dragon_drill' | 'chrono_prism' | 'midas_crown'
export type Relics = Partial<Record<RelicId, number>>

export const BOSS_STEP = 1 / 60

export interface BossDef {
  kind: BossKind
  name: string
  icon: string
  description: string
  baseHp: number
  maxHpCap: number
}

export const BOSSES: Record<BossKind, BossDef> = {
  mole_king: {
    kind: 'mole_king',
    name: '偷金地鼠王',
    icon: '🐹',
    description: '矿底高速巡游、周期性偷吃最近金块汇入自身赏金池，连钩或炸药破盾击破爆巨额赏金',
    baseHp: 3,
    maxHpCap: 5,
  },
  lava_core_boss: {
    kind: 'lava_core_boss',
    name: '熔岩护盾核心',
    icon: '🌋',
    description: '深层横向漂浮、带旋转保护石，每次命中震碎 1 层护盾并掉落秘银/钻石',
    baseHp: 4,
    maxHpCap: 6,
  },
}

export interface RelicDef {
  id: RelicId
  name: string
  icon: string
  maxStack: number
  shortLabel: string
  description: string
}

export const RELICS: Record<RelicId, RelicDef> = {
  dragon_drill: {
    id: 'dragon_drill',
    name: '龙息钻头',
    icon: '🐉',
    maxStack: 10,
    shortLabel: '增值提速',
    description: '所有矿物价值永久 +30%/层，重物拉速额外 +25%/层',
  },
  chrono_prism: {
    id: 'chrono_prism',
    name: '时空棱镜',
    icon: '⏳',
    maxStack: 10,
    shortLabel: '加时充能',
    description: '每关固定 +10 秒/层，狂热与主动大招充能 +30%/层',
  },
  midas_crown: {
    id: 'midas_crown',
    name: '点金王冠',
    icon: '👑',
    maxStack: 10,
    shortLabel: '连击暴伤',
    description: '连击加成上限提至 8 层（首层即生效，后续层额外 +10% 连击收益），暴击伤害倍率额外 +0.5/层',
  },
}

export const RELIC_ORDER: readonly RelicId[] = ['dragon_drill', 'chrono_prism', 'midas_crown']

export function isBossLevel(level: number): boolean {
  return Number.isInteger(level) && level >= 10 && level % 10 === 0
}

export function bossKindForLevel(level: number): BossKind {
  return Math.floor(level / 10) % 2 === 1 ? 'mole_king' : 'lava_core_boss'
}

export function bossHpForLevel(kind: BossKind, level: number): number {
  const { baseHp, maxHpCap } = BOSSES[kind]
  const firstLevel = kind === 'mole_king' ? 10 : 20
  return Math.min(maxHpCap, baseHp + Math.max(0, Math.floor((level - firstLevel) / 20)))
}

export function bossRewardForLevel(level: number): number {
  return Math.min(50000, 1200 + Math.max(0, level - 10) * 180)
}

export function isValidBossKind(v: unknown): v is BossKind {
  return typeof v === 'string' && Object.hasOwn(BOSSES, v)
}

export function isValidRelicId(v: unknown): v is RelicId {
  return typeof v === 'string' && Object.hasOwn(RELICS, v)
}
