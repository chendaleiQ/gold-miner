import { describe, expect, it } from 'vitest'
import { makeItem } from '../../config/items'
import { createInitialState, startLevel, startNewGame, tickGame, togglePause } from '../gameState'
import { launchHook } from '../physics'
import { createSnapshotFromState, restoreStateFromSnapshot } from '../saveSlots'
import type { MineItemKind } from '../../types/game'

function catchItem(kind: MineItemKind) {
  const state = createInitialState()
  startNewGame(state)
  tickGame(state, 2)
  state.items = [makeItem(kind, 480, 270), makeItem('mole', 200, 410)]
  launchHook(state)
  tickGame(state, 0.2)
  expect(state.hook.grabbedItem).toBe(state.items[0])
  return state
}

describe('抓取反馈', () => {
  it.each(['gold_medium', 'gold_large', 'diamond', 'mole_diamond'] as const)(
    '%s 抓取后仅冻结移动 55 毫秒，火花、倒计时正常运行',
    (kind) => {
      const s = catchItem(kind)
      const { length } = s.hook
      const { x } = s.items[1]
      const { timeLeft } = s
      expect(s.shake).toBeGreaterThan(0)
      expect(s.particles.length).toBeGreaterThan(19)
      expect(new Set(s.particles.map((p) => p.color)).size).toBeGreaterThan(1)
      tickGame(s, 0.05)
      expect(s.timeLeft).toBeCloseTo(timeLeft - 0.05)
      expect(s.hook.length).toBe(length)
      expect(s.items[1].x).toBe(x)
      expect(s.particles[0].life).toBeLessThan(s.particles[0].duration)
      tickGame(s, 0.01)
      expect(s.hitStop).toBe(0)
      expect(s.hook.length).toBeLessThan(length)
      expect(s.items[1].x).toBeCloseTo(x + s.items[1].vx * 0.005)
    },
  )
  it('小金块无顿帧，普通抓取仍可听到', () => {
    const s = catchItem('gold_small')
    expect(s.sounds).toContain('grab')
    expect(s.hitStop).toBe(0)
    expect(s.shake).toBe(0)
    expect(s.particles).toHaveLength(0)
  })
  it('每关只庆祝一次，提示期间可出钩，读档不重播，下一关重置', () => {
    const s = catchItem('diamond')
    s.target = 720
    tickGame(s, 1)
    expect(s).toMatchObject({ phase: 'playing', goalCelebrated: true, goalBannerLeft: 2.4 })
    expect(s.sounds.filter((event) => event === 'goal')).toHaveLength(1)
    expect(launchHook(s)).toBe(true)
    const snapshot = createSnapshotFromState(s, 2)
    expect(snapshot.goalCelebrated).toBe(true)
    const before = s.timeLeft
    tickGame(s, 2.41)
    expect(s.popups).toContainEqual(expect.objectContaining({ text: '💨 空钩 -2s' }))
    expect(s.timeLeft).toBeCloseTo(before - 2.41 - 2)
    expect(s.goalBannerLeft).toBe(0)
    expect(s.sounds.filter((event) => event === 'goal')).toHaveLength(1)
    for (const save of [snapshot, { ...snapshot, goalCelebrated: undefined }]) {
      const restored = restoreStateFromSnapshot(save)
      togglePause(restored)
      tickGame(restored, 0.01)
      expect(restored.goalCelebrated).toBe(true)
      expect(restored.goalBannerLeft).toBe(0)
      expect(restored.sounds).not.toContain('goal')
    }
    startLevel(s, 2)
    expect(s.goalCelebrated).toBe(false)
    expect(s.goalBannerLeft).toBe(0)
  })
  it('最后一件矿物达标时直接过关，不叠加达标音', () => {
    const s = catchItem('diamond')
    s.items[1].active = false
    s.target = 720
    tickGame(s, 1)
    expect(s.sounds).toContain('clear')
    expect(s.sounds).not.toContain('goal')
    expect(s.goalBannerLeft).toBe(0)
  })
  it('最后十秒按整秒提示，暂停时不倒数', () => {
    const s = catchItem('rock_small')
    s.timeLeft = 10.1
    tickGame(s, 0.11)
    togglePause(s)
    tickGame(s, 3)
    expect(s.timeLeft).toBeCloseTo(9.99)
    togglePause(s)
    tickGame(s, 0.2)
    tickGame(s, 0.8)
    expect(s.sounds.filter((event) => event === 'tick')).toHaveLength(2)
  })
})
