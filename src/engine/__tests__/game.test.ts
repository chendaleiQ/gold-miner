import { afterEach, describe, expect, it, vi } from 'vitest'
import { LEVEL_EVENTS } from '../../config/biomes'
import { makeItem, SHOP_ITEMS } from '../../config/items'
import { LANDSCAPE, PORTRAIT, patrolBounds, viewportWorld } from '../../config/world'
import { calculateLevelPotentialValue, generateEndlessLevel, LEVELS } from '../../config/levels'
import type { GameState, LevelEvent, MineItemKind } from '../../types/game'
import {
  advanceFromShop,
  buyShopItem,
  createInitialState,
  enterShop,
  pickPerk,
  generateShopOffers,
  loadHighScore,
  remapWorld,
  saveHighScore,
  startLevel,
  startNewGame,
  tickGame,
  togglePause,
} from '../gameState'
import {
  launchHook,
  MAX_ANGLE,
  MIN_ANGLE,
  REST,
  tip,
  triggerTntExplosion,
  updateHookMovement,
  updateHookPendulum,
  updateMovingItems,
  useDynamite,
  WORLD,
} from '../physics'

function playing() {
  const s = createInitialState()
  startNewGame(s, () => 0)
  tickGame(s, 2)
  return s
}
function grab(kind: MineItemKind) {
  const s = playing()
  s.items = [makeItem(kind, 480, 380)]
  launchHook(s)
  updateHookMovement(s, 1, WORLD)
  return s
}
function deliver(s: GameState) {
  updateHookMovement(s, 10, WORLD)
  return s.money
}

describe('摆钩与碰撞', () => {
  it('连续反射不越过角度限制', () => {
    const { hook } = playing()
    const angles = []
    for (let i = 0; i < 1500; i++) {
      updateHookPendulum(hook, i % 2 ? 0.05 : 0.012)
      angles.push(hook.angle)
    }
    expect(Math.min(...angles)).toBeGreaterThanOrEqual(MIN_ANGLE)
    expect(Math.max(...angles)).toBeLessThanOrEqual(MAX_ANGLE)
    const halfSwing = (MAX_ANGLE - MIN_ANGLE) / 1.31
    hook.angle = MIN_ANGLE
    hook.direction = 1
    updateHookPendulum(hook, halfSwing)
    expect(hook.angle).toBeCloseTo(MAX_ANGLE, 9)
    updateHookPendulum(hook, halfSwing)
    expect(hook.angle).toBeCloseTo(MIN_ANGLE, 9)
  })
  it.each([
    [MIN_ANGLE, 'x', 960],
    [MAX_ANGLE, 'x', 0],
    [Math.PI / 2, 'y', 640],
  ] as const)('以角度 %f 出钩后在 %s 边界折返', (angle, axis, limit) => {
    const s = playing()
    s.items = []
    s.hook.angle = angle
    expect(s.hook.state).toBe('swinging')
    expect(launchHook(s)).toBe(true)
    expect(launchHook(s)).toBe(false)
    expect(s.hook.state).toBe('extending')
    updateHookMovement(s, 2, WORLD)
    expect(s.hook.state).toBe('retracting')
    expect(tip(s.hook)[axis]).toBeCloseTo(limit)
    expect(deliver(s)).toBe(0)
    expect(s.hook.state).toBe('swinging')
    expect(s.hook.length).toBe(REST)
  })
  it('大步长仅抓最近物品，交付一次', () => {
    const s = playing()
    s.items = [makeItem('gold_large', 480, 540), makeItem('diamond', 481, 301)]
    launchHook(s)
    updateHookMovement(s, 1, WORLD)
    expect(s.hook.grabbedItem).toBe(s.items[1])
    expect(s.items[1].active).toBe(false)
    expect(s.money).toBe(0)
    expect(deliver(s)).toBe(1008)
    expect(s.hook.grabbedItem).toBeNull()
    expect(deliver(s)).toBe(1008)
    expect(s.collected).toBe(1)
  })
  it('重物减速，大力药水加快重物回收', () => {
    function distance(k: MineItemKind, power = false) {
      const s = grab(k)
      s.upgrades.strength = power
      const before = s.hook.length
      updateHookMovement(s, 0.1, WORLD)
      return before - s.hook.length
    }
    expect(distance('rock_large')).toBeLessThan(distance('gold_small'))
    expect(distance('rock_large', true)).toBeGreaterThan(distance('rock_large') * 2)
  })
  it.each(['mole', 'mole_diamond'] as const)('%s 被抓后停止巡逻并保留朝向', (kind) => {
    const s = playing()
    const mole = makeItem(kind, 480, 380)
    mole.vx *= -1
    s.items = [mole]
    launchHook(s)
    updateHookMovement(s, 1, WORLD)
    expect(s.hook.grabbedItem).toBe(mole)
    const x = mole.x
    updateMovingItems(s.items, 1, WORLD)
    expect(mole.active).toBe(false)
    expect(mole.x).toBe(x)
    expect(mole.vx).toBeLessThan(0)
  })
  it('地鼠不会越过左右边界或巡逻范围', () => {
    const items = [makeItem('mole', 21, 200), makeItem('mole_diamond', 936, 320)]
    items[0].vx = -53
    updateMovingItems(items, 1, WORLD)
    expect(items.map((i) => i.x)).toEqual([18, 940])
    expect(items.map((i) => i.vx)).toEqual([53, -73])
    updateMovingItems(items, 3, WORLD)
    expect(items.map((i) => i.x)).toEqual([116, 841])
  })
})

