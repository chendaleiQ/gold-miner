import { afterEach, describe, expect, it, vi } from 'vitest'
import { levelSeconds, MAX_LEVEL_SECONDS } from '../../config/biomes'
import { BOSS_STEP, bossRewardForLevel, shieldStones } from '../../config/bosses'
import { randomStream } from '../../config/daily'
import { makeItem, SHOP_ITEMS } from '../../config/items'
import { LEVELS, targetDeltaForLevel } from '../../config/levels'
import { PERKS } from '../../config/perks'
import { LANDSCAPE, PORTRAIT } from '../../config/world'
import type { GameState, MineItemKind } from '../../types/game'
import {
  advanceFromShop,
  buyShopItem,
  buyShopPerk,
  canRerollPerks,
  castUltimate,
  createInitialState,
  enterShop,
  generateShopOffers,
  getPerkRerollCost,
  getShopRerollCost,
  pickPerk,
  rerollPerks,
  rerollShop,
  signContract,
  startDailyChallenge,
  startLevel,
  tickGame,
  togglePause,
} from '../gameState'
import {
  launchHook,
  triggerTntExplosion,
  updateBoss,
  updateHookMovement,
  useDynamite,
} from '../physics'
import {
  createDailySnapshot,
  createSnapshotFromState,
  restoreStateFromSnapshot,
} from '../saveSlots'
import { parseDailySnapshot, parseSnapshot } from '../snapshot'

afterEach(() => vi.restoreAllMocks())

function play(level = 1) {
  const s = createInitialState()
  startLevel(s, level)
  tickGame(s, 2)
  s.items = []
  return s
}

function shoot(s: GameState) {
  expect(launchHook(s)).toBe(true)
  updateHookMovement(s, 2, s.world)
  expect(s.hook.state).toBe('retracting')
}

function deliver(s: GameState, kind: MineItemKind) {
  s.hook.angle = Math.PI / 2
  s.items = [makeItem(kind, s.hook.origin.x, 350)]
  shoot(s)
  updateHookMovement(s, 10, s.world)
}

function reload(s: GameState) {
  const snap = createSnapshotFromState(s, 1)
  const clean = parseSnapshot(JSON.parse(JSON.stringify(snap)), 1)
  expect(clean).toEqual(snap)
  const restored = restoreStateFromSnapshot(clean!)
  if (restored.phase === 'paused') togglePause(restored)
  return restored
}

describe('目标、时间和充能', () => {
  it('先取整再计算首领加成，奖励关清零，深层有上限', () => {
    expect(LEVELS.map((l) => l.targetDelta)).toEqual([
      900, 1250, 1650, 2100, 2500, 3100, 3800, 4600, 5600, 8650,
    ])
    expect([11, 19, 20, 21, 29, 30, 31, 40, 9999].map(targetDeltaForLevel)).toEqual([
      8200, 23400, 32050, 31500, 118450, 167700, 170500, 1224950, 200000000,
    ])
    for (const level of [5, 15, 25]) expect(play(level).target).toBe(0)
    expect(bossRewardForLevel(10)).toBe(4750)
  })

  it('先封顶再扣除契约时间，兼容旧版超长倒计时', () => {
    expect(MAX_LEVEL_SECONDS).toBe(85)
    expect(levelSeconds('treasure_bonus', 3, 'frost_tomb', 99, 10)).toBe(50)
    const s = play()
    s.perks = { time_hourglass: 3, clockwork_overdrive: 99 }
    s.relics = { chrono_prism: 10 }
    s.activeContract = 'greed_pact'
    startLevel(s, 1)
    expect(s.timeLeft).toBe(73)
    startLevel(s, 5)
    expect(s.timeLeft).toBe(38)
    const snap = createSnapshotFromState(s, 1)
    snap.timeRemaining = 120
    expect(parseSnapshot(snap, 1)).toBeNull()
    delete snap.hookFlightTime
    expect(parseSnapshot(snap, 1)?.timeRemaining).toBe(38)
  })

  it('狂热期间不积攒下一轮，结束后从零开始', () => {
    const s = play()
    s.feverRemaining = s.feverDuration = 8
    s.activeContract = 'hyper_swing'
    for (let i = 0; i < 6; i++) deliver(s, 'gold_small')
    expect(s.feverMeter).toBe(0)
    s.items = [makeItem('diamond', 300, 350)]
    tickGame(s, 8)
    expect(s.feverRemaining).toBe(0)
    deliver(s, 'gold_small')
    expect(s.feverMeter).toBe(45)
  })

  it('石头暴击不刷大招，满级点金只给 6 点', () => {
    const s = play()
    vi.spyOn(Math, 'random').mockReturnValue(0)
    s.perks = { midas_touch: 2, crit_hook: 3 }
    deliver(s, 'rock_small')
    expect(s.ultimateCharge).toBe(0)
    s.perks.midas_touch = 3
    deliver(s, 'rock_large')
    expect(s.ultimateCharge).toBe(6)
  })
})

