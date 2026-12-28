import { describe, expect, it, vi } from 'vitest'
import {
  BIOMES,
  biomeForLevel,
  LEVEL_EVENTS,
  levelSeconds,
  rollLevelEvent,
} from '../../config/biomes'
import { ITEMS, makeItem } from '../../config/items'
import { LEVELS, populateLevel } from '../../config/levels'
import { PERKS, rollPerkChoices } from '../../config/perks'
import { LANDSCAPE, PORTRAIT } from '../../config/world'
import type { GameState, MineItemKind, PerkId, Perks } from '../../types/game'
import {
  advanceFromShop,
  createInitialState,
  enterShop,
  getBeijingDayString,
  generateShopOffers,
  pickPerk,
  remapWorld,
  startDailyChallenge,
  startLevel,
  tickGame,
  togglePause,
} from '../gameState'
import {
  launchHook,
  REST,
  tip,
  triggerTntExplosion,
  tugMimic,
  updateHookMovement,
  useDynamite,
} from '../physics'
import { createSnapshotFromState, restoreStateFromSnapshot, syncActiveSlot } from '../saveSlots'
import { parseSnapshot } from '../snapshot'

function playing() {
  const s = createInitialState()
  startLevel(s, 1)
  tickGame(s, 2)
  s.items = []
  return s
}

function shoot(s: GameState) {
  expect(launchHook(s)).toBe(true)
  updateHookMovement(s, 2, s.world)
}

function grab(s: GameState, kind: MineItemKind, x = 480) {
  s.hook.angle = Math.PI / 2
  s.items = [makeItem(kind, x, 500)]
  shoot(s)
  return s.items[0]
}

function deliver(s: GameState, kind: MineItemKind) {
  const before = s.money
  grab(s, kind)
  updateHookMovement(s, 10, s.world)
  return s.money - before
}

describe('连击和狂热', () => {
  it('第五次交付触发八秒狂热，先结算再触发，基础连击封顶 50%', () => {
    const s = playing()
    expect(Array.from({ length: 5 }, () => deliver(s, 'gold_small'))).toEqual([
      99, 109, 119, 129, 139,
    ])
    expect(s).toMatchObject({ combo: 5, maxCombo: 5, feverMeter: 0, feverRemaining: 8 })
    expect(deliver(s, 'gold_small')).toBe(297)
    expect(deliver(s, 'gold_small')).toBe(297)
    expect(s.sounds.filter((x) => x === 'feverStart')).toHaveLength(1)
    expect(s.money).toBe(s.earned)
  })

  it.each([
    'gold_small',
    'gold_medium',
    'gold_large',
    'diamond',
    'mole',
    'mole_diamond',
    'mystery_bag',
    'mythril',
    'mimic_chest',
  ] as const)('%s 增加连击并充能', (kind) => {
    const s = playing()
    deliver(s, kind)
    expect(s).toMatchObject({ combo: 1, maxCombo: 1, feverMeter: 20 })
  })

  it('空钩、石头书、炸药、火药桶清除连击，保留最高纪录和充能', () => {
    const s = playing()
    s.combo = s.maxCombo = 7
    s.feverMeter = 40
    shoot(s)
    expect(s.combo).toBe(0)
    updateHookMovement(s, 2, s.world)
    s.upgrades.rock_book = true
    s.combo = 3
    expect(deliver(s, 'rock_small')).toBe(120)
    expect(s.combo).toBe(0)
    s.combo = 2
    grab(s, 'gold_medium')
    expect(useDynamite(s)).toBe(true)
    expect(s.combo).toBe(0)
    updateHookMovement(s, 2, s.world)
    s.combo = 1
    grab(s, 'tnt')
    expect(s).toMatchObject({ combo: 0, maxCombo: 7, feverMeter: 40 })
  })

  it('狂热只在游玩且未顿帧时消耗，切换关卡保留剩余时长', () => {
    const s = playing()
    s.feverRemaining = 8
    s.items = [makeItem('diamond', 390, 300)]
    for (const phase of [
      'paused',
      'shop',
      'levelIntro',
      'perkPick',
      'levelClear',
      'dailyComplete',
      'gameOver',
    ] as const) {
      s.phase = phase
      tickGame(s, 1)
      expect(s.feverRemaining).toBe(8)
    }
    startLevel(s, 1)
    tickGame(s, 2)
    s.hitStop = 0.05
    tickGame(s, 0.05)
    expect(s.feverRemaining).toBe(8)
    tickGame(s, 1)
    expect(s.feverRemaining).toBe(7)
    tickGame(s, 8)
    expect(s.feverRemaining).toBe(0)
  })

  it.each([
    [1, 15, 25],
    [2, 25, 30],
    [3, 35, 35],
  ])('连击狂人 %i 级的步长、上限和充能', (rank, bonus, charge) => {
    const s = playing()
    s.perks.combo_master = rank
    s.combo = 1
    expect(deliver(s, 'gold_small')).toBe(Math.round((99 * (100 + bonus)) / 100))
    expect(s.feverMeter).toBe(charge)
    s.combo = 20
    expect(deliver(s, 'gold_small')).toBe(Math.round((99 * (100 + 5 * bonus)) / 100))
  })
})

