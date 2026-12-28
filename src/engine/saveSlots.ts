import { biomeForLevel } from '../config/biomes'
import { LANDSCAPE, PORTRAIT, patrolBounds } from '../config/world'
import type { GameState, HighScoreRecord, SlotId } from '../types/game'
import { levelName } from '../config/levels'
import { copyAbilities, parseSnapshot, type DailySnapshot, type SaveSlotSnapshot } from './snapshot'
export type { SaveSlotSnapshot } from './snapshot'
import { createInitialState, remapWorld } from './gameState'

export const SAVE_KEY = 'gold_miner_saves_v1'
export const SLOT_IDS = [1, 2, 3] as const
export interface SaveStore {
  version: 1
  // No owner means a guest save, including saves from older clients.
  owner?: string
  deletedAt?: Partial<Record<SlotId, number>>
  syncedAt?: Partial<Record<SlotId, number>>
  revisions?: Partial<Record<SlotId, number>>
  // Increments even if successive local edits have identical wall-clock times.
  changes?: Partial<Record<SlotId, number>>
  rejected?: Partial<Record<SlotId, boolean>>
  activeSlotId: SlotId | null
  slots: Record<SlotId, SaveSlotSnapshot | null>
}

export function createSnapshotFromState(
  s: GameState,
  slotId: SlotId,
  savedAt = Date.now(),
): SaveSlotSnapshot {
  if (s.mode !== 'classic') throw new Error('No classic run to save')
  return { ...snapshotProgress(s, savedAt), slotId, mode: 'classic' }
}

export function createDailySnapshot(s: GameState): DailySnapshot {
  if (s.mode !== 'daily') throw new Error('No daily run to save')
  return { ...snapshotProgress(s, Date.now()), slotId: null, mode: 'daily' }
}

function snapshotProgress(
  s: GameState,
  savedAt: number,
): Omit<SaveSlotSnapshot, 'mode' | 'slotId'> {
  if (s.phase === 'dailyComplete' || s.phase === 'title' || s.phase === 'gameOver')
    throw new Error('No live run to save')
  const { grabbedItem, origin, ...hook } = s.hook
  return {
    version: 1,
    ...copyAbilities(s),
    jammerActive: s.items.some((i) => i.active && i.kind === 'jammer_ore'),
    biome: s.biome,
    levelEvent: s.levelEvent,
    perks: { ...s.perks },
    perkChoices: [...s.perkChoices],
    combo: s.combo,
    maxCombo: s.maxCombo,
    feverMeter: s.feverMeter,
    feverRemaining: s.feverRemaining,
    feverDuration: Math.max(s.feverRemaining, s.feverDuration),
    hitStop: s.hitStop,
    savedAt,
    worldProfile: s.world.orientation,
    phase: s.phase,
    resumePhase:
      s.phase === 'paused' ? s.resumePhase : s.phase === 'levelIntro' ? 'levelIntro' : 'playing',
    level: s.level,
    levelName: levelName(s.level),
    score: s.money,
    targetScore: s.target,
    levelStartScore: s.levelStartScore,
    earned: s.earned,
    collected: s.collected,
    survey: s.survey,
    seed: s.seed,
    timeRemaining: s.timeLeft,
    introTimer: s.introLeft,
    dynamiteCount: s.dynamiteCount,
    upgrades: { ...s.upgrades },
    hasLaunched: s.hasLaunched,
    goalCelebrated: s.goalCelebrated,
    // Level items are never spliced. Their index remains stable even after collection.
    items: s.items.map((item, id) => {
      const { min, max } = patrolBounds(item, s.world)
      return { ...item, id, facing: Math.sign(item.vx), patrolMinX: min, patrolMaxX: max }
    }),
    hook: {
      ...hook,
      origin: { ...origin },
      angularVelocity: hook.direction * s.world.swingSpeed,
      grabbedItemId: grabbedItem ? s.items.indexOf(grabbedItem) : null,
    },
    shopOffers: s.offers.map((o) => ({ ...o, purchased: o.purchased ?? false })),
  }
}

function profile(name: SaveSlotSnapshot['worldProfile']) {
  return name === 'portrait' ? PORTRAIT : LANDSCAPE
}

