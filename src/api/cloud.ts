import { track } from '../analytics'
import { clearDailyResume } from '../engine/dailySave'
import { createInitialState, saveHighScore } from '../engine/gameState'
import {
  emptyStore,
  loadSaveStore,
  restoreStateFromSnapshot,
  SAVE_KEY,
  SLOT_IDS,
  updateStore,
  type SaveStore,
} from '../engine/saveSlots'
import { LEADERBOARD_MAX_SCORE, parseSnapshot } from '../engine/snapshot'
import type { GameState, HighScoreRecord, SlotId } from '../types/game'
import * as api from './client'

type Remote = api.Slots & { bestScore: number; bestLevel: number }

// Local edits and their queue markers are committed in one localStorage write.
function hasEdit(store: SaveStore, id: SlotId) {
  const slot = store.slots[id]
  return store.deletedAt?.[id] !== undefined || (!!slot && store.syncedAt?.[id] !== slot.savedAt)
}

export function mergeProgress(
  local: SaveStore,
  record: HighScoreRecord,
  owner: string,
  remote: Remote,
) {
  const switched = !!local.owner && local.owner !== owner
  if (switched) {
    local = emptyStore()
    record = { score: 0, level: 1 }
  }
  const store: SaveStore = {
    ...emptyStore(),
    owner,
    syncedAt: {},
    deletedAt: {},
    rejected: {},
    revisions: {},
    changes: { ...local.changes },
  }
  const pending: SlotId[] = []
  const best = {
    score: Math.max(record.score, remote.bestScore),
    level: Math.max(record.level, remote.bestLevel),
  }
  for (const id of SLOT_IDS) {
    const here = parseSnapshot(local.slots[id], id)
    const there = parseSnapshot(remote.slots[id], id)
    if (remote.slots[id] && !there) throw new Error('无效的云存档')
    const base = local.revisions?.[id] ?? 0
    const revision = remote.revisions?.[id] ?? 0
    const deleted = remote.deletedRevisions?.[id] ?? (!there ? revision : 0)
    const removed = local.deletedAt?.[id]
    // Only guest imports compare wall clocks. Account edits are ordered by revisions.
    // A stale read from another tab must not undo a newer local acknowledgement.
    store.revisions![id] = Math.max(base, revision)
    const dirty = here && local.syncedAt?.[id] !== here.savedAt
    if (removed !== undefined && deleted <= base) {
      store.deletedAt![id] = removed
    } else if (
      dirty &&
      deleted <= base &&
      (local.owner || !there || here.savedAt > there.savedAt)
    ) {
      store.slots[id] = here
    } else {
      const winner = base > revision ? here : there
      if (winner) {
        store.slots[id] = winner
        store.syncedAt![id] = winner.savedAt
      }
    }
    if (hasEdit(store, id)) {
      if (local.rejected?.[id]) store.rejected![id] = true
      else pending.push(id)
    }
    // Shop purchases reduce the balance but never the cumulative record.
    best.score = Math.max(best.score, here?.earned ?? 0, there?.earned ?? 0)
    best.level = Math.max(best.level, here?.level ?? 1, there?.level ?? 1)
  }
  const active = local.activeSlotId
  const cloudActive = remote.activeSlotId
  store.activeSlotId =
    active && pending.includes(active) && store.slots[active]
      ? active
      : cloudActive && store.slots[cloudActive]
        ? cloudActive
        : active && store.slots[active]
          ? active
          : null
  return { store, best, pending, switched }
}

// Masked numbers are not unique. Never persist the full phone as a cache key.
async function ownerFor(phone: string) {
  const data = new TextEncoder().encode('gold-miner:' + phone)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
}

function replaceStore(store: SaveStore) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(store))
  } catch {
    throw new api.ApiError(0, '请允许浏览器保存数据，并检查剩余存储空间')
  }
}

export class CloudSync {
  auth = api.readAuth()
  offline = false
  private timer?: ReturnType<typeof setTimeout>
  private retry?: ReturnType<typeof setTimeout>
  private failures = 0
  private score?: HighScoreRecord
  private running?: Promise<{ ok: boolean }>
  private rejectedScore = false
  private pendingLogin?: { auth: api.Auth; remote: Remote }

  constructor(
    private state: GameState,
    private changed: () => void,
    private onRunReplaced?: () => void,
  ) {
    if (this.auth && this.auth.owner !== loadSaveStore().owner) {
      this.auth = null
      api.writeAuth(null)
    }
  }

  private setAuth(auth: api.Auth | null) {
    if (this.auth?.token !== auth?.token) {
      clearTimeout(this.timer)
      this.resetRetry()
      this.score = undefined
      this.running = undefined
      this.rejectedScore = this.offline = false
    }
    this.auth = auth
    api.writeAuth(auth)
    this.changed()
  }

