import { describe, expect, it, vi } from 'vitest'
import { makeItem } from '../../config/items'
import { LANDSCAPE, PORTRAIT } from '../../config/world'
import {
  advanceFromShop,
  buyShopItem,
  createInitialState,
  enterShop,
  pickPerk,
  startNewGame,
  tickGame,
  togglePause,
} from '../gameState'
import { launchHook, tip, useDynamite } from '../physics'
import {
  createSnapshotFromState,
  deleteSlot,
  findFirstEmptySlot,
  getMostRecentSlot,
  loadSaveStore,
  restoreStateFromSnapshot,
  SAVE_KEY,
  saveToSlot,
  setActiveSlotId,
  SLOT_IDS,
  syncActiveSlot,
} from '../saveSlots'

function memoryStorage(): Storage {
  const data = new Map<string, string>()
  return {
    get length() {
      return data.size
    },
    key: (n) => [...data.keys()][n] ?? null,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
    clear: () => data.clear(),
    removeItem: (key) => {
      data.delete(key)
    },
  }
}

function playing(world = LANDSCAPE) {
  const s = createInitialState(world)
  startNewGame(s, () => 0.5)
  tickGame(s, 2)
  s.activeSlotId = 1
  return s
}

function midReel(world = LANDSCAPE) {
  const s = playing(world)
  const mole = makeItem('mole_diamond', 110, 465)
  mole.vx *= -1
  s.items = [mole, makeItem('gold_large', world.width / 2, 386)]
  s.upgrades.strength = s.upgrades.clover = true
  s.dynamiteCount = 4
  s.survey = 6
  launchHook(s)
  tickGame(s, 0.5)
  tickGame(s, 0.12)
  expect(s.hook.grabbedItem).toBe(s.items[1])
  return s
}

