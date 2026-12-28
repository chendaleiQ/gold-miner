import { afterEach, expect, it, vi } from 'vitest'
import { SoundEngine } from '../soundEngine'

afterEach(() => vi.unstubAllGlobals())

it('persists music and effects independently, with master mute preserving both choices', () => {
  const settings = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => settings.get(key),
    setItem: (key: string, value: string) => settings.set(key, value),
  })
  const audio = new SoundEngine()
  audio.toggle('bgm')
  expect(new SoundEngine()).toMatchObject({ bgm: false, sfx: true, muted: false })
  audio.toggle('sfx')
  audio.toggle('bgm')
  audio.toggle()
  const restored = new SoundEngine()
  expect(restored).toMatchObject({ bgm: true, sfx: false, muted: true })
  restored.toggle()
  expect(new SoundEngine()).toMatchObject({ bgm: true, sfx: false, muted: false })
})

it('tolerates corrupt or unavailable local storage', () => {
  vi.stubGlobal('localStorage', {
    getItem: () => '{',
    setItem: () => {
      throw new Error('disabled')
    },
  })
  const sound = new SoundEngine()
  expect(sound).toMatchObject({ bgm: true, sfx: true, muted: false })
  sound.toggle('sfx')
  expect(sound.sfx).toBe(false)
})

it('schedules melody and bass only after unlock and disconnects the music bus on pause', () => {
  const start = vi.fn()
  const disconnect = vi.fn()
  const param = {
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  }
  let now = 1
  class Context {
    get currentTime() {
      return now
    }
    state = 'running'
    createGain() {
      return { gain: { ...param }, connect: vi.fn(), disconnect }
    }
    sampleRate = 44100
    createBufferSource() {
      return { connect: (node: unknown) => node, start: vi.fn() }
    }
    createBiquadFilter() {
      return { frequency: { ...param }, connect: vi.fn() }
    }
    createBuffer() {
      return { getChannelData: () => new Float32Array(100) }
    }
    createOscillator() {
      return { frequency: { ...param }, connect: (gain: unknown) => gain, start, stop: vi.fn() }
    }
  }
  vi.stubGlobal('window', { AudioContext: Context })
  const audio = new SoundEngine()
  audio.updateMusic(true)
  expect(start).not.toHaveBeenCalled()
  audio.unlock()
  audio.updateMusic(true)
  audio.updateMusic(true)
  expect(start).toHaveBeenCalledTimes(2)
  audio.updateMusic(false)
  audio.updateMusic(false)
  expect(disconnect).toHaveBeenCalledTimes(1)
  audio.toggle('sfx')
  audio.play('grab')
  expect(start).toHaveBeenCalledTimes(2)
  audio.updateMusic(true)
  audio.toggle()
  expect(disconnect).toHaveBeenCalledTimes(2)
  audio.toggle()
  audio.updateMusic(true, true)
  expect(start.mock.calls.length).toBeGreaterThan(2)
  // A regular long beat is 280ms. Fever schedules its offbeat after 196ms.
  const scheduled = start.mock.calls.length
  now += 0.1
  audio.updateMusic(true, true)
  expect(start.mock.calls[scheduled][0]).toBeCloseTo(1.196)
  now += 0.15
  audio.updateMusic(true, true)
  expect(start.mock.calls.length).toBeGreaterThan(scheduled + 2)
  audio.toggle('bgm')
  expect(disconnect).toHaveBeenCalledTimes(3)
  audio.toggle('sfx')
  const before = start.mock.calls.length
  audio.play('grab')
  expect(start).toHaveBeenCalledTimes(before + 1)
  const random = vi.spyOn(Math, 'random')
  for (const event of ['iceShatter', 'magnetPull', 'mimicTug', 'perkPick', 'feverStart'] as const) {
    const count = start.mock.calls.length
    audio.play(event)
    expect(start.mock.calls.length).toBeGreaterThan(count)
  }
  expect(random).not.toHaveBeenCalled()
  random.mockRestore()
})
