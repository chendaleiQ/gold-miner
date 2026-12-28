// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createInitialState, loadHighScore, startNewGame } from '../../engine/gameState'
import {
  createSnapshotFromState,
  deleteSlot,
  emptyStore,
  loadSaveStore,
  SAVE_KEY,
  saveToSlot,
} from '../../engine/saveSlots'
import type { SlotId } from '../../types/game'
import { accountDialogs, accountMenu } from '../../accountMenu'
import { CloudSync, mergeProgress } from '../cloud'
import { AUTH_KEY, readAuth, submitDailyScore, submitLeaderboardScore, writeAuth } from '../client'
import { DAILY_RESUME_KEY } from '../../engine/dailySave'

const profile = { nickname: '矿工甲', maskedPhone: '138****8000', bestScore: 150, bestLevel: 3 }
const auth = {
  nickname: profile.nickname,
  maskedPhone: profile.maskedPhone,
  owner: 'A',
  token: 'session-A',
}
const remote = () => ({ ...emptyStore(), bestScore: 150, bestLevel: 3 })
const ok = (data: unknown) => Response.json(data)

function slot(id: SlotId, time: number, score = 100) {
  const state = createInitialState()
  startNewGame(state)
  state.money = state.earned = score
  return createSnapshotFromState(state, id, time)
}

function signedIn() {
  localStorage.setItem(SAVE_KEY, JSON.stringify({ ...emptyStore(), owner: auth.owner }))
  writeAuth(auth)
  const state = createInitialState()
  return { state, cloud: new CloudSync(state, vi.fn()) }
}

