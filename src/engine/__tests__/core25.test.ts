import { afterEach, describe, expect, it, vi } from 'vitest'
import { RELIC_ORDER, bossRewardForLevel } from '../../config/bosses'
import { CONTRACTS, CONTRACT_ORDER } from '../../config/contracts'
import { dailyContract, dailyEvent, dailyMiner, dailyRelicDraft } from '../../config/daily'
import { makeItem } from '../../config/items'
import { LEVELS } from '../../config/levels'
import { ULTIMATES } from '../../config/miners'
import { PERKS } from '../../config/perks'
import { SYNERGIES, SYNERGY_ORDER } from '../../config/synergies'
import { LANDSCAPE, PORTRAIT } from '../../config/world'
import type { GameState, MineItemKind, MinerId } from '../../types/game'
import {
  advanceFromShop,
  castUltimate,
  createInitialState,
  enterShop,
  pickPerk,
  pickRelic,
  remapWorld,
  signContract,
  startDailyChallenge,
  startLevel,
  startNewGame,
  tickGame,
  togglePause,
} from '../gameState'
import { launchHook, REST, triggerTntExplosion, updateHookMovement, useDynamite } from '../physics'
import {
  createDailySnapshot,
  createSnapshotFromState,
  restoreStateFromSnapshot,
} from '../saveSlots'
import { parseDailySnapshot, parseSnapshot } from '../snapshot'
import originals from './fixtures/shop-v1.json'

afterEach(() => vi.restoreAllMocks())

function playing(miner: MinerId = 'veteran', level = 1) {
  const s = createInitialState()
  startNewGame(s, () => 0, miner)
  if (level !== 1) startLevel(s, level)
  tickGame(s, 2)
  return s
}

function shoot(s: GameState) {
  s.hook.angle = Math.PI / 2
  expect(launchHook(s)).toBe(true)
  updateHookMovement(s, 2, s.world)
  expect(s.hook.state).toBe('retracting')
}

function deliver(s: GameState, kind: MineItemKind) {
  const before = s.money
  s.items = [makeItem(kind, 480, 400)]
  shoot(s)
  updateHookMovement(s, 10, s.world)
  return s.money - before
}

function reload(s: GameState) {
  const snap = createSnapshotFromState(s, 1)
  const parsed = parseSnapshot(JSON.parse(JSON.stringify(snap)), 1)!
  expect(parsed).toEqual(snap)
  return restoreStateFromSnapshot(parsed)
}

function defeat(s: GameState) {
  const hp = s.boss!.hp
  s.items = []
  for (let n = 0; n < hp; n++) {
    const b = s.boss!
    const before = s.money
    shoot(s)
    expect(s.hook.grabbedItem).toBeNull()
    expect(b.hp).toBe(hp - n - 1)
    expect(b.hitFlash).toBeGreaterThan(0)
    expect(b.stunTimer).toBeGreaterThan(0)
    expect(s.money).toBeGreaterThan(before + (b.hp ? 0 : b.bounty))
    updateHookMovement(s, 2, s.world)
    expect(s.hook.state).toBe('swinging')
  }
  expect(s).toMatchObject({ boss: null, bossDefeated: true })
}

it('契约说明写明额外分红和上限，磁暴说明包含中金块', () => {
  const vault = CONTRACTS.all_in_vault
  expect(vault.rewardTag).toContain('80%')
  expect(vault.description).toMatch(/25%.*净赚.*80%.*上限/)
  expect(ULTIMATES.magnet_pulse.description).toContain('中金块')
})

