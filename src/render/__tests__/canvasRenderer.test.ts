import { afterEach, expect, it, vi } from 'vitest'
import { BIOMES } from '../../config/biomes'
import { makeItem } from '../../config/items'
import { LANDSCAPE, PORTRAIT } from '../../config/world'
import { createInitialState, startLevel, tickGame } from '../../engine/gameState'
import { launchHook } from '../../engine/physics'
import { CanvasRenderer } from '../canvasRenderer'

afterEach(() => vi.unstubAllGlobals())

it.each([LANDSCAPE, PORTRAIT])(
  '$orientation 激光只在摆动时显示，矿区切换重绘缓存，狂热与拔河有反馈',
  (world) => {
    const noop = () => {}
    const addColorStop = vi.fn()
    const ctx = {
      setLineDash: vi.fn(),
      fillText: vi.fn(),
      createLinearGradient: () => ({ addColorStop }),
      createRadialGradient: vi.fn(() => ({ addColorStop })),
      setTransform: noop,
      save: noop,
      restore: noop,
      scale: noop,
      rotate: noop,
      translate: noop,
      drawImage: noop,
      beginPath: noop,
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      fill: noop,
      stroke: noop,
      ellipse: noop,
      rect: noop,
      roundRect: noop,
      fillRect: noop,
      clip: noop,
      strokeText: noop,
    }
    const canvas = () =>
      ({ width: 0, height: 0, getContext: () => ctx }) as unknown as HTMLCanvasElement
    vi.stubGlobal('window', { innerWidth: world.width })
    vi.stubGlobal('document', { createElement: canvas })
    const renderer = new CanvasRenderer(canvas(), world)
    const s = createInitialState(world)
    for (const level of [1, 4, 7, 10]) {
      startLevel(s, level)
      tickGame(s, 2)
      addColorStop.mockClear()
      renderer.draw(s, 0.05)
      expect(addColorStop).toHaveBeenCalledWith(0, BIOMES[s.biome].soil[0])
    }
    // The jammer's ring has its own dash pattern, independent of the laser.
    expect(ctx.setLineDash).not.toHaveBeenCalledWith([1, 13])
    ctx.setLineDash.mockClear()
    s.items = [makeItem('jammer_ore', world.width / 2, 380)]
    renderer.draw(s, 0.05)
    expect(ctx.setLineDash.mock.calls).toEqual([[[5, 5]], [[]]])
    ctx.setLineDash.mockClear()
    s.items = []
    s.perks.laser_sight = 1
    s.feverRemaining = 4
    renderer.draw(s, 0.05)
    expect(ctx.setLineDash.mock.calls).toEqual([[[1, 13]], [[]]])
    expect(ctx.createRadialGradient).toHaveBeenCalled()
    ctx.setLineDash.mockClear()
    s.items = [makeItem('mimic_chest', world.width / 2, 380)]
    launchHook(s)
    tickGame(s, 1)
    renderer.draw(s, 0.05)
    expect(ctx.setLineDash).not.toHaveBeenCalled()
    expect(ctx.fillText).toHaveBeenCalledWith(
      expect.stringContaining('拔河'),
      expect.any(Number),
      expect.any(Number),
    )
  },
)