describe('商店与天赋', () => {
  it('新商品从第二关入池，深层价格跟随目标', () => {
    const offers = (level: number) => generateShopOffers(level, () => 0.999)
    expect(offers(1).map((o) => o.id)).not.toContain('combo_shield')
    expect(
      offers(2)
        .slice(1, 3)
        .map((o) => o.id),
    ).toEqual(['bounty_voucher', 'combo_shield'])
    const prices = [1, 3, 10, 20, 30].map((l) => generateShopOffers(l, () => 0.5)[0].price)
    expect(prices).toEqual([105, 115, 825, 3060, 16010])
  })

  it('刷新收费递增，保留炸药、购买记录、已签契约和黑市天赋', () => {
    const s = play(9)
    s.phase = 'levelClear'
    s.money = 5000
    s.levelEvent = 'black_market'
    s.perks.shop_vip = 2
    enterShop(s, () => 0)
    expect(rerollShop(s)).toBe(false)
    expect(getPerkRerollCost(s)).toBe(1300)
    const old = s.perkChoices
    expect(rerollPerks(s, () => 0)).toBe(true)
    expect(s.money).toBe(3700)
    expect(s.perkChoices.every((id) => !old.includes(id))).toBe(true)
    expect(getPerkRerollCost(s)).toBe(2600)
    pickPerk(s, s.perkChoices[0], () => 0)
    expect(s.shopPerkOffer?.price).toBe(1326)
    expect(getShopRerollCost(s)).toBe(357)
    expect(signContract(s)).toBe(true)
    expect(buyShopItem(s, 'strength')).toBe(true)
    const before = reload(s)
    expect(rerollShop(s, () => 0)).toBe(true)
    expect(s.money).toBe(before.money - 357)
    expect(s.dynamiteCount).toBe(before.dynamiteCount)
    expect(s.offers[0]).toEqual(before.offers[0])
    expect(s.shopPerkOffer).toEqual(before.shopPerkOffer)
    expect(s.activeContract).toBe(before.activeContract)
    expect(s.offeredContract).toBeNull()
    expect(s.offers[1].purchased).toBe(true)
    expect(getShopRerollCost(reload(s))).toBe(714)
    expect(s.sounds.at(-1)).toBe('reroll')
    s.money = 713
    expect(rerollShop(s)).toBe(false)
    expect(s.money).toBe(713)
  })

  it('每日刷新使用独立随机流，续玩结果不变', () => {
    vi.spyOn(Math, 'random').mockImplementation(() => {
      throw Error('unseeded')
    })
    const day = '2026-12-28'
    const s = startDailyChallenge(LANDSCAPE, day)
    startLevel(s, 6)
    s.phase = 'levelClear'
    s.money = 10000
    enterShop(s)
    const other = restoreStateFromSnapshot(parseDailySnapshot(createDailySnapshot(s))!)
    other.dailyDay = day
    for (const state of [s, other]) {
      expect(rerollPerks(state)).toBe(true)
      expect(pickPerk(state, state.perkChoices[0])).toBe(true)
      expect(rerollShop(state)).toBe(true)
    }
    expect(other.offers).toEqual(s.offers)
    const expected = generateShopOffers(6, randomStream('daily:2026-12-28:L6:shop_reroll:1'))
    expect(s.offers.map((o) => o.id)).toEqual(expected.map((o) => o.id))
    expect(other.shopPerkOffer).toEqual(s.shopPerkOffer)
    expect(other.offeredContract).toBe(s.offeredContract)
    expect(other.money).toBe(s.money)
  })

  it('天赋售罄或余额不足不收费，协同只觉醒一次', () => {
    const s = play(3)
    s.phase = 'perkPick'
    s.money = 10000
    s.perks = Object.fromEntries(Object.entries(PERKS).map(([id, p]) => [id, p.max]))
    expect(rerollPerks(s)).toBe(false)
    expect(s.money).toBe(10000)
    s.perks = { turbo_winch: 1 }
    s.phase = 'levelClear'
    enterShop(s, () => 0)
    pickPerk(s, 'laser_sight', () => 0)
    s.shopPerkOffer = { id: 'magnet_claw', price: 950, bought: false }
    s.money = 949
    expect(buyShopPerk(s)).toBe(false)
    s.money++
    expect(buyShopPerk(s)).toBe(true)
    expect(s.money).toBe(0)
    expect(s.newlyAwakenedSynergies).toEqual(['electro_storm'])
    expect(s.sounds.slice(-2)).toEqual(['synergyAwaken', 'purchase'])
    const loaded = reload(s)
    loaded.money = 10000
    expect(buyShopPerk(loaded)).toBe(false)
    expect(loaded.perks.magnet_claw).toBe(1)
  })

  it('护盾和赏金券随存档带入下一关，只生效一次', () => {
    const s = play(2)
    s.phase = 'levelClear'
    s.money = 10000
    enterShop(s, () => 0)
    pickPerk(s, 'laser_sight', () => 0.999)
    for (const id of ['combo_shield', 'bounty_voucher'] as const) {
      expect(buyShopItem(s, id)).toBe(true)
      expect(buyShopItem(s, id)).toBe(false)
    }
    const loaded = reload(s)
    advanceFromShop(loaded)
    tickGame(loaded, 2)
    loaded.levelEvent = 'none'
    loaded.biome = 'gold_valley'
    expect(loaded).toMatchObject({ comboShieldCharges: 2, bountyVoucherActive: true })
    const before = loaded.money
    deliver(loaded, 'gold_small')
    expect(loaded.money - before).toBe(134)
    loaded.money = loaded.target
    tickGame(loaded, 0.01)
    expect(loaded).toMatchObject({ comboShieldCharges: 0, bountyVoucherActive: false })
  })
})

