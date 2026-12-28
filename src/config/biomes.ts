import { isBossLevel, RELICS } from './bosses.ts'
import type { BiomeId, GameMode, LevelEvent } from '../types/game'

export const BIOMES = {
  gold_valley: {
    name: '淘金峡谷',
    traitLabel: '金块售价 +10%',
    soil: ['#9b4731', '#65303a', '#321d32'],
    accent: '#ffb94f',
  },
  crystal_cavern: {
    name: '水晶洞穴',
    traitLabel: '钻石和秘银售价 +15%',
    soil: ['#565196', '#312c68', '#171332'],
    accent: '#d2a1ff',
  },
  frost_tomb: {
    name: '冰霜古墓',
    traitLabel: '时间 +4 秒，冰封宝箱售价 +15%',
    soil: ['#4186a4', '#22486a', '#101f41'],
    accent: '#99f5ff',
  },
  lava_core: {
    name: '熔岩地心',
    traitLabel: '钩速 +10%，爆炸范围 +15%',
    soil: ['#862f2c', '#441c35', '#220f21'],
    accent: '#ff6933',
  },
} as const satisfies Record<
  BiomeId,
  { name: string; traitLabel: string; soil: string[]; accent: string }
>

export const LEVEL_EVENTS = {
  none: '普通矿场',
  diamond_rush: '钻石狂潮',
  mole_frenzy: '暴走地鼠',
  tnt_party: '爆破狂欢',
  golden_blitz: '急速淘金',
  treasure_bonus: '藏宝奖励关',
  heavy_vein: '重金矿脉',
  chest_vault: '宝箱秘境',
  magnetic_storm: '地脉磁暴',
  fever_fiesta: '狂热派对',
  black_market: '黑市特惠',
} as const satisfies Record<LevelEvent, string>

const cycle = Object.keys(BIOMES) as BiomeId[]
export function biomeForLevel(level: number, mode: GameMode = 'classic'): BiomeId {
  return cycle[Math.floor((level - 1) / (mode === 'daily' ? 1 : 3)) % cycle.length]
}

const specials = (Object.keys(LEVEL_EVENTS) as LevelEvent[]).filter(
  (id) => id !== 'none' && id !== 'treasure_bonus',
)

export function rollLevelEvent(
  level: number,
  rng = Math.random,
  prevEvent?: LevelEvent,
): LevelEvent {
  if (level === 1 || isBossLevel(level)) return 'none'
  if (level % 5 === 0) return 'treasure_bonus'
  const roll = rng()
  if (roll < 0.12) return 'none'
  const events = specials.filter((event) => event !== prevEvent)
  return events[Math.min(events.length - 1, Math.floor(((roll - 0.12) / 0.88) * events.length))]
}

export const MAX_LEVEL_SECONDS = 85

export function uncappedLevelSeconds(
  event: LevelEvent,
  hourglass = 0,
  biome?: BiomeId,
  overdrive = 0,
  prism = 0,
) {
  const base =
    event === 'treasure_bonus'
      ? 30
      : event === 'golden_blitz'
        ? 42
        : event === 'magnetic_storm' || event === 'fever_fiesta'
          ? 55
          : 60
  return (
    base +
    6 * hourglass +
    (biome === 'frost_tomb' ? 4 : 0) +
    Math.min(30, 2 * overdrive) +
    10 * Math.min(prism, RELICS.chrono_prism.maxStack)
  )
}

export function levelSeconds(...args: Parameters<typeof uncappedLevelSeconds>) {
  return Math.min(
    args[0] === 'treasure_bonus' ? 50 : MAX_LEVEL_SECONDS,
    uncappedLevelSeconds(...args),
  )
}
