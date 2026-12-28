import type { PerkId, Perks } from '../types/game'

export type SynergyId = 'electro_storm' | 'eternal_fever' | 'chain_nuke' | 'midas_jackpot'

export interface SynergyDef {
  id: SynergyId
  name: string
  icon: string
  requires: readonly [PerkId, PerkId]
  description: string
  shortTag: string
}

export const SYNERGIES: Record<SynergyId, SynergyDef> = {
  electro_storm: {
    id: 'electro_storm',
    name: '电磁风暴',
    icon: '⚡',
    requires: ['magnet_claw', 'turbo_winch'],
    description: '回钩吸附半径 +40px 且可吸中金块，附带电磁链特效',
    shortTag: '吸附中金块',
  },
  eternal_fever: {
    id: 'eternal_fever',
    name: '永动狂热',
    icon: '🔥',
    requires: ['combo_master', 'fever_extend'],
    description: '狂热期间钩子穿透普通石头不中断节奏，狂热暴击保底 +15%',
    shortTag: '狂热穿石',
  },
  chain_nuke: {
    id: 'chain_nuke',
    name: '连锁核爆',
    icon: '💥',
    requires: ['tnt_salvage', 'shop_vip'],
    description: '爆炸触发二次震荡波（半径 ×1.25），震碎石头按 150% 折算碎金入账',
    shortTag: '二次震荡',
  },
  midas_jackpot: {
    id: 'midas_jackpot',
    name: '点金暴富',
    icon: '💰',
    requires: ['midas_touch', 'crit_hook'],
    description: '抓取石头暴击率额外 +35%，暴击倍率提升至 ×3',
    shortTag: '石头三倍暴击',
  },
}

export const SYNERGY_ORDER: readonly SynergyId[] = Object.keys(SYNERGIES) as SynergyId[]

export function isValidSynergyId(v: unknown): v is SynergyId {
  return typeof v === 'string' && Object.hasOwn(SYNERGIES, v)
}

export function hasSynergy(perks: Perks, id: SynergyId): boolean {
  return SYNERGIES[id].requires.every((perk) => (perks[perk] ?? 0) >= 1)
}

export function activeSynergies(perks: Perks): SynergyId[] {
  return SYNERGY_ORDER.filter((id) => hasSynergy(perks, id))
}

export function completesSynergy(perks: Perks, candidate: PerkId): SynergyId[] {
  if ((perks[candidate] ?? 0) >= 1) return []
  return SYNERGY_ORDER.filter((id) => {
    const [a, b] = SYNERGIES[id].requires
    return (candidate === a && (perks[b] ?? 0) >= 1) || (candidate === b && (perks[a] ?? 0) >= 1)
  })
}