describe('深矿危险与精准命中', () => {
  it('双端每日地图的危险矿数量、类型与位置可复现', () => {
    for (const world of [LANDSCAPE, PORTRAIT]) {
      const s = startDailyChallenge(world, '2026-12-28')
      for (let level = 1; level <= 45; level++) {
        startLevel(s, level)
        const hazards = s.items.filter((i) => i.kind === 'jammer_ore' || i.kind === 'cursed_rock')
        if (level < 6 || s.levelEvent === 'treasure_bonus') expect(hazards).toHaveLength(0)
        else if (level < 10) expect(hazards).toHaveLength(1)
        else {
          expect(new Set(hazards.map((i) => i.kind)).size).toBe(2)
          expect(hazards.length).toBeLessThanOrEqual(3)
        }
        expect(s.jammerActive).toBe(hazards.some((i) => i.kind === 'jammer_ore'))
        for (const h of hazards) {
          expect(h.x - h.radius).toBeGreaterThan(0)
          expect(h.x + h.radius).toBeLessThan(world.width)
          expect(h.y - h.radius).toBeGreaterThan(world.surface)
          expect(h.y + h.radius).toBeLessThan(world.bottom)
          expect(
            s.items.every((i) => i === h || Math.hypot(i.x - h.x, i.y - h.y) > i.radius + h.radius),
          ).toBe(true)
        }
      }
    }
  })

  it('护盾分别抵消普通断连、空钩与诅咒，耗尽后扣时扣能量', () => {
    const s = play()
    s.combo = s.maxCombo = 3
    s.ultimateCharge = 30
    s.comboShieldCharges = 3
    deliver(s, 'rock_small')
    shoot(s)
    updateHookMovement(s, 2, s.world)
    deliver(s, 'cursed_rock')
    expect(s).toMatchObject({ comboShieldCharges: 0, combo: 3, timeLeft: 60, ultimateCharge: 30 })
    expect(s.sounds.filter((x) => x === 'shieldBlock')).toHaveLength(3)
    deliver(s, 'cursed_rock')
    expect(s).toMatchObject({ combo: 0, timeLeft: 56, ultimateCharge: 10, money: 40 })
    expect(s.sounds).toContain('curse')
    shoot(s)
    expect(s.timeLeft).toBe(54)
    updateHookMovement(s, 2, s.world)
    s.ultimateRemaining = 2
    shoot(s)
    expect(s.timeLeft).toBe(54)
  })

  it('黑岩不阻止结算，永动狂热穿透，爆破不触发诅咒', () => {
    const s = play()
    s.perks = { combo_master: 1, fever_extend: 1 }
    s.feverRemaining = 3
    s.items = [makeItem('cursed_rock', 480, 250), makeItem('gold_small', 480, 400)]
    shoot(s)
    expect(s.hook.grabbedItem).toBe(s.items[1])
    updateHookMovement(s, 2, s.world)
    s.money = s.target
    tickGame(s, 0.01)
    expect(s.phase).toBe('levelClear')
    for (const mode of ['dynamite', 'tnt', 'seismic_blast']) {
      const state = play()
      state.items = [makeItem('cursed_rock', 480, 300)]
      if (mode === 'dynamite') {
        shoot(state)
        expect(useDynamite(state)).toBe(true)
      } else if (mode === 'tnt') triggerTntExplosion(state, makeItem('tnt', 485, 305))
      else {
        state.minerId = 'demolitionist'
        state.ultimateCharge = 100
        expect(castUltimate(state)).toBe(true)
      }
      expect(state.items[0].active).toBe(false)
      expect(state.sounds).not.toContain('curse')
      expect(state).toMatchObject({ money: 0, timeLeft: 60 })
    }
  })

  it('干扰加速摆钩并减半磁吸，抓走最后一颗立即恢复，存档重新推导', () => {
    const s = play()
    s.perks.magnet_claw = 1
    s.items = [makeItem('jammer_ore', 300, 360), makeItem('gold_small', 520, 300)]
    updateHookMovement(s, 0.2, s.world)
    expect(s.hook.angle).toBeCloseTo(Math.PI / 2 + 0.25 * s.world.swingSpeed)
    s.hook.angle = Math.PI / 2
    shoot(s)
    updateHookMovement(s, 2, s.world)
    expect(s.money).toBe(0)
    const snap = createSnapshotFromState(s, 1)
    snap.jammerActive = false
    expect(restoreStateFromSnapshot(parseSnapshot(snap, 1)!).jammerActive).toBe(true)
    triggerTntExplosion(s, makeItem('tnt', 300, 350))
    expect(s.jammerActive).toBe(false)
    shoot(s)
    updateHookMovement(s, 2, s.world)
    expect(s.money).toBe(99)
    const ore = play()
    deliver(ore, 'jammer_ore')
    expect(ore).toMatchObject({ jammerActive: false, money: 364, ultimateCharge: 64 })
    expect(ore.popups.some((p) => p.text.includes('干扰解除'))).toBe(true)
  })

  it('跨帧按真实接触时间判定，读档保留；移动目标不限飞行时间', () => {
    for (const kind of ['diamond', 'mole_diamond'] as const) {
      const s = createInitialState(PORTRAIT)
      startLevel(s, 1)
      tickGame(s, 2)
      s.items = [makeItem(kind, 270, 800)]
      launchHook(s)
      updateHookMovement(s, 0.5, s.world)
      const loaded = reload(s)
      updateHookMovement(loaded, 1, loaded.world)
      expect(loaded.hookFlightTime).toBeGreaterThan(0.85)
      const returning = reload(loaded)
      updateHookMovement(returning, 5, returning.world)
      expect(returning.money).toBe(kind === 'diamond' ? 720 : 1120)
      expect(returning.ultimateCharge).toBe(kind === 'diamond' ? 12 : 24)
      expect(returning.sounds.includes('snipe')).toBe(kind === 'mole_diamond')
    }
  })
})