describe('矿工和协同', () => {
  it('老矿工有两颗炸药，爆破狂魔每关补一颗并打折结算', () => {
    expect(playing().dynamiteCount).toBe(2)
    const s = playing('demolitionist')
    expect(s).toMatchObject({ perks: { tnt_salvage: 1 }, dynamiteCount: 2 })
    expect(deliver(s, 'diamond')).toBe(Math.round(Math.round(720 * 0.92) * 1.4))
    startLevel(s, 2)
    expect(s.dynamiteCount).toBe(3)
  })

  it('寻宝极客替换一块石头，福袋和两种宝箱增值', () => {
    const s = playing('treasure_hunter')
    expect(s.perks.laser_sight).toBe(1)
    const rocks = (state: GameState) => state.items.filter((i) => i.kind.startsWith('rock_')).length
    expect(rocks(s)).toBe(rocks(playing()) - 1)
    for (const kind of ['frozen_chest', 'mimic_chest', 'mystery_bag'] as const) {
      const v = playing()
      s.combo = 0
      s.perks.frost_breaker = v.perks.frost_breaker = 1
      expect(deliver(s, kind)).toBeCloseTo(
        (deliver(v, kind) - (kind === 'frozen_chest' ? 100 : 0)) * 1.2 +
          (kind === 'frozen_chest' ? 100 : 0),
      )
    }
    expect(s.runChests).toBe(3)
  })

  it('闪电矿手出收钩提速，充能加快，空钩最多扣至零', () => {
    const s = playing('flash_miner')
    s.items = []
    launchHook(s)
    updateHookMovement(s, 0.1, s.world)
    expect(s.hook.length - REST).toBeCloseTo(56 * 1.2)
    updateHookMovement(s, 2, s.world)
    const length = s.hook.length
    updateHookMovement(s, 0.1, s.world)
    expect(length - s.hook.length).toBeCloseTo(87 * 1.2)
    updateHookMovement(s, 2, s.world)
    deliver(s, 'gold_small')
    expect(s.feverMeter).toBe(24)
    s.items = []
    shoot(s)
    expect(s.feverMeter).toBe(9)
    updateHookMovement(s, 1, s.world)
    shoot(s)
    expect(s.feverMeter).toBe(0)
  })

  it.each(SYNERGY_ORDER)('%s 只在首次配齐时觉醒', (id) => {
    const s = playing()
    const [first, second] = SYNERGIES[id].requires
    s.perks[first] = 1
    s.phase = 'perkPick'
    s.perkChoices = [second]
    expect(pickPerk(s, second, () => 0)).toBe(true)
    expect(s.newlyAwakenedSynergies).toEqual([id])
    expect(s.sounds).toContain('synergyAwaken')
    s.phase = 'perkPick'
    s.perkChoices = [second]
    expect(pickPerk(s, second, () => 0)).toBe(true)
    expect(s.newlyAwakenedSynergies).toEqual([])
    expect(s.sounds.filter((x) => x === 'synergyAwaken')).toHaveLength(1)
  })

  it('电磁风暴扩大至 95px 并吸附中金块', () => {
    const s = playing()
    s.perks = { magnet_claw: 1, turbo_winch: 1 }
    s.items = [makeItem('gold_medium', 575, 400), makeItem('gold_small', 576, 300)]
    shoot(s)
    updateHookMovement(s, 2, s.world)
    expect(s.magnetArcs).toHaveLength(1)
    expect(s.money).toBe(275)
    expect(s.items[1].active).toBe(true)
  })

  it('永动狂热穿过大小石头，无暴击天赋也有 15% 暴击率', () => {
    const s = playing()
    s.perks = { combo_master: 1, fever_extend: 1 }
    s.feverRemaining = s.feverDuration = 8
    s.items = [
      makeItem('rock_small', 480, 245),
      makeItem('rock_large', 480, 350),
      makeItem('diamond', 480, 480),
    ]
    vi.spyOn(Math, 'random').mockReturnValue(0.149)
    shoot(s)
    expect(s.hook.grabbedItem).toBe(s.items[2])
    updateHookMovement(s, 2, s.world)
    expect(s.money).toBe(1008 * 2 * 2)
    expect(s.items.slice(0, 2).every((i) => i.active)).toBe(true)
  })

  it('核爆在重叠范围内只发一次碎金，手动炸药也能触发', () => {
    const s = playing()
    s.perks = { tnt_salvage: 1, shop_vip: 1 }
    s.items = [
      makeItem('tnt', 200, 300),
      makeItem('tnt', 250, 300),
      makeItem('rock_small', 300, 300),
      makeItem('rock_large', 390, 300),
      makeItem('rock_small', 391, 300),
    ]
    triggerTntExplosion(s, s.items[0])
    expect(s.money).toBe(60 + 128)
    expect(s.runBlasts).toBe(2)
    expect(s.particles.filter((p) => p.type === 'shockwave')).toHaveLength(2)
    expect(s.items[4].active).toBe(true)
    s.items = [makeItem('rock_large', 480, 400), makeItem('rock_small', 610, 362)]
    shoot(s)
    expect(useDynamite(s)).toBe(true)
    expect(s.money).toBe(60 + 128 + 60)
    expect(s.runBlasts).toBe(3)
  })

  it('点金暴富只给石头额外的 35% 三倍暴击', () => {
    const s = playing()
    s.perks = { midas_touch: 1, crit_hook: 1 }
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    expect(deliver(s, 'rock_small')).toBe(88 * 3)
    expect(s.popups.some((x) => x.text === '点金暴击 ×3!')).toBe(true)
    expect(deliver(s, 'diamond')).toBe(1008)
    expect(s.ultimateCharge).toBe(24)
  })
})

