import type { SoundEvent } from '../types/game'

export class SoundEngine {
  private ctx?: AudioContext
  private output?: GainNode
  muted = false

  unlock() {
    if (this.muted) return
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext()
        this.output = this.ctx.createGain()
        this.output.gain.value = 0.35
        this.output.connect(this.ctx.destination)
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {})
    } catch {
      /* Audio is optional. */
    }
  }

  toggle() {
    this.muted = !this.muted
    this.unlock()
    try {
      if (this.output) this.output.gain.value = this.muted ? 0 : 0.35
    } catch {
      /* unavailable */
    }
  }

  play(event: SoundEvent) {
    const c = this.ctx,
      out = this.output
    if (!c || !out || this.muted) return
    try {
      const tone = (hz: number, seconds = 0.16, delay = 0, end = hz, wave: OscillatorType = 'sine') => {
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
        for (let i = 0; i < data.length; i++)
          data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3
        const src = c.createBufferSource(),
          filter = c.createBiquadFilter()
        filter.type = 'lowpass'
        filter.frequency.value = frequency
        src.buffer = buffer
        src.connect(filter).connect(out)
        src.start()
      }
      switch (event) {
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
          tone(880, 0.06)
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