describe('天赋和采矿', () => {
  it('天赋无重复，拒绝越权、满级与重复选择，满级后直达商店', () => {
    const s = playing()
    const ids = Object.keys(PERKS) as PerkId[]
    const max: Perks = Object.fromEntries(ids.map((id) => [id, PERKS[id].max]))
    expect(ids).toHaveLength(18)
    expect(new Set(rollPerkChoices({}, () => 0)).size).toBe(3)
    expect(rollPerkChoices({ ...max, laser_sight: 0, turbo_winch: 2 }, () => 0)).toEqual([
      'laser_sight',
      'turbo_winch',
    ])
    s.phase = 'levelClear'
    s.perks = { ...max, laser_sight: 0 }
    enterShop(s)
    expect(s.perkChoices).toEqual(['laser_sight'])
    expect(pickPerk(s, 'combo_master')).toBe(false)
    expect(pickPerk(s, 'bogus' as PerkId)).toBe(false)
    expect(pickPerk(s, 'laser_sight')).toBe(true)
    expect(s.perks).toEqual(max)
    expect(s.sounds).toContain('perkPick')
    expect(pickPerk(s, 'laser_sight')).toBe(false)
    s.phase = 'levelClear'
    s.offers = []
    enterShop(s)
    expect(s.phase).toBe('shop')
    expect(s.offers).toHaveLength(4)
    expect(s.perkChoices).toEqual([])
  })

  it.each([
    [0, 0, 1],
    [1, 0, 1.18],
    [2, 0, 1.34],
    [3, 0, 1.5],
    [0, 8, 1.65],
    [3, 8, 2.475],
  ])('绞盘 %i 级，狂热 %i 秒，双向倍率 %f', (rank, fever, speed) => {
    const s = playing()
    s.perks.turbo_winch = rank
    s.feverRemaining = fever
    launchHook(s)
    updateHookMovement(s, 0.1, s.world)
    expect(s.hook.length - REST).toBeCloseTo(56 * speed)
    s.hook.state = 'retracting'
    s.hook.length = 400
    updateHookMovement(s, 0.1, s.world)
    expect(400 - s.hook.length).toBeCloseTo(87 * speed)
  })

  it.each([
    [0, 18],
    [1, 23],
    [2, 26],
  ])('巨爪 %i 级命中边界', (rank, edge) => {
    const s = playing()
    s.perks.wide_claw = rank
    expect(grab(s, 'diamond', 480 + edge).active).toBe(false)
    updateHookMovement(s, 1, s.world)
    expect(grab(s, 'diamond', 481.1 + edge).active).toBe(true)
  })

  it.each([
    [1, 55],
    [2, 80],
    [3, 105],
  ])('磁吸 %i 级扫过完整路径，仅吸取范围内未抓取的小金块和钻石', (rank, radius) => {
    const s = playing()
    s.perks.magnet_claw = rank
    const held = grab(s, 'diamond')
    const excluded = (
      [
        'gold_medium',
        'gold_large',
        'tnt',
        'mole',
        'mole_diamond',
        'rock_small',
        'frozen_chest',
        'mimic_chest',
        'mythril',
      ] as const
    ).map((k) => makeItem(k, 490, 350))
    s.items.push(
      makeItem('gold_small', 480 + radius, 320),
      makeItem('diamond', 460, 255),
      makeItem('diamond', 481 + radius, 305),
      ...excluded,
    )
    updateHookMovement(s, 3, s.world)
    expect(s.items[0]).toBe(held)
    expect(s.items.slice(0, 4).map((i) => i.active)).toEqual([false, false, false, true])
    expect(excluded.every((i) => i.active)).toBe(true)
    expect(s.money).toBe(1008 + 99 + 720)
    expect(s.magnetArcs).toHaveLength(2)
    expect(s.sounds).toContain('magnetPull')
    expect(s.collected).toBe(3)
  })

  it.each([
    [1, 0.8],
    [2, 1.2],
  ])('爆破大师 %i 级连环引爆只收一次钱，手动炸药也回收', (rank, factor) => {
    const s = playing()
    s.perks.tnt_salvage = rank
    s.items = [
      makeItem('tnt', 200, 300),
      makeItem('tnt', 280, 300),
      makeItem('tnt', 350, 300),
      makeItem('gold_large', 250, 320),
      makeItem('diamond', 400, 300),
      makeItem('mole_diamond', 260, 290),
    ]
    triggerTntExplosion(s, s.items[0])
    triggerTntExplosion(s, s.items[1])
    expect(s.items.every((i) => !i.active)).toBe(true)
    expect(s.collected).toBe(2)
    expect(s.money).toBe((605 + 720) * factor)
    grab(s, 'gold_small')
    s.items.push(makeItem('tnt', 500, 460), makeItem('diamond', 580, 460))
    useDynamite(s)
    expect(s.money).toBe((605 + 720 + 720) * factor + Math.round(99 * factor))
    expect(s.collected).toBe(4)
    expect(s.combo).toBe(0)
  })

  it.each([0, 1, 2])('天降横财 %i 级，福袋和两次抓取冰封宝箱分别计价', (rank) => {
    const s = playing()
    s.perks.golden_luck = rank
    const chest = grab(s, 'frozen_chest')
    expect(chest).toMatchObject({ iceIntact: false, active: true })
    expect(s.hook.grabbedItem).toBeNull()
    expect(s.sounds).toContain('iceShatter')
    expect(s.particles.some((p) => p.type === 'shard')).toBe(true)
    expect(s).toMatchObject({ money: 100, earned: 100, collected: 0, combo: 0 })
    updateHookMovement(s, 2, s.world)
    shoot(s)
    expect(s.hook.grabbedItem).toBe(chest)
    updateHookMovement(s, 5, s.world)
    expect(s).toMatchObject({ money: 850 + rank * 300, collected: 1, combo: 1 })
    updateHookMovement(s, 5, s.world)
    expect(s.money).toBe(850 + rank * 300)
    s.combo = 0
    expect(deliver(s, 'mystery_bag')).toBe(100 + 40 * rank)
  })

  it('拔河加快回收，不连点也能收回，暂停禁止拉动且只结算一次', () => {
    const s = playing()
    grab(s, 'mimic_chest')
    const slow = structuredClone(s)
    togglePause(s)
    expect(tugMimic(s)).toBe(false)
    togglePause(s)
    for (let i = 0; i < 20; i++) tugMimic(s)
    expect(s.hook.length).toBe(REST)
    expect(s.sounds).toContain('mimicTug')
    tickGame(s, 0.05)
    tickGame(slow, 0.05)
    expect(slow.hook.length).toBeGreaterThan(REST)
    expect(tugMimic(s)).toBe(false)
    tickGame(slow, 8)
    for (const state of [s, slow]) expect(state).toMatchObject({ money: 900, collected: 1 })
  })

  it('秘银是重矿，抓取时顿帧和火花', () => {
    const s = playing()
    expect(grab(s, 'mythril').weight).toBeGreaterThan(4)
    expect(s.hitStop).toBeGreaterThan(0)
    expect(s.particles.length).toBeGreaterThan(20)
    tickGame(s, 8)
    expect(s.money).toBe(1190)
  })
})

