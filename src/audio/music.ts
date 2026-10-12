import { getCtx, midiToFreq } from './ctx'
import { arrangeStep, chordForBar, eighthSeconds, stepsPerBar, type MusicNote } from './melody'
import { loadMusicConfig, validateMusicConfig, INSTRUMENTS, type Instrument, type MusicConfig } from './musicConfig'
import { mulberry32 } from '../util/rng'

/** One clock, one harmony and one audio graph for the game and its music editor. */
export class Music {
  private playing = false
  private timer: number | null = null
  private nextTime = 0
  private eighth = 0
  private energy = 0
  private fever = false
  private config: MusicConfig
  private master: GainNode | null = null
  private buses = {} as Record<Instrument, GainNode>
  private graph: AudioNode[] = []
  private voices = new Set<AudioScheduledSourceNode>()

  constructor(private context: () => BaseAudioContext = getCtx, config = loadMusicConfig()) { this.config = validateMusicConfig(config) }
  get isPlaying(): boolean { return this.playing }
  get settings(): MusicConfig { return structuredClone(this.config) }
  get transport(): { bar: number; beat: number; chord: number[] } {
    const count = stepsPerBar(this.config)
    const e = Math.max(0, this.eighth - 1)
    const bar = Math.floor(e / count) % this.config.bars
    return { bar, beat: Math.floor((e % count) / 2), chord: chordForBar(this.config, bar) }
  }

  configure(input: MusicConfig): void {
    const next = validateMusicConfig(input)
    if (JSON.stringify(next) === JSON.stringify(this.config)) return
    const resume = this.playing
    this.stop()
    const retired = this.graph
    // Retire effects as well as voices, so old tempo/key tails cannot bleed in.
    if (retired.length) setTimeout(() => retired.forEach(node => node.disconnect()), 70)
    this.graph = []; this.master = null
    this.config = next; this.eighth = 0
    if (resume) this.start()
  }

  start(): void {
    if (this.playing) return
    const ctx = this.context()
    if (!this.master) this.createGraph(ctx)
    this.playing = true
    this.master!.gain.cancelScheduledValues(ctx.currentTime)
    this.master!.gain.setTargetAtTime(this.config.volume, ctx.currentTime, 0.08)
    this.nextTime = ctx.currentTime + 0.09
    // Resume the same phrase; sustain only the remaining portion of its chord.
    const count = stepsPerBar(this.config), remaining = count - this.eighth % count
    if (remaining < count && this.config.instruments.pad.enabled) {
      for (const midi of chordForBar(this.config, Math.floor(this.eighth / count) % this.config.bars)) this.scheduleNote(this.nextTime, { instrument: 'pad', midi, steps: remaining, gain: 0.032 })
    }
    this.tick()
    this.timer = window.setInterval(() => this.tick(), 60)
  }
  stop(): void {
    if (!this.playing) return
    this.playing = false
    if (this.timer !== null) clearInterval(this.timer)
    this.timer = null
    const ctx = this.context()
    this.master!.gain.cancelScheduledValues(ctx.currentTime)
    this.master!.gain.setTargetAtTime(0, ctx.currentTime, 0.01)
    for (const voice of this.voices) voice.stop(ctx.currentTime + 0.04)
    this.voices.clear()
  }
  setIsland(index: number): void { this.energy = Math.min(1, Math.max(0, index) * 0.08) }
  setFever(on: boolean): void { this.fever = on }

  private createGraph(ctx: BaseAudioContext): void {
    this.master = ctx.createGain(); this.master.gain.value = 0; this.master.connect(ctx.destination)
    const reverb = ctx.createConvolver(), wet = ctx.createGain()
    reverb.buffer = this.impulse(ctx)
    wet.gain.value = this.config.ambience * 0.28
    reverb.connect(wet); wet.connect(this.master)
    this.graph = [this.master, reverb, wet]
    for (const id of INSTRUMENTS) {
      const bus = ctx.createGain(); bus.gain.value = this.config.instruments[id].volume
      bus.connect(this.master)
      if (id === 'lead' || id === 'pluck' || id === 'pad') bus.connect(reverb)
      this.buses[id] = bus; this.graph.push(bus)
    }
  }
  private impulse(ctx: BaseAudioContext): AudioBuffer {
    const length = Math.ceil(ctx.sampleRate * 0.65), buffer = ctx.createBuffer(2, length, ctx.sampleRate), rng = mulberry32(99)
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch)
      for (let i = 0; i < length; i++) data[i] = (rng() * 2 - 1) * (1 - i / length) ** 3
    }
    return buffer
  }
  private tick(): void {
    const ctx = this.context(), step = eighthSeconds(this.config)
    if (this.nextTime < ctx.currentTime - step) this.nextTime = ctx.currentTime + 0.05
    while (this.nextTime < ctx.currentTime + 0.15) {
      this.schedule(this.nextTime, this.eighth++)
      this.nextTime += step
    }
  }
  private schedule(time: number, step: number): void {
    for (const note of arrangeStep(this.config, step, this.fever ? 1 : this.energy)) this.scheduleNote(time, note)
  }
  private track(source: AudioScheduledSourceNode, cleanup: () => void): void {
    this.voices.add(source)
    source.onended = () => { this.voices.delete(source); source.disconnect(); cleanup() }
  }
  private scheduleNote(time: number, note: MusicNote): void {
    const ctx = this.context(), duration = note.steps * eighthSeconds(this.config)
    const osc = ctx.createOscillator(), envelope = ctx.createGain()
    const freq = midiToFreq(note.midi)
    osc.frequency.setValueAtTime(freq, time)
    osc.type = note.instrument === 'lead' || note.instrument === 'pluck' ? 'triangle' : 'sine'
    const attack = note.instrument === 'pad' ? Math.min(0.25, duration * 0.2) : note.instrument === 'lead' ? 0.025 : 0.008
    const release = Math.min(0.1, duration * 0.2)
    envelope.gain.setValueAtTime(0.0001, time)
    envelope.gain.exponentialRampToValueAtTime(note.gain, time + attack)
    envelope.gain.setValueAtTime(note.gain * (note.instrument === 'pad' ? 1 : 0.65), time + Math.max(attack, duration - release))
    envelope.gain.exponentialRampToValueAtTime(0.0001, time + duration)
    if (note.instrument === 'percussion') {
      osc.type = 'sine'
      osc.frequency.exponentialRampToValueAtTime(note.midi === 36 ? 36 : 180, time + duration)
    }
    osc.connect(envelope); envelope.connect(this.buses[note.instrument])
    if (note.instrument === 'lead') {
      const vibrato = ctx.createOscillator(), depth = ctx.createGain()
      vibrato.frequency.value = 5.2; depth.gain.setValueAtTime(0, time); depth.gain.linearRampToValueAtTime(6, time + Math.min(0.16, duration * 0.5))
      vibrato.connect(depth); depth.connect(osc.detune)
      this.track(vibrato, () => depth.disconnect()); vibrato.start(time); vibrato.stop(time + duration)
    }
    this.track(osc, () => envelope.disconnect()); osc.start(time); osc.stop(time + duration + 0.015)
  }
}