  private resetRetry() {
    clearTimeout(this.retry)
    this.retry = undefined
    this.failures = 0
  }

  private failure(token: string, error: unknown, pull = false) {
    if (this.auth?.token !== token) return
    if (error instanceof api.ApiError && error.status === 401) {
      this.expireSession(token)
    } else {
      this.offline = true
      clearTimeout(this.timer)
      const delay = Math.min(60_000, 4000 * 2 ** this.failures++)
      this.retry = setTimeout(() => {
        this.retry = undefined
        void this.sync(pull)
      }, delay)
      this.changed()
    }
  }

  private replaceRun(run: GameState) {
    Object.assign(this.state, run)
    // Reset progress baselines before setAuth triggers the first refresh.
    this.onRunReplaced?.()
  }

  private apply(auth: api.Auth, remote: Remote) {
    const s = this.state
    const local = loadSaveStore()
    const { store, best, pending, switched } = mergeProgress(local, s.highScore, auth.owner, remote)
    replaceStore(store)
    const active = s.activeSlotId
    if (switched) this.replaceRun(createInitialState(s.world))
    else if (
      active &&
      s.phase !== 'title' &&
      !pending.includes(active) &&
      (store.slots[active]?.savedAt !== local.slots[active]?.savedAt ||
        store.revisions?.[active] !== local.revisions?.[active])
    ) {
      const winner = store.slots[active]
      if (winner) this.replaceRun(restoreStateFromSnapshot(winner, s.world, best))
      else s.activeSlotId = null
    }
    s.highScore = best
    saveHighScore(best)
    this.setAuth(auth)
    if (
      !this.rejectedScore &&
      (Math.min(best.score, LEADERBOARD_MAX_SCORE) > remote.bestScore || best.level > remote.bestLevel)
    )
      this.score = best
  }

  async login(phone: string, nickname?: string, modalActive = () => true) {
    const { mode, dailyRunId } = this.state
    const isCurrent = () =>
      modalActive() && mode === this.state.mode && dailyRunId === this.state.dailyRunId
    const owner = await ownerFor(phone)
    if (!isCurrent()) return
    const result = await api.loginWithPhone(phone, nickname?.trim() || undefined)
    if (!isCurrent()) return
    const {
      token,
      user: { nickname: name, maskedPhone },
    } = result
    const auth = { token, nickname: name, maskedPhone, owner }
    const remote = { ...result, ...result.user }
    // A guest can join the daily board without importing or replacing classic slots mid-run.
    if (this.state.mode === 'daily') {
      this.pendingLogin = { auth, remote }
      this.auth = auth
      this.changed()
    } else {
      this.apply(auth, remote)
      void this.flush()
    }
    track('cloud_login')
  }

  finishDailyLogin() {
    if (!this.pendingLogin) return
    const { auth, remote } = this.pendingLogin
    this.pendingLogin = undefined
    try {
      this.apply(auth, remote)
    } catch (error) {
      // Never leave an account bound to a guest store after a failed local write.
      this.setAuth(null)
      throw error
    }
    void this.flush()
  }

  expireSession(token: string) {
    if (this.auth?.token !== token) return
    // Keep the owner so that this offline cache cannot become a guest import.
    this.pendingLogin = undefined
    this.setAuth(null)
  }

  refresh() {
    return this.sync(true)
  }

  private current(auth: api.Auth) {
    return (
      this.auth?.token === auth.token &&
      api.readAuth()?.token === auth.token &&
      loadSaveStore().owner === auth.owner
    )
  }

  async rename(name: string) {
    const auth = this.auth
    if (!auth) return
    try {
      const profile = await api.updateNickname(auth.token, name)
      if (this.auth?.token === auth.token) this.setAuth({ ...auth, nickname: profile.nickname })
    } catch (error) {
      if (error instanceof api.ApiError && error.status === 401) this.failure(auth.token, error)
      throw error
    }
  }

  async logout() {
    const auth = this.auth
    if (!auth) return
    const { ok } = await this.flush()
    const store = loadSaveStore()
    if (!this.auth)
      throw new api.ApiError(401, '登录已过期，本机进度已保留，请用原手机号重新登录。')
    if (!ok || !this.current(auth) || this.score || SLOT_IDS.some((id) => hasEdit(store, id)))
      throw new api.ApiError(0, '同步失败，本机进度已保留，请检查网络或重新保存后再退出。')
    // A deliberate logout leaves a clean guest screen, including any live run.
    replaceStore(emptyStore())
    saveHighScore({ score: 0, level: 1 })
    this.replaceRun(createInitialState(this.state.world))
    clearDailyResume()
    this.setAuth(null)
    await api.logoutSession(auth.token).catch(() => {})
  }

