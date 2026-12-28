import { describe, expect, it, vi } from 'vitest'
import {
  BOSSES,
  RELICS,
  RELIC_ORDER,
  bossHpForLevel,
  bossKindForLevel,
  bossRewardForLevel,
  isBossLevel,
  isValidBossKind,
  isValidRelicId,
} from '../../config/bosses'
import {
  CONTRACTS,
  CONTRACT_ORDER,
  isValidContractId,
  rollContract,
} from '../../config/contracts'

describe('boss progression', () => {
  it('alternates bosses every ten levels', () => {
    for (const level of [1, 5, 9, 15, 0, -10, 10.5, NaN, Infinity]) {
      expect(isBossLevel(level)).toBe(false)
    }
    const levels = [10, 20, 30, 40]
    expect(levels.every(isBossLevel)).toBe(true)
    expect(levels.map(bossKindForLevel)).toEqual([
      'mole_king', 'lava_core_boss', 'mole_king', 'lava_core_boss',
    ])
  })

  it('adds one shield per return up to each cap', () => {
    expect([1, 10, 29, 30, 50, 1000].map(l => bossHpForLevel('mole_king', l)))
      .toEqual([3, 3, 3, 4, 5, 5])
    expect([1, 20, 39, 40, 60, 1000].map(l => bossHpForLevel('lava_core_boss', l)))
      .toEqual([4, 4, 4, 5, 6, 6])
  })

  it('rounds 55% of the new target to the nearest 50', () => {
    expect([1, 10, 20, 280, 290, 10000].map(bossRewardForLevel))
      .toEqual([500, 4750, 17650, 132000000, 132000000, 132000000])
  })
})

describe('reward catalogs', () => {
  it('lists all relics in selection order with a ten-stack limit', () => {
    expect(RELIC_ORDER).toEqual(['dragon_drill', 'chrono_prism', 'midas_crown'])
    expect(Object.keys(RELICS)).toHaveLength(RELIC_ORDER.length)
    for (const id of RELIC_ORDER) {
      expect(RELICS[id]).toMatchObject({ id, maxStack: 10 })
      expect(RELICS[id].shortLabel).toBeTruthy()
    }
  })

  it('lists all contracts with both reward and risk tags', () => {
    expect(CONTRACT_ORDER).toEqual(['greed_pact', 'glass_hook', 'hyper_swing', 'all_in_vault'])
    expect(Object.keys(CONTRACTS)).toHaveLength(CONTRACT_ORDER.length)
    for (const id of CONTRACT_ORDER) {
      expect(CONTRACTS[id].id).toBe(id)
      expect(CONTRACTS[id].rewardTag).toBeTruthy()
      expect(CONTRACTS[id].riskTag).toBeTruthy()
    }
  })

  it('accepts only string IDs from the matching catalog', () => {
    const catalogs = [
      [BOSSES, isValidBossKind],
      [RELICS, isValidRelicId],
      [CONTRACTS, isValidContractId],
    ] as const
    for (const [catalog, validate] of catalogs) {
      for (const [other] of catalogs) {
        for (const id of Object.keys(other)) expect(validate(id)).toBe(catalog === other)
      }
      for (const value of [null, undefined, 1, {}, '', 'unknown', '__proto__', 'constructor']) {
        expect(validate(value)).toBe(false)
      }
    }
  })
})

describe('rollContract', () => {
  it('skips early levels without consuming randomness', () => {
    const rng = vi.fn(() => 0)
    for (const level of [-1, 0, 1]) expect(rollContract(level, rng)).toBeNull()
    expect(rng).not.toHaveBeenCalled()
  })

  it('assigns each quarter to one contract and clamps invalid rolls', () => {
    for (const [i, id] of CONTRACT_ORDER.entries()) {
      expect(rollContract(2, () => i / 4)).toBe(id)
      expect(rollContract(30, () => (i + 1) / 4 - Number.EPSILON)).toBe(id)
    }
    for (const roll of [-Infinity, -1, NaN]) expect(rollContract(2, () => roll)).toBe('greed_pact')
    for (const roll of [1, 2, Infinity]) expect(rollContract(2, () => roll)).toBe('all_in_vault')
  })
})