describe('首领', () => {
  it('护盾在前拦截，在后不挡核心，命中不消耗环绕石', () => {
    const s = play(20)
    const b = s.boss!
    expect(shieldStones(b)).toHaveLength(2)
    expect(shieldStones(play(40).boss!)).toHaveLength(3)
    const timeLeft = s.timeLeft
    b.orbitAngle = Math.PI / 2
    shoot(s)
    expect(s.sounds).toContain('shieldBlock')
    expect(s).toMatchObject({ money: 0, ultimateCharge: 0, timeLeft })
    expect(b.hp).toBe(b.maxHp)
    updateHookMovement(s, 2, s.world)
    b.orbitAngle = 0
    shoot(s)
    expect(b.hp).toBe(b.maxHp - 1)
    expect(b.shieldAngles).toHaveLength(2)
    expect(s.sounds).toContain('snipe')
    expect(s.ultimateCharge).toBe(30)
    expect(s.money).toBe(1008)
  })

  it('石化只在 60 Hz 步进执行，冻结和眩晕不推进，空矿池安全', () => {
    const run = (fps: number) => {
      const s = play(20)
      s.items = [
        makeItem('gold_small', 300, 300),
        makeItem('gold_medium', 400, 400),
        makeItem('gold_large', 600, 500),
      ]
      s.ultimateRemaining = 1
      updateBoss(s, 1)
      s.ultimateRemaining = 0
      s.boss!.stunTimer = 1
      updateBoss(s, 1)
      for (let n = 0; n < 8 * fps - 1; n++) updateBoss(s, 1 / fps)
      expect(s.items.every((i) => i.kind !== 'cursed_rock')).toBe(true)
      updateBoss(s, 1 / fps)
      expect(s.items.filter((i) => i.kind === 'cursed_rock')).toHaveLength(1)
      updateBoss(s, 16)
      expect(s.items.map((i) => i.kind)).toEqual(['cursed_rock', 'cursed_rock', 'gold_large'])
      return { items: s.items, boss: s.boss, popups: s.popups }
    }
    expect(run(30)).toEqual(run(60))
  })

  it('地鼠王冻结期间不偷，按最高价值抢走并只计一半赏金', () => {
    const s = play(10)
    const b = s.boss!
    b.stealCooldown = BOSS_STEP
    s.items = [makeItem('gold_small', b.x, b.y), makeItem('diamond', b.x + 100, b.y)]
    s.ultimateRemaining = 1
    tickGame(s, 1)
    expect(b.stealCooldown).toBe(BOSS_STEP)
    updateBoss(s, 0.3)
    expect(s.items.map((i) => i.active)).toEqual([true, false])
    expect(s.timeLeft).toBe(58)
    expect(b.bounty).toBe(bossRewardForLevel(10) + 360)
  })
})