afterEach(() => {
  localStorage.clear()
  if (vi.isFakeTimers()) vi.clearAllTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('cloud progress', () => {
  it('defers classic slot merging during daily login, including reconnect and board reads', async () => {
    const state = createInitialState()
    state.mode = 'daily'
    state.phase = 'gameOver'
    state.earned = 8000
    const cloud = new CloudSync(state, vi.fn())
    saveToSlot(slot(1, 100))
    const original = localStorage.getItem(SAVE_KEY)
    const data = remote()
    data.slots[1] = slot(1, 200)
    const fetch = vi.fn().mockResolvedValueOnce(ok({ ...data, user: profile, token: 'daily' }))
    vi.stubGlobal('fetch', fetch)
    await cloud.login('13800138000')
    expect(cloud.auth?.token).toBe('daily')
    await cloud.refresh()
    await cloud.flush()
    expect(localStorage.getItem(SAVE_KEY)).toBe(original)
    expect(state).toMatchObject({ mode: 'daily', phase: 'gameOver', earned: 8000 })
    state.mode = 'classic'
    state.phase = 'title'
    cloud.finishDailyLogin()
    expect(readAuth()?.token).toBe('daily')
    expect(loadSaveStore().slots[1]).toEqual(data.slots[1])
    expect(loadHighScore()).toEqual({ score: 150, level: 3 })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('discards expired daily credentials and ignores a late 401 from an older session', async () => {
    const state = createInitialState()
    state.mode = 'daily'
    const cloud = new CloudSync(state, vi.fn())
    const fetch = vi.fn()
      .mockResolvedValueOnce(ok({ ...remote(), user: profile, token: 'first' }))
      .mockResolvedValueOnce(ok({ ...remote(), user: profile, token: 'next' }))
    vi.stubGlobal('fetch', fetch)
    await cloud.login('13800138000')
    cloud.expireSession('first')
    cloud.finishDailyLogin()
    expect(cloud.auth).toBeNull()
    expect(readAuth()).toBeNull()
    expect(localStorage.getItem(SAVE_KEY)).toBeNull()
    await cloud.login('13800138001')
    cloud.expireSession('first')
    expect(cloud.auth?.token).toBe('next')
  })

  it('merges three guest slots independently, uploads only newer copies and preserves cumulative earnings', async () => {
    const data = remote()
    data.slots[1] = slot(1, 300)
    data.slots[2] = slot(2, 100)
    data.activeSlotId = 1
    saveToSlot(slot(1, 200))
    saveToSlot(slot(2, 200))
    saveToSlot(slot(3, 250))
    const state = createInitialState()
    state.highScore = { score: 500, level: 2 }
    const fetch = vi.fn(async (url: string, options: RequestInit) => {
      if (url === './api/auth/login') return ok({ ...data, user: profile, token: 'a' })
      expect(options.headers).toMatchObject({ Authorization: 'Bearer a' })
      return ok({ savedAt: 900, revision: 1 })
    })
    vi.stubGlobal('fetch', fetch)
    const cloud = new CloudSync(state, vi.fn())
    await cloud.login('13800138000', '矿工甲')
    await vi.waitFor(() => expect(loadSaveStore().slots[3]?.savedAt).toBe(900))
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      './api/auth/login',
      './api/leaderboard/submit',
      './api/saves/2',
      './api/saves/3',
    ])
    const bodies = fetch.mock.calls.map(([, options]) => JSON.parse(String(options.body)))
    expect(bodies[1]).toEqual({ score: 500, level: 3 })
    expect(bodies[2].setActive).toBe(false)
    expect(bodies[3].setActive).toBe(true)
    expect(loadHighScore()).toEqual({ score: 500, level: 3 })
    expect(loadSaveStore().slots[1]).toEqual(data.slots[1])
    expect(localStorage.getItem(AUTH_KEY)).not.toContain('13800138000')
    expect(readAuth()?.owner).toBe(loadSaveStore().owner)
  })

  it('only emits fixed cloud event names after login and a valid save acknowledgement', async () => {
    const events: unknown[] = []
    const listen = (event: Event) => events.push((event as CustomEvent).detail)
    window.addEventListener('site:metric', listen)
    try {
      const cloud = new CloudSync(createInitialState(), vi.fn())
      const fetch = vi.fn()
        .mockResolvedValueOnce(ok({ ...remote(), user: profile, token: 'PRIVATE' }))
        .mockResolvedValueOnce(ok({ savedAt: 1234, revision: 1 }))
        .mockResolvedValueOnce(ok({ revision: 2 }))
      vi.stubGlobal('fetch', fetch)
      await cloud.login('13800138000', '矿工甲')
      expect(events).toEqual(['cloud_login'])
      saveToSlot(slot(1, 100))
      await cloud.flush()
      saveToSlot(slot(1, 1500))
      vi.useFakeTimers()
      expect(await cloud.flush()).toEqual({ ok: false })
      expect(events).toEqual(['cloud_login', 'save_sync'])
    } finally {
      window.removeEventListener('site:metric', listen)
    }
  })

  it('keeps a cloud-only save, the higher remote score and the local level', () => {
    const data = remote()
    data.slots[3] = slot(3, 800)
    data.activeSlotId = 3
    const result = mergeProgress(emptyStore(), { score: 20, level: 5 }, 'A', data)
    expect(result.store.slots).toEqual(data.slots)
    expect(result.store.activeSlotId).toBe(3)
    expect(result.best).toEqual({ score: 150, level: 5 })
    expect(result.pending).toEqual([])
  })

  it('keeps an expired account isolated even when both masked numbers are identical', async () => {
    const state = createInitialState()
    const cloud = new CloudSync(state, vi.fn())
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(ok({ ...remote(), user: profile, token: 'a' }))
      .mockResolvedValueOnce(Response.json({}, { status: 401 }))
      .mockResolvedValueOnce(Response.json({}, { status: 401 }))
      .mockResolvedValueOnce(ok({ ...remote(), user: profile, token: 'b' }))
    vi.stubGlobal('fetch', fetch)
    await cloud.login('13800138000')
    const ownerA = cloud.auth!.owner
    startNewGame(state)
    state.phase = 'paused'
    state.activeSlotId = 1
    state.highScore = { score: 7000, level: 8 }
    saveToSlot(slot(1, 100, 7000))
    await cloud.refresh()
    expect(readAuth()).toBeNull()
    expect(cloud.auth).toBeNull()
    expect(loadSaveStore().slots[1]?.score).toBe(7000)
    expect(loadSaveStore().owner).toBe(ownerA)
    await cloud.login('13811118000')
    expect(cloud.auth!.owner).not.toBe(ownerA)
    expect(loadSaveStore().slots).toEqual(emptyStore().slots)
    expect(state.phase).toBe('title')
    expect(state.activeSlotId).toBeNull()
    expect(state.highScore).toEqual({ score: 150, level: 3 })
    expect(fetch).toHaveBeenCalledTimes(4)
  })

  it('retains local progress on a network failure and retries after reconnecting', async () => {
    const { cloud } = signedIn()
    const save = slot(2, 100)
    saveToSlot(save)
    const fetch = vi.fn().mockRejectedValue(new Error('offline'))
    vi.stubGlobal('fetch', fetch)
    cloud.save(2)
    await vi.waitFor(() => expect(cloud.offline).toBe(true))
    expect(loadSaveStore().slots[2]).toEqual(save)
    expect(readAuth()).toEqual(auth)
    fetch
      .mockResolvedValueOnce(ok(profile))
      .mockResolvedValueOnce(ok(remote()))
      .mockResolvedValueOnce(ok({ savedAt: 432, revision: 1 }))
    await cloud.refresh()
    await vi.waitFor(() => expect(loadSaveStore().slots[2]?.savedAt).toBe(432))
    expect(cloud.offline).toBe(false)
    expect(fetch.mock.calls.at(-1)?.[0]).toBe('./api/saves/2')
  })

  it('coalesces autosaves and sends a delete after an in-flight upload', async () => {
    vi.useFakeTimers()
    const { cloud } = signedIn()
    let finish!: (reply: Response) => void
    const fetch = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            finish = resolve
          }),
      )
      .mockResolvedValueOnce(ok({ ok: true, revision: 2 }))
    vi.stubGlobal('fetch', fetch)
    for (const t of [100, 200, 300]) {
      saveToSlot(slot(1, t))
      cloud.save(1, false)
    }
    expect(fetch).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(800)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(JSON.parse(fetch.mock.calls[0][1].body).snapshot.savedAt).toBe(300)
    deleteSlot(1)
    cloud.save(1)
    finish(ok({ savedAt: 500, revision: 1 }))
    await vi.advanceTimersByTimeAsync(5)
    expect(fetch.mock.calls.map(([, opt]) => opt.method)).toEqual(['PUT', 'DELETE'])
    expect(loadSaveStore().slots[1]).toBeNull()
    expect(loadSaveStore().deletedAt?.[1]).toBeUndefined()
  })

  it('does not resurrect deleted slots after a reload or erase a newer remote save', () => {
    signedIn()
    const data = remote()
    data.slots[1] = slot(1, 100)
    data.slots[2] = slot(2, 300)
    // Only a revision proving deletion and re-use supersedes the offline delete.
    Object.assign(data, { revisions: { 1: 1, 2: 3 }, deletedRevisions: { 2: 2 } })
    const local = loadSaveStore()
    local.deletedAt = { 1: 200, 2: 200 }
    local.syncedAt = { 3: 100 }
    local.slots[3] = slot(3, 100)
    const result = mergeProgress(local, { score: 0, level: 1 }, auth.owner, data)
    expect(result.store.slots).toEqual({ 1: null, 2: data.slots[2], 3: null })
    expect(result.pending).toEqual([1])
  })

  it('waits for the in-flight refresh and delayed save before revoking and clearing', async () => {
    const { cloud } = signedIn()
    let finishRead!: (reply: Response) => void
    let finishWrite!: (reply: Response) => void
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(ok(profile))
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            finishRead = resolve
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            finishWrite = resolve
          }),
      )
      .mockResolvedValueOnce(ok({ ok: true }))
    vi.stubGlobal('fetch', fetch)
    const refresh = cloud.refresh()
    saveToSlot(slot(1, 100))
    cloud.save(1, false)
    const logout = cloud.logout()
    await Promise.resolve()
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(readAuth()).toEqual(auth)
    finishRead(ok(remote()))
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(3))
    expect(fetch.mock.calls[2][0]).toBe('./api/saves/1')
    expect(loadSaveStore().slots[1]?.savedAt).toBe(100)
    finishWrite(ok({ savedAt: 600, revision: 1 }))
    expect(await refresh).toEqual({ ok: true })
    await logout
    expect(fetch.mock.calls[3][0]).toBe('./api/auth/logout')
    expect(readAuth()).toBeNull()
    expect(loadSaveStore()).toEqual(emptyStore())
    expect(loadHighScore()).toEqual({ score: 0, level: 1 })
  })

  it('aborts logout if an in-flight sync fails, keeping the owner, token, score and save', async () => {
    vi.useFakeTimers()
    const { cloud } = signedIn()
    const fetch = vi.fn().mockRejectedValue(new TypeError('offline'))
    vi.stubGlobal('fetch', fetch)
    saveToSlot(slot(2, 12))
    cloud.save(2)
    const flushing = cloud.flush()
    await expect(cloud.logout()).rejects.toThrow('本机进度已保留')
    expect(await flushing).toEqual({ ok: false })
    expect(readAuth()).toEqual(auth)
    expect(loadSaveStore()).toMatchObject({ owner: 'A', slots: { 2: { savedAt: 12 } } })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('shows a Chinese sync error in the open account dialog and retains progress on a malformed ACK', async () => {
    const { cloud } = signedIn()
    document.body.innerHTML = accountDialogs
    const menu = accountMenu(cloud)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ok({ ok: true, revision: 1 })))
    saveToSlot(slot(1, 11))
    menu.handle('account')
    menu.handle('logout')
    await vi.waitFor(() =>
      expect(document.getElementById('account-error')?.textContent).toContain('本机进度已保留'),
    )
    expect(document.querySelector('dialog[open]')).not.toBeNull()
    expect(loadSaveStore().slots[1]?.savedAt).toBe(11)
    expect(readAuth()).toEqual(auth)
    document.body.innerHTML = ''
  })

  it.each([503, 429, 0])(
    'retains failed writes and backs off across autosaves (%s)',
    async (status) => {
      vi.useFakeTimers()
      const { cloud } = signedIn()
      const fetch = vi.fn()
      for (let attempt = 0; attempt < 2; attempt++) {
        if (status) fetch.mockResolvedValueOnce(Response.json({}, { status }))
        else fetch.mockRejectedValueOnce(new TypeError('offline'))
      }
      fetch.mockResolvedValueOnce(ok({ revision: 1, savedAt: 99 }))
      vi.stubGlobal('fetch', fetch)
      saveToSlot(slot(1, 1))
      expect(await cloud.flush()).toEqual({ ok: false })
      await vi.advanceTimersByTimeAsync(2000)
      saveToSlot(slot(1, 2))
      cloud.save(1)
      expect(fetch).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(2000)
      expect(fetch).toHaveBeenCalledTimes(2)
      expect(JSON.parse(fetch.mock.calls[1][1].body).snapshot.savedAt).toBe(2)
      await vi.advanceTimersByTimeAsync(7999)
      expect(fetch).toHaveBeenCalledTimes(2)
      await vi.advanceTimersByTimeAsync(1)
      expect(loadSaveStore().syncedAt?.[1]).toBe(99)
      expect(cloud.offline).toBe(false)
    },
  )

  it.each([400, 422])(
    'quarantines only the rejected task (%s) until the next edit',
    async (status) => {
      const { cloud } = signedIn()
      const log = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const fetch = vi
        .fn()
        .mockResolvedValueOnce(Response.json({}, { status }))
        .mockResolvedValueOnce(ok({ revision: 1, savedAt: 80 }))
        .mockResolvedValueOnce(ok({ revision: 1 }))
        .mockResolvedValueOnce(ok({ revision: 1, savedAt: 90 }))
      vi.stubGlobal('fetch', fetch)
      saveToSlot(slot(1, 10))
      saveToSlot(slot(2, 20))
      deleteSlot(3)
      expect(await cloud.flush()).toEqual({ ok: false })
      expect(log).toHaveBeenCalledTimes(1)
      expect(loadSaveStore().syncedAt?.[2]).toBe(80)
      expect(loadSaveStore().deletedAt?.[3]).toBeUndefined()
      await expect(cloud.logout()).rejects.toThrow('本机进度已保留')
      expect(fetch).toHaveBeenCalledTimes(3)
      saveToSlot(slot(1, 11))
      expect(await cloud.flush()).toEqual({ ok: true })
      expect(loadSaveStore().syncedAt?.[1]).toBe(90)
    },
  )

  it('continues with pending deletes after a rejected score submission', async () => {
    const { cloud } = signedIn()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json({}, { status: 400 }))
      .mockResolvedValueOnce(ok({ revision: 1 }))
    vi.stubGlobal('fetch', fetch)
    deleteSlot(1)
    cloud.submit()
    expect(await cloud.flush()).toEqual({ ok: false })
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      './api/leaderboard/submit',
      './api/saves/1',
    ])
    expect(loadSaveStore().deletedAt?.[1]).toBeUndefined()
  })

  it('retries an offline delete after reload even when the server clock is far ahead', async () => {
    vi.useFakeTimers()
    const { cloud } = signedIn()
    const data = remote()
    data.slots[1] = slot(1, 9_000_000_000_000)
    data.revisions = { 1: 5 }
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(ok(profile))
      .mockResolvedValueOnce(ok(data))
      .mockResolvedValueOnce(ok({ revision: 6 }))
    vi.stubGlobal('fetch', fetch)
    deleteSlot(1)
    expect(await cloud.flush()).toEqual({ ok: false })
    expect(loadSaveStore().deletedAt?.[1]).toBeDefined()
    const reloaded = new CloudSync(createInitialState(), vi.fn())
    expect(await reloaded.refresh()).toEqual({ ok: true })
    expect(fetch.mock.calls[3][1]).toMatchObject({ method: 'DELETE', body: '{"revision":5}' })
    expect(loadSaveStore().slots[1]).toBeNull()
    expect(loadSaveStore().deletedAt?.[1]).toBeUndefined()
    expect(loadSaveStore().revisions?.[1]).toBe(6)
  })

  it('finishes a delete when a timed-out upload actually committed on the server', async () => {
    vi.useFakeTimers()
    const { cloud } = signedIn()
    const data = remote()
    data.slots[1] = slot(1, 1000)
    data.revisions = { 1: 1 }
    let fail!: () => void
    const fetch = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<Response>((_, reject) => {
            fail = () => reject(new Error('timeout'))
          }),
      )
      .mockResolvedValueOnce(Response.json({}, { status: 409 }))
      .mockResolvedValueOnce(ok(profile))
      .mockResolvedValueOnce(ok(data))
      .mockResolvedValueOnce(ok({ revision: 2 }))
    vi.stubGlobal('fetch', fetch)
    saveToSlot(slot(1, 1))
    const uploading = cloud.flush()
    deleteSlot(1)
    cloud.save(1)
    fail()
    expect(await uploading).toEqual({ ok: false })
    await vi.advanceTimersByTimeAsync(4000)
    expect(fetch.mock.calls.map(([, options]) => options.method)).toEqual([
      'PUT',
      'DELETE',
      'GET',
      'GET',
      'DELETE',
    ])
    expect(JSON.parse(fetch.mock.calls[4][1].body)).toEqual({ revision: 1 })
    expect(loadSaveStore().slots[1]).toBeNull()
    expect(loadSaveStore().deletedAt?.[1]).toBeUndefined()
    expect(loadSaveStore().revisions?.[1]).toBe(2)
  })

  it('does not acknowledge a newer local edit with the same timestamp', async () => {
    const { cloud } = signedIn()
    let finish!: (reply: Response) => void
    const fetch = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            finish = resolve
          }),
      )
      .mockResolvedValueOnce(ok({ revision: 2, savedAt: 500 }))
    vi.stubGlobal('fetch', fetch)
    saveToSlot(slot(1, 100))
    const flushing = cloud.flush()
    saveToSlot(slot(1, 100, 220))
    cloud.save(1)
    finish(ok({ revision: 1, savedAt: 700 }))
    expect(await flushing).toEqual({ ok: true })
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toMatchObject({
      revision: 1,
      snapshot: { score: 220 },
    })
    expect(loadSaveStore().slots[1]).toMatchObject({ score: 220, savedAt: 500 })
  })

  it('resolves stale PUT conflicts using tombstones regardless of device clock', async () => {
    const { cloud } = signedIn()
    saveToSlot(slot(1, 9_000_000_000_000))
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json({}, { status: 409 }))
      .mockResolvedValueOnce(ok(profile))
      .mockResolvedValueOnce(ok({ ...remote(), revisions: { 1: 7 }, deletedRevisions: { 1: 7 } }))
    vi.stubGlobal('fetch', fetch)
    expect(await cloud.flush()).toEqual({ ok: true })
    expect(fetch).toHaveBeenCalledTimes(3)
    expect(loadSaveStore().slots[1]).toBeNull()
  })

  it('revokes a stale token on a 401 write without losing the slot or its owner', async () => {
    const { cloud } = signedIn()
    const progress = slot(1, 500)
    saveToSlot(progress)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({}, { status: 401 })))
    cloud.save(1)
    await cloud.flush()
    expect(cloud.auth).toBeNull()
    expect(readAuth()).toBeNull()
    expect(loadSaveStore()).toMatchObject({ owner: 'A', slots: { 1: progress } })
  })

  it('does not replace account B when a background read from tab A finishes late', async () => {
    const { cloud } = signedIn()
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(ok(profile)).mockResolvedValueOnce(ok(remote())),
    )
    const reading = cloud.refresh()
    const store = { ...emptyStore(), owner: 'B' }
    store.slots[2] = slot(2, 100, 440)
    localStorage.setItem(SAVE_KEY, JSON.stringify(store))
    writeAuth({ ...auth, owner: 'B', token: 'session-B' })
    await reading
    expect(readAuth()?.token).toBe('session-B')
    expect(loadSaveStore()).toMatchObject(store)
  })
})