describe('地图事件和每日挑战', () => {
  it('每三关切换矿区，每十二关循环', () => {
    expect([1, 3, 4, 6, 7, 9, 10, 12, 13, 27].map((n) => biomeForLevel(n))).toEqual([
      'gold_valley',
      'gold_valley',
      'crystal_cavern',
      'crystal_cavern',
      'frost_tomb',
      'frost_tomb',
      'lava_core',
      'lava_core',
      'gold_valley',
      'gold_valley',
    ])
    expect(rollLevelEvent(1, () => 0.9)).toBe('none')
    const counts = new Map<string, number>()
    for (let n = 0; n < 900; n++) {
      const r = (n + 0.5) / 900
      const event = rollLevelEvent(2, () => r)
      counts.set(event, (counts.get(event) ?? 0) + 1)
      if (event !== 'none') expect(rollLevelEvent(3, () => r, event)).not.toBe(event)
    }
    expect(counts.size).toBe(10)
    for (const [id, count] of counts) expect(count).toBe(id === 'none' ? 108 : 88)
  })

  it('钻石狂潮新增钻石与两种钻石奖励，暴走地鼠在旋转后仍加速', () => {
    const config = LEVELS[1]
    const items = populateLevel(config, 'diamond_rush', () => 0)
    const diamonds = (list: typeof items) => list.filter((i) => i.kind === 'diamond').length
    expect(diamonds(items)).toBeGreaterThan(diamonds(config.items))
    for (const kind of ['diamond', 'mole_diamond'] as const) {
      const s = playing()
      s.levelEvent = 'diamond_rush'
      expect(deliver(s, kind)).toBe(Math.round(ITEMS[kind].value * 1.8 * 1.4))
    }
    const s = playing()
    s.items = populateLevel(config, 'mole_frenzy', () => 0)
    const mole = s.items.find((i) => i.vx)!
    expect(mole.kind).toBe('mole_diamond')
    expect(mole.vx).toBeCloseTo(73 * 1.45)
    remapWorld(s, PORTRAIT)
    expect(mole.vx).toBeCloseTo(73 * 1.45 * PORTRAIT.moleSpeed)
    remapWorld(s, LANDSCAPE)
    expect(mole.vx).toBeCloseTo(73 * 1.45)
  })

  it('爆破狂欢新增火药桶并扩大爆炸半径，急速淘金的奖金和钩速同步提高', () => {
    const s = playing()
    expect(populateLevel(LEVELS[1], 'tnt_party', () => 0).some((i) => i.kind === 'tnt')).toBe(true)
    s.levelEvent = 'tnt_party'
    s.items = [makeItem('tnt', 200, 300), makeItem('diamond', 330, 300)]
    triggerTntExplosion(s, s.items[0])
    expect(s.items[1].active).toBe(false)
    s.levelEvent = 'golden_blitz'
    expect(deliver(s, 'rock_small')).toBe(64)
    expect(deliver(s, 'mythril')).toBe(1904)
    launchHook(s)
    updateHookMovement(s, 0.1, s.world)
    expect(s.hook.length - REST).toBeGreaterThan(56)
  })

  it.each([0, 1, 2, 3])('沙漏 %i 级叠加到普通关、冲刺关、无失败奖励关', (rank) => {
    const s = createInitialState()
    s.perks.time_hourglass = rank
    startLevel(s, 1)
    expect(s.timeLeft).toBe(60 + 6 * rank)
    expect(parseSnapshot(createSnapshotFromState(s, 1), 1)).not.toBeNull()
    for (let seed = 0; seed < 100; seed++) {
      s.seed = seed
      startLevel(s, 2)
      if (s.levelEvent === 'golden_blitz') break
    }
    expect(s.timeLeft).toBe(42 + 6 * rank)
    for (const level of [5, 15, 25, 35]) {
      startLevel(s, level)
      expect(s.levelEvent).toBe('treasure_bonus')
      expect(s.timeLeft).toBe(30 + 6 * rank)
      expect(s.items.some((i) => i.kind.startsWith('rock') || i.kind === 'tnt')).toBe(false)
      expect(s.target).toBe(s.money)
      expect(parseSnapshot(createSnapshotFromState(s, 1), 1)).not.toBeNull()
      tickGame(s, 2)
      tickGame(s, s.timeLeft)
      expect(s.phase).toBe('levelClear')
    }
  })

  it('北京时间跨年换日，无尽关卡不受福袋随机数、外部 RNG 干扰', () => {
    expect(getBeijingDayString(Date.parse('2026-12-31T15:59:59Z'))).toBe('2026-12-31')
    expect(getBeijingDayString(Date.parse('2026-12-31T16:00:00Z'))).toBe('2027-01-01')
    const a = startDailyChallenge(PORTRAIT, '2026-12-28')
    const b = startDailyChallenge(PORTRAIT, '2026-12-28')
    expect(a.seed).not.toBe(startDailyChallenge(PORTRAIT, '2026-12-29').seed)
    for (let level = 1; level <= 55; level++) {
      expect(a.level).toBe(level)
      expect(a.biome).toBe(b.biome)
      if (level % 5 === 0) expect(a.levelEvent).toBe(level % 10 === 0 ? 'none' : 'treasure_bonus')
      expect(a.items).toEqual(b.items)
      expect(a.levelEvent).toBe(b.levelEvent)
      expect(a.seed).toBe(b.seed)
      a.seed = 777
      for (const s of [a, b]) {
        tickGame(s, 2)
        s.money = s.target
        tickGame(s, s.timeLeft)
        expect(s.phase).toBe('levelClear')
        enterShop(s, () => (s === a ? 0 : 0.999))
      }
      expect(a.phase).toBe('perkPick')
      expect(a.perkChoices).toEqual(b.perkChoices)
      for (const s of [a, b])
        expect(pickPerk(s, s.perkChoices[0], () => (s === a ? 0 : 0.999))).toBe(true)
      expect(a.offers).toEqual(b.offers)
      advanceFromShop(a)
      advanceFromShop(b)
    }
    expect(a).toMatchObject({ phase: 'levelIntro', level: 56, activeSlotId: null })
    tickGame(a, 2)
    tickGame(a, a.timeLeft)
    expect(a).toMatchObject({ phase: 'dailyComplete', level: 56, dailyDay: '2026-12-28' })
  })

  it('每日失败不写入或删除经典槽位', () => {
    const s = startDailyChallenge(LANDSCAPE, '2026-12-28')
    const setItem = vi.fn()
    s.activeSlotId = 1
    expect(() => createSnapshotFromState(s, 1)).toThrow()
    for (const dt of [2, 60]) {
      tickGame(s, dt)
      expect(syncActiveSlot(s, { setItem, getItem: () => null } as unknown as Storage)).toBe(true)
    }
    expect(s.phase).toBe('dailyComplete')
    expect(setItem).not.toHaveBeenCalled()
  })

  it('带着宝箱怪切换横竖屏，已碎的冰块和秘银仍在界内', () => {
    const s = playing()
    grab(s, 'mimic_chest')
    s.items.push(
      { ...makeItem('frozen_chest', 60, 500), iceIntact: false },
      makeItem('mythril', 900, 360),
    )
    const snap = parseSnapshot(createSnapshotFromState(s, 1), 1)!
    const loaded = restoreStateFromSnapshot(snap, PORTRAIT)
    for (const world of [PORTRAIT, LANDSCAPE]) {
      remapWorld(loaded, world)
      expect(loaded.hook.grabbedItem).toBe(loaded.items[0])
      expect(loaded.items[0]).toMatchObject(tip(loaded.hook))
      expect(loaded.items[1].iceIntact).toBe(false)
      for (const item of loaded.items) {
        expect(item.x - item.radius).toBeGreaterThan(0)
        expect(item.x + item.radius).toBeLessThan(world.width)
        expect(item.y - item.radius).toBeGreaterThan(world.surface)
        expect(item.y + item.radius).toBeLessThan(world.height)
      }
    }
  })
})

