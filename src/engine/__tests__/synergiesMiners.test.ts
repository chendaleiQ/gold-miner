import { describe, expect, it, vi } from 'vitest'
import {
  SYNERGIES,
  SYNERGY_ORDER,
  activeSynergies,
  completesSynergy,
  hasSynergy,
  isValidSynergyId,
} from '../../config/synergies'
import {
  MINERS,
  MINER_ORDER,
  ULTIMATES,
  isValidMinerId,
  isValidUltimateId,
} from '../../config/miners'
import {
  ACHIEVEMENTS,
  ACHIEVEMENT_ORDER,
  META_STORAGE_KEY,
  applyMetaDelta,
  defaultMeta,
  isMinerUnlocked,
  loadMeta,
  recordRunEvent,
  saveMeta,
} from '../achievements'
import type { Perks } from '../../types/game'

function memoryStorage() {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value)
    },
  }
}

describe('synergies', () => {
  const pairs = [
    ['electro_storm', 'magnet_claw', 'turbo_winch'],
    ['eternal_fever', 'combo_master', 'fever_extend'],
    ['chain_nuke', 'tnt_salvage', 'shop_vip'],
    ['midas_jackpot', 'midas_touch', 'crit_hook'],
  ] as const

  it.each(pairs)('%s needs both perks in either order', (id, a, b) => {
    expect(isValidSynergyId(id)).toBe(true)
    expect(SYNERGIES[id].requires).toEqual([a, b])
    expect(completesSynergy({}, a)).toEqual([])
    expect(completesSynergy({ [a]: 1 }, a)).toEqual([])
    expect(completesSynergy({ [b]: 0 }, a)).toEqual([])
    expect(completesSynergy({ [b]: 2 }, a)).toEqual([id])
    expect(completesSynergy({ [a]: 1 }, b)).toEqual([id])
    expect(hasSynergy({ [a]: 1 }, id)).toBe(false)
    const both = { [a]: 1, [b]: 2 }
    expect(hasSynergy(both, id)).toBe(true)
    expect(activeSynergies(both)).toEqual([id])
    expect(completesSynergy(both, b)).toEqual([])
  })

  it('lists all active pairs in display order', () => {
    const perks: Perks = {}
    for (const [, a, b] of pairs) perks[a] = perks[b] = 1
    expect(activeSynergies(perks)).toEqual(pairs.map(([id]) => id))
    expect(activeSynergies(perks)).toEqual(SYNERGY_ORDER)
    expect(completesSynergy(perks, 'laser_sight')).toEqual([])
  })
})

describe('miner roster', () => {
  it('maps the four miners to the three ultimates', () => {
    expect(MINER_ORDER).toEqual(['veteran', 'demolitionist', 'treasure_hunter', 'flash_miner'])
    expect(MINER_ORDER.map((id) => MINERS[id].ultimate)).toEqual([
      'time_freeze',
      'seismic_blast',
      'magnet_pulse',
      'time_freeze',
    ])
    for (const id of MINER_ORDER) {
      expect(isValidMinerId(id)).toBe(true)
      expect(MINERS[id].defaultUnlocked).toBe(id === 'veteran')
      expect(isMinerUnlocked(defaultMeta(), id)).toBe(id === 'veteran')
    }
    expect(Object.keys(ULTIMATES)).toHaveLength(3)
    for (const [id, def] of Object.entries(ULTIMATES)) {
      expect(isValidUltimateId(id)).toBe(true)
      expect(def.duration).toBe(id === 'time_freeze' ? 5 : 0)
    }
  })

  it('rejects unknown IDs, inherited names and non-strings', () => {
    for (const v of [null, undefined, 0, {}, ['veteran'], 'constructor', '__proto__', 'unknown']) {
      expect(isValidMinerId(v)).toBe(false)
      expect(isValidUltimateId(v)).toBe(false)
      expect(isValidSynergyId(v)).toBe(false)
    }
  })
})

