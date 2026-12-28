import { makeItem } from './items.ts'
import { LANDSCAPE, PORTRAIT, remapItem } from './world.ts'
import type { LevelEvent, LevelConfig, MineItem, MineItemKind } from '../types/game'

export function isBossLevel(level: number): boolean {
  return Number.isInteger(level) && level >= 10 && level % 10 === 0
}

export const round50 = (value: number) => Math.round(value / 50) * 50

const earlyTargets = [900, 1250, 1650, 2100, 2500, 3100, 3800, 4600, 5600, 7200]

// The bonus event waives the actual goal, but its base still prices the shop.
export function targetDeltaForLevel(level: number) {
  const base =
    level <= 10
      ? earlyTargets[level - 1]
      : level <= 20
        ? round50(7200 * 1.14 ** (level - 10))
        : level <= 30
          ? round50(26700 * 1.18 ** (level - 20))
          : Math.min(200_000_000, round50(139750 * 1.22 ** (level - 30)))
  return isBossLevel(level) ? round50(base * 1.2) : base
}

// Layout keys keep the hand-placed rows easy to adjust in world coordinates.
const symbols = {
  s: 'gold_small',
  g: 'gold_medium',
  G: 'gold_large',
  r: 'rock_small',
  R: 'rock_large',
  d: 'diamond',
  b: 'mystery_bag',
  t: 'tnt',
  m: 'mole',
  M: 'mole_diamond',
  f: 'frozen_chest',
  c: 'mimic_chest',
  a: 'mythril',
} as const
type Placement = [keyof typeof symbols, number, number]

function map(level: number, name: string, ...layout: Placement[]): LevelConfig {
  return {
    level,
    name,
    targetDelta: targetDeltaForLevel(level),
    seconds: 60,
    items: layout.map(([k, x, y]) => makeItem(symbols[k], x, y)),
  }
}

export function calculateLevelPotentialValue(items: MineItem[]) {
  return items.reduce((sum, item) => sum + (item.active ? item.value : 0), 0)
}

