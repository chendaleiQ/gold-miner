// @vitest-environment happy-dom
import { afterEach, expect, expectTypeOf, it, onTestFinished, vi } from 'vitest'
import { accountDialogs, accountMenu } from '../../accountMenu'
import { GAME_EVENTS, loadAnalytics, track, type GameEvent } from '../../analytics'
import { CloudSync } from '../../api/cloud'
import { applyMetaDelta } from '../achievements'
import { createInitialState, startLevel, startNewGame, tickGame } from '../gameState'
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

function recordEvents() {
  const events: unknown[] = []
  const listener = (event: Event) => events.push((event as CustomEvent).detail)
  window.addEventListener('site:metric', listener)
  onTestFinished(() => window.removeEventListener('site:metric', listener))
  return events
}

it('exposes exactly 24 typed event names and dispatches only their strings', () => {
  const names = [
    'boss_defeat', 'cloud_login', 'contract_clear', 'contract_sign', 'daily_checkpoint',
    'daily_complete', 'daily_leaderboard_open', 'daily_level_clear', 'daily_start', 'daily_submit',
    'game_continue', 'game_over', 'game_start', 'leaderboard_open', 'level_clear', 'miner_select',
    'perk_pick', 'perk_reroll', 'relic_pick', 'save_sync', 'share_copy', 'shop_perk_buy',
    'shop_reroll', 'ultimate_cast',
  ] as const
  expectTypeOf<GameEvent>().toEqualTypeOf<(typeof names)[number]>()
  expect([...GAME_EVENTS].sort()).toEqual(names)
  const events = recordEvents()
  for (const name of names) track(name)
  expect(events).toEqual(names)
})

it('does not interrupt play if the analytics hook is blocked', () => {
  vi.spyOn(window, 'dispatchEvent').mockImplementation(() => {
    throw new Error('blocked')
  })
  expect(() => track('game_start')).not.toThrow()
})

it('counts board opens and tab changes, ignoring same-tab clicks and auth refreshes', async () => {
  const events = recordEvents()
  document.body.innerHTML = accountDialogs
  const cloud = new CloudSync(createInitialState(), vi.fn())
  const menu = accountMenu(cloud)
  const fetch = vi.fn(async () => Response.json({ entries: [], myEntry: null }))
  vi.stubGlobal('fetch', fetch)
  const opening = menu.showBoard(true)
  cloud.auth = { token: 'new', nickname: '矿工', maskedPhone: '138****0000', owner: 'owner' }
  await opening
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(events).toEqual(['daily_leaderboard_open'])
  await menu.showBoard(true)
  await menu.showBoard(false)
  await menu.showBoard(false)
  await menu.showBoard(true)
  menu.dismiss()
  await menu.showBoard(true)
  expect(events).toEqual([
    'daily_leaderboard_open', 'leaderboard_open', 'daily_leaderboard_open', 'daily_leaderboard_open',
  ])
  menu.dismiss()
})

it('counts only successful classic actions and new progress after loading a boss fight', async () => {
  const events = recordEvents()
  let frame!: FrameRequestCallback
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
    frame = fn
  })
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ entries: [] })))
  document.body.innerHTML = '<main id="app"></main>'
  const s = createInitialState()
  applyMetaDelta({ blasts: 15 })
  startNewGame(s, () => 0, 'demolitionist')
  startLevel(s, 20)
  tickGame(s, 2)
  s.money = s.earned = s.target
  s.timeLeft = 0.01
  s.bossesDefeatedCount = 1
  s.contractsClearedCount = 3
  s.activeContract = 'glass_hook'
  s.boss!.hp = 1
  s.ultimateCharge = 100
  expect(saveToSlot(createSnapshotFromState(s, 1))).toBe(true)
  await import('../../main')
  let time = performance.now()
  const advance = (count: number) => {
    for (let i = 0; i < count; i++) frame((time += 55))
  }
  const button = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!
  const click = (action: string) => button(`#overlay [data-action="${action}"]`).click()
  advance(1)
  button('#miners button').click()
  button('[data-miner="veteran"]').click()
  button('#miners button').click()
  button('[data-miner="flash_miner"]').click()
  expect(events).toEqual([])
  button('[data-miner="demolitionist"]').click()
  expect(events.splice(0)).toEqual(['miner_select'])

  button('#title-actions [data-action="continue"]').click()
  advance(3)
  expect(events.splice(0)).toEqual(['game_continue'])
  click('pause')
  button('.btn-ultimate').click()
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ' }))
  advance(3)
  expect(events.splice(0)).toEqual(['ultimate_cast', 'boss_defeat', 'level_clear', 'contract_clear'])

  click('shop')
  button('#overlay [data-relic]').click()
  click('reroll-perks')
  button('#overlay [data-perk]').click()
  click('reroll-shop')
  click('buy-shop-perk')
  click('sign-contract')
  expect(events.splice(0)).toEqual([
    'relic_pick', 'perk_reroll', 'perk_pick', 'shop_reroll', 'shop_perk_buy', 'contract_sign',
  ])

  click('next')
  // Replay stale controls after the shop has closed so the engine rejects each action.
  for (const data of [
    { relic: 'dragon_drill' }, { perk: 'laser_sight' }, { action: 'reroll-perks' },
    { action: 'reroll-shop' }, { action: 'buy-shop-perk' }, { action: 'sign-contract' },
  ]) {
    const stale = document.createElement('button')
    Object.assign(stale.dataset, data)
    document.querySelector('#app')!.append(stale)
    stale.click()
    stale.remove()
  }
  expect(events).toEqual([])
  advance(2000)
  expect(events).toEqual(['game_over'])
  click('board')
  click('board')
  button('[data-action="close-board"]').click()
  click('start')
  expect(events).toEqual(['game_over', 'leaderboard_open', 'game_start'])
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
