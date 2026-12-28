import { MINER_ORDER, type MinerId } from './miners.ts'
import { rollContract, type ContractId } from './contracts.ts'
import { RELIC_ORDER, type RelicId } from './bosses.ts'
import { rollPerkChoices } from './perks.ts'
import { BIOMES, rollLevelEvent } from './biomes.ts'
import type { BiomeId, LevelEvent, Perks } from '../types/game'

export function getBeijingDayString(nowMs = Date.now()) {
  return new Date(nowMs + 8 * 3600_000).toISOString().slice(0, 10)
}

// Independent streams keep shop prices and later maps stable even if players
// open different numbers of bags or have different perks at their cap.
export function randomStream(key: string) {
  let seed = 2166136261
  for (const ch of key) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619)
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2 ** 32
  }
}

export function dailyShopStream(
  day: string,
  level: number,
  purpose: 'shop_reroll' | 'perk_reroll' | 'shop_perk',
  index: number,
) {
  return randomStream(`daily:${day}:L${level}:${purpose}:${index}`)
}

export function dailyDraft(day: string, level: number, perks: Perks = {}) {
  return rollPerkChoices(perks, randomStream(`${day}:${level}:perks`))
}

export function dailyBiome(day: string, level: number) {
  const ids = Object.keys(BIOMES) as BiomeId[]
  return ids[Math.floor(randomStream(`${day}:${level}:biome`)() * ids.length)]
}

export function dailyEvent(day: string, level: number) {
  // Bonus rounds break the no-repeat dependency. Replaying at most four
  // draws makes random access identical to progressing from the first mine.
  let event: LevelEvent = 'none'
  for (let n = Math.max(1, level - (level % 5)); n <= level; n++) {
    event = rollLevelEvent(n, randomStream(`${day}:${n}:event`), event)
  }
  return event
}

export function dailyMiner(day: string): MinerId {
  return MINER_ORDER[Math.floor(randomStream(`${day}:miner`)() * MINER_ORDER.length)]
}

export function dailyContract(day: string, level: number): ContractId | null {
  return rollContract(level, randomStream(`${day}:${level}:contract`))
}

export function dailyRelicDraft(day: string, level: number): RelicId[] {
  const rng = randomStream(`${day}:${level}:relics`)
  const pool = [...RELIC_ORDER]
  return RELIC_ORDER.map(() => pool.splice(Math.floor(rng() * pool.length), 1)[0])
}