describe('收入与商店', () => {
  it.each(['rock_small', 'rock_large', 'diamond', 'mole_diamond'] as const)(
    '正确计算 %s 的道具加成',
    (k) => {
      const s = grab(k)
      s.upgrades.rock_book = s.upgrades.diamond_polish = true
      expect(deliver(s)).toBe(s.items[0].value * (k.startsWith('rock') ? 3 : 2.1))
    },
  )
  it('幸运草提高大力概率及奖金，已有大力时改发现金', () => {
    const plain = grab('mystery_bag'),
      lucky = grab('mystery_bag')
    lucky.upgrades.clover = true
    expect(deliver(plain)).toBe(100)
    expect(deliver(lucky)).toBe(0)
    expect(lucky.upgrades.strength).toBe(true)
    const cash = grab('mystery_bag')
    cash.upgrades.clover = cash.upgrades.strength = true
    expect(deliver(cash)).toBeGreaterThan(plain.money)
  })
  it('集齐三种样本加奖并清空进度', () => {
    const s = grab('gold_medium')
    s.survey = 6
    expect(deliver(s)).toBe(275 + 250)
    expect(s.survey).toBe(0)
  })
  it('商店按关卡调整价格，固定提供炸药且不重复', () => {
    const a = generateShopOffers(1, () => 0.5),
      b = generateShopOffers(9, () => 0.5)
    expect(a[0].id).toBe('dynamite')
    expect(new Set(a.map((o) => o.id)).size).toBe(4)
    expect(a[0].price).toBeLessThan(b[0].price)
  })
  it('拒绝场外购买、缺货、余额不足和重复购买，炸药可多次购买', () => {
    const s = playing()
    s.money = 2000
    expect(buyShopItem(s, 'strength')).toBe(false)
    s.phase = 'levelClear'
    enterShop(s, () => 0)
    pickPerk(s, s.perkChoices[0], () => 0)
    expect(buyShopItem(s, 'diamond_polish')).toBe(false)
    const price = s.offers[1].price
    expect(buyShopItem(s, 'strength')).toBe(true)
    expect(buyShopItem(s, 'strength')).toBe(false)
    expect(s.money).toBe(2000 - price)
    expect(buyShopItem(s, 'dynamite')).toBe(true)
    expect(buyShopItem(s, 'dynamite')).toBe(true)
    expect(s.dynamiteCount).toBe(4)
    s.money = 1
    expect(buyShopItem(s, 'rock_book')).toBe(false)
    expect(s.money).toBe(1)
  })
  it('增益仅在下一关生效，炸药和余款跨关保留', () => {
    const s = playing()
    s.phase = 'levelClear'
    enterShop(s)
    pickPerk(s, s.perkChoices[0])
    s.offers = SHOP_ITEMS
    s.money = 3000
    for (const item of s.offers) buyShopItem(s, item.id)
    const balance = s.money
    advanceFromShop(s)
    expect(s.level).toBe(2)
    expect(s.target).toBe(balance + LEVELS[1].targetDelta)
    expect(Object.values(s.upgrades).every(Boolean)).toBe(true)
    s.phase = 'levelClear'
    enterShop(s)
    pickPerk(s, s.perkChoices[0])
    expect(Object.values(s.upgrades).some(Boolean)).toBe(false)
    advanceFromShop(s)
    expect(s.dynamiteCount).toBe(3)
    expect(s.money).toBe(balance)
  })
})

