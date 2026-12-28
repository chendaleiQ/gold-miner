import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeItem } from '../../config/items'
import { dailyDraft, dailyEvent } from '../../config/daily'
import { LANDSCAPE, PORTRAIT } from '../../config/world'
import type { GameState } from '../../types/game'
import {
  DAILY_RESUME_KEY,
  clearDailyResume,
  loadDailyResume,
  restoreDailyResume,
  saveDailyResume,
} from '../dailySave'
import {
  advanceFromShop,
  buyShopItem,
  enterShop,
  pickPerk,
  startDailyChallenge,
  startLevel,
  tickGame,
  togglePause,
} from '../gameState'
import { launchHook, updateHookMovement } from '../physics'
import { SAVE_KEY, syncActiveSlot } from '../saveSlots'
import { parseSnapshot } from '../snapshot'

const day = '2026-12-28'
const store = new Map<string, string>()

beforeEach(() => {
  store.clear()
  store.set(SAVE_KEY, 'classic slots')
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  expect(store.get(SAVE_KEY)).toBe('classic slots')
})

function resume(s: GameState, world = s.world) {
  expect(saveDailyResume(s)).toBe(true)
  const record = loadDailyResume(day)!
  expect(record.day).toBe(day)
  expect(parseSnapshot(record.snapshot, 1)).toBeNull()
  const loaded = restoreDailyResume(record, world)
  expect(loaded).toMatchObject({ mode: 'daily', dailyDay: day, activeSlotId: null })
  expect(syncActiveSlot(loaded)).toBe(true)
  return loaded
}

describe('每日挑战独立暂存', () => {
  it('开场与暂停恢复时不扣倒计时，进度不占经典槽位', () => {
    const s = startDailyChallenge(LANDSCAPE, day)
    tickGame(s, 0.5)
    const intro = resume(s, PORTRAIT)
    expect(intro).toMatchObject({ phase: 'paused', resumePhase: 'levelIntro', introLeft: 1.3 })
    tickGame(intro, 500)
    expect(intro.introLeft).toBe(1.3)
    togglePause(intro)
    tickGame(intro, 2)
    tickGame(intro, 4)
    togglePause(intro)
    const paused = resume(intro)
    tickGame(paused, 15)
    expect(paused).toMatchObject({
      phase: 'paused',
      resumePhase: 'playing',
      timeLeft: s.timeLeft - 4,
    })
    clearDailyResume()
    expect(loadDailyResume(day)).toBeNull()
  })

  it('保留回钩物品引用、狂热时长、顿帧和超出排行榜分数上限的无尽进度', () => {
    const s = startDailyChallenge(LANDSCAPE, day)
    startLevel(s, 10001)
    tickGame(s, 2)
    s.items = [makeItem('diamond', 480, 400)]
    s.money = s.earned = 18_000_000
    s.perks = { fever_extend: 3, crit_hook: 3, gold_mastery: 99 }
    s.feverRemaining = 13
    s.feverDuration = 22
    launchHook(s)
    tickGame(s, 1)
    const loaded = resume(s)
    expect(loaded.hook.grabbedItem).toBe(loaded.items[0])
    expect(loaded).toMatchObject({
      phase: 'paused',
      level: 10001,
      hitStop: 0.055,
      feverDuration: 22,
    })
    tickGame(loaded, 99)
    expect(loaded.feverRemaining).toBe(s.feverRemaining)
    togglePause(loaded)
    for (const state of [s, loaded]) tickGame(state, 2)
    expect(loaded).toMatchObject({
      earned: s.earned,
      collected: 1,
      feverRemaining: s.feverRemaining,
    })
  })

  it('关卡结算、选卡、商店原样恢复，折扣和赠品不重复发放', () => {
    const s = startDailyChallenge(LANDSCAPE, day)
    s.perks = { shop_vip: 3, interest_vault: 2 }
    tickGame(s, 2)
    s.money = s.earned = s.target + 1000
    tickGame(s, s.timeLeft)
    const clear = resume(s)
    expect(clear.phase).toBe('levelClear')
    tickGame(clear, 1)
    expect(clear.money).toBe(clear.target + 1180)
    enterShop(clear)
    const draft = resume(clear)
    expect(draft).toMatchObject({ phase: 'perkPick', perkChoices: clear.perkChoices })
    pickPerk(draft, draft.perkChoices[0])
    expect(draft.dynamiteCount).toBe(2)
    expect(buyShopItem(draft, draft.offers[1].id)).toBe(true)
    const shop = resume(draft)
    expect(shop).toMatchObject({
      phase: 'shop',
      offers: draft.offers,
      money: draft.money,
      upgrades: draft.upgrades,
      dynamiteCount: 2,
    })
    advanceFromShop(shop)
    expect(shop.phase).toBe('levelIntro')
    expect(shop.level).toBe(2)
  })

  it('拒绝经典、首页和终局，跨天清除旧记录', () => {
    const s = startDailyChallenge(LANDSCAPE, day)
    expect(saveDailyResume(s)).toBe(true)
    for (const phase of ['title', 'gameOver', 'dailyComplete'] as const)
      expect(saveDailyResume({ ...s, phase })).toBe(false)
    expect(saveDailyResume({ ...s, mode: 'classic' })).toBe(false)
    expect(loadDailyResume(day)).not.toBeNull()
    expect(loadDailyResume('2026-12-29')).toBeNull()
    expect(store.has(DAILY_RESUME_KEY)).toBe(false)
  })

  it('损坏的 JSON、伪造槽位、非法计时或丢失随机进度都删除', () => {
    saveDailyResume(startDailyChallenge(LANDSCAPE, day))
    const { snapshot, runId } = loadDailyResume(day)!
    for (const raw of [
      '{',
      'null',
      '{}',
      JSON.stringify({ day }),
      ...[
        { mode: 'classic' },
        { slotId: 1 },
        { seed: null },
        { collected: undefined },
        { feverDuration: 23 },
        { timeRemaining: 999 },
        { hook: null },
        { items: [null] },
      ].map((patch) => JSON.stringify({ day, runId, snapshot: { ...snapshot, ...patch } })),
    ]) {
      store.set(DAILY_RESUME_KEY, raw)
      expect(loadDailyResume(day)).toBeNull()
      expect(store.has(DAILY_RESUME_KEY)).toBe(false)
    }
  })

  it('冰封宝箱破冰状态不可缺失，已破冰的箱子续玩不会再结冰', () => {
    const s = startDailyChallenge(LANDSCAPE, day)
    s.items = [{ ...makeItem('frozen_chest', 480, 400), iceIntact: false }]
    expect(resume(s).items[0].iceIntact).toBe(false)
    const record = loadDailyResume(day)!
    delete record.snapshot.items[0].iceIntact
    store.set(DAILY_RESUME_KEY, JSON.stringify(record))
    expect(loadDailyResume(day)).toBeNull()
  })

  it('旧标签页结算和自动保存不会覆盖同日重开或次日的新局', () => {
    const old = resume(startDailyChallenge(LANDSCAPE, day))
    const first = loadDailyResume(day)!
    expect(old.dailyRunId).toBe(first.runId)
    for (const date of [day, '2026-12-29']) {
      expect(saveDailyResume(startDailyChallenge(LANDSCAPE, date))).toBe(true)
      const current = loadDailyResume(date)!
      expect(current.runId).not.toBe(first.runId)
      expect(saveDailyResume(old)).toBe(false)
      clearDailyResume(first)
      clearDailyResume({ day: '2026-12-27', runId: current.runId })
      expect(loadDailyResume(date)).toEqual(current)
      clearDailyResume(current)
      expect(loadDailyResume(date)).toBeNull()
    }
  })

  it('存储禁用不抛错', () => {
    vi.stubGlobal('localStorage', undefined)
    expect(saveDailyResume(startDailyChallenge(LANDSCAPE, day))).toBe(false)
    expect(loadDailyResume(day)).toBeNull()
    expect(clearDailyResume).not.toThrow()
  })
})

