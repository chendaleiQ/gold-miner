import type { SaveSlotSnapshot, SaveStore } from '../engine/saveSlots'
import { LEADERBOARD_MAX_SCORE } from '../engine/snapshot'
import type { SlotId } from '../types/game'

export interface Auth {
  token: string
  maskedPhone: string
  nickname: string
  owner: string
}

interface Best {
  bestScore: number
  bestLevel: number
}
interface Profile extends Best {
  maskedPhone: string
  nickname: string
}
export type Slots = Pick<SaveStore, 'slots' | 'activeSlotId' | 'revisions'> & {
  deletedRevisions?: SaveStore['revisions']
}
interface Rank extends Best {
  rank: number
  nickname: string
}
export interface Leaderboard {
  entries: (Rank & { isMe: boolean; updatedAt: number })[]
  myEntry: Rank | null
  totalPlayers: number
}

export const AUTH_KEY = 'gold_miner_auth_v1'

export function readAuth(): Auth | null {
  try {
    const data = JSON.parse(localStorage.getItem(AUTH_KEY) ?? 'null')
    if (
      data &&
      ['token', 'maskedPhone', 'nickname', 'owner'].every(
        (key) => typeof data[key] === 'string' && data[key].length > 0,
      )
    )
      return data
  } catch {
    /* Storage may be disabled. */
  }
  return null
}

export function writeAuth(auth: Auth | null) {
  try {
    if (auth) localStorage.setItem(AUTH_KEY, JSON.stringify(auth))
    else localStorage.removeItem(AUTH_KEY)
  } catch {
    /* Keep the current session in memory. */
  }
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

async function request<T>(
  path: string,
  token?: string,
  method = 'GET',
  body?: unknown,
): Promise<T> {
  const response = await fetch('./api/' + path, {
    method,
    headers: {
      ...(token && { Authorization: 'Bearer ' + token }),
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
    keepalive: method !== 'GET',
  })
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    throw new ApiError(response.status, data?.error || '暂时无法连接服务器')
  }
  return response.json()
}

export const loginWithPhone = (phone: string, nickname?: string) =>
  request<Slots & { token: string; user: Profile }>('auth/login', undefined, 'POST', {
    phone,
    nickname,
  })
export const fetchMe = (token: string) => request<Profile>('auth/me', token)
export const updateNickname = (token: string, nickname: string) =>
  request<Profile>('auth/profile', token, 'PATCH', { nickname })
export const logoutSession = (token: string) => request<{ ok: true }>('auth/logout', token, 'POST')
export const fetchCloudSaves = (token: string) => request<Slots & Best>('saves', token)
export const putCloudSave = (
  token: string,
  snapshot: SaveSlotSnapshot,
  setActive = true,
  revision = 0,
) =>
  request<Best & { ok: true; slotId: SlotId; savedAt: number; revision: number }>(
    'saves/' + snapshot.slotId,
    token,
    'PUT',
    { snapshot, setActive, revision },
  )
export const deleteCloudSave = (token: string, id: SlotId, revision = 0) =>
  request<{ ok: true; revision: number }>('saves/' + id, token, 'DELETE', { revision })
export const submitLeaderboardScore = (token: string, score: number, level: number) =>
  request<Best & { ok: true; rank: number | null }>('leaderboard/submit', token, 'POST', {
    score: Math.min(score, LEADERBOARD_MAX_SCORE),
    level,
  })
export const fetchLeaderboard = (token?: string) => request<Leaderboard>('leaderboard', token)

export interface DailyScore {
  day: string
  score: number
  level: number
  maxCombo?: number
}
interface DailyLeaderboard extends Leaderboard {
  day: string
}
export const fetchDailyLeaderboard = (day?: string, token = readAuth()?.token) =>
  request<DailyLeaderboard>(
    'daily-leaderboard' + (day === undefined ? '' : '?day=' + encodeURIComponent(day)),
    token,
  )
export const submitDailyScore = (score: DailyScore, token = readAuth()?.token) =>
  request<Best & { ok: true; day: string; rank: number }>(
    'daily-leaderboard/submit',
    token,
    'POST',
    {
      ...score,
      score: Math.min(score.score, LEADERBOARD_MAX_SCORE),
      level: Math.min(score.level, 999),
      maxCombo: score.maxCombo === undefined ? undefined : Math.min(score.maxCombo, 999),
    },
  )
