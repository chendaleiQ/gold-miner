// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { writeAuth } from '../../api/client'
import { makeItem } from '../../config/items'
import { LANDSCAPE } from '../../config/world'
import { DAILY_RESUME_KEY, loadDailyResume, saveDailyResume } from '../dailySave'
import { getBeijingDayString, startDailyChallenge, startLevel, tickGame } from '../gameState'
import { emptyStore, SAVE_KEY } from '../saveSlots'

vi.mock('../../render/canvasRenderer', () => ({
  CanvasRenderer: class {
    draw() {}
  },
}))

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
})

it('每日续玩隔离未完成的经典同步，抓取和计分即存，过关请求不阻塞最终提交', async () => {
  const day = getBeijingDayString()
  const s = startDailyChallenge(LANDSCAPE, day)
  startLevel(s, 5)
  tickGame(s, 2)
  s.items = [makeItem('diamond', LANDSCAPE.width / 2, LANDSCAPE.surface + 100)]
  s.perks = { fever_extend: 3 }
  s.feverDuration = 20
  s.feverRemaining = 10
  expect(saveDailyResume(s)).toBe(true)
  const classic = { ...emptyStore(), owner: 'owner' }
  localStorage.setItem(SAVE_KEY, JSON.stringify(classic))
  writeAuth({ token: 'token', nickname: '矿工', maskedPhone: '138****0000', owner: 'owner' })

  let resolvePull!: (r: Response) => void
  let resolveClear!: (r: Response) => void
  const submissions: unknown[] = []
  const fetch = vi.fn((url: string, init: RequestInit) => {
    if (url === './api/saves') return new Promise<Response>((resolve) => (resolvePull = resolve))
    if (url === './api/auth/me') return Promise.resolve(Response.json({ nickname: '矿工' }))
    if (url !== './api/daily-leaderboard/submit') throw Error(url)
    submissions.push(JSON.parse(String(init.body)))
    if (submissions.length === 1)
      return new Promise<Response>((resolve) => (resolveClear = resolve))
    return Promise.resolve(Response.json({ rank: 2 }))
  })
  vi.stubGlobal('fetch', fetch)
  let frame!: FrameRequestCallback
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => (frame = fn))
  document.body.innerHTML = '<main id="app"></main>'
  await import('../../main')
  let time = performance.now()
  const advance = (count: number) => {
    for (let i = 0; i < count; i++) frame((time += 55))
  }
  const click = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!.click()
  const snapshot = () => loadDailyResume(day)!.snapshot
  advance(1)
  const reads = vi.spyOn(localStorage, 'getItem')
  const writes = vi.spyOn(localStorage, 'setItem')
  const removals = vi.spyOn(localStorage, 'removeItem')
  click('[data-action="daily-resume"]')
  expect(document.getElementById('fever')?.getAttribute('aria-valuenow')).toBe('50')
  resolvePull(Response.json({ ...classic, bestScore: 0, bestLevel: 1 }))
  window.dispatchEvent(new Event('online'))
  await new Promise((resolve) => setTimeout(resolve, 0))
  click('#overlay [data-action="pause"]')
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }))
  advance(1)
  expect(snapshot().hook.grabbedItemId).toBe(0)
  advance(15)
  expect(snapshot()).toMatchObject({ level: 5, phase: 'levelClear', collected: 1 })
  const score = snapshot().earned
  expect(score).toBeGreaterThan(0)
  click('[data-action="shop"]')
  expect(snapshot().phase).toBe('perkPick')
  click('[data-perk]')
  expect(snapshot().phase).toBe('shop')
  click('[data-action="next"]')
  expect(snapshot()).toMatchObject({ level: 6, phase: 'levelIntro' })
  advance(1700)
  expect(localStorage.getItem(DAILY_RESUME_KEY)).toBeNull()
  expect(submissions).toEqual([5, 6].map((level) => ({ day, level, score, maxCombo: 1 })))
  await vi.waitFor(() => expect(document.body.textContent).toContain('今日排名 · 第 2 名'))
  resolveClear(Response.json({ rank: 9 }))
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(document.body.textContent).toContain('今日排名 · 第 2 名')
  expect(fetch).toHaveBeenCalledTimes(4)
  for (const spy of [reads, writes, removals])
    expect(spy.mock.calls.some(([key]) => key === SAVE_KEY)).toBe(false)
})
