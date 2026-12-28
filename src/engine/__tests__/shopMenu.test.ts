// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { loadMeta } from '../achievements'
import { loadDailyResume, saveDailyResume } from '../dailySave'
import {
  createInitialState,
  enterShop,
  getBeijingDayString,
  getPerkRerollCost,
  getShopRerollCost,
  pickPerk,
  startDailyChallenge,
  startLevel,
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

it('saves each shop action, queues the synergy toast once and isolates daily rerolls', async () => {
  vi.useFakeTimers()
  let frame!: FrameRequestCallback
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => (frame = callback))
  document.body.innerHTML = '<main id="app"></main>'
  const classic = createInitialState()
  startLevel(classic, 3)
  classic.phase = 'levelClear'
  classic.money = classic.earned = 10000
  classic.perks = { turbo_winch: 1 }
  enterShop(classic, () => 0)
  pickPerk(classic, 'laser_sight', () => 0.999)
  classic.shopPerkOffer = { id: 'magnet_claw', price: 950, bought: false }
  expect(saveToSlot(createSnapshotFromState(classic, 1))).toBe(true)

  const day = getBeijingDayString()
  const daily = startDailyChallenge(classic.world, day)
  startLevel(daily, 3)
  daily.phase = 'levelClear'
  daily.money = daily.earned = 10000
  enterShop(daily)
  expect(saveDailyResume(daily)).toBe(true)
  const dailyBefore = loadDailyResume(day)
  await import('../../main')
  frame(performance.now())
  const button = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!
  const click = (action: string) => button(`[data-action="${action}"]`).click()
  const slot = () => loadSaveStore().slots[1]!
  click('continue')
  expect(document.querySelector('.shop-perk-card .awaken-tag')?.textContent).toContain('电磁风暴')
  const body = document.querySelector('.shop-body')!
  body.scrollTop = 110
  click('toggle-build')
  expect(body.scrollTop).toBe(0)
  expect(button('.build-drawer').hidden).toBe(false)
  click('toggle-build')
  expect(body.scrollTop).toBe(110)
  click('buy-shop-perk')
  expect(slot()).toMatchObject({ score: 9050, perks: { magnet_claw: 1 }, shopPerkOffer: { bought: true } })
  expect(button('.shop-perk-buy').disabled).toBe(true)
  expect(button('.shop-perk-buy').textContent).toBe('已购入')
  expect(document.querySelector('.meta-toast')?.textContent).toContain('电磁风暴')
  vi.advanceTimersByTime(3000)
  expect(document.querySelector('.meta-toast')?.textContent).toContain('成就解锁协同觉醒')
  for (const id of ['combo_shield', 'bounty_voucher']) {
    const selector = `[data-buy="${id}"]`
    button(selector).click()
    expect(button(selector).disabled).toBe(true)
    expect(button(selector).textContent).toContain('已购买')
  }
  const balance = slot().score
  click('reroll-shop')
  expect(slot()).toMatchObject({
    score: balance - getShopRerollCost(classic),
    shopRerolls: 1,
    comboShieldCharges: 2,
    bountyVoucherActive: true,
  })
  expect(button('.shop-reroll-btn').textContent).toContain('已刷 1 次')
  expect(loadMeta().synergiesAwakened).toBe(1)
  click('next')
  expect(document.querySelector('#mine-status .shield-pill')?.textContent).toContain('护盾 ×2')
  expect(document.querySelector('#mine-status .voucher-pill')?.textContent).toContain('赏金 +35%')
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP' }))
  click('home')
  expect(loadDailyResume(day)).toEqual(dailyBefore)
  const slots = loadSaveStore()
  click('daily-resume')
  click('reroll-perks')
  const snapshot = loadDailyResume(day)!.snapshot
  expect(snapshot.score).toBe(daily.money - getPerkRerollCost(daily))
  expect(snapshot.perkRerolls).toBe(1)
  expect(snapshot.perkChoices).toHaveLength(3)
  expect(snapshot.perkChoices).not.toEqual(daily.perkChoices)
  expect([...document.querySelectorAll<HTMLElement>('.perk-card')].map((el) => el.dataset.perk))
    .toEqual(snapshot.perkChoices)
  expect(loadSaveStore()).toEqual(slots)
})
