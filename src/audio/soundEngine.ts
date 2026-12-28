import type { SoundEvent } from '../types/game'

const SETTINGS = 'gold_miner_audio_v1'
// Original eight-bar shuffle. Zeroes leave space for the winch and pickup sounds.
const tune = [
  [76, 0, 79, 81, 79, 76, 0, 72],
  [74, 76, 0, 79, 74, 0, 0, 71],
  [72, 0, 76, 79, 81, 0, 84, 81],
  [79, 76, 74, 0, 72, 0, 0, 0],
  [77, 0, 81, 84, 81, 77, 0, 76],
  [79, 0, 76, 72, 0, 74, 76, 0],
  [74, 0, 71, 74, 79, 0, 81, 83],
  [84, 0, 79, 76, 72, 0, 0, 0],
]
const bass = [
  [48, 43],
  [43, 38],
  [48, 43],
  [48, 40],
  [41, 48],
  [48, 43],
  [43, 38],
  [48, 43],
]

export class SoundEngine {
  private ctx?: AudioContext
  private output?: GainNode
  private primed = false
  private music?: GainNode
  private nextBeat = 0
  private step = 0
  muted = false
  bgm = true
  sfx = true

  constructor() {
    try {
      const saved = JSON.parse(localStorage.getItem(SETTINGS) ?? 'null')
      this.muted = saved?.muted === true
      this.bgm = saved?.bgm !== false
      this.sfx = saved?.sfx !== false
    } catch {
      // Audio also works when local storage is disabled.
    }
  }