it('caps only outbound leaderboard fields for deep runs', async () => {
  const fetch = vi.fn().mockImplementation(() => Promise.resolve(ok({})))
  vi.stubGlobal('fetch', fetch)
  const run = { day: '2026-12-28', score: 18_000_000, level: 1024, maxCombo: 1500 }
  await submitLeaderboardScore('token', run.score, run.level)
  await submitDailyScore(run, 'token')
  expect(fetch.mock.calls.map(([, init]) => JSON.parse(init.body))).toEqual([
    { score: 10_000_000, level: 1024 },
    { day: run.day, score: 10_000_000, level: 999, maxCombo: 999 },
  ])
  expect(run.score).toBe(18_000_000)
})

it('clears daily progress before notifying logout listeners or contacting the server', async () => {
  const { state } = signedIn()
  localStorage.setItem(DAILY_RESUME_KEY, 'private')
  const observed: (string | null)[] = []
  const cloud = new CloudSync(state, () => {
    if (!readAuth()) observed.push(localStorage.getItem(DAILY_RESUME_KEY))
  })
  vi.stubGlobal('fetch', async () => {
    observed.push(localStorage.getItem(DAILY_RESUME_KEY))
    return ok({})
  })
  await cloud.logout()
  expect(observed).toEqual([null, null])
})