describe('叠加强化', () => {
  it('前期最多出现一张成长卡，常规强化满级后两张仍可升级', () => {
    const deck = rollPerkChoices({}, () => 0.999)
    expect(deck).toHaveLength(3)
    expect(deck).toContain('clockwork_overdrive')
    expect(deck).not.toContain('gold_mastery')
    const finite = Object.fromEntries(
      Object.entries(PERKS)
        .filter(([, perk]) => perk.max !== 99)
        .map(([id, perk]) => [id, perk.max]),
    )
    expect(rollPerkChoices({ ...finite, gold_mastery: 98 }, () => 0)).toEqual([
      'gold_mastery',
      'clockwork_overdrive',
    ])
  })

  it.each([
    [1, 0.75],
    [2, 0.55],
    [3, 0.35],
  ])('千斤之力 %i 级与大力药水只减少阻力', (rank, factor) => {
    for (const strength of [false, true]) {
      const s = playing()
      s.perks.heavy_lifter = rank
      s.upgrades.strength = strength
      const rock = grab(s, 'rock_large')
      const before = s.hook.length
      updateHookMovement(s, 0.1, s.world)
      const distance = before - s.hook.length
      expect(distance).toBeCloseTo(49 / (1 + rock.weight * (strength ? 0.26 : 0.95) * factor))
      expect(distance).toBeLessThan(49)
    }
  })

  it.each([1, 2, 3])('延燃 %i 级每次狂热累计不超过 22 秒，暂停读档不重置', (rank) => {
    const s = playing()
    s.perks.fever_extend = rank
    s.feverMeter = 80
    deliver(s, 'diamond')
    const duration = 8 + 2.5 * rank
    expect(s.feverDuration).toBe(duration)
    expect(s.feverRemaining).toBe(duration)
    s.hitStop = 0
    s.items = [makeItem('diamond', 80, 450)]
    tickGame(s, 2)
    deliver(s, 'rock_small')
    expect(s.feverRemaining).toBeCloseTo(duration - 1.2)
    for (let n = 0; n < 22; n++) deliver(s, 'rock_small')
    expect(s.feverRemaining).toBeCloseTo(20)
    expect(s.feverDuration).toBe(22)
    const loaded = restoreStateFromSnapshot(parseSnapshot(createSnapshotFromState(s, 1), 1)!)
    tickGame(loaded, 60)
    togglePause(loaded)
    deliver(loaded, 'rock_small')
    expect(loaded.feverRemaining).toBeCloseTo(20)
    expect(loaded.feverDuration).toBe(22)
  })

  it.each([
    [1, 2.2],
    [2, 3.5],
    [3, 5],
  ])('点石成金 %i 级可叠加石头书，满级保留连击', (rank, multiplier) => {
    const s = playing()
    s.combo = 1
    s.perks.midas_touch = rank
    s.upgrades.rock_book = true
    expect(deliver(s, 'rock_small')).toBe(Math.round(40 * 3 * multiplier * (rank === 3 ? 1.1 : 1)))
    expect(s.combo).toBe(rank === 3 ? 2 : 0)
    if (rank === 3) expect(s.particles.filter((p) => p.type === 'spark').length).toBeGreaterThan(30)
  })

  it.each([1, 2])('破冰重锤 %i 级一钩破冰并收回，宝箱怪每次多拉一倍', (rank) => {
    const s = playing()
    s.perks.frost_breaker = rank
    const factor = rank === 2 ? 1.4 : 1
    expect(deliver(s, 'frozen_chest')).toBe(100 + Math.round(750 * factor))
    expect(s.collected).toBe(1)
    s.combo = 0
    grab(s, 'mimic_chest')
    const before = s.hook.length
    tugMimic(s)
    expect(before - s.hook.length).toBeCloseTo(68)
    updateHookMovement(s, 10, s.world)
    expect(s.money).toBe(100 + Math.round(1650 * factor))
  })

  it.each([
    [1, 1.5],
    [2, 2],
    [3, 2.6],
  ])('赏金猎手 %i 级对三种目标生效', (rank, factor) => {
    for (const kind of ['mole', 'mole_diamond', 'mimic_chest'] as const) {
      const s = playing()
      s.perks.bounty_hunter = rank
      expect(deliver(s, kind)).toBe(Math.round(Math.round(ITEMS[kind].value * factor) * (kind === 'mimic_chest' ? 1 : 1.4)))
      expect(s.feverMeter).toBe(40)
    }
  })

  it.each([
    [0, 100],
    [1, 82],
    [2, 68],
    [3, 55],
  ])('贵宾 %i 级折扣与黑市半价相乘，只送一次炸药', (rank, percent) => {
    const rng = () => 0.4
    const prices = generateShopOffers(1, rng).map((o) => o.price)
    for (const market of [true, false]) {
      const s = playing()
      s.phase = 'levelClear'
      s.levelEvent = market ? 'black_market' : 'none'
      s.perks.shop_vip = rank
      enterShop(s, () => 0)
      pickPerk(s, 'laser_sight', rng)
      enterShop(s)
      expect(s.offers.map((o) => o.price)).toEqual(
        prices.map((p) => Math.max(15, Math.round((p * percent) / (market ? 200 : 100)))),
      )
      expect(s.dynamiteCount).toBe(rank >= 2 ? 2 : 1)
    }
  })

  it.each([
    [1, 0.16],
    [2, 0.28],
    [3, 0.4],
  ])('暴击 %i 级概率边界，双倍金额和金色反馈', (rank, chance) => {
    const random = vi.spyOn(Math, 'random')
    try {
      const s = playing()
      s.perks.crit_hook = rank
      random.mockReturnValueOnce(chance).mockReturnValueOnce(chance - 0.001)
      expect(deliver(s, 'rock_small')).toBe(40)
      expect(deliver(s, 'rock_small')).toBe(80)
      expect(s.popups.filter((p) => p.text === '暴击 ×2!')).toHaveLength(1)
      expect(s.particles.some((p) => p.color === '#ffb523')).toBe(true)
    } finally {
      random.mockRestore()
    }
  })

  it.each([
    [1, 100, 1500],
    [2, 180, 3000],
    [3, 260, 5000],
  ])('复利 %i 级按超额部分发放一次', (rank, base, cap) => {
    for (const [surplus, bonus] of [
      [0, 0],
      [1000, base],
      [100000, cap],
    ]) {
      const s = playing()
      s.perks.interest_vault = rank
      s.money = s.earned = s.target + surplus
      tickGame(s, 0.1)
      tickGame(s, 0.1)
      expect(s.phase).toBe('levelClear')
      expect(s.money).toBe(s.target + surplus + bonus)
      expect(s.earned).toBe(s.money)
      expect(s.highScore.score).toBe(s.money)
      expect(s.popups.some((p) => p.text.includes('复利红利'))).toBe(bonus > 0)
    }
  })

  it.each([1, 15, 24, 99])('成长卡 %i 级钩速与时间封顶，提纯和单件奖励一直增长', (rank) => {
    const s = playing()
    s.perks = { gold_mastery: rank, clockwork_overdrive: rank }
    startLevel(s, 1)
    expect(s.timeLeft).toBe(Math.min(85, 60 + rank * 2))
    tickGame(s, 2)
    s.items = []
    launchHook(s)
    updateHookMovement(s, 0.1, s.world)
    expect(s.hook.length - REST).toBeCloseTo(56 * Math.min(2.4, 1 + 0.06 * rank))
    updateHookMovement(s, 2, s.world)
    updateHookMovement(s, 2, s.world)
    for (const kind of ['gold_medium', 'diamond', 'mythril', 'rock_small'] as const) {
      s.combo = 0
      s.survey = 0
      const base = kind === 'gold_medium' ? 275 : ITEMS[kind].value
      const factor = kind === 'rock_small' ? 1 : 1 + 0.12 * rank
      const snipe = kind === 'diamond' || kind === 'mythril' ? 1.4 : 1
      expect(deliver(s, kind)).toBe(Math.round((Math.round(base * factor) + 35 * rank) * snipe))
    }
  })
})