describe('首领与遗物', () => {
  it.each([10, 20])('第 %i 关首领可连钩击败，遗物先于天赋且只发一次', (level) => {
    const s = playing('veteran', level)
    expect(s.levelEvent).toBe('none')
    expect(s.boss!.kind).toBe(level === 10 ? 'mole_king' : 'lava_core_boss')
    expect(s.boss!.bounty).toBe(bossRewardForLevel(level))
    const hp = s.boss!.hp
    defeat(s)
    expect(s.ultimateCharge).toBe(Math.min(100, 30 * hp))
    expect(s.earned).toBe(s.money)
    expect(s.bossesDefeatedCount).toBe(1)
    expect(s.sounds.filter((x) => x === 'bossHit')).toHaveLength(hp)
    expect(s.sounds).toContain('bossDefeat')
    expect(s.shake).toBeGreaterThan(0)
    s.money = s.target
    tickGame(s, 0.01)
    enterShop(s)
    expect(s.phase).toBe('relicPick')
    expect(s.relicChoices).toEqual(RELIC_ORDER)
    const loaded = reload(s)
    expect(pickRelic(loaded, 'chrono_prism')).toBe(true)
    expect(pickRelic(loaded, 'chrono_prism')).toBe(false)
    expect(loaded).toMatchObject({
      phase: 'perkPick',
      relics: { chrono_prism: 1 },
      bossDefeated: false,
      relicChoices: [],
    })
    expect(loaded.sounds).toContain('relicPick')
  })

  it('地鼠王眩晕、反弹和偷金在 30 与 60 FPS 下运行 30 秒完全一致', () => {
    const run = (fps: number) => {
      const s = playing('veteran', 10)
      const boss = s.boss!
      boss.stunTimer = 0.375
      s.items = [110, 280, 490, 680, 820].map(x => makeItem('gold_small', x, boss.y))
      for (let i = 0; i < 30 * fps; i++) tickGame(s, 1 / fps)
      expect(boss.bounty).toBeGreaterThan(bossRewardForLevel(10))
      return { boss, items: s.items }
    }
    expect(run(30)).toEqual(run(60))
  })

  it('Boss 半步进度可续存，旧档缺省为零，拒绝越界余量', () => {
    const s = playing('veteran', 10)
    tickGame(s, 1 / 120)
    const loaded = reload(s)
    togglePause(loaded)
    tickGame(loaded, 1 / 120)
    const reference = playing('veteran', 10)
    tickGame(reference, 1 / 60)
    expect(loaded.boss).toEqual(reference.boss)
    const snap = createSnapshotFromState(s, 1)
    delete snap.boss!.stepRemainder
    expect(parseSnapshot(snap, 1)?.boss?.stepRemainder).toBe(0)
    for (const value of [-1, 1 / 60, NaN]) {
      snap.boss!.stepRemainder = value
      expect(parseSnapshot(snap, 1)).toBeNull()
    }
  })

  it('地鼠王偷吃价值最高的钻石并扣时，炸药命中会打断移动', () => {
    const s = playing('veteran', 10)
    const boss = s.boss!
    boss.stealCooldown = 0
    s.items = [
      makeItem('gold_large', 110, boss.y),
      makeItem('gold_small', boss.x + 60, boss.y),
      makeItem('diamond', boss.x, boss.y),
    ]
    tickGame(s, 0.2)
    expect(boss.bounty).toBe(bossRewardForLevel(10) + 360)
    expect(s.timeLeft).toBeCloseTo(57.8)
    expect(s.items.map((i) => i.active)).toEqual([true, true, false])
    s.items = [makeItem('rock_small', 480, boss.y - 80)]
    shoot(s)
    expect(useDynamite(s)).toBe(true)
    expect(boss.hp).toBe(2)
    const x = boss.x
    tickGame(s, 0.2)
    expect(boss.x).toBe(x)
    expect(s.phase).toBe('playing')
  })

  it('熔岩核心移动旋转，旋转屏幕后仍在界内，超时达标直接选天赋', () => {
    const s = playing('veteran', 20)
    const b = s.boss!
    tickGame(s, 0.5)
    expect(b.orbitAngle).toBeGreaterThan(0)
    expect(b.x).toBeGreaterThan(480)
    const x = b.x
    remapWorld(s, PORTRAIT)
    expect(b.x).toBeCloseTo((x * PORTRAIT.width) / LANDSCAPE.width)
    expect(b.y + b.radius).toBeLessThan(PORTRAIT.bottom)
    s.money = s.target
    tickGame(s, s.timeLeft)
    enterShop(s)
    expect(s).toMatchObject({
      phase: 'perkPick',
      bossDefeated: false,
      bossesDefeatedCount: 0,
      earned: 0,
    })
  })

  it('跳过满级遗物和满级天赋', () => {
    const s = playing('veteran', 10)
    defeat(s)
    s.relics = { dragon_drill: 10, midas_crown: 10 }
    s.perks = Object.fromEntries(Object.entries(PERKS).map(([k, v]) => [k, v.max]))
    s.phase = 'levelClear'
    enterShop(s)
    expect(s.relicChoices).toEqual(['chrono_prism'])
    expect(pickRelic(s, 'midas_crown')).toBe(false)
    expect(pickRelic(s, 'chrono_prism')).toBe(true)
    expect(s.phase).toBe('shop')
    s.phase = 'levelClear'
    s.bossDefeated = true
    s.relics.chrono_prism = 10
    enterShop(s)
    expect(s.phase).toBe('shop')
  })

  it('龙息钻头增值减阻，满级重物速度仍有上限', () => {
    const travel = [0, 1, 10].map((stacks) => {
      const s = playing()
      s.relics.dragon_drill = stacks
      s.items = [makeItem('gold_large', 480, 480)]
      shoot(s)
      const before = s.hook.length
      updateHookMovement(s, 0.1, s.world)
      const distance = before - s.hook.length
      updateHookMovement(s, 10, s.world)
      expect(s.money).toBe(Math.round(605 * (1 + 0.3 * stacks) + 1e-8))
      return distance
    })
    expect(travel[1]).toBeGreaterThan(travel[0])
    expect(travel[2]).toBeCloseTo(49)
  })

  it('棱镜加时并增强狂热、大招充能，王冠提高连击上限和暴击倍率', () => {
    const s = playing()
    s.relics = { chrono_prism: 2, midas_crown: 2 }
    startLevel(s, 1)
    tickGame(s, 2)
    expect(reload(s).timeLeft).toBe(80)
    s.combo = 10
    s.perks.crit_hook = 1
    vi.spyOn(Math, 'random').mockReturnValue(0)
    expect(deliver(s, 'diamond')).toBe(Math.round(720 * 2.6 * 3 * 1.4))
    expect(s.feverMeter).toBe(32)
    expect(s.ultimateCharge).toBeCloseTo((12 + 15) * 2 * 1.6)
    s.feverMeter = 95
    s.ultimateCharge = 0
    deliver(s, 'diamond')
    expect(s.ultimateCharge).toBe(100)
    expect(s.runFevers).toBe(1)
    startLevel(s, 2)
    expect(s.ultimateCharge).toBe(100)
  })
})

