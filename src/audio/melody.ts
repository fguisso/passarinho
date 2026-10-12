import { mulberry32 } from '../util/rng'
import { INSTRUMENTS, type Instrument, type MusicConfig } from './musicConfig'

export interface MusicNote { instrument: Instrument; midi: number; steps: number; gain: number }
export const eighthSeconds = (config: MusicConfig): number => 30 / config.bpm
export const stepsPerBar = (config: MusicConfig): number => config.beatsPerBar * 2
export function chordForBar(config: MusicConfig, bar: number): number[] {
  const scale = config.mode === 'major' ? [0, 2, 4, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 8, 10]
  const progression = config.mode === 'major' ? [0, 5, 3, 4] : [0, 5, 2, 6]
  const root = progression[bar % 4]
  return [0, 2, 4].map(interval => 48 + config.key + scale[(root + interval) % 7] + Math.floor((root + interval) / 7) * 12)
}

/** Every layer shares this chord and eighth-note grid. No independent random clock. */
export function arrangeStep(config: MusicConfig, absoluteStep: number, energy = 0): MusicNote[] {
  const count = stepsPerBar(config), total = count * config.bars
  const step = absoluteStep % total, bar = Math.floor(step / count), beat = step % count
  const chord = chordForBar(config, bar)
  const rng = mulberry32((config.seed ^ Math.imul(bar + 1, 2654435761)) >>> 0)
  const solo = bar % 4 === 2 && rng() < config.solo
  const theme = bar % 2 ? [2, -1, 1, -1, 0, 1, 2, -1] : [0, -1, 1, 2, -1, 1, 0, -1]
  const phrase = theme.slice(0, count).map((tone, i) => {
    const r = rng()
    if (solo && tone < 0 && r < 0.85) return i % 3
    if (tone >= 0 && r < config.variation * 0.45) return (tone + 1) % 3
    return tone
  })
  const notes: MusicNote[] = []
  if (beat === 0) for (const midi of chord) notes.push({ instrument: 'pad', midi, steps: count, gain: 0.032 })
  if (beat === 0 || beat === count - 2) notes.push({ instrument: 'bass', midi: chord[0] - 12, steps: 1.8, gain: 0.13 })
  const tone = phrase[beat]
  if (tone >= 0) {
    const next = phrase.findIndex((note, i) => i > beat && note >= 0)
    const length = Math.min(3, (next < 0 ? count : next) - beat)
    notes.push({ instrument: 'lead', midi: chord[tone] + 12, steps: length * 0.82, gain: solo ? 0.085 : 0.105 })
  }
  // The pluck answers in gaps. Its accents cannot compete with the lead.
  const pulse = mulberry32((config.seed + step * 1013) >>> 0)()
  if (tone < 0 && beat % 2 === 1 && pulse < 0.45 + config.variation * 0.35 + energy * 0.1) {
    notes.push({ instrument: 'pluck', midi: chord[(bar + beat) % 3] + 12, steps: Math.min(0.85, count - beat), gain: 0.08 })
  }
  if (beat % 2 === 0) notes.push({ instrument: 'percussion', midi: beat === 0 ? 36 : 72, steps: 0.3, gain: beat === 0 ? 0.1 : 0.045 })
  return notes.filter(note => INSTRUMENTS.includes(note.instrument) && config.instruments[note.instrument].enabled)
}
