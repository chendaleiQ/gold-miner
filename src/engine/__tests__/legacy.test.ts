import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it } from 'vitest'
import { openDatabase } from '../../../server/db.mjs'
import { makeItem } from '../../config/items'
import { advanceFromShop, createInitialState, enterShop, pickPerk, startLevel } from '../gameState'
import { createSnapshotFromState, loadSaveStore, restoreStateFromSnapshot } from '../saveSlots'
import { parseSnapshot, validSnapshot } from '../snapshot'
import originals from './fixtures/shop-v1.json'

// Frozen outputs from the d7ea941 serializer. Never regenerate with the current writer.
it('旧版 26、27 关商店快照从本机和 SQLite 原样读入，保留购买和金额并能继续', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gold-v1-'))
  const file = join(dir, 'old.sqlite')
  const phone = 'test'
  try {
    const db = openDatabase(file)
    try {
      db.login(phone)
    } finally {
      db.close()
    }
    const raw = new DatabaseSync(file)
    try {
      const insert = raw.prepare(
        'INSERT INTO save_slots(phone, slot_id, payload_json, saved_at) VALUES(?,?,?,?)',
      )
      for (const old of originals) insert.run(phone, old.slotId, JSON.stringify(old), old.savedAt)
    } finally {
      raw.close()
    }
    const reopened = openDatabase(file)
    try {
      const slots = reopened.saves(phone).slots
      const local = loadSaveStore({
        getItem: () =>
          JSON.stringify({
            version: 1,
            activeSlotId: 1,
            slots: { 1: originals[0], 2: originals[1] },
          }),
      } as unknown as Storage)
      for (const id of [1, 2] as const) {
        const old = originals[id - 1]
        expect(old).not.toHaveProperty('perks')
        expect(validSnapshot(old, id)).toBe(true)
        const snap = parseSnapshot(old, id)!
        expect(slots[id]).toEqual(snap)
        expect(local.slots[id]).toEqual(snap)
        const s = restoreStateFromSnapshot(snap)
        expect(s).toMatchObject({
          phase: 'shop',
          level: 25 + id,
          mode: 'classic',
          money: old.score,
          earned: old.earned,
          offers: old.shopOffers,
          upgrades: old.upgrades,
          biome: 'gold_valley',
          levelEvent: 'none',
          perks: {},
          perkChoices: [],
          combo: 0,
          maxCombo: 0,
          feverMeter: 0,
          feverRemaining: 0,
        })
        expect(s.offers.some((o) => o.purchased)).toBe(true)
        advanceFromShop(s)
        expect(s.level).toBe(26 + id)
        expect(s.upgrades.strength).toBe(true)
        expect(validSnapshot(createSnapshotFromState(s, id), id)).toBe(true)
      }
    } finally {
      reopened.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

it('合成的第 45 关 v1 商店档补齐默认状态，重存后金额和购买记录不变', () => {
  const old = { ...originals[0], level: 45, score: 349555, earned: 349875,
    levelStartScore: 340000, targetScore: 349000 }
  expect(old.version).toBe(1)
  const defaults = {
    phase: 'shop', level: 45, money: 349555, earned: old.earned,
    offers: old.shopOffers, upgrades: old.upgrades, perks: {}, perkChoices: [],
    minerId: 'veteran', relics: {}, relicChoices: [], activeContract: null, offeredContract: null,
    ultimateCharge: 0, ultimateRemaining: 0, ultimateDuration: 0, boss: null, bossDefeated: false,
    bossesDefeatedCount: 0, contractsClearedCount: 0, runFevers: 0, runBlasts: 0, runChests: 0,
  }
  const state = restoreStateFromSnapshot(parseSnapshot(old, 1)!)
  expect(state).toMatchObject(defaults)
  const saved = createSnapshotFromState(state, 1)
  expect(saved).toMatchObject({ version: 1, level: 45, score: 349555, targetScore: old.targetScore,
    levelStartScore: old.levelStartScore })
  const parsed = parseSnapshot(JSON.parse(JSON.stringify(saved)), 1)
  expect(parsed).toEqual(saved)
  expect(restoreStateFromSnapshot(parsed!)).toMatchObject(defaults)
})

it('天赋选择界面与狂热状态经读档保持一致，禁止重复领取', () => {
  const s = createInitialState()
  s.perks = { time_hourglass: 3, combo_master: 1 }
  startLevel(s, 1)
  s.phase = 'levelClear'
  s.feverMeter = 75
  s.feverRemaining = 3.5
  s.maxCombo = 8
  s.combo = 2
  enterShop(s, () => 0)
  const snap = createSnapshotFromState(s, 2)
  const parsed = parseSnapshot(JSON.parse(JSON.stringify(snap)), 2)!
  expect(parsed).toEqual(snap)
  const loaded = restoreStateFromSnapshot(parsed)
  expect(loaded.phase).toBe('perkPick')
  expect(loaded.perkChoices).toEqual(s.perkChoices)
  expect(loaded.timeLeft).toBe(78)
  expect(pickPerk(loaded, 'combo_master')).toBe(true)
  expect(pickPerk(loaded, 'combo_master')).toBe(false)
  expect(loaded.perks.combo_master).toBe(2)
  expect(snap.perks?.combo_master).toBe(1)
  advanceFromShop(loaded)
  expect(loaded).toMatchObject({ feverRemaining: 3.5, feverMeter: 75, maxCombo: 8, combo: 2 })
})

it('拒绝非法天赋、重复或满级选项、每日模式、错误矿区、事件、冰层与超限数值', () => {
  const s = createInitialState()
  startLevel(s, 1)
  s.items = [makeItem('frozen_chest', 400, 500)]
  const snap = createSnapshotFromState(s, 1)
  const item = snap.items[0]
  for (const patch of [
    { perks: null },
    { perks: [] },
    { perks: { laser_sight: 2 } },
    { perks: { combo_master: 0.5 } },
    { perks: { constructor: 1 } },
    { perks: { fake: 1 } },
    { perks: { turbo_winch: -1 } },
    { phase: 'perkPick', perkChoices: [] },
    { phase: 'perkPick', perkChoices: ['wide_claw', 'wide_claw'] },
    { phase: 'perkPick', perkChoices: ['laser_sight'], perks: { laser_sight: 1 } },
    {
      phase: 'perkPick',
      perkChoices: ['laser_sight', 'wide_claw', 'time_hourglass', 'golden_luck'],
    },
    { phase: 'perkPick', perkChoices: ['fake'] },
    { perkChoices: ['laser_sight'] },
    { combo: 2, maxCombo: 1 },
    { combo: -1 },
    { maxCombo: 2.5 },
    { feverMeter: 101 },
    { feverRemaining: 8.1 },
    { mode: 'daily' },
    { phase: 'dailyComplete' },
    { biome: '__proto__' },
    { levelEvent: 'bogus' },
    { timeRemaining: 61 },
    { perks: { time_hourglass: 3 }, timeRemaining: 79 },
    { items: [{ ...item, iceIntact: 0 }] },
    { items: [{ ...item, value: 1201 }] },
    { items: [{ ...item, kind: 'rock_small' }] },
  ])
    expect(parseSnapshot({ ...snap, ...patch }, 1), JSON.stringify(patch)).toBeNull()
})
