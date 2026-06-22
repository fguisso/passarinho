import { getCtx, midiToFreq } from './ctx'

function noiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds)
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
  return buf
}

/** Efeitos sonoros sintetizados — nenhum arquivo de áudio. */
export class Sfx {
  enabled = true
  private windGain: GainNode | null = null
  private windFilter: BiquadFilterNode | null = null

  private blip(freq: number, dur: number, vol: number, type: OscillatorType = 'sine', slide = 0): void {
    if (!this.enabled) return
    const ctx = getCtx()
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = type
    osc.frequency.setValueAtTime(freq, t)
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(g)
    g.connect(ctx.destination)
    osc.start(t)
    osc.stop(t + dur + 0.05)
  }

  private thudNoise(dur: number, cutoff: number, vol: number): void {
    if (!this.enabled) return
    const ctx = getCtx()
    const t = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = noiseBuffer(ctx, dur)
    const f = ctx.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.value = cutoff
    const g = ctx.createGain()
    g.gain.setValueAtTime(vol, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(f)
    f.connect(g)
    g.connect(ctx.destination)
    src.start(t)
  }

  /** vento contínuo, intensidade ligada à velocidade */
  startWind(): void {
    if (this.windGain) return
    const ctx = getCtx()
    const src = ctx.createBufferSource()
    src.buffer = noiseBuffer(ctx, 2)
    src.loop = true
    this.windFilter = ctx.createBiquadFilter()
    this.windFilter.type = 'bandpass'
    this.windFilter.frequency.value = 600
    this.windFilter.Q.value = 0.6
    this.windGain = ctx.createGain()
    this.windGain.gain.value = 0
    src.connect(this.windFilter)
    this.windFilter.connect(this.windGain)
    this.windGain.connect(ctx.destination)
    src.start()
  }

  setWind(speed01: number): void {
    if (!this.windGain || !this.windFilter) return
    const target = this.enabled ? speed01 * speed01 * 0.12 : 0
    this.windGain.gain.setTargetAtTime(target, getCtx().currentTime, 0.15)
    this.windFilter.frequency.setTargetAtTime(400 + speed01 * 900, getCtx().currentTime, 0.2)
  }

  /** o tom sobe com moedas seguidas — fica musical */
  coin(streak: number): void {
    const step = Math.min(streak, 12)
    this.blip(midiToFreq(81 + step), 0.18, 0.12, 'sine')
    this.blip(midiToFreq(81 + step) * 2, 0.1, 0.04, 'sine')
  }

  great(): void {
    this.blip(midiToFreq(76), 0.16, 0.12, 'triangle')
    setTimeout(() => this.blip(midiToFreq(83), 0.3, 0.12, 'triangle'), 90)
  }

  feverStart(): void {
    ;[72, 76, 79, 84].forEach((n, i) => setTimeout(() => this.blip(midiToFreq(n), 0.25, 0.12, 'triangle'), i * 80))
  }

  feverEnd(): void {
    this.blip(midiToFreq(67), 0.3, 0.08, 'sine', -120)
  }

  land(impact: number): void {
    this.thudNoise(0.12, 250 + impact * 300, Math.min(0.25, 0.06 + impact * 0.3))
  }

  takeoff(): void {
    this.thudNoise(0.18, 1400, 0.05)
  }

  /** tic curto ao iniciar o mergulho — confirma o toque */
  dive(): void {
    this.thudNoise(0.07, 900, 0.05)
  }

  splash(): void {
    this.thudNoise(0.5, 900, 0.22)
  }

  cloud(): void {
    this.thudNoise(0.3, 2200, 0.07)
    this.blip(midiToFreq(88), 0.4, 0.07, 'sine')
  }

  island(): void {
    ;[67, 72, 76].forEach((n, i) => setTimeout(() => this.blip(midiToFreq(n), 0.22, 0.1, 'triangle'), i * 100))
  }

  night(): void {
    ;[64, 60, 55].forEach((n, i) => setTimeout(() => this.blip(midiToFreq(n), 0.5, 0.09, 'sine'), i * 260))
  }

  uiTap(): void {
    this.blip(660, 0.08, 0.06, 'sine')
  }
}