it('每日地图、商店、福袋、暴击全程禁用 Math.random，读档后收益一致', () => {
  const random = vi.spyOn(Math, 'random').mockImplementation(() => {
    throw Error('unseeded')
  })
  const s = startDailyChallenge(LANDSCAPE, day)
  s.perks.crit_hook = 3
  for (let n = 1; n <= 80; n++) {
    expect(s.level).toBe(n)
    expect(s.levelEvent).toBe(dailyEvent(day, n))
    if (s.levelEvent !== 'none') expect(s.levelEvent).not.toBe(dailyEvent(day, n - 1))
    tickGame(s, 2)
    s.money = s.target
    tickGame(s, s.timeLeft)
    enterShop(s)
    expect(s.perkChoices).toEqual(dailyDraft(day, n, s.perks))
    expect(pickPerk(s, s.perkChoices[0])).toBe(true)
    advanceFromShop(s)
  }
  tickGame(s, 2)
  const loaded = resume(s)
  togglePause(loaded)
  for (const state of [s, loaded]) {
    for (let i = 0; i < 32; i++) {
      state.items = [makeItem(i % 2 ? 'mystery_bag' : 'diamond', 480, 500)]
      launchHook(state)
      updateHookMovement(state, 1, state.world)
      updateHookMovement(state, 5, state.world)
    }
  }
  expect(s.popups.some((p) => p.text === '暴击 ×2!')).toBe(true)
  expect(loaded).toMatchObject({ money: s.money, seed: s.seed, collected: 32, popups: s.popups })
  expect(random).not.toHaveBeenCalled()
})

it('玩家选择不同天赋时共享抽卡顺序，只有满级牌被替补，商店基础报价相同', () => {
  const a = startDailyChallenge(LANDSCAPE, day)
  const b = startDailyChallenge(LANDSCAPE, day)
  for (let n = 1; n <= 5; n++) {
    for (const state of [a, b]) {
      state.phase = 'levelClear'
      enterShop(state)
    }
    expect(a.perkChoices).toEqual(b.perkChoices)
    pickPerk(a, a.perkChoices[0])
    pickPerk(b, b.perkChoices[2])
    expect(a.offers).toEqual(b.offers)
    advanceFromShop(a)
    advanceFromShop(b)
    expect(a.items).toEqual(b.items)
  }
  const [first, second, third] = dailyDraft(day, 1)
  const replacement = dailyDraft(day, 1, { [first]: 3 })
  expect(replacement.slice(0, 2)).toEqual([second, third])
  expect(replacement).not.toContain(first)
})