describe('爆炸', () => {
  it('连续引爆相邻火药桶，每桶只爆一次，远处物品保留', () => {
    const s = playing()
    const t = makeItem('tnt', 130, 300)
    s.items = [
      t,
      makeItem('tnt', 220, 300),
      makeItem('tnt', 310, 300),
      makeItem('gold_large', 389, 300),
      makeItem('diamond', 600, 300),
    ]
    triggerTntExplosion(s, t)
    triggerTntExplosion(s, t)
    expect(s.items.map((i) => i.active)).toEqual([false, false, false, false, true])
    expect(s.popups).toHaveLength(3)
    expect(s.shake).toBeGreaterThan(0)
    expect(s.particles.length).toBeGreaterThan(0)
  })
  it('钩中火药桶自动引爆并空钩折返', () => {
    const s = grab('tnt')
    expect(s.hook.state).toBe('retracting')
    expect(s.hook.grabbedItem).toBeNull()
    expect(deliver(s)).toBe(0)
    expect(s.dynamiteCount).toBe(2)
  })
  it('炸药销毁物品并加速收钩，无法重复扣除', () => {
    const s = grab('rock_large'),
      normal = grab('rock_large')
    expect(useDynamite(s)).toBe(true)
    expect(s.dynamiteCount).toBe(1)
    expect(s.hook.grabbedItem).toBeNull()
    expect(useDynamite(s)).toBe(false)
    updateHookMovement(s, 0.1, WORLD)
    updateHookMovement(normal, 0.1, WORLD)
    expect(s.hook.length).toBeLessThan(normal.hook.length)
    expect(deliver(s)).toBe(0)
    expect(s.items[0].active).toBe(false)
  })
  it('空钩、暂停或无库存时无法使用', () => {
    expect(useDynamite(playing())).toBe(false)
    const s = grab('diamond')
    togglePause(s)
    expect(useDynamite(s)).toBe(false)
    togglePause(s)
    s.dynamiteCount = 0
    expect(useDynamite(s)).toBe(false)
    expect(deliver(s)).toBe(1008)
  })
})

