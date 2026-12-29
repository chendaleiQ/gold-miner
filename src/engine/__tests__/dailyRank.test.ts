// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import * as analytics from '../../analytics'
import { writeAuth } from '../../api/client'
import * as metaMenu from '../../metaMenu'
import { getBeijingDayString } from '../gameState'
import { emptyStore, SAVE_KEY } from '../saveSlots'

vi.mock('../../render/canvasRenderer', () => ({
  CanvasRenderer: class { draw() {} },
}))

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
})

it('ignores failed, invalid, expired and superseded daily submissions', async () => {
  const track = vi.spyOn(analytics, 'track')
  const events = () => track.mock.calls.map(([name]) => name)
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-31T15:59:59Z'))
  const day = getBeijingDayString()
  const classic = { ...emptyStore(), owner: 'owner' }
  localStorage.setItem(SAVE_KEY, JSON.stringify(classic))
  writeAuth({ token: 'token', nickname: '矿工', maskedPhone: '138****0000', owner: 'owner' })
  let reply!: (response: Response) => void
  const fetch = vi.fn((url: string) => {
    if (url === './api/saves') return Promise.resolve(Response.json({ ...classic, bestScore: 0, bestLevel: 1 }))
    if (url === './api/auth/me') return Promise.resolve(Response.json({ nickname: '矿工' }))
    if (url === './api/daily-leaderboard/submit') return new Promise<Response>(resolve => { reply = resolve })
    if (url === './api/daily-leaderboard?day=' + day) return Promise.resolve(Response.json({ day, entries: [] }))
    throw Error(url)
  })
  vi.stubGlobal('fetch', fetch)
  let frame!: FrameRequestCallback
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => (frame = fn))
  document.body.innerHTML = '<main id="app"></main>'
  await import('../../main')
  const click = (action: string) => document.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)!.click()
  const share = vi.spyOn(metaMenu, 'triggerShareCopy').mockResolvedValue(true)
  let time = performance.now()
  frame(time)
  click('daily')
  for (let i = 0; i < 1700; i++) frame(time += 55)
  expect(events()).toEqual(['daily_start', 'daily_complete'])
  reply(Response.json({ ok: true, day: '2027-01-01', rank: 7 }))
  await vi.waitFor(() => expect(document.querySelector('.daily-rank')?.textContent).toContain('日期不符'))
  click('share')
  expect(share.mock.calls[0][0].rank).toBe(0)
  click('daily-result')
  reply(Response.json({ error: 'offline' }, { status: 503 }))
  await vi.waitFor(() => expect(document.querySelector('.daily-rank')?.textContent).toContain('提交失败'))
  expect(events()).toEqual(['daily_start', 'daily_complete'])

  click('daily-result')
  reply(Response.json({ day, rank: 7 }))
  await vi.waitFor(() => expect(document.querySelector('.daily-rank')?.textContent).toContain('提交失败'))
  expect(events()).toEqual(['daily_start', 'daily_complete'])

  click('daily-result')
  reply(Response.json({ ok: true, day, rank: 0 }))
  await vi.waitFor(() => expect(document.querySelector('#leaderboard[open]')).toBeTruthy())
  click('close-board')
  click('daily-result')
  clock.mockReturnValue(Date.parse('2026-12-31T16:00:01Z'))
  reply(Response.json({ ok: true, day, rank: 8 }))
  await vi.waitFor(() => expect(document.querySelector('#leaderboard[open]')).toBeTruthy())
  expect(fetch.mock.lastCall?.[0]).toBe('./api/daily-leaderboard?day=2026-12-31')
  click('close-board')
  clock.mockReturnValue(Date.parse('2026-12-31T15:59:59Z'))
  click('share')
  expect(share.mock.calls[1][0].rank).toBe(0)

  click('daily-result')
  const previousAttempt = reply
  document.querySelector<HTMLButtonElement>('#overlay [data-action="daily"]')!.click()
  for (let i = 0; i < 1700; i++) frame(time += 55)
  // Both attempts are now at settlement on the same day, with the same login.
  expect(reply).not.toBe(previousAttempt)
  previousAttempt(Response.json({ ok: true, day, rank: 1 }))
  await new Promise(resolve => setTimeout(resolve, 0))
  expect(events()).toEqual([
    'daily_start', 'daily_complete', 'daily_leaderboard_open', 'daily_leaderboard_open',
    'daily_start', 'daily_complete',
  ])
  reply(Response.json({ ok: true, day, rank: 2 }))
  await vi.waitFor(() => expect(document.querySelector('.daily-rank')?.textContent).toContain('第 2 名'))
  expect(events().filter(name => name === 'daily_submit')).toHaveLength(1)
})
