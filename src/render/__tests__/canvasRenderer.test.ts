import { afterEach, expect, it, vi } from 'vitest'
import { BIOMES } from '../../config/biomes'
import { makeItem } from '../../config/items'
import { LANDSCAPE, PORTRAIT } from '../../config/world'
import { createInitialState, startLevel, tickGame } from '../../engine/gameState'
import { launchHook } from '../../engine/physics'
import { CanvasRenderer, SHAFT_TIMBER_PALETTES } from '../canvasRenderer'
import type { BiomeId } from '../../types/game'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function makeMockCanvas() {
  const noop = () => {}
  const addColorStop = vi.fn()
  const fillStyles: unknown[] = []
  let currentFill: unknown = ''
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
    fillRect: vi.fn(() => {
      fillStyles.push(currentFill)
    }),
    clip: noop,
    strokeText: noop,
    get fillStyle() {
      return currentFill
    },
    set fillStyle(v: unknown) {
      currentFill = v
    },
  }
  const canvas = () =>
    ({ width: 0, height: 0, getContext: () => ctx }) as unknown as HTMLCanvasElement
  return { ctx, addColorStop, fillStyles, canvas }
}

it.each([LANDSCAPE, PORTRAIT])(
  '$orientation 激光只在摆动时显示，矿区切换重绘缓存，狂热与拔河有反馈',
  (world) => {
    const { ctx, addColorStop, canvas } = makeMockCanvas()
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

it.each([LANDSCAPE, PORTRAIT])(
  '$orientation 地下矿井木质支架在四大矿区确定性渲染且不调用 Math.random',
  (world) => {
    const { ctx, fillStyles, canvas } = makeMockCanvas()
    vi.stubGlobal('window', { innerWidth: world.width })
    vi.stubGlobal('document', { createElement: canvas })
    const renderer = new CanvasRenderer(canvas(), world)
    const s = createInitialState(world)
    const randomSpy = vi.spyOn(Math, 'random')

    // Title screen renders cleanly without Math.random
    renderer.draw(s, 0.05)
    expect(randomSpy).not.toHaveBeenCalled()

    // Gameplay across all 4 biomes renders harmonized timber framing deterministically
    const biomes: Array<[number, BiomeId]> = [
      [1, 'gold_valley'],
      [4, 'crystal_cavern'],
      [7, 'frost_tomb'],
      [10, 'lava_core'],
    ]
    for (const [level, expectedBiome] of biomes) {
      startLevel(s, level)
      tickGame(s, 2)
      expect(s.biome).toBe(expectedBiome)
      fillStyles.length = 0
      ctx.fillRect.mockClear()
      randomSpy.mockClear()

      renderer.draw(s, 0.05)

      expect(randomSpy).not.toHaveBeenCalled()
      const pal = SHAFT_TIMBER_PALETTES[expectedBiome]
      expect(fillStyles).toContain(pal.base)
      expect(fillStyles).toContain(pal.face)
      expect(fillStyles).toContain(pal.iron)
      // Verify far-left post, far-right post, and top crossbeam were drawn beneath surface
      expect(ctx.fillRect).toHaveBeenCalledWith(0, world.surface + 4, 12, world.height - (world.surface + 4))
      expect(ctx.fillRect).toHaveBeenCalledWith(
        world.width - 12,
        world.surface + 4,
        12,
        world.height - (world.surface + 4),
      )
      expect(ctx.fillRect).toHaveBeenCalledWith(0, world.surface + 4, world.width, 9)
    }
  },
)
