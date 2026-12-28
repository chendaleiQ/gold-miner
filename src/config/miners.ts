export type MinerId = 'veteran' | 'demolitionist' | 'treasure_hunter' | 'flash_miner'
export type UltimateId = 'time_freeze' | 'magnet_pulse' | 'seismic_blast'

export interface MinerDef {
  id: MinerId
  name: string
  icon: string
  ultimate: UltimateId
  defaultUnlocked: boolean
  perkTag: string
  description: string
  unlockHint: string
}

export interface UltimateDef {
  id: UltimateId
  name: string
  icon: string
  duration: number
  description: string
}

export const MINERS: Record<MinerId, MinerDef> = {
  veteran: {
    id: 'veteran',
    name: '经典老矿工',
    icon: '⛏️',
    ultimate: 'time_freeze',
    defaultUnlocked: true,
    perkTag: '开局双炸药',
    description: '开局自带 2 颗炸药，稳健均衡',
    unlockHint: '默认解锁',
  },
  demolitionist: {
    id: 'demolitionist',
    name: '爆破狂魔',
    icon: '🧨',
    ultimate: 'seismic_blast',
    defaultUnlocked: false,
    perkTag: '每关补炸药',
    description: '开局自带 1 级爆破大师，每关免费补 1 颗炸药，基础矿价 ×0.92',
    unlockHint: '累计引爆 15 次或单局引爆 3 次',
  },
  treasure_hunter: {
    id: 'treasure_hunter',
    name: '寻宝极客',
    icon: '🔎',
    ultimate: 'magnet_pulse',
    defaultUnlocked: false,
    perkTag: '激光寻宝',
    description: '开局自带激光瞄准，每关 1 块石头化为福袋/冰封宝箱，宝箱与福袋奖金 +20%',
    unlockHint: '累计开箱/福袋 10 次或单局抵达第 5 关',
  },
  flash_miner: {
    id: 'flash_miner',
    name: '闪电矿手',
    icon: '⚡',
    ultimate: 'time_freeze',
    defaultUnlocked: false,
    perkTag: '钩速与充能 +20%',
    description: '出收钩速度 +20%、狂热充能 +20%，空钩扣除 15 点狂热槽',
    unlockHint: '单局触发 3 次狂热或达成 6 连击',
  },
}

export const MINER_ORDER: readonly MinerId[] = Object.keys(MINERS) as MinerId[]

export const ULTIMATES: Record<UltimateId, UltimateDef> = {
  time_freeze: {
    id: 'time_freeze',
    name: '时空冻结',
    icon: '❄️',
    duration: 5,
    description: '冻结倒计时与地鼠/Boss 5 秒，出收钩速度 ×1.5',
  },
  magnet_pulse: {
    id: 'magnet_pulse',
    name: '全屏磁暴',
    icon: '🧲',
    duration: 0,
    description: '瞬间吸回半径 240px 内小/中金块、钻石、福袋（不吸 TNT/石头）',
  },
  seismic_blast: {
    id: 'seismic_blast',
    name: '震荡碎岩',
    icon: '💥',
    duration: 0,
    description: '震碎全场普通石头并破开所有冰封宝箱，同时对 Boss 造成 1 点破盾伤害',
  },
}

export function isValidMinerId(v: unknown): v is MinerId {
  return typeof v === 'string' && Object.hasOwn(MINERS, v)
}

export function isValidUltimateId(v: unknown): v is UltimateId {
  return typeof v === 'string' && Object.hasOwn(ULTIMATES, v)
}
