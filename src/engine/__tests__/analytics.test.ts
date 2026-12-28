// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { loadAnalytics, track } from '../../analytics'
import { createInitialState, startNewGame, tickGame } from '../gameState'
import { createSnapshotFromState, saveToSlot } from '../saveSlots'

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

it('does not interrupt play if the analytics hook is blocked', () => {
  vi.spyOn(window, 'dispatchEvent').mockImplementation(() => {
    throw new Error('blocked')
  })
  expect(() => track('game_start')).not.toThrow()
})

it('reports actual starts, restored games, level outcomes and board opens once per transition', async () => {
  const events: unknown[] = []
  window.addEventListener('site:metric', (e) => events.push((e as CustomEvent).detail))
  let frame!: FrameRequestCallback
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
    frame = fn
  })
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ entries: [] })))
  document.body.innerHTML = '<main id="app"></main>'
  const s = createInitialState()
  startNewGame(s)
  tickGame(s, 2)
  s.money = s.earned = s.target
  s.timeLeft = 0.01
  saveToSlot(createSnapshotFromState(s, 1))
  await import('../../main')
  let time = performance.now()
  const advance = (count: number) => {
    for (let i = 0; i < count; i++) frame((time += 55))
  }
  const click = (id: string) =>
    document.querySelector<HTMLButtonElement>(`#overlay [data-action="${id}"]`)!.click()
  advance(1)
  document.querySelector<HTMLButtonElement>('#title-actions [data-action="continue"]')!.click()
  click('pause')
  advance(3)
  expect(events).toEqual(['game_continue', 'level_clear'])
  click('shop')
  document.querySelector<HTMLButtonElement>('#overlay [data-perk]')!.click()
  click('next')
  advance(2000)
  expect(events).toEqual(['game_continue', 'level_clear', 'game_over'])
  click('board')
  click('board')
  document.querySelector<HTMLButtonElement>('[data-action="close-board"]')!.click()
  click('start')
  expect(events).toEqual(['game_continue', 'level_clear', 'game_over', 'leaderboard_open', 'game_start'])
})

it('loads the optional visitor script once on the production host only', () => {
  // Keep the head detached so the test never tries to fetch the script.
  const head = document.createElement('head')
  vi.stubGlobal('document', {
    head,
    createElement: document.createElement.bind(document),
    querySelector: head.querySelector.bind(head),
    querySelectorAll: head.querySelectorAll.bind(head),
  })
  const scripts = () => document.querySelectorAll<HTMLScriptElement>('script[src="/_visit.js"]')
  const hostname = vi.spyOn(window.location, 'hostname', 'get')
  hostname.mockReturnValue('localhost')
  loadAnalytics()
  expect(scripts()).toHaveLength(0)
  hostname.mockReturnValue('gold-miner.opentunnel.asia')
  loadAnalytics()
  loadAnalytics()
  expect(scripts()).toHaveLength(1)
  const script = scripts()[0]!
  expect(script.onerror).toBeTypeOf('function')
  expect(() => script.dispatchEvent(new Event('error'))).not.toThrow()
  script.remove()
})
