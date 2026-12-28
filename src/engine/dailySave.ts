import type { GameState, WorldProfile } from '../types/game'
import { createDailySnapshot, restoreStateFromSnapshot } from './saveSlots'
import { parseDailySnapshot, type DailySnapshot } from './snapshot'

export const DAILY_RESUME_KEY = 'gold-miner-daily-resume-v1'

export interface DailyResumeRecord {
  day: string
  runId: string
  snapshot: DailySnapshot
}

export function clearDailyResume(expected?: { day?: string; runId?: string }): void {
  try {
    if (expected) {
      const record = JSON.parse(localStorage.getItem(DAILY_RESUME_KEY) ?? 'null')
      if (expected.day !== undefined && expected.day !== record?.day) return
      if (expected.runId !== undefined && expected.runId !== record?.runId) return
    }
    localStorage.removeItem(DAILY_RESUME_KEY)
  } catch {
    // Storage can be unavailable in private browsing.
  }
}

export function loadDailyResume(todayBeijing: string): DailyResumeRecord | null {
  try {
    const raw = localStorage.getItem(DAILY_RESUME_KEY)
    if (raw === null) return null
    const record = JSON.parse(raw)
    if (record?.day === todayBeijing && typeof record.runId === 'string' && record.runId) {
      const snapshot = parseDailySnapshot(record.snapshot)
      if (snapshot) return { day: todayBeijing, runId: record.runId, snapshot }
    }
  } catch {
    // Discard unreadable records just like expired ones.
  }
  clearDailyResume()
  return null
}

export function saveDailyResume(state: GameState): boolean {
  if (
    state.mode !== 'daily' ||
    !state.dailyDay ||
    state.phase === 'title' ||
    state.phase === 'dailyComplete' ||
    state.phase === 'gameOver'
  )
    return false
  try {
    // Include the levelClear checkpoint so refreshing cannot replay its rewards.
    const snapshot = parseDailySnapshot(createDailySnapshot(state))
    if (!snapshot) return false
    // Keep run identity out of seeded gameplay and refuse writes from superseded tabs.
    if (state.dailyRunId) {
      const current = JSON.parse(localStorage.getItem(DAILY_RESUME_KEY) ?? 'null')
      if (current?.runId !== state.dailyRunId || current.day !== state.dailyDay) return false
    }
    const runId = state.dailyRunId ?? crypto.getRandomValues(new Uint32Array(4)).join('-')
    const record: DailyResumeRecord = { day: state.dailyDay, runId, snapshot }
    localStorage.setItem(DAILY_RESUME_KEY, JSON.stringify(record))
    state.dailyRunId = runId
    return true
  } catch {
    return false
  }
}

export function restoreDailyResume(record: DailyResumeRecord, world: WorldProfile): GameState {
  const state = restoreStateFromSnapshot(record.snapshot, world)
  state.dailyDay = record.day
  state.dailyRunId = record.runId
  return state
}