it.each(['close', 'title', 'restart'])('ignores delayed guest login after %s', async (action) => {
  document.body.innerHTML = accountDialogs
  const state = createInitialState()
  state.mode = 'daily'
  state.phase = 'dailyComplete'
  const cloud = new CloudSync(state, vi.fn())
  const onLogin = vi.fn()
  const menu = accountMenu(cloud, onLogin)
  let resolve!: (reply: Response) => void
  const response = new Promise<Response>((done) => (resolve = done))
  const fetch = vi.fn(() => response)
  vi.stubGlobal('fetch', fetch)
  menu.handle('account')
  document.querySelector<HTMLInputElement>('[name=phone]')!.value = '13800138000'
  const form = document.querySelector('form')!
  const pending = form.onsubmit!(new SubmitEvent('submit'))
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce())
  if (action === 'close') menu.handle('close-account')
  else {
    menu.dismiss()
    if (action === 'title') {
      state.mode = 'classic'
      state.phase = 'title'
    } else state.dailyRunId = 'next'
  }
  menu.handle('account')
  resolve(ok({ ...remote(), user: profile, token: 'late' }))
  await pending
  expect(onLogin).not.toHaveBeenCalled()
  expect(cloud.auth).toBeNull()
  expect(readAuth()).toBeNull()
  expect(localStorage.getItem(SAVE_KEY)).toBeNull()
  expect(document.querySelector('#account[open]')).not.toBeNull()
  menu.dismiss()
})

