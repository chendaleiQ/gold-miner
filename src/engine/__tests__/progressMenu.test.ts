// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { applyMetaDelta, loadMeta } from '../achievements'
import { loadDailyResume, saveDailyResume } from '../dailySave'
import {
  createInitialState,
  getBeijingDayString,
  startDailyChallenge,
  startNewGame,
  tickGame,
} from '../gameState'
import { createSnapshotFromState, loadSaveStore, saveToSlot } from '../saveSlots'

vi.mock('../../render/canvasRenderer', () => ({
  CanvasRenderer: class {
    draw() {}
  },
}))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  localStorage.clear()
})

it('credits only new events after switching saves and queues both achievement and miner notices', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-28T09:00:00Z'))
  let frame!: FrameRequestCallback
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => (frame = callback))
  document.body.innerHTML = '<main id="app"></main>'
  const day = getBeijingDayString()
  const classic = createInitialState()
  startNewGame(classic)
  tickGame(classic, 2)
  Object.assign(classic, {
    runBlasts: 2,
    runChests: 4,
    contractsClearedCount: 2,
    bossesDefeatedCount: 1,
  })
  classic.hook.state = 'retracting'
  classic.hook.grabbedItem = classic.items[0]
  classic.items[0].active = false
  expect(saveToSlot(createSnapshotFromState(classic, 1))).toBe(true)
  const daily = startDailyChallenge(classic.world, day)
  tickGame(daily, 2)
  Object.assign(daily, {
    runBlasts: 1,
    runChests: 2,
    contractsClearedCount: 1,
    bossesDefeatedCount: 1,
    ultimateCharge: 100,
  })
  expect(saveDailyResume(daily)).toBe(true)
  applyMetaDelta({ blasts: 14, chests: 6, bossesDefeated: 2, contractsCleared: 3 })
  await import('../../main')
  frame(performance.now())
  const click = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!.click()
  const totals = { totalBlasts: 14, totalChests: 6, bossesDefeated: 2, contractsCleared: 3 }
  click('[data-action="continue"]')
  expect(loadMeta()).toMatchObject(totals)
  click('#overlay [data-action="pause"]')
  click('#bomb')
  totals.totalBlasts++
  expect(loadMeta()).toMatchObject(totals)
  expect(document.querySelector('.meta-toast')?.textContent).toContain('爆破专家')
  vi.advanceTimersByTime(3000)
  expect(document.querySelector('.meta-toast')?.textContent).toContain('爆破狂魔')
  click('#pause')
  click('[data-action="home"]')
  const slots = loadSaveStore()
  click('[data-action="daily-resume"]')
  expect(loadMeta()).toMatchObject(totals)
  click('#overlay [data-action="pause"]')
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ', repeat: true }))
  expect(loadDailyResume(day)?.snapshot.ultimateCharge).toBe(100)
  const key = (type: 'keydown' | 'keyup', code: string, shiftKey = false) =>
    window.dispatchEvent(new KeyboardEvent(type, { code, shiftKey, cancelable: true }))
  key('keydown', 'ShiftLeft', true)
  expect(key('keydown', 'Tab', true)).toBe(true)
  key('keyup', 'Tab', true)
  key('keyup', 'ShiftLeft')
  expect(loadDailyResume(day)?.snapshot.ultimateCharge).toBe(100)
  key('keydown', 'ShiftRight', true)
  expect(loadDailyResume(day)?.snapshot.ultimateCharge).toBe(100)
  key('keyup', 'ShiftRight')
  expect(loadDailyResume(day)?.snapshot.ultimateCharge).toBeLessThan(100)
  expect(loadSaveStore()).toEqual(slots)
  click('#pause')
  click('[data-action="home"]')
  click('[data-action="continue"]')
  frame(performance.now())
  expect(loadMeta()).toMatchObject(totals)
})