describe('关卡、计时与存档', () => {
  it('十张手工地图保留充裕矿值，无尽地图保留固定矿量并提高目标', () => {
    expect(LEVELS).toHaveLength(10)
    for (let level = 1; level <= 100; level++) {
      const config = LEVELS[level - 1] ?? generateEndlessLevel(level)
      expect(config.level).toBe(level)
      if (level <= 10)
        expect(calculateLevelPotentialValue(config.items)).toBeGreaterThan(config.targetDelta * 1.45)
      else expect(calculateLevelPotentialValue(config.items)).toBe(10360)
      for (const i of config.items) {
        expect(i.x - i.radius).toBeGreaterThanOrEqual(0)
        expect(i.x + i.radius).toBeLessThanOrEqual(960)
        expect(i.y + i.radius).toBeLessThanOrEqual(640)
      }
    }
    expect(generateEndlessLevel(11)).toEqual(generateEndlessLevel(11))
    expect(generateEndlessLevel(11).items).not.toEqual(generateEndlessLevel(12).items)
  })
  it('新关卡独立复制矿物数据', () => {
    const s = playing()
    s.items[0].active = false
    startLevel(s, 1)
    expect(s.items[0].active).toBe(true)
  })
  it.each(['title', 'paused', 'levelIntro', 'levelClear', 'shop', 'gameOver'] as const)(
    '%s 阶段倒计时冻结且禁止发射',
    (phase) => {
      const s = playing()
      s.phase = phase
      expect(launchHook(s)).toBe(false)
      tickGame(s, 0.05)
      expect(s.timeLeft).toBe(60)
    },
  )
  it('暂停冻结抓钩和地鼠，继续后恢复', () => {
    const s = playing()
    startLevel(s, 2)
    tickGame(s, 2)
    launchHook(s)
    togglePause(s)
    const snapshot = structuredClone(s)
    tickGame(s, 5)
    expect(s).toEqual(snapshot)
    togglePause(s)
    tickGame(s, 0.1)
    expect(s.timeLeft).toBeCloseTo(snapshot.timeLeft - 0.1)
    expect(s.hook.length).toBeGreaterThan(REST)
  })
  it('达标后可继续出钩，超额收入在倒计时结束后带入商店和下一关', () => {
    const s = playing()
    s.target = 90
    s.items = [
      makeItem('gold_small', 480, 300),
      makeItem('diamond', 480, 420),
      makeItem('rock_small', 200, 400),
    ]
    for (const money of [99, 1208]) {
      expect(launchHook(s)).toBe(true)
      tickGame(s, 1)
      tickGame(s, 2)
      expect(s.money).toBe(money)
      expect(s.phase).toBe('playing')
      expect(s.sounds).not.toContain('clear')
    }
    tickGame(s, s.timeLeft)
    expect(s.timeLeft).toBe(0)
    expect(s.phase).toBe('levelClear')
    expect(s.money).toBe(1208)
    enterShop(s)
    pickPerk(s, s.perkChoices[0])
    expect(s.phase).toBe('shop')
    expect(s.money).toBe(1208)
    advanceFromShop(s)
    expect(s.level).toBe(2)
    expect(s.money).toBe(1208)
    expect(s.earned).toBe(1208)
  })
  it('最后一件矿物收回入账后达标，提前过关', () => {
    const s = grab('diamond')
    s.target = 720
    tickGame(s, 0.01)
    expect(s.phase).toBe('playing')
    tickGame(s, 2)
    expect(s.hook.state).toBe('swinging')
    expect(s.hook.grabbedItem).toBeNull()
    expect(s.money).toBe(1008)
    expect(s.timeLeft).toBeGreaterThan(0)
    expect(s.phase).toBe('levelClear')
  })
  it('达标后引爆最后的火药桶，等空钩返回再过关', () => {
    const s = playing()
    s.money = s.target
    s.items = [makeItem('tnt', 480, 380)]
    tickGame(s, 0.01)
    expect(launchHook(s)).toBe(true)
    tickGame(s, 1)
    expect(s.hook.state).toBe('retracting')
    expect(s.hook.grabbedItem).toBeNull()
    expect(s.phase).toBe('playing')
    tickGame(s, 1)
    expect(s.phase).toBe('levelClear')
  })
  it('矿物耗尽仍未达标则结束游戏', () => {
    const s = playing()
    s.items = []
    tickGame(s, 0.01)
    expect(s.phase).toBe('gameOver')
  })
  it('超时未达标则结束游戏', () => {
    const s = playing()
    tickGame(s, s.timeLeft)
    expect(s.timeLeft).toBe(0)
    expect(s.phase).toBe('gameOver')
  })
  afterEach(() => vi.unstubAllGlobals())
  it('存储受限或内容损坏时仍可游戏', () => {
    vi.stubGlobal('localStorage', {
      getItem() {
        throw Error()
      },
      setItem() {
        throw Error()
      },
    })
    expect(loadHighScore().score).toBe(0)
    expect(() => saveHighScore({ score: 100, level: 2 })).not.toThrow()
    vi.stubGlobal('localStorage', { getItem: () => '{broken' })
    expect(loadHighScore().score).toBe(0)
  })
  it('保存并读取最高收入', () => {
    const store = new Map()
    vi.stubGlobal('localStorage', {
      getItem: store.get.bind(store),
      setItem: store.set.bind(store),
    })
    const s = grab('diamond')
    deliver(s)
    tickGame(s, 0.05)
    expect(loadHighScore()).toEqual({ score: 1008, level: 1 })
  })
})