export const LEVELS: LevelConfig[] = [
  map(
    1,
    '暖阳浅滩',
    ['s', 153, 218],
    ['g', 331, 245],
    ['s', 605, 224],
    ['b', 793, 241],
    ['G', 112, 359],
    ['r', 248, 330],
    ['g', 480, 332],
    ['g', 704, 314],
    ['s', 884, 367],
    ['s', 342, 429],
    ['R', 578, 440],
    ['G', 796, 473],
    ['d', 185, 543],
    ['G', 401, 559],
    ['s', 645, 560],
    ['r', 892, 573],
  ),
  map(
    2,
    '双峰谷',
    ['g', 120, 237],
    ['r', 320, 254],
    ['s', 486, 233],
    ['r', 653, 228],
    ['g', 835, 255],
    ['m', 488, 336],
    ['G', 199, 366],
    ['G', 734, 353],
    ['b', 870, 391],
    ['f', 373, 445],
    ['g', 597, 438],
    ['r', 112, 488],
    ['g', 841, 516],
    ['d', 264, 563],
    ['G', 486, 564],
    ['d', 688, 580],
  ),
  map(
    3,
    '红岩隧道',
    ['s', 211, 225],
    ['g', 403, 245],
    ['r', 582, 219],
    ['g', 752, 241],
    ['G', 82, 327],
    ['t', 272, 343],
    ['g', 377, 363],
    ['G', 620, 342],
    ['c', 839, 339],
    ['m', 485, 433],
    ['R', 163, 464],
    ['b', 734, 447],
    ['G', 82, 570],
    ['d', 315, 546],
    ['g', 512, 591],
    ['t', 632, 565],
    ['G', 839, 561],
  ),
  map(
    4,
    '蓝晶河床',
    ['g', 145, 222],
    ['R', 301, 256],
    ['r', 529, 242],
    ['s', 686, 215],
    ['b', 844, 251],
    ['d', 104, 327],
    ['g', 401, 344],
    ['t', 620, 348],
    ['G', 769, 356],
    ['G', 222, 443],
    ['M', 511, 439],
    ['g', 888, 453],
    ['d', 97, 574],
    ['a', 387, 554],
    ['d', 564, 578],
    ['G', 710, 546],
    ['r', 844, 585],
  ),
  map(
    5,
    '地鼠驿站',
    ['s', 80, 239],
    ['m', 292, 229],
    ['g', 530, 250],
    ['r', 734, 230],
    ['g', 885, 251],
    ['G', 150, 353],
    ['b', 380, 326],
    ['M', 668, 337],
    ['f', 275, 416],
    ['g', 522, 422],
    ['t', 819, 414],
    ['M', 178, 505],
    ['a', 410, 537],
    ['r', 673, 503],
    ['c', 862, 554],
    ['d', 306, 591],
    ['d', 582, 578],
  ),
  map(
    6,
    '火药仓库',
    ['g', 171, 237],
    ['t', 276, 233],
    ['g', 420, 263],
    ['r', 548, 234],
    ['G', 758, 244],
    ['G', 93, 357],
    ['b', 335, 366],
    ['t', 478, 358],
    ['g', 615, 329],
    ['t', 826, 354],
    ['r', 186, 455],
    ['M', 458, 444],
    ['G', 711, 464],
    ['d', 899, 456],
    ['d', 96, 571],
    ['a', 285, 562],
    ['d', 509, 566],
    ['c', 630, 578],
    ['g', 858, 570],
  ),
  map(
    7,
    '断层矿脉',
    ['R', 164, 252],
    ['g', 330, 231],
    ['s', 496, 249],
    ['b', 651, 217],
    ['g', 887, 233],
    ['d', 83, 344],
    ['M', 351, 336],
    ['f', 570, 344],
    ['G', 753, 337],
    ['G', 226, 432],
    ['g', 468, 431],
    ['t', 637, 417],
    ['d', 852, 430],
    ['M', 126, 528],
    ['t', 337, 554],
    ['a', 502, 564],
    ['d', 658, 562],
    ['G', 826, 562],
  ),
  map(
    8,
    '回声井',
    ['g', 130, 225],
    ['m', 342, 232],
    ['g', 624, 224],
    ['t', 770, 236],
    ['s', 897, 229],
    ['G', 205, 328],
    ['f', 435, 332],
    ['M', 673, 317],
    ['d', 72, 417],
    ['g', 343, 420],
    ['b', 540, 413],
    ['c', 830, 399],
    ['t', 170, 487],
    ['M', 453, 494],
    ['R', 700, 483],
    ['G', 96, 580],
    ['d', 288, 578],
    ['g', 596, 585],
    ['d', 746, 571],
    ['G', 877, 566],
  ),
  map(
    9,
    '流火峡谷',
    ['b', 102, 242],
    ['g', 239, 227],
    ['r', 458, 248],
    ['M', 719, 221],
    ['G', 137, 346],
    ['t', 321, 342],
    ['g', 514, 347],
    ['G', 644, 327],
    ['d', 855, 323],
    ['M', 222, 433],
    ['f', 470, 430],
    ['t', 729, 429],
    ['G', 874, 440],
    ['d', 94, 535],
    ['a', 336, 567],
    ['d', 540, 568],
    ['M', 731, 552],
    ['r', 898, 582],
  ),
  map(
    10,
    '赤霞主脉',
    ['g', 94, 238],
    ['M', 301, 225],
    ['t', 538, 233],
    ['g', 723, 222],
    ['c', 857, 246],
    ['G', 198, 332],
    ['r', 396, 321],
    ['M', 652, 319],
    ['d', 906, 346],
    ['t', 89, 431],
    ['d', 263, 417],
    ['G', 481, 423],
    ['t', 649, 411],
    ['G', 777, 436],
    ['M', 207, 509],
    ['b', 383, 530],
    ['d', 573, 506],
    ['d', 881, 528],
    ['d', 305, 585],
    ['d', 725, 505],
    ['d', 355, 375],
    ['d', 70, 597],
    ['a', 477, 583],
    ['f', 701, 577],
  ),
]

export function levelName(level: number) {
  return LEVELS[level - 1]?.name ?? '无尽深井'
}

export function generateEndlessLevel(levelNumber: number, layoutRng?: () => number): LevelConfig {
  let seed = Math.imul(levelNumber, 2654435761) >>> 0
  const random =
    layoutRng ??
    (() => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed / 4294967296
    })
  // Limit horizontal jitter so two large nuggets fit side by side even at 540px.
  // Fixed ore budget, shuffled positions. One empty adjacent slot per mole lane.
  const pool: MineItemKind[] = [
    ...Array<MineItemKind>(5).fill('gold_large'),
    'gold_medium',
    'mythril',
    'gold_medium',
    'diamond',
    'diamond',
    'diamond',
    'diamond',
    'rock_small',
    'frozen_chest',
    'mimic_chest',
    'mystery_bag',
    'tnt',
    'tnt',
    'tnt',
    'gold_small',
  ]
  const items: MineItem[] = []
  for (let row = 0; row < 4; row++) {
    const lane = row === 1 || row === 3 ? Math.floor(random() * 5) : -1
    for (let col = 0; col < 6; col++) {
      const x = 83 + col * 158
      const y = 236 + row * 111
      if (col === lane) {
        items.push(makeItem('mole_diamond', x + 79, y))
        col++
      } else {
        const [kind] = pool.splice(Math.floor(random() * pool.length), 1)
        items.push(makeItem(kind, x + random() * 10 - 5, y + random() * 30 - 15))
      }
    }
  }
  return {
    level: levelNumber,
    name: levelName(levelNumber),
    seconds: 60,
    items,
    targetDelta: targetDeltaForLevel(levelNumber),
  }
}