describe('黑市契约', () => {
  it.each(CONTRACT_ORDER)('%s 只生效一关，读档不能重复签约或结算', (id) => {
    const s = playing()
    expect(signContract(s)).toBe(false)
    s.phase = 'levelClear'
    enterShop(s, () => 0)
    pickPerk(s, 'laser_sight', () => CONTRACT_ORDER.indexOf(id) / 4)
    expect(reload(s).offeredContract).toBe(id)
    expect(signContract(s)).toBe(true)
    expect(s.sounds).toContain('contractSign')
    const loaded = reload(s)
    expect(signContract(loaded)).toBe(false)
    advanceFromShop(loaded)
    expect(loaded.activeContract).toBe(id)
    tickGame(loaded, 2)
    loaded.money = loaded.target
    tickGame(loaded, loaded.timeLeft)
    tickGame(loaded, 1)
    expect(loaded).toMatchObject({
      phase: 'levelClear',
      activeContract: null,
      contractsClearedCount: 1,
    })
    startLevel(loaded, 3)
    expect(loaded.activeContract).toBeNull()
  })

  it('贪婪契约扣 12 秒，失败不计数', () => {
    const s = playing()
    s.activeContract = 'greed_pact'
    startLevel(s, 1)
    tickGame(s, 2)
    expect(s.timeLeft).toBe(48)
    expect(deliver(s, 'gold_medium')).toBe(Math.round(275 * 1.65))
    tickGame(s, s.timeLeft)
    expect(s).toMatchObject({ phase: 'gameOver', activeContract: null, contractsClearedCount: 0 })
  })

  it('玻璃重钩提高暴击，空钩清零', () => {
    const s = playing()
    s.activeContract = 'glass_hook'
    vi.spyOn(Math, 'random').mockReturnValue(0.349)
    expect(deliver(s, 'diamond')).toBe(2016)
    shoot(s)
    expect(s).toMatchObject({ combo: 0, feverMeter: 0 })
  })

  it('极速甩钩加快摆速并额外增加连击和狂热', () => {
    const s = playing()
    s.activeContract = 'hyper_swing'
    tickGame(s, 0.1)
    expect(s.hook.angle - Math.PI / 2).toBeCloseTo(0.145 * s.world.swingSpeed)
    deliver(s, 'gold_medium')
    expect(s).toMatchObject({ combo: 2, maxCombo: 2, feverMeter: 45 })
  })

  it.each([2000, 100000])('孤注一掷按本关净赚 %i 结算且封顶', (profit) => {
    const s = playing()
    s.money = 5000
    s.activeContract = 'all_in_vault'
    startLevel(s, 2)
    expect(s.target).toBe(5000 + Math.round(LEVELS[1].targetDelta * 1.25))
    tickGame(s, 2)
    s.money += profit
    tickGame(s, s.timeLeft)
    expect(s.earned).toBe(Math.min(18000, profit * 0.8))
    expect(s.money).toBe(5000 + profit + s.earned)
    expect(s.popups.some((p) => p.text.includes('契约分红'))).toBe(true)
  })
})