  unlock() {
    if (this.muted) return
    try {
      if (!this.ctx) {
        const Context =
          window.AudioContext ??
          (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        if (!Context) return
        this.ctx = new Context()
        this.output = this.ctx.createGain()
        this.output.gain.value = this.sfx ? 0.35 : 0
        this.output.connect(this.ctx.destination)
      }
      const c = this.ctx
      if (this.primed && c.state === 'running') return
      if (c.state !== 'running') void c.resume().catch(() => {})
      const silent = c.createBufferSource()
      silent.buffer = c.createBuffer(1, 1, c.sampleRate)
      silent.connect(c.destination)
      silent.start(0)
      this.primed = true
    } catch {
      /* Audio is optional. */
    }
  }

  toggle(channel: 'muted' | 'bgm' | 'sfx' = 'muted') {
    this[channel] = !this[channel]
    const { muted, bgm, sfx } = this
    try {
      localStorage.setItem(SETTINGS, JSON.stringify({ muted, bgm, sfx }))
    } catch {
      // Keep the settings for this session.
    }
    this.unlock()
    if (this.output) this.output.gain.value = muted || !sfx ? 0 : 0.35
    if (!bgm || muted) this.updateMusic(false)
  }

  // Called from the game loop. Schedule slightly ahead on the audio clock, never
  // catch up missed bars or leave a timer running when the page is hidden.
  updateMusic(playing: boolean, feverActive = false) {
    const c = this.ctx
    if (!playing || this.muted || !this.bgm || !c || c.state !== 'running') {
      this.music?.disconnect()
      this.music = undefined
      return
    }
    try {
      if (!this.music) {
        this.music = c.createGain()
        this.music.gain.value = 0.055
        this.music.connect(c.destination)
        this.nextBeat = c.currentTime
      }
      this.nextBeat = Math.max(c.currentTime, this.nextBeat)
      while (this.nextBeat < c.currentTime + 0.12) {
        const bar = Math.floor(this.step / 8)
        const beat = this.step % 8
        const note = tune[bar][beat]
        if (note) pluck(c, this.music, this.nextBeat, note, false)
        if (beat % 2 === 0) pluck(c, this.music, this.nextBeat, bass[bar][(beat / 2) % 2], true)
        if (feverActive && beat % 2) pluck(c, this.music, this.nextBeat, bass[bar][1] + 12, true)
        this.nextBeat += (beat % 2 ? 0.2 : 0.28) * (feverActive ? 0.7 : 1)
        this.step = (this.step + 1) % (tune.length * 8)
      }
    } catch {
      this.updateMusic(false)
    }
  }

  play(event: SoundEvent) {
    const c = this.ctx,
      out = this.output
    if (!c || !out || this.muted || !this.sfx) return
    try {
      const tone = (
        hz: number,
        seconds = 0.16,
        delay = 0,
        end = hz,
        wave: OscillatorType = 'sine',
      ) => {
        const osc = c.createOscillator(),
          g = c.createGain(),
          t = c.currentTime + delay
        osc.type = wave
        osc.frequency.setValueAtTime(hz, t)
        osc.frequency.exponentialRampToValueAtTime(end, t + seconds)
        g.gain.setValueAtTime(0, t)
        g.gain.linearRampToValueAtTime(0.34, t + 0.006)
        g.gain.exponentialRampToValueAtTime(0.001, t + seconds)
        osc.connect(g).connect(out)
        osc.start(t)
        osc.stop(t + seconds)
      }
      const notes = (list: number[], spacing = 0.085) =>
        list.forEach((hz, i) => tone(hz, 0.33, i * spacing, hz, 'triangle'))
      const noise = (seconds: number, frequency: number) => {
        const buffer = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate)
        const data = buffer.getChannelData(0)
        let seed = frequency
        for (let i = 0; i < data.length; i++) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
          data[i] = (seed / 0x80000000 - 1) * (1 - i / data.length) ** 3
        }
        const src = c.createBufferSource(),
          filter = c.createBiquadFilter()
        filter.type = 'lowpass'
        filter.frequency.value = frequency
        src.buffer = buffer
        src.connect(filter).connect(out)
        src.start()
      }
      switch (event) {
        case 'snipe':
          tone(630, 0.095, 0, 2450, 'triangle')
          tone(1840, 0.23, 0.06, 1920)
          break
        case 'curse':
          noise(0.34, 750)
          tone(295, 0.46, 0, 45, 'triangle')
          tone(302, 0.39, 0.03, 53)
          break
        case 'shieldBlock':
          noise(0.065, 4000)
          tone(1560, 0.13, 0, 890)
          tone(660, 0.27, 0.03, 670, 'triangle')
          break
        case 'reroll':
          for (let i = 0; i < 4; i++) tone(230 + i * 95, 0.06, i * 0.045, 170, 'triangle')
          tone(880, 0.15, 0.19, 1100)
          break
        case 'synergyAwaken':
          tone(330, 0.42, 0, 1320, 'triangle')
          notes([880, 1320, 1760, 2640], 0.06)
          break
        case 'bossHit':
          noise(0.13, 2300)
          tone(245, 0.2, 0, 52, 'triangle')
          tone(830, 0.09, 0.02, 540)
          break
        case 'bossDefeat':
          noise(0.64, 970)
          tone(177, 0.56, 0, 30, 'triangle')
          notes([392, 587, 784, 1175, 1568], 0.11)
          break
        case 'ultimateCast':
          tone(82, 0.46, 0, 1640, 'triangle')
          tone(1318, 0.32, 0.1, 330)
          noise(0.28, 3400)
          break
        case 'contractSign':
          noise(0.09, 4300)
          tone(230, 0.11, 0.06, 95, 'triangle')
          tone(790, 0.16, 0.11, 1047)
          break
        case 'relicPick':
          notes([659, 988, 1319, 1976, 2637], 0.075)
          tone(330, 0.55, 0, 660)
          break
        case 'iceShatter':
          notes([3136, 2217, 3520, 1568], 0.032)
          noise(0.23, 7800)
          break
        case 'magnetPull':
          tone(330, 0.12, 0, 1320, 'triangle')
          tone(660, 0.1, 0.05, 1980)
          break
        case 'mimicTug':
          tone(185, 0.09, 0, 390, 'triangle')
          tone(290, 0.07, 0.05, 170)
          break
        case 'perkPick':
          notes([587, 880, 1175, 1760], 0.065)
          break
        case 'feverStart':
          notes([523, 659, 784, 1047, 1319, 1568, 2093], 0.058)
          tone(130, 0.44, 0, 523, 'triangle')
          break
        case 'launch':
          noise(0.23, 2800)
          tone(580, 0.17, 0, 95)
          break
        case 'grab':
          tone(270, 0.07, 0, 130)
          break
        case 'gold_small':
          notes([740, 988])
          break
        case 'gold_medium':
          notes([740, 988, 1245])
          break
        case 'gold_large':
          notes([740, 988, 1245, 1480])
          break
        case 'diamond':
          notes([1109, 1661, 1976, 2489, 3322], 0.055)
          break
        case 'bonus':
          notes([494, 740, 988, 1319])
          break
        case 'rock':
          noise(0.18, 620)
          tone(134, 0.24, 0, 46)
          break
        case 'boom':
          noise(0.72, 1450)
          tone(155, 0.6, 0, 32, 'triangle')
          break
        case 'purchase':
          notes([988, 1480], 0.07)
          break
        case 'tick':
          tone(1120, 0.075, 0, 780)
          tone(1660, 0.035, 0, 1100, 'triangle')
          break
        case 'goal':
          notes([659, 784, 1047, 1319, 1568], 0.09)
          break
        case 'clear':
          notes([494, 622, 740, 1109, 988, 1480], 0.117)
          break
        case 'over':
          notes([392, 330, 247, 233, 147], 0.185)
          break
      }
    } catch {
      /* No audio device or a closed context. */
    }
  }
}

function pluck(c: AudioContext, out: GainNode, at: number, midi: number, low: boolean) {
  const osc = c.createOscillator()
  const gain = c.createGain()
  const duration = low ? 0.27 : 0.18
  osc.type = low ? 'triangle' : 'square'
  osc.frequency.value = 440 * 2 ** ((midi - 69) / 12)
  gain.gain.setValueAtTime(0, at)
  gain.gain.linearRampToValueAtTime(low ? 0.7 : 0.22, at + 0.008)
  gain.gain.exponentialRampToValueAtTime(0.001, at + duration)
  osc.connect(gain).connect(out)
  osc.start(at)
  osc.stop(at + duration)
}