// Keep the original collision-safe rows and patrol lanes, including in portrait.
// Events fill existing rock slots rather than dropping hazards on top of ore.
export function populateLevel(
  config: LevelConfig,
  event: LevelEvent,
  rng: () => number,
  mirror = false,
  treasureRng?: () => number,
) {
  // Reserve a rock before event replacements, even on a diamond rush.
  const rocks = config.items.filter((item) => item.kind.startsWith('rock_'))
  const treasure = treasureRng && rocks[Math.floor(treasureRng() * rocks.length)]
  const items = config.items.map((slot) => {
    const { x, y } = slot
    let kind = slot.kind
    if (treasureRng && slot === treasure)
      kind = treasureRng() < 0.5 ? 'mystery_bag' : 'frozen_chest'
    if (event === 'heavy_vein') {
      if (kind === 'gold_small') kind = 'gold_large'
      else if (kind === 'gold_medium') kind = 'mythril'
    }
    if (kind === 'rock_small' || kind === 'rock_large') {
      if (event === 'diamond_rush' || event === 'treasure_bonus') kind = 'diamond'
      if (event === 'tnt_party') kind = 'tnt'
      if (event === 'chest_vault')
        kind = (['frozen_chest', 'mystery_bag', 'mimic_chest'] as const)[Math.floor(rng() * 3)]
    }
    if (event === 'treasure_bonus' && (kind === 'tnt' || kind === 'gold_small')) kind = 'diamond'
    if ((event === 'mole_frenzy' || event === 'treasure_bonus') && kind === 'mole')
      kind = 'mole_diamond'
    const item = makeItem(kind, mirror ? 960 - x : x, y)
    if (event === 'mole_frenzy') item.vx *= 1.45
    if (kind === 'frozen_chest') item.value += Math.floor(rng() * 451)
    if (kind === 'mimic_chest') item.value += Math.floor(rng() * 501)
    return item
  })
  if (event === 'black_market') {
    // Use the open strip above the first row, clear of the resting hook.
    items.push(
      makeItem('diamond', mirror ? 600 : 360, 163),
      makeItem('mythril', mirror ? 360 : 600, 166),
    )
  }
  if (config.level >= 6 && event !== 'treasure_bonus') addHazards(items, config.level, rng)
  return items
}

// Check both profiles before placement, including each mole's entire patrol.
// A seeded starting cell and a bounded scan also work with a constant test RNG.
function addHazards(items: MineItem[], level: number, rng: () => number) {
  const portrait = (item: MineItem) => {
    const copy = { ...item }
    remapItem(copy, LANDSCAPE, PORTRAIT)
    return copy
  }
  const mobile = items.map(portrait)
  const clear = (ore: MineItem, others: MineItem[], patrol: number) =>
    others.every((i) => {
      const dx = Math.max(0, Math.abs(ore.x - i.x) - (i.vx ? patrol : 0))
      return Math.hypot(dx, ore.y - i.y) > ore.radius + i.radius + 6
    })
  const count = level < 10 ? 1 : rng() < 0.5 ? 2 : 3
  const first = rng() < 0.5 ? 0 : 1
  for (let n = 0; n < count; n++) {
    const kind = (first + n) % 2 ? 'jammer_ore' : 'cursed_rock'
    const cells = 36 * 17
    const start = Math.floor(rng() * cells)
    for (let j = 0; j < cells; j++) {
      const pos = (start + j * 101) % cells
      const ore = makeItem(kind, 60 + (pos % 36) * 24, 202 + Math.floor(pos / 36) * 25)
      if (!clear(ore, items, LANDSCAPE.patrol)) continue
      const mapped = portrait(ore)
      if (!clear(mapped, mobile, PORTRAIT.patrol)) continue
      items.push(ore)
      mobile.push(mapped)
      break
    }
  }
}