// Sample one sweep, then take the best available payout per second. Each
// candidate uses real collisions, moving moles, reel weight and the game clock.
function bestShot(state: GameState) {
  const aiming = structuredClone(state)
  let best = state
  let rate = 0
  for (let n = 0; n < 90 && aiming.phase === 'playing'; n++) {
    const shot = structuredClone(aiming)
    launchHook(shot)
    while (shot.phase === 'playing' && shot.hook.state !== 'swinging') tickGame(shot, 0.05)
    const payout = (shot.money - state.money) / (state.timeLeft - shot.timeLeft)
    if (payout > rate) {
      rate = payout
      best = shot
    }
    tickGame(aiming, 0.05)
  }
  return best
}

// Exercise every allowed event using the public level generator, both orientations.
const maps: [number, LevelEvent][] = []
for (let level = 1; level <= 15; level++) {
  const events: LevelEvent[] =
    level === 1 || level % 10 === 0
      ? ['none']
      : level % 5 === 0
        ? ['treasure_bonus']
        : (Object.keys(LEVEL_EVENTS) as LevelEvent[]).filter((id) => id !== 'treasure_bonus')
  for (const event of events) maps.push([level, event])
}

describe.each([LANDSCAPE, PORTRAIT])('$orientation 矿场', (world) => {
  it.each(maps)('第 %i 关 %s 矿物不越界、不相撞且可限时过关', (level, event) => {
    let s = createInitialState(world)
    for (let seed = 0; seed < 256; seed++) {
      s.seed = seed
      startLevel(s, level)
      if (s.levelEvent === event) break
    }
    expect(s.levelEvent).toBe(event)
    expect(s.hook.origin).toEqual({ x: world.width / 2, y: world.surface })
    if (level <= 10) expect(calculateLevelPotentialValue(s.items)).toBeGreaterThan(s.target * 1.45)
    for (const [index, item] of s.items.entries()) {
      expect(item.y - item.radius).toBeGreaterThan(world.surface)
      expect(item.y + item.radius).toBeLessThan(world.height)
      expect(item.x - item.radius).toBeGreaterThan(0)
      expect(item.x + item.radius).toBeLessThan(world.width)
      for (const other of s.items.slice(index + 1)) {
        const dx =
          Math.abs(item.x - other.x) - (item.vx ? world.patrol : 0) - (other.vx ? world.patrol : 0)
        expect(Math.hypot(Math.max(0, dx), item.y - other.y)).toBeGreaterThan(
          item.radius + other.radius,
        )
      }
    }
    tickGame(s, 2)
    for (let i = 0; i < s.items.length && s.phase === 'playing' && s.money < s.target; i++) {
      const next = bestShot(s)
      if (next === s) break
      s = next
    }
    expect(s.money).toBeGreaterThanOrEqual(s.target)
    expect(s.timeLeft).toBeGreaterThan(0)
    tickGame(s, s.timeLeft)
    expect(s.phase).toBe('levelClear')
  })

  it('切换方向保留进度、在途抓钩和地鼠巡逻范围', () => {
    const s = createInitialState(world)
    startNewGame(s, () => 0)
    expect(s.world).toBe(world)
    startLevel(s, 12)
    tickGame(s, 2)
    s.money = s.earned = 330
    s.items[0].active = false
    s.upgrades.clover = true
    tickGame(s, 1.1)
    launchHook(s)
    tickGame(s, 0.08)
    togglePause(s)
    const before = structuredClone(s)
    const other = world === LANDSCAPE ? PORTRAIT : LANDSCAPE
    remapWorld(s, other)
    expect(s).toMatchObject({
      phase: 'paused',
      level: 12,
      money: 330,
      earned: 330,
      target: before.target,
      timeLeft: before.timeLeft,
      upgrades: before.upgrades,
      dynamiteCount: before.dynamiteCount,
    })
    expect(s.hook.state).toBe('extending')
    expect(s.hook.origin).toEqual({ x: other.width / 2, y: other.surface })
    expect(tip(s.hook).x).toBeCloseTo((tip(before.hook).x * other.width) / world.width)
    for (const [index, item] of s.items.entries()) {
      expect(item.active).toBe(before.items[index].active)
      expect(item.x - item.radius).toBeGreaterThanOrEqual(0)
      expect(item.x + item.radius).toBeLessThanOrEqual(other.width)
      expect(item.y - item.radius).toBeGreaterThan(other.surface)
      expect(item.y + item.radius).toBeLessThan(other.height)
      if (!item.vx) continue
      const { min, max } = patrolBounds(item, other)
      expect(min).toBeLessThan(max)
      expect(item.x).toBeGreaterThanOrEqual(min)
      expect(item.x).toBeLessThanOrEqual(max)
      expect(Math.sign(item.vx)).toBe(Math.sign(before.items[index].vx))
    }
    remapWorld(s, world)
    expect(s.hook.length).toBeCloseTo(before.hook.length)
    expect(s.hook.angle).toBeCloseTo(before.hook.angle)
    expect(s.items[0].active).toBe(false)
  })
})