it('v1 新字段有默认值，验证价格、次数、飞行计时和矿值', () => {
  const s = play(3)
  s.phase = 'levelClear'
  enterShop(s, () => 0)
  pickPerk(s, 'laser_sight', () => 0)
  const snap = createSnapshotFromState(s, 1)
  for (const patch of [
    { shopRerolls: -1 },
    { perkRerolls: 1.5 },
    { jammerActive: 0 },
    { hookFlightTime: Infinity },
    { bountyVoucherActive: '1' },
    { comboShieldCharges: -1 },
    { shopPerkOffer: { id: 'fake', price: 1000, bought: false } },
    { shopPerkOffer: { id: 'turbo_winch', price: -1, bought: false } },
    { shopPerkOffer: { id: 'laser_sight', price: 1000, bought: false } },
    { items: [{ ...snap.items[0], kind: 'cursed_rock', value: 50 }] },
  ])
    expect(parseSnapshot({ ...snap, ...patch }, 1)).toBeNull()
  expect(SHOP_ITEMS.slice(-2).map((i) => i.price)).toEqual([260, 360])
})

describe('首领与钩子同步步进', () => {
  it.each([
    [10, 'diamond'],
    [20, 'gold_small'],
  ] as const)('第 %i 关钩子先抓到 %s，下一步首领无法抢走或石化', (level, kind) => {
    const run = (fps: number) => {
      const s = play(level)
      const { x, y } = s.hook.origin
      const item = makeItem(kind, x, 350)
      s.items = [item]
      Object.assign(s.boss!, { x: x + 48, y: 350, vx: 0, stealCooldown: 2 * BOSS_STEP })
      s.hook.angle = Math.PI / 2
      launchHook(s)
      s.hook.length = item.y - y - item.radius - 9
      for (let frame = 0; frame < fps / 30; frame++) tickGame(s, 1 / fps)
      expect(s.hook.grabbedItem).toBe(item)
      expect(item.kind).toBe(kind)
      expect(s.boss!.bounty).toBe(bossRewardForLevel(level))
      return { boss: s.boss, hook: s.hook, timeLeft: s.timeLeft, hitStop: s.hitStop }
    }
    expect(run(30)).toEqual(run(60))
  })

  it('不足一步的时间跨存档保留', () => {
    const s = play(10)
    const before = s.timeLeft
    tickGame(s, 0.01)
    expect(s.timeLeft).toBe(before)
    const restored = reload(s)
    tickGame(restored, BOSS_STEP - 0.01)
    expect(restored.timeLeft).toBe(before - BOSS_STEP)
  })
})