describe('存档快照', () => {
  it('回收途中冻结倒计时，恢复同一物品引用、地鼠和随机种子，交付仅结算一次', () => {
    const storage = memoryStorage()
    const s = midReel()
    s.shake = s.throwing = 0.2
    s.popups.push({ text: '!', x: 0, y: 0, life: 1, color: 'red' })
    s.particles.push({
      type: 'fire',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 1,
      duration: 1,
      size: 1,
      color: 'red',
    })
    expect(syncActiveSlot(s, storage)).toBe(true)
    const snap = loadSaveStore(storage).slots[1]!
    expect(snap).toMatchObject({ phase: 'playing', hook: { grabbedItemId: 1 }, hasLaunched: true })
    const restored = restoreStateFromSnapshot(snap)
    expect(restored).toEqual({
      ...s,
      phase: 'paused',
      sounds: [],
      shake: 0,
      throwing: 0,
      particles: [],
      popups: [],
    })
    expect(restored.hook.grabbedItem).toBe(restored.items[1])
    expect(restored.items[0].vx).toBeLessThan(0)
    tickGame(restored, 20)
    expect(restored.timeLeft).toBe(s.timeLeft)
    togglePause(restored)
    expect(restored.phase).toBe('playing')
    expect(tickGame(restored, 2)).toBe(true)
    tickGame(restored, 0.1)
    expect(restored.money).toBe(605 + 250)
    expect(restored.collected).toBe(1)
    expect(snap.score).toBe(0)
    expect(snap.items[0].x).toBe(s.items[0].x)
  })

  it('开场读档和再次存档保留开场剩余时间与首次提示', () => {
    const s = createInitialState()
    startNewGame(s)
    tickGame(s, 0.3)
    const paused = restoreStateFromSnapshot(createSnapshotFromState(s, 2))
    const loaded = restoreStateFromSnapshot(createSnapshotFromState(paused, 2))
    expect(loaded).toMatchObject({
      phase: 'paused',
      resumePhase: 'levelIntro',
      hasLaunched: false,
      activeSlotId: 2,
    })
    tickGame(loaded, 30)
    expect(loaded.introLeft).toBeCloseTo(1.5)
    togglePause(loaded)
    expect(loaded.phase).toBe('levelIntro')
    tickGame(loaded, 1.6)
    expect(loaded.phase).toBe('playing')
    expect(loaded.timeLeft).toBe(60)
  })

  it('结算和商店直接恢复，购买标记、报价与余额独立保留，允许重复购买炸药', () => {
    const storage = memoryStorage()
    const s = playing()
    s.money = 2000
    expect(tickGame(s, s.timeLeft)).toBe(true)
    const clear = restoreStateFromSnapshot(createSnapshotFromState(s, 1))
    expect(clear.phase).toBe('levelClear')
    enterShop(clear, () => 0.42)
    pickPerk(clear, clear.perkChoices[0], () => 0.42)
    const buff = clear.offers[1].id
    buyShopItem(clear, buff)
    buyShopItem(clear, 'dynamite')
    expect(syncActiveSlot(clear, storage)).toBe(true)
    const loaded = restoreStateFromSnapshot(loadSaveStore(storage).slots[1]!)
    expect(loaded.phase).toBe('shop')
    expect(loaded.money).toBe(clear.money)
    expect(loaded.offers).toEqual(clear.offers)
    expect(loaded.offers.map((o) => o.purchased)).toEqual([true, true, false, false])
    expect(buyShopItem(loaded, buff)).toBe(false)
    expect(buyShopItem(loaded, 'dynamite')).toBe(true)
    advanceFromShop(loaded)
    expect(loaded.levelStartScore).toBe(loaded.money)
    expect(loaded.activeSlotId).toBe(1)
  })

  it.each([
    [PORTRAIT, LANDSCAPE, 0, 630],
    [LANDSCAPE, PORTRAIT, -440, 110],
  ] as const)('横竖屏互读时整块矿物和钩尖保持在边界内 %#', (from, to, dx, dy) => {
    const s = midReel(from)
    s.hook.angle = Math.atan2(dy, dx)
    s.hook.length = Math.hypot(dx, dy)
    Object.assign(s.hook.grabbedItem!, tip(s.hook))
    if (from === PORTRAIT) {
      // Save a mole right at its left patrol limit.
      Object.assign(s.items[0], { homeX: 77, x: 29 })
    }
    const loaded = restoreStateFromSnapshot(createSnapshotFromState(s, 1), to)
    expect(loaded.world).toEqual(to)
    expect(loaded.hook.grabbedItem).toBe(loaded.items[1])
    expect(loaded.hook.grabbedItem).toMatchObject(tip(loaded.hook))
    for (const item of loaded.items) {
      expect(item.x - item.radius).toBeGreaterThan(to.left)
      expect(item.x + item.radius).toBeLessThan(to.right)
      expect(item.y - item.radius).toBeGreaterThan(to.surface)
      expect(item.y + item.radius).toBeLessThan(to.bottom)
    }
  })
  it('火药桶和手动炸药都能保存空钩、库存与被销毁矿物', () => {
    const s = playing()
    s.items = [makeItem('tnt', 480, 300), makeItem('diamond', 500, 310), makeItem('mole', 90, 290)]
    launchHook(s)
    expect(tickGame(s, 0.5)).toBe(true)
    const tnt = restoreStateFromSnapshot(createSnapshotFromState(s, 1))
    expect(tnt.items.map((i) => i.active)).toEqual([false, false, true])
    const bomb = midReel()
    expect(useDynamite(bomb)).toBe(true)
    const loaded = restoreStateFromSnapshot(createSnapshotFromState(bomb, 1))
    expect(loaded.hook.grabbedItem).toBeNull()
    expect(loaded.items[1].active).toBe(false)
    expect(loaded.dynamiteCount).toBe(3)
  })
})