describe('事件与矿区特性', () => {
  it('所有事件与满级天赋都能同时存入版本 1 快照', () => {
    expect(Object.keys(LEVEL_EVENTS)).toHaveLength(11)
    for (const event of Object.keys(LEVEL_EVENTS) as (keyof typeof LEVEL_EVENTS)[]) {
      const s = playing()
      s.perks = Object.fromEntries(Object.entries(PERKS).map(([id, p]) => [id, p.max]))
      startLevel(s, event === 'treasure_bonus' ? 5 : 7)
      s.levelEvent = event
      s.timeLeft = levelSeconds(event, 3, s.biome, 99)
      const snap = createSnapshotFromState(s, 1)
      expect(parseSnapshot(snap, 1)).toEqual(snap)
    }
  })

  it('四个矿区的售价、延时、钩速和爆炸半径', () => {
    expect(Object.values(BIOMES).every((b) => b.traitLabel)).toBe(true)
    const s = playing()
    expect(deliver(s, 'gold_small')).toBe(99)
    s.biome = 'crystal_cavern'
    s.combo = 0
    expect(deliver(s, 'diamond')).toBe(Math.round(828 * 1.4))
    s.combo = 0
    expect(deliver(s, 'mythril')).toBe(Math.round(978 * 1.4))
    s.biome = 'frost_tomb'
    s.combo = 0
    s.perks.frost_breaker = 1
    expect(deliver(s, 'frozen_chest')).toBe(963)
    expect(levelSeconds('magnetic_storm', 0, s.biome)).toBe(59)
    s.biome = 'lava_core'
    s.items = [
      makeItem('tnt', 200, 300),
      makeItem('diamond', 325, 300),
      makeItem('diamond', 330, 300),
    ]
    triggerTntExplosion(s, s.items[0])
    expect(s.items.map((i) => i.active)).toEqual([false, false, true])
    launchHook(s)
    updateHookMovement(s, 0.1, s.world)
    expect(s.hook.length - REST).toBeCloseTo(56 * 1.1)
  })

  it('重金矿脉升级金块，宝箱秘境替换岩石，黑市额外投放两件', () => {
    const config = LEVELS[0]
    const vein = populateLevel(config, 'heavy_vein', () => 0)
    expect(vein.some((i) => i.kind === 'gold_small' || i.kind === 'gold_medium')).toBe(false)
    expect(vein.some((i) => i.kind === 'mythril')).toBe(true)
    const vault = populateLevel(config, 'chest_vault', () => 0.99)
    expect(vault.some((i) => i.kind.startsWith('rock_'))).toBe(false)
    expect(vault.filter((i) => i.kind === 'mimic_chest')).toHaveLength(3)
    const market = populateLevel(config, 'black_market', () => 0)
    expect(market.slice(config.items.length).map((i) => i.kind)).toEqual(['diamond', 'mythril'])
    const s = playing()
    s.levelEvent = 'heavy_vein'
    expect(deliver(s, 'mythril')).toBe(Math.round(1233 * 1.4))
    s.combo = 0
    s.levelEvent = 'chest_vault'
    expect(deliver(s, 'mimic_chest')).toBe(1350)
    s.levelEvent = 'black_market'
    expect(deliver(s, 'rock_small')).toBe(48)
  })

  it.each([
    [0, 65],
    [1, 100],
    [2, 125],
    [3, 150],
  ])('磁暴叠加 %i 级磁爪，扫过边界并排除炸药和在途矿物', (rank, radius) => {
    const s = playing()
    s.perks.magnet_claw = rank
    s.levelEvent = 'magnetic_storm'
    updateHookMovement(s, 0.1, s.world)
    expect(s.hook.angle).toBeCloseTo(Math.PI / 2 + 0.112 * s.world.swingSpeed)
    grab(s, 'diamond')
    s.items.push(
      makeItem('gold_small', 480 + radius, 300),
      makeItem('diamond', 481 + radius, 300),
      makeItem('tnt', 490, 300),
    )
    updateHookMovement(s, 2, s.world)
    expect(s.items.map((i) => i.active)).toEqual([false, false, true, true])
    expect(s.collected).toBe(2)
    expect(s.money).toBe(1008 + 99)
  })

  it('狂热派对初始半槽，充能和收益增强', () => {
    const s = playing()
    for (let seed = 0; seed < 256; seed++) {
      s.seed = seed
      startLevel(s, 2)
      if (s.levelEvent === 'fever_fiesta') break
    }
    expect(s).toMatchObject({ levelEvent: 'fever_fiesta', timeLeft: 55, feverMeter: 50 })
    tickGame(s, 2)
    deliver(s, 'diamond')
    expect(s.feverMeter).toBe(82)
    deliver(s, 'diamond')
    expect(s.feverRemaining).toBe(8)
    expect(deliver(s, 'diamond')).toBe(Math.round(Math.round(720 * 1.2 * 2.3) * 1.4))
  })
})
