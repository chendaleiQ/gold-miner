export type ContractId = 'greed_pact' | 'glass_hook' | 'hyper_swing' | 'all_in_vault'

export interface ContractDef {
  id: ContractId
  name: string
  icon: string
  rewardTag: string
  riskTag: string
  description: string
}

export const CONTRACTS: Record<ContractId, ContractDef> = {
  greed_pact: {
    id: 'greed_pact',
    name: '贪婪契约',
    icon: '💰',
    rewardTag: '矿物价值 ×1.65',
    riskTag: '倒计时 -12 秒',
    description: '下关全矿物价值 ×1.65，但倒计时 -12 秒',
  },
  glass_hook: {
    id: 'glass_hook',
    name: '玻璃重钩',
    icon: '🪝',
    rewardTag: '暴击率 +35%',
    riskTag: '空钩清零连击与狂热',
    description: '下关暴击率 +35%，但空钩一次立即清零连击与狂热槽',
  },
  hyper_swing: {
    id: 'hyper_swing',
    name: '极速甩钩',
    icon: '⚡',
    rewardTag: '命中额外 +1 连击、+25 狂热',
    riskTag: '摆钩速度 ×1.45',
    description: '下关摆钩速度 ×1.45，每次命中额外 +1 连击与 +25 狂热能量',
  },
  all_in_vault: {
    id: 'all_in_vault',
    name: '孤注一掷',
    icon: '🎲',
    rewardTag: '达标额外 +80% 净赚分红',
    riskTag: '过关目标 +25%',
    description: '下关过关目标 +25%，达标后额外发放本关净赚 80% 分红（单关有上限）',
  },
}

export const CONTRACT_ORDER: readonly ContractId[] = [
  'greed_pact',
  'glass_hook',
  'hyper_swing',
  'all_in_vault',
]

export function isValidContractId(v: unknown): v is ContractId {
  return typeof v === 'string' && Object.hasOwn(CONTRACTS, v)
}

export function rollContract(level: number, rng: () => number): ContractId | null {
  if (level < 2) return null
  const roll = Math.max(0, Math.min(1 - Number.EPSILON, rng() || 0))
  return CONTRACT_ORDER[Math.floor(roll * CONTRACT_ORDER.length)]
}