describe('三个独立存档位', () => {
  it('按顺序分配空位，满时返回 null，删除和失败只影响对应存档', () => {
    const storage = memoryStorage()
    const s = playing()
    storage.setItem('sunset-miners.record.v1', 'record')
    for (const id of SLOT_IDS) {
      expect(findFirstEmptySlot(loadSaveStore(storage))).toBe(id)
      s.money = id * 10
      expect(saveToSlot(createSnapshotFromState(s, id, id * 100), storage)).toBe(true)
    }
    const full = loadSaveStore(storage)
    expect(findFirstEmptySlot(full)).toBeNull()
    expect(getMostRecentSlot(full)?.slotId).toBe(3)
    expect(setActiveSlotId(2, storage)).toBe(true)
    expect(loadSaveStore(storage).activeSlotId).toBe(2)
    const loaded = restoreStateFromSnapshot(full.slots[2]!)
    togglePause(loaded)
    expect(tickGame(loaded, 60)).toBe(true)
    expect(loaded.phase).toBe('gameOver')
    expect(syncActiveSlot(loaded, storage)).toBe(true)
    expect(loaded.activeSlotId).toBeNull()
    expect(loadSaveStore(storage)).toEqual({
      ...full,
      activeSlotId: null,
      slots: { ...full.slots, 2: null },
    })
    expect(findFirstEmptySlot(loadSaveStore(storage))).toBe(2)
    deleteSlot(3, storage)
    expect(getMostRecentSlot(loadSaveStore(storage))).toEqual(full.slots[1])
    expect(storage.getItem('sunset-miners.record.v1')).toBe('record')
  })
  it('手动备份不转移自动保存位，后续更新不影响副本', () => {
    const storage = memoryStorage()
    const s = playing()
    syncActiveSlot(s, storage)
    saveToSlot(createSnapshotFromState(s, 2), storage, false)
    s.money = 555
    syncActiveSlot(s, storage)
    const { activeSlotId, slots } = loadSaveStore(storage)
    expect(activeSlotId).toBe(1)
    expect(slots[1]?.score).toBe(555)
    expect(slots[2]?.score).toBe(0)
  })
  it.each(['{bad', 'null', '{"version":2,"slots":{}}'])('忽略错误格式或旧版本 %s', (raw) => {
    const storage = memoryStorage()
    storage.setItem(SAVE_KEY, raw)
    expect(getMostRecentSlot(loadSaveStore(storage))).toBeNull()
  })
  it('隔离损坏的版本、抓取引用、矿物与展示字段', () => {
    const storage = memoryStorage()
    const snap = createSnapshotFromState(midReel(), 1)
    const backup = { ...snap, slotId: 2 }
    for (const patch of [
      { version: 2 },
      { hook: { ...snap.hook, grabbedItemId: 999 } },
      { items: [null] },
      { levelName: '<img src=x>' },
      { timeRemaining: -1 },
      { upgrades: null },
    ]) {
      storage.setItem(
        SAVE_KEY,
        JSON.stringify({
          version: 1,
          activeSlotId: 1,
          slots: { 1: { ...snap, ...patch }, 2: backup },
        }),
      )
      expect(loadSaveStore(storage)).toEqual({
        version: 1,
        activeSlotId: null,
        slots: { 1: null, 2: backup, 3: null },
      })
    }
  })
  it('读取被拒绝时不进行写入，配额用尽不影响游戏', () => {
    const storage = memoryStorage()
    const s = playing()
    storage.setItem = vi.fn(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    expect(syncActiveSlot(s, storage)).toBe(false)
    storage.getItem = () => {
      throw Error('disabled')
    }
    expect(getMostRecentSlot(loadSaveStore(storage))).toBeNull()
    expect(deleteSlot(1, storage)).toBe(false)
    expect(syncActiveSlot(s, storage)).toBe(false)
    expect(storage.setItem).toHaveBeenCalledTimes(1)
    expect(s.phase).toBe('playing')
  })
})

describe('存档白名单与边界', () => {
  it('清理嵌套字段、商店报价额外字段和关卡名中的手机号', () => {
    const storage = memoryStorage()
    const s = playing()
    s.money = 2000
    tickGame(s, s.timeLeft)
    enterShop(s, () => 0.42)
    pickPerk(s, s.perkChoices[0], () => 0.42)
    const clean = createSnapshotFromState(s, 1)
    const dirty = structuredClone(clean)
    dirty.levelName = '13800138000'
    for (const obj of [
      dirty,
      dirty.upgrades,
      dirty.items[0],
      dirty.hook,
      dirty.hook.origin,
      dirty.shopOffers[0],
    ])
      Object.assign(obj, { extra: '13800138000' })
    expect(saveToSlot(dirty, storage)).toBe(true)
    expect(storage.getItem(SAVE_KEY)).not.toContain('13800138000')
    expect(loadSaveStore(storage).slots[1]).toEqual(clean)
    const store = loadSaveStore(storage)
    store.slots[1] = dirty
    storage.setItem(SAVE_KEY, JSON.stringify(store))
    expect(loadSaveStore(storage).slots[1]).toEqual(clean)
  })

  it('余额、累计收入和关卡只接受范围内的整数', () => {
    const storage = memoryStorage()
    const snap = createSnapshotFromState(playing(), 1)
    for (const key of ['score', 'earned', 'levelStartScore', 'targetScore', 'level']) {
      const [min, max] = key === 'level' ? [1, 9999] : [key === 'targetScore' ? 1 : 0, 1_000_000_000]
      for (const n of [min, max]) expect(saveToSlot({ ...snap, [key]: n }, storage)).toBe(true)
      for (const n of [min - 1, 1.5, max + 1])
        expect(saveToSlot({ ...snap, [key]: n }, storage)).toBe(false)
    }
  })
})