describe('主动大招和持久化', () => {
  it('时空冻结跨暂停、读档和最后半帧，冻结时钩速乘 1.5', () => {
    const s = playing('veteran', 20)
    s.items = [makeItem('mole', 200, 400)]
    s.activeContract = 'hyper_swing'
    expect(castUltimate(s)).toBe(false)
    s.ultimateCharge = 100
    expect(castUltimate(s)).toBe(true)
    expect(s).toMatchObject({
      ultimateRemaining: 5,
      ultimateDuration: 5,
      ultimateFlash: 0.7,
      ultimateCharge: 0,
    })
    expect(s.sounds).toContain('ultimateCast')
    s.ultimateCharge = 100
    expect(castUltimate(s)).toBe(false)
    launchHook(s)
    tickGame(s, 0.1)
    expect(s.hook.length).toBeCloseTo(REST + 84)
    togglePause(s)
    tickGame(s, 500)
    expect(castUltimate(s)).toBe(false)
    const loaded = reload(s)
    expect(loaded.ultimateRemaining).toBeCloseTo(4.9)
    expect(loaded.activeContract).toBe('hyper_swing')
    expect(loaded.boss).toEqual(s.boss)
    togglePause(loaded)
    loaded.hook.state = 'swinging'
    tickGame(loaded, 4.5)
    expect(loaded.boss).toEqual(s.boss)
    expect(loaded.items[0].x).toBe(200)
    expect(loaded.timeLeft).toBe(s.timeLeft)
    tickGame(loaded, 0.6)
    expect(loaded.timeLeft).toBeCloseTo(s.timeLeft - 0.2)
    expect(loaded.items[0].x).toBeCloseTo(200 + 53 * 0.2)
    expect(loaded.boss!.orbitAngle).toBeCloseTo(0.34)
  })

  it('磁暴只收锚点和钩尖 240px 范围内的指定矿物', () => {
    const s = playing('treasure_hunter')
    s.ultimateCharge = 100
    s.hook.length = 400
    s.items = [
      makeItem('gold_medium', 480, 175),
      makeItem('gold_small', 720, 532),
      makeItem('diamond', 500, 530),
      makeItem('mystery_bag', 490, 520),
      makeItem('tnt', 480, 532),
      makeItem('rock_small', 480, 532),
      makeItem('gold_large', 510, 532),
      makeItem('diamond', 721, 532),
      makeItem('diamond', 480, 532),
    ]
    s.hook.grabbedItem = s.items[8]
    expect(castUltimate(s)).toBe(true)
    expect(s.items.map((i) => i.active)).toEqual([
      false,
      false,
      false,
      false,
      true,
      true,
      true,
      true,
      true,
    ])
    expect(s.magnetArcs).toHaveLength(4)
    expect(s).toMatchObject({ runChests: 1, collected: 4 })
    expect(s.money).toBeGreaterThan(1000)
  })

  it('震荡碎岩破冰、按原价收石、伤害首领且保留 TNT', () => {
    const s = playing('demolitionist', 10)
    s.perks.shop_vip = 1
    s.ultimateCharge = 100
    s.items = [
      makeItem('rock_small', 100, 200),
      makeItem('rock_large', 800, 500),
      makeItem('frozen_chest', 300, 400),
      makeItem('tnt', 200, 300),
    ]
    expect(castUltimate(s)).toBe(true)
    expect(s.boss!.hp).toBe(2)
    expect(s.money).toBe(40 + 85 + 250)
    expect(s.items.map((i) => i.active)).toEqual([false, false, true, true])
    expect(s.items[2].iceIntact).toBe(false)
    expect(reload(s).boss).toEqual(s.boss)
  })

  it('v1 原档保留余额和库存，新增字段不要求旧玩家补填', () => {
    for (const slot of [1, 2] as const) {
      const old = originals[slot - 1]
      const s = restoreStateFromSnapshot(parseSnapshot(old, slot)!)
      expect(s).toMatchObject({
        money: old.score,
        dynamiteCount: old.dynamiteCount,
        minerId: 'veteran',
        relics: {},
        relicChoices: [],
        activeContract: null,
        offeredContract: null,
        ultimateCharge: 0,
        ultimateRemaining: 0,
        ultimateDuration: 0,
        boss: null,
        bossDefeated: false,
        bossesDefeatedCount: 0,
        contractsClearedCount: 0,
        runFevers: 0,
        runChests: 0,
        runBlasts: 0,
      })
    }
  })

  it('拒绝伪造状态，剔除未知字段，不共享护盾数组', () => {
    const s = playing('veteran', 20)
    const snap = createSnapshotFromState(s, 1)
    for (const patch of [
      { minerId: 'constructor' },
      { relics: { dragon_drill: 11 } },
      { relics: { bad: 1 } },
      { relicChoices: ['chrono_prism'] },
      { activeContract: 'unknown' },
      { offeredContract: 'unknown' },
      { ultimateCharge: 101 },
      { ultimateRemaining: 6 },
      { ultimateDuration: -1 },
      { runBlasts: 1.5 },
      { runChests: -1 },
      { runFevers: Infinity },
      { bossesDefeatedCount: -1 },
      { contractsClearedCount: -1 },
      { bossDefeated: true },
      { boss: { ...snap.boss, hp: 8 } },
      { boss: { ...snap.boss, kind: 'bad' } },
      { boss: { ...snap.boss, x: -1 } },
      { boss: { ...snap.boss, shieldAngles: [NaN] } },
    ])
      expect(parseSnapshot({ ...snap, ...patch }, 1)).toBeNull()
    const parsed = parseSnapshot({ ...snap, boss: { ...snap.boss, junk: 'x' } }, 1)!
    expect(parsed.boss).not.toHaveProperty('junk')
    parsed.boss!.shieldAngles.length = 0
    expect(s.boss!.shieldAngles).toHaveLength(2)
    expect(snap.boss!.shieldAngles).toHaveLength(2)
  })

  it('每日挑战 1 至 25 关禁用 Math.random，地图、首领、遗物、契约及读档一致', () => {
    const random = vi.spyOn(Math, 'random').mockImplementation(() => {
      throw Error('unseeded')
    })
    const day = '2026-12-24'
    const a = startDailyChallenge(LANDSCAPE, day)
    const b = startDailyChallenge(LANDSCAPE, day)
    expect(a.minerId).toBe(dailyMiner(day))
    expect(a.minerId).toBe('treasure_hunter')
    expect(dailyContract(day, 1)).toBeNull()
    for (let level = 1; level <= 25; level++) {
      expect(a.level).toBe(level)
      expect(a.items).toEqual(b.items)
      expect(a.levelEvent).toBe(dailyEvent(day, level))
      if (level % 5 === 0) expect(a.levelEvent).toBe(level % 10 === 0 ? 'none' : 'treasure_bonus')
      for (const s of [a, b]) {
        tickGame(s, 2)
        if (level % 10 === 0) defeat(s)
        s.money = Math.max(s.money, s.target)
        tickGame(s, s.timeLeft)
        enterShop(s)
        if (level % 10 === 0) {
          expect(s.relicChoices).toEqual(dailyRelicDraft(day, level))
          expect(parseDailySnapshot(createDailySnapshot(s))?.phase).toBe('relicPick')
          expect(pickRelic(s, s.relicChoices[0])).toBe(true)
        }
        expect(pickPerk(s, s.perkChoices[0])).toBe(true)
        expect(s.offeredContract).toBe(dailyContract(day, level + 1))
        expect(signContract(s)).toBe(true)
        expect(parseDailySnapshot(createDailySnapshot(s))?.activeContract).toBe(s.activeContract)
      }
      expect(a.offers).toEqual(b.offers)
      expect(a.relics).toEqual(b.relics)
      expect(a.perks).toEqual(b.perks)
      advanceFromShop(a)
      advanceFromShop(b)
    }
    expect(a.bossesDefeatedCount).toBe(2)
    expect(a.contractsClearedCount).toBe(24)
    expect(random).not.toHaveBeenCalled()
  })
})
