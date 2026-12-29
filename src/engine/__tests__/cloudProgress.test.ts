// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import * as analytics from '../../analytics'
import { writeAuth } from '../../api/client'
import type { GameState } from '../../types/game'
import { loadMeta } from '../achievements'
import { createInitialState, startLevel, startNewGame, tickGame } from '../gameState'
import { createSnapshotFromState, emptyStore, SAVE_KEY } from '../saveSlots'

let live: GameState
vi.mock('../../render/canvasRenderer', () => ({
  CanvasRenderer: class {
    draw(state: GameState) { live = state }
  },
}))

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
})

it('ignores the history in a late cloud replacement and counts only subsequent gameplay', async () => {
  const track = vi.spyOn(analytics, 'track')
  const progressEvents = () => track.mock.calls.map(([name]) => name)
    .filter(name => name === 'boss_defeat' || name === 'contract_clear')
  const run = createInitialState()
  startNewGame(run, () => 0, 'demolitionist')
  const local = emptyStore()
  local.activeSlotId = 1
  local.slots[1] = createSnapshotFromState(run, 1, 100)
  localStorage.setItem(SAVE_KEY, JSON.stringify({
    ...local, owner: 'owner', syncedAt: { 1: 100 }, revisions: { 1: 1 },
  }))
  writeAuth({ token: 'token', nickname: '矿工', maskedPhone: '138****0000', owner: 'owner' })
  let resolvePull!: (response: Response) => void
  vi.stubGlobal('fetch', (url: string) => {
    if (url === './api/saves') return new Promise<Response>(resolve => { resolvePull = resolve })
    if (url === './api/auth/me') return Promise.resolve(Response.json({ nickname: '矿工' }))
    if (url === './api/leaderboard/submit') return Promise.resolve(Response.json({ ok: true }))
    if (url === './api/saves/1') return Promise.resolve(Response.json({ revision: 3, savedAt: 300 }))
    throw Error(url)
  })
  let frame!: FrameRequestCallback
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => (frame = fn))
  document.body.innerHTML = '<main id="app"></main>'
  await import('../../main')
  let time = performance.now()
  const advance = () => frame(time += 55)
  advance()
  document.querySelector<HTMLButtonElement>('[data-action="continue"]')!.click()
  expect(live).toMatchObject({ phase: 'paused', level: 1, bossesDefeatedCount: 0, contractsClearedCount: 0 })

  startLevel(run, 21)
  run.bossesDefeatedCount = 2
  run.contractsClearedCount = 4
  resolvePull(Response.json({
    slots: { 1: createSnapshotFromState(run, 1, 200) }, activeSlotId: 1, revisions: { 1: 2 },
    bestLevel: 21, bestScore: 0,
  }))
  await vi.waitFor(() => expect(live.level).toBe(21))
  advance()
  expect(live).toMatchObject({ bossesDefeatedCount: 2, contractsClearedCount: 4 })
  expect(progressEvents()).toEqual([])
  expect(loadMeta()).toMatchObject({ bestLevel: 21, bossesDefeated: 0, contractsCleared: 0 })

  // Skip to the next boss and finish the fight through the actual ultimate and game clock.
  startLevel(live, 30)
  tickGame(live, 2)
  live.money = live.earned = live.target
  live.activeContract = 'glass_hook'
  live.timeLeft = 0.01
  live.boss!.hp = 1
  live.ultimateCharge = 100
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ' }))
  advance()
  advance()
  expect(progressEvents()).toEqual(['boss_defeat', 'contract_clear'])
  expect(loadMeta()).toMatchObject({ bossesDefeated: 1, contractsCleared: 1 })

  track.mockClear()
  live.bossesDefeatedCount += 100
  live.contractsClearedCount += 100
  advance()
  advance()
  expect(progressEvents()).toEqual([...Array(4).fill('boss_defeat'), ...Array(4).fill('contract_clear')])
})