describe('meta progress', () => {
  it.each([
    ['demolitionist', 'blasts', 15],
    ['demolitionist', 'runBlasts', 3],
    ['treasure_hunter', 'chests', 10],
    ['treasure_hunter', 'level', 5],
    ['flash_miner', 'combo', 6],
    ['flash_miner', 'runFevers', 3],
  ] as const)('unlocks %s via %s exactly once', (id, key, threshold) => {
    const store = memoryStorage()
    const first = applyMetaDelta({ [key]: threshold - 1, selectedMiner: id }, store)
    expect(first.newlyUnlockedMiners).toEqual([])
    expect(first.meta.selectedMiner).toBe('veteran')
    expect(first.newlyUnlockedAchievements).toEqual([])
    const value = key === 'blasts' || key === 'chests' ? 1 : threshold
    const second = recordRunEvent({ [key]: value, selectedMiner: id }, store)
    expect(second.newlyUnlockedMiners).toEqual([id])
    expect(loadMeta(store).selectedMiner).toBe(id)
    expect(applyMetaDelta({ [key]: value }, store).newlyUnlockedMiners).toEqual([])
  })

  it('persists all eight milestones, adds totals and retains peaks without duplicate alerts', () => {
    const store = memoryStorage()
    const delta = {
      blasts: 15,
      chests: 10,
      level: 5,
      combo: 6,
      runFevers: 3,
      runBlasts: 3,
      bossesDefeated: 1,
      synergiesAwakened: 1,
      contractsCleared: 1,
    }
    const result = applyMetaDelta(delta, store)
    expect([...store.data.keys()]).toEqual(['gold-miner-meta-v1'])
    expect(result.newlyUnlockedAchievements).toEqual([
      'blast_pro',
      'chest_hunter',
      'combo_six',
      'fever_triple',
      'level_five',
      'boss_slayer',
      'synergy_awaken',
      'contract_clear',
    ])
    expect(result.newlyUnlockedAchievements).toEqual(ACHIEVEMENT_ORDER)
    for (const id of ACHIEVEMENT_ORDER) expect(ACHIEVEMENTS[id].id).toBe(id)
    expect(loadMeta(store)).toEqual(result.meta)
    const again = applyMetaDelta(
      { ...delta, level: 1, combo: 2, runBlasts: 1, runFevers: 1 },
      store,
    )
    expect(again.newlyUnlockedAchievements).toEqual([])
    expect(again.newlyUnlockedMiners).toEqual([])
    expect(again.meta).toMatchObject({
      totalBlasts: 30,
      totalChests: 20,
      bestLevel: 5,
      bestCombo: 6,
      bestRunBlasts: 3,
      bestRunFevers: 3,
      bossesDefeated: 2,
      synergiesAwakened: 2,
      contractsCleared: 2,
    })
  })

  it('discards malformed data and cleans invalid counters and unlock lists', () => {
    const store = memoryStorage()
    for (const raw of ['{', 'null', '[]', '1', '"bad"']) {
      store.setItem(META_STORAGE_KEY, raw)
      expect(loadMeta(store)).toEqual(defaultMeta())
    }
    store.setItem(
      META_STORAGE_KEY,
      JSON.stringify({
        totalBlasts: -1,
        totalChests: '15',
        bestLevel: 5.1,
        selectedMiner: 'flash_miner',
        unlockedMiners: ['oops', 'veteran', 'veteran'],
        unlockedAchievements: {},
      }),
    )
    expect(loadMeta(store)).toEqual(defaultMeta())
    expect(applyMetaDelta({ blasts: NaN, combo: Infinity, chests: -10 }, store).meta).toEqual(
      defaultMeta(),
    )
  })

  it('survives unavailable storage and failed reads or writes', () => {
    const fail = () => {
      throw new Error('denied')
    }
    for (const store of [null, { getItem: fail, setItem: fail }]) {
      expect(loadMeta(store)).toEqual(defaultMeta())
      expect(saveMeta(defaultMeta(), store)).toBe(false)
      expect(recordRunEvent({ combo: 6 }, store).newlyUnlockedMiners).toEqual(['flash_miner'])
    }
    try {
      vi.stubGlobal('localStorage', undefined)
      expect(loadMeta()).toEqual(defaultMeta())
      expect(saveMeta(defaultMeta())).toBe(false)
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: fail })
      expect(applyMetaDelta({}).meta).toEqual(defaultMeta())
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
