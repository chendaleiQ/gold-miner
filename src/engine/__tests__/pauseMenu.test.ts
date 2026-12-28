// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { createInitialState, startNewGame, tickGame } from '../gameState'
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

it('only restarts from pause on a second tap, preserving backups and clearing stale confirmations', async () => {
  vi.useFakeTimers()
  let frame!: FrameRequestCallback
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
    frame = fn
  })
  document.body.innerHTML = '<main id="app"></main>'
  const s = createInitialState()
  startNewGame(s)
  tickGame(s, 2)
  s.money = s.earned = 325
  s.dynamiteCount = 5
  const backup = createSnapshotFromState(s, 1)
  saveToSlot(backup)
  saveToSlot(createSnapshotFromState(s, 2))
  await import('../../main')
  frame(performance.now())
  const button = (action: string) =>
    document.querySelector<HTMLButtonElement>(`button[data-action="${action}"]:not([disabled])`)!
  const click = (action: string) => button(action).click()
  expect(
    [...document.querySelectorAll<HTMLButtonElement>('#hud button')].map((el) => el.dataset.action),
  ).toEqual(['pause', 'sound'])
  for (const tag of ['input', 'textarea', 'select', 'div']) {
    const field = document.createElement(tag)
    if (tag === 'div') field.contentEditable = 'true'
    document.body.append(field)
    for (const code of ['Space', 'KeyQ', 'ShiftLeft', 'KeyP', 'KeyM']) {
      const event = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true })
      field.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(false)
    }
    field.remove()
  }
  const composing = new KeyboardEvent('keydown', { code: 'Space', isComposing: true, cancelable: true })
  window.dispatchEvent(composing)
  expect(composing.defaultPrevented).toBe(false)
  click('continue')
  expect(button('restart').textContent).toBe('重新开始')
  click('restart')
  expect(button('restart').textContent).toBe('确认重开？')
  expect(loadSaveStore().slots[2]?.score).toBe(325)
  vi.advanceTimersByTime(3001)
  expect(button('restart').textContent).toBe('重新开始')
  click('restart')
  click('pause')
  expect(button('restart')).toBeNull()
  document.getElementById('pause')!.click()
  expect(button('restart').textContent).toBe('重新开始')
  click('bgm')
  expect(button('bgm').getAttribute('aria-pressed')).toBe('false')
  expect(button('sfx').getAttribute('aria-pressed')).toBe('true')
  click('restart')
  click('restart')
  const store = loadSaveStore()
  expect(store.activeSlotId).toBe(2)
  expect(store.slots[1]).toEqual(backup)
  expect(store.slots[2]).toMatchObject({
    score: 0,
    earned: 0,
    level: 1,
    phase: 'levelIntro',
    minerId: 'veteran',
    dynamiteCount: 2,
    goalCelebrated: false,
  })
  expect(store.slots[3]).toBeNull()

  // A player who deleted the active slot can restart into the first vacancy.
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP' }))
  document.querySelector<HTMLButtonElement>('#overlay [data-action="saves"]')!.click()
  const remove = () =>
    document.querySelector<HTMLButtonElement>('[data-slot="2"][data-op="delete"]')!.click()
  for (const selector of ['[data-slot="1"][data-op="save"]', '[data-slot="2"][data-op="delete"]']) {
    const original = document.querySelector<HTMLButtonElement>(selector)!
    original.focus()
    original.click()
    const confirmation = document.querySelector(selector + '.confirm')
    expect(confirmation).not.toBe(original)
    expect(document.activeElement).toBe(confirmation)
  }
  remove()
  click('close-saves')
  expect(loadSaveStore().activeSlotId).toBeNull()
  click('restart')
  click('restart')
  expect(loadSaveStore()).toMatchObject({
    activeSlotId: 2,
    slots: { 1: backup, 2: { score: 0 }, 3: null },
  })
})