it('keeps classic personal level and ignores a late daily board from a previous menu', async () => {
  document.body.innerHTML = accountDialogs
  const { cloud } = signedIn()
  let resolve!: (reply: Response) => void
  const response = new Promise<Response>((done) => (resolve = done))
  const fetch = vi.fn().mockReturnValueOnce(response).mockResolvedValueOnce(
    ok({ entries: [], myEntry: { rank: 63, bestScore: 888, bestLevel: 42 } }),
  )
  vi.stubGlobal('fetch', fetch)
  const first = accountMenu(cloud)
  const pending = first.showBoard(true)
  first.handle('close-board')
  const second = accountMenu(cloud)
  await second.showBoard()
  const banner = document.getElementById('my-rank')!
  expect(banner.textContent).toContain('第 42 关')
  resolve(ok({ day: 'old', entries: [], myEntry: { rank: 1, bestLevel: 1 } }))
  await pending
  expect(banner.textContent).toContain('第 42 关')
  expect(document.getElementById('board-day')!.textContent).toBe('')
  second.dismiss()
})

it.each(['flush', 'fetch'])('restores the guest login button when the session expires during %s', async stage => {
  document.body.innerHTML = accountDialogs
  const { cloud } = signedIn()
  const menu = accountMenu(cloud)
  if (stage === 'flush') vi.spyOn(cloud, 'flush').mockImplementationOnce(async () => {
    cloud.expireSession(auth.token)
    return { ok: false }
  })
  const fetch = vi.fn(async () => stage === 'fetch'
    ? new Response('{}', { status: 401 })
    : ok({ entries: [], myEntry: null }))
  vi.stubGlobal('fetch', fetch)
  await menu.showBoard()
  expect(cloud.auth).toBeNull()
  expect(document.querySelector('#my-rank [data-action="account"]')?.textContent).toContain('登录')
  menu.dismiss()
})

it('discards a personal rank if the token disappears during the leaderboard request', async () => {
  document.body.innerHTML = accountDialogs
  const { cloud } = signedIn()
  const menu = accountMenu(cloud)
  const fetch = vi.fn().mockImplementationOnce(async () => {
    cloud.expireSession(auth.token)
    return ok({ entries: [], myEntry: { rank: 7, bestLevel: 3, bestScore: 110 } })
  }).mockResolvedValueOnce(ok({ entries: [], myEntry: null }))
  vi.stubGlobal('fetch', fetch)
  await menu.showBoard()
  expect(document.querySelector('#my-rank [data-action="account"]')).toBeTruthy()
  expect(document.querySelector('#my-rank')?.textContent).not.toContain('第 7 名')
  menu.dismiss()
})