  save(id: SlotId, immediate = true) {
    if (!this.auth || this.retry || !hasEdit(loadSaveStore(), id)) return
    clearTimeout(this.timer)
    if (immediate) void this.flush()
    else this.timer = setTimeout(() => void this.flush(), 750)
  }

  submit() {
    if (!this.auth) return
    this.rejectedScore = false
    this.score = {
      score: Math.max(this.score?.score ?? 0, this.state.earned),
      level: Math.max(this.score?.level ?? 1, this.state.level),
    }
    if (!this.retry) void this.flush()
  }

  flush() {
    return this.sync(false)
  }

  // A pull and all writes it discovers share a single promise, including edits
  // made while a request was in flight. Only a reconnect bypasses retry backoff.
  private async sync(pull: boolean): Promise<{ ok: boolean }> {
    const auth = this.auth
    if (!auth) return { ok: false }
    if (this.running) {
      const result = await this.running
      if (!result.ok || !this.current(auth)) return { ok: false }
    }
    if (this.retry && !pull) return { ok: false }
    if (this.running) return this.running
    clearTimeout(this.retry)
    this.retry = undefined
    clearTimeout(this.timer)
    const task = this.drain(auth, pull).finally(() => {
      if (this.running === task) this.running = undefined
    })
    this.running = task
    return task
  }

  private async drain(auth: api.Auth, pull: boolean) {
    const { token } = auth
    let conflicts = 0
    try {
      while (this.current(auth)) {
        if (pull) {
          const [me, saves] = await Promise.all([api.fetchMe(token), api.fetchCloudSaves(token)])
          if (!this.current(auth)) break
          this.apply({ ...auth, nickname: me.nickname }, saves)
          pull = false
        }
        const store = loadSaveStore()
        const score = this.score
        const id = SLOT_IDS.find((id) => hasEdit(store, id) && !store.rejected?.[id])
        if (!score && !id) {
          this.resetRetry()
          const blocked = this.rejectedScore || SLOT_IDS.some((id) => hasEdit(store, id))
          if (this.offline !== blocked) {
            this.offline = blocked
            this.changed()
          }
          return { ok: !blocked }
        }
        try {
          if (score) {
            await api.submitLeaderboardScore(token, score.score, score.level)
            if (this.score === score) this.score = undefined
          } else if (id) {
            const snapshot = store.slots[id]
            const revision = store.revisions?.[id] ?? 0
            const reply: { revision: number; savedAt?: number } = snapshot
              ? await api.putCloudSave(token, snapshot, store.activeSlotId === id, revision)
              : await api.deleteCloudSave(token, id, revision)
            if (!this.current(auth)) break
            const time = reply.savedAt
            if (
              reply.revision !== revision + 1 ||
              (snapshot && (time === undefined || !Number.isSafeInteger(time) || time < 0))
            )
              throw new Error('云端存档确认无效')
            this.acknowledge(store, id, reply)
            if (snapshot) track('save_sync')
          }
          conflicts = 0
        } catch (error) {
          if (!this.current(auth)) break
          if (error instanceof api.ApiError && error.status === 409 && !score) {
            pull = true
            if (++conflicts <= 2) continue
          }
          if (!(error instanceof api.ApiError) || ![400, 413, 422].includes(error.status))
            throw error
          console.warn('云同步数据未通过校验', error.status, score ? '成绩' : '存档 ' + id)
          if (score && this.score === score) {
            this.score = undefined
            this.rejectedScore = true
          } else if (!score && id) this.acknowledge(store, id, null)
        }
      }
    } catch (error) {
      if (this.current(auth)) this.failure(token, error, pull)
    }
    return { ok: false }
  }

  private acknowledge(
    sent: SaveStore,
    id: SlotId,
    reply: { revision: number; savedAt?: number } | null,
  ) {
    const ok = updateStore((current) => {
      if (current.owner !== sent.owner) return
      const base = sent.revisions?.[id] ?? 0
      if ((current.revisions?.[id] ?? 0) !== base) return
      // An older acknowledgement advances the base for its successor, but
      // never marks that successor synced or clears its pending deletion.
      if (reply) current.revisions![id] = reply.revision
      if (current.changes?.[id] !== sent.changes?.[id]) return
      if (!reply) {
        current.rejected![id] = true
      } else if (current.slots[id] && reply.savedAt !== undefined) {
        current.slots[id].savedAt = current.syncedAt![id] = reply.savedAt
      } else {
        delete current.deletedAt?.[id]
      }
    })
    if (!ok) throw new Error('无法保存同步状态')
  }
}
