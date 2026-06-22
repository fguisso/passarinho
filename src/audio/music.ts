import { getCtx, midiToFreq } from './ctx'
import { mulberry32, dailySeed } from '../util/rng'

const BPM = 72
const EIGHTH = 60 / BPM / 2

// progressão calma; a melodia passeia pela pentatônica maior de dó
const CHORDS: number[][] = [
  [48, 60, 64, 67, 74], // C add9
  [45, 57, 60, 64, 67], // Am7
  [41, 53, 57, 60, 65], // Fmaj
  [43, 55, 60, 62, 67], // Gsus4
]
const PENTA = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81]

/**
 * Música ambiente gerada em tempo real: pads suaves + melodia pentatônica
 * esparsa, com seed do dia (a trilha de hoje é só de hoje). Sem nenhum
 * arquivo de áudio — tudo Web Audio.
 */
export class Music {
  private playing = false
  private rng = mulberry32(dailySeed() ^ 0x517cc1)
  private timer: number | null = null
  private nextTime = 0
  private eighth = 0
  private melodyIdx = 4
  private fever = false
  // cada ilha tem seu "clima": transposição e densidade da melodia mudam
  private transpose = 0
  private density = 0.16

  private master!: GainNode
  private padFilter!: BiquadFilterNode
  private padBus!: GainNode
  private pluckBus!: GainNode
  private wet!: GainNode

  get isPlaying(): boolean {
    return this.playing
  }

  start(): void {
    if (this.playing) return
    const ctx = getCtx()
    this.playing = true

    this.master = ctx.createGain()
    this.master.gain.value = 0
    this.master.connect(ctx.destination)
    this.master.gain.linearRampToValueAtTime(0.55, ctx.currentTime + 2)

    // reverb com impulso gerado (sem assets)
    const convolver = ctx.createConvolver()
    convolver.buffer = this.makeImpulse(ctx)
    this.wet = ctx.createGain()
    this.wet.gain.value = 0.4
    convolver.connect(this.wet)
    this.wet.connect(this.master)

    this.padFilter = ctx.createBiquadFilter()
    this.padFilter.type = 'lowpass'
    this.padFilter.frequency.value = 900
    this.padBus = ctx.createGain()
    this.padBus.gain.value = 0.5
    this.padBus.connect(this.padFilter)
    this.padFilter.connect(this.master)
    this.padFilter.connect(convolver)

    this.pluckBus = ctx.createGain()
    this.pluckBus.gain.value = 0.55
    const delay = ctx.createDelay(1)
    delay.delayTime.value = EIGHTH * 3
    const fb = ctx.createGain()
    fb.gain.value = 0.28
    this.pluckBus.connect(this.master)
    this.pluckBus.connect(convolver)
    this.pluckBus.connect(delay)
    delay.connect(fb)
    fb.connect(delay)
    delay.connect(this.wet)

    this.nextTime = ctx.currentTime + 0.15
    this.eighth = 0
    this.timer = window.setInterval(() => this.tick(), 90)
  }

  stop(): void {
    if (!this.playing) return
    this.playing = false
    if (this.timer !== null) clearInterval(this.timer)
    this.timer = null
    const ctx = getCtx()
    this.master.gain.cancelScheduledValues(ctx.currentTime)
    this.master.gain.setValueAtTime(this.master.gain.value, ctx.currentTime)
    this.master.gain.linearRampToValueAtTime(0, ctx.currentTime + 1.2)
    const m = this.master
    setTimeout(() => m.disconnect(), 1500)
  }

  /** muda o clima da trilha ao chegar numa ilha nova (sem quebrar a calma) */
  setIsland(i: number): void {
    const steps = [0, 2, -3, 4, -1, 5, 7]
    this.transpose = steps[i % steps.length]
    this.density = 0.13 + (i % 3) * 0.04
  }

  setFever(on: boolean): void {
    if (this.fever === on || !this.playing) return
    this.fever = on
    const ctx = getCtx()
    this.padFilter.frequency.cancelScheduledValues(ctx.currentTime)
    this.padFilter.frequency.setTargetAtTime(on ? 2400 : 900, ctx.currentTime, 0.6)
  }

  private makeImpulse(ctx: AudioContext): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * 2.2)
    const buf = ctx.createBuffer(2, len, ctx.sampleRate)
    const r = mulberry32(99)
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch)
      for (let i = 0; i < len; i++) {
        d[i] = (r() * 2 - 1) * Math.pow(1 - i / len, 2.6)
      }
    }
    return buf
  }

  private tick(): void {
    const ctx = getCtx()
    while (this.nextTime < ctx.currentTime + 0.5) {
      this.schedule(this.nextTime, this.eighth)
      this.eighth++
      this.nextTime += EIGHTH
    }
  }

  private schedule(t: number, e: number): void {
    if (e % 16 === 0) {
      const chord = CHORDS[(e / 16) % CHORDS.length]
      for (const note of chord) this.pad(t, midiToFreq(note + this.transpose))
    }
    const density = this.fever ? this.density + 0.18 : this.density
    if (this.rng() < density) {
      // passeio aleatório pela escala — melodia sempre nova, sempre mansa
      this.melodyIdx += Math.round((this.rng() - 0.5) * 3.2)
      this.melodyIdx = Math.max(0, Math.min(PENTA.length - 1, this.melodyIdx))
      this.pluck(t, midiToFreq(PENTA[this.melodyIdx] + this.transpose), 0.16 + this.rng() * 0.1)
    }
    if (this.fever && e % 4 === 2) {
      this.pluck(t, midiToFreq(PENTA[5 + ((e / 4) % 4)] + this.transpose), 0.07)
    }
  }

  private pad(t: number, freq: number): void {
    const ctx = getCtx()
    const dur = EIGHTH * 16
    for (const [type, detune, vol] of [
      ['sine', -4, 0.05],
      ['triangle', 4, 0.03],
    ] as const) {
      const osc = ctx.createOscillator()
      osc.type = type
      osc.frequency.value = freq
      osc.detune.value = detune
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(vol, t + 2)
      g.gain.setValueAtTime(vol, t + dur - 2.5)
      g.gain.linearRampToValueAtTime(0.0001, t + dur)
      osc.connect(g)
      g.connect(this.padBus)
      osc.start(t)
      osc.stop(t + dur + 0.1)
    }
  }

  private pluck(t: number, freq: number, vol: number): void {
    const ctx = getCtx()
    const osc = ctx.createOscillator()
    osc.type = 'triangle'
    osc.frequency.value = freq
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2)
    osc.connect(g)
    g.connect(this.pluckBus)
    osc.start(t)
    osc.stop(t + 1.3)
  }
}