it('旋转时保留钩上物品引用并只结算一次', () => {
  const s = grab('gold_large')
  const item = s.hook.grabbedItem
  remapWorld(s, PORTRAIT)
  expect(s.hook.grabbedItem).toBe(item)
  expect(item).toMatchObject(tip(s.hook))
  tickGame(s, 6)
  expect(s.money).toBe(605)
  expect(s.collected).toBe(1)
  expect(s.hook.grabbedItem).toBeNull()
})

it('同方向地址栏伸缩完全不修改游戏状态', () => {
  expect(viewportWorld(640, 640)).toBe(LANDSCAPE)
  const s = createInitialState(viewportWorld(375, 667))
  startNewGame(s)
  tickGame(s, 2)
  launchHook(s)
  tickGame(s, 0.2)
  const before = structuredClone(s)
  const origin = s.hook.origin
  remapWorld(s, viewportWorld(375, 600))
  expect(s.hook.origin).toBe(origin)
  expect(s).toEqual(before)
})

it('开场中断后保留剩余倒计时，继续后才开始计时', () => {
  const s = createInitialState()
  startNewGame(s)
  tickGame(s, 0.7)
  togglePause(s)
  expect(s.phase).toBe('paused')
  tickGame(s, 10)
  tickGame(s, 10)
  expect(s.introLeft).toBeCloseTo(1.1)
  expect(s.timeLeft).toBe(60)
  togglePause(s)
  tickGame(s, 1)
  expect(s.phase).toBe('levelIntro')
  tickGame(s, 0.2)
  expect(s.phase).toBe('playing')
  expect(s.timeLeft).toBe(60)
  tickGame(s, 0.1)
  expect(s.timeLeft).toBeCloseTo(59.9)
})

it('刚出钩连续横竖屏往返时钩尖位置和绳长不漂移', () => {
  const s = playing()
  s.hook.angle = MIN_ANGLE
  launchHook(s)
  tickGame(s, 0.005)
  const { length, angle } = s.hook
  const before = tip(s.hook)
  for (let i = 0; i < 20; i++) {
    remapWorld(s, PORTRAIT)
    expect(tip(s.hook).x / PORTRAIT.width).toBeCloseTo(before.x / LANDSCAPE.width, 10)
    remapWorld(s, LANDSCAPE)
    expect(s.hook.length).toBeCloseTo(length, 10)
    expect(s.hook.angle).toBeCloseTo(angle, 10)
  }
})

it.each([
  [LANDSCAPE, PORTRAIT, -440, 110],
  [LANDSCAPE, PORTRAIT, 440, 110],
  [PORTRAIT, LANDSCAPE, 0, 630],
  [PORTRAIT, LANDSCAPE, 90, 40],
] as const)('旋转后钩上的大金块完整留在矿场内（用例 %#）', (from, to, dx, dy) => {
  const s = grab('gold_large')
  remapWorld(s, from)
  const h = s.hook
  h.angle = Math.atan2(dy, dx)
  h.length = Math.hypot(dx, dy)
  const item = h.grabbedItem!
  Object.assign(item, tip(h))
  remapWorld(s, to)
  expect(item).toMatchObject(tip(h))
  expect(item.x - item.radius).toBeGreaterThan(to.left)
  expect(item.x + item.radius).toBeLessThan(to.right)
  expect(item.y - item.radius).toBeGreaterThan(to.surface)
  expect(item.y + item.radius).toBeLessThan(to.bottom)
})