export function restoreStateFromSnapshot(
  snap: SaveSlotSnapshot | DailySnapshot,
  targetWorld = profile(snap.worldProfile),
  highScore?: HighScoreRecord,
): GameState {
  const initial = createInitialState(profile(snap.worldProfile))
  // Facing, patrol limits and swing speed are derived from vx, homeX and the live world.
  const items = snap.items.map(({ id, facing, patrolMinX, patrolMaxX, ...item }) => item)
  for (const item of items) {
    if (item.kind === 'frozen_chest') item.iceIntact ??= item.active
  }
  const { grabbedItemId, angularVelocity, origin, ...hook } = snap.hook
  const s: GameState = {
    ...initial,
    ...copyAbilities(snap),
    jammerActive: items.some((i) => i.active && i.kind === 'jammer_ore'),
    highScore: highScore ?? initial.highScore,
    activeSlotId: snap.slotId,
    mode: snap.mode ?? 'classic',
    phase:
      snap.phase === 'levelClear' ||
      snap.phase === 'shop' ||
      snap.phase === 'perkPick' ||
      snap.phase === 'relicPick'
        ? snap.phase
        : 'paused',
    biome: snap.biome ?? biomeForLevel(snap.level),
    levelEvent: snap.levelEvent ?? 'none',
    perks: { ...snap.perks },
    perkChoices: [...(snap.perkChoices ?? [])],
    combo: snap.combo ?? 0,
    maxCombo: snap.maxCombo ?? snap.combo ?? 0,
    feverMeter: snap.feverMeter ?? 0,
    feverRemaining: snap.feverRemaining ?? 0,
    feverDuration: snap.feverDuration ?? (snap.feverRemaining ? 8 : 0),
    hitStop: snap.hitStop ?? 0,
    resumePhase: snap.resumePhase,
    level: snap.level,
    levelName: snap.levelName,
    money: snap.score,
    target: snap.targetScore,
    levelStartScore: snap.levelStartScore,
    earned: snap.earned,
    collected: snap.collected,
    survey: snap.survey,
    seed: snap.seed,
    timeLeft: snap.timeRemaining,
    introLeft: snap.introTimer,
    dynamiteCount: snap.dynamiteCount,
    upgrades: { ...snap.upgrades },
    hasLaunched: snap.hasLaunched,
    goalCelebrated: snap.goalCelebrated ?? snap.score >= snap.targetScore,
    items,
    hook: {
      ...hook,
      origin: { ...origin },
      grabbedItem: grabbedItemId === null ? null : items[grabbedItemId],
    },
    offers: snap.shopOffers.map((o) => ({ ...o })),
  }
  remapWorld(s, targetWorld)
  return s
}

export function emptyStore(): SaveStore {
  return { version: 1, activeSlotId: null, slots: { 1: null, 2: null, 3: null } }
}

function decode(raw: string | null) {
  const store = emptyStore()
  if (!raw) return store
  try {
    const data = JSON.parse(raw)
    if (data?.version !== 1 || !data.slots) return store
    if (typeof data.owner === 'string' && data.owner) {
      store.owner = data.owner
      store.syncedAt = {}
      store.deletedAt = {}
      store.revisions = {}
      store.changes = {}
      store.rejected = {}
      for (const id of SLOT_IDS) {
        for (const key of ['changes', 'revisions'] as const) {
          const n = data[key]?.[id]
          if (Number.isSafeInteger(n) && n >= 0) store[key]![id] = n
        }
        if (data.rejected?.[id] === true) store.rejected[id] = true
        const removed = data.deletedAt?.[id]
        if (Number.isSafeInteger(removed)) store.deletedAt[id] = removed
        const time = data.syncedAt?.[id]
        if (Number.isSafeInteger(time)) store.syncedAt[id] = time
      }
    }
    for (const id of SLOT_IDS) {
      const snapshot = parseSnapshot(data.slots[id], id)
      if (snapshot && store.deletedAt?.[id] === undefined) {
        store.slots[id] = snapshot
        if (data.activeSlotId === id) store.activeSlotId = id
      }
    }
  } catch {
    /* Invalid JSON has no recoverable slots. */
  }
  return store
}

export function loadSaveStore(storage?: Storage): SaveStore {
  try {
    return decode((storage ?? localStorage).getItem(SAVE_KEY))
  } catch {
    return emptyStore()
  }
}

// A failed read must never turn into a write of an empty store over existing saves.
export function updateStore(change: (store: SaveStore) => void, storage?: Storage) {
  try {
    const target = storage ?? localStorage
    const store = decode(target.getItem(SAVE_KEY))
    change(store)
    target.setItem(SAVE_KEY, JSON.stringify(store))
    return true
  } catch {
    return false
  }
}

function markChanged(store: SaveStore, id: SlotId) {
  if (!store.changes) return
  store.changes[id] = (store.changes[id] ?? 0) + 1
  delete store.syncedAt?.[id]
  delete store.rejected?.[id]
}

export function saveToSlot(snapshot: SaveSlotSnapshot, storage?: Storage, activate = true) {
  const clean = parseSnapshot(snapshot, snapshot.slotId)
  if (!clean) return false
  return updateStore((store) => {
    markChanged(store, clean.slotId)
    store.slots[clean.slotId] = clean
    delete store.deletedAt?.[snapshot.slotId]
    if (activate) store.activeSlotId = snapshot.slotId
  }, storage)
}

export function deleteSlot(id: SlotId, storage?: Storage) {
  return updateStore((store) => {
    markChanged(store, id)
    store.slots[id] = null
    if (store.deletedAt) store.deletedAt[id] = Date.now()
    if (store.activeSlotId === id) store.activeSlotId = null
  }, storage)
}

export const clearSlot = deleteSlot

export function setActiveSlotId(id: SlotId | null, storage?: Storage) {
  return updateStore((store) => {
    store.activeSlotId = id && store.slots[id] ? id : null
  }, storage)
}

export function findFirstEmptySlot(store = loadSaveStore()) {
  return SLOT_IDS.find((id) => !store.slots[id]) ?? null
}

export function getMostRecentSlot(store = loadSaveStore()) {
  let latest: SaveSlotSnapshot | null = null
  for (const id of SLOT_IDS) {
    const slot = store.slots[id]
    if (slot && (!latest || slot.savedAt > latest.savedAt)) latest = slot
  }
  return latest
}

export function syncActiveSlot(s: GameState, storage?: Storage) {
  const id = s.activeSlotId
  if (!id || s.mode !== 'classic' || s.phase === 'title' || s.phase === 'dailyComplete') return true
  if (s.phase === 'gameOver') {
    const cleared = clearSlot(id, storage)
    if (cleared) s.activeSlotId = null
    return cleared
  }
  return saveToSlot(createSnapshotFromState(s, id), storage)
}