it('仅剩的两个天赋都已展示，刷新不扣钱、不计次、不抽卡', () => {
  const s = play(3)
  s.phase = 'perkPick'
  s.money = 10000
  s.perks = Object.fromEntries(Object.entries(PERKS).map(([id, p]) => [id, p.max]))
  s.perkChoices = ['laser_sight', 'turbo_winch']
  for (const id of s.perkChoices) delete s.perks[id]
  const rng = vi.fn(() => 0)
  expect(canRerollPerks(s)).toBe(false)
  expect(rerollPerks(s, rng)).toBe(false)
  expect(rng).not.toHaveBeenCalled()
  expect(s).toMatchObject({ money: 10000, perkRerolls: 0, perkChoices: ['laser_sight', 'turbo_winch'] })
  delete s.perks.shop_vip
  expect(canRerollPerks(s)).toBe(true)
  s.phase = 'shop'
  expect(canRerollPerks(s)).toBe(false)
})

it('黑市升级贵宾立即重算在售商品和刷新费，已购一次性商品保留原价', () => {
  const s = play(3)
  s.phase = 'levelClear'
  s.levelEvent = 'black_market'
  s.money = 10000
  s.perks.shop_vip = 1
  enterShop(s, () => 0)
  pickPerk(s, 'laser_sight', () => 0)
  s.shopPerkOffer = { id: 'shop_vip', price: 500, bought: false }
  expect(buyShopItem(s, 'strength')).toBe(true)
  expect(buyShopItem(s, 'dynamite')).toBe(true)
  const oldFee = getShopRerollCost(s)
  const oldPrices = s.offers.map(o => o.price)
  const base = generateShopOffers(3, () => 0)
  s.offers[3].price = 16
  expect(buyShopPerk(s)).toBe(true)
  expect(getShopRerollCost(s)).toBeLessThan(oldFee)
  expect(s.offers.map(o => o.price)).toEqual([
    Math.round(base[0].price * 68 / 200), oldPrices[1], Math.round(base[2].price * 68 / 200), 15,
  ])
})

it('两块磁矿分别提示清理和解除，普通回收每块充能 32', () => {
  const s = play()
  s.hook.angle = Math.PI / 2
  s.items = [350, 450].map(y => makeItem('jammer_ore', s.hook.origin.x, y))
  for (const remaining of [true, false]) {
    shoot(s)
    s.hookFlightTime = 1
    updateHookMovement(s, 10, s.world)
    expect(s.jammerActive).toBe(remaining)
    expect(s.ultimateCharge).toBe(remaining ? 32 : 64)
    const messages = s.popups.map(p => p.text)
    expect(messages).toContain(remaining ? '⚡ 清理磁矿 +20大招' : '⚡ 干扰解除！')
    if (remaining) expect(messages).not.toContain('⚡ 干扰解除！')
  }
})
