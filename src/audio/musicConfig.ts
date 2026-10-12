import { dailySeed } from '../util/rng'

export const INSTRUMENTS = ['lead', 'pad', 'bass', 'pluck', 'percussion'] as const
export type Instrument = typeof INSTRUMENTS[number]
export const INSTRUMENT_NAMES: Record<Instrument, string> = { lead: 'Flauta', pad: 'Acordes suaves', bass: 'Baixo', pluck: 'Cordas dedilhadas', percussion: 'Percussão leve' }
export interface MusicConfig {
  version: 1
  bpm: number
  beatsPerBar: 3 | 4
  bars: 4 | 8 | 16
  key: number
  mode: 'major' | 'minor'
  seed: number
  variation: number
  solo: number
  volume: number
  ambience: number
  instruments: Record<Instrument, { enabled: boolean; volume: number }>
}
export const MUSIC_KEY = 'passarinho-music-v1'
export function defaultMusicConfig(): MusicConfig {
  return {
    version: 1, bpm: 78, beatsPerBar: 4, bars: 8, key: 0, mode: 'major', seed: dailySeed() & 0x7fffffff,
    variation: 0.3, solo: 0.55, volume: 0.55, ambience: 0.22,
    instruments: { lead: { enabled: true, volume: 0.8 }, pad: { enabled: true, volume: 0.45 }, bass: { enabled: true, volume: 0.55 }, pluck: { enabled: false, volume: 0.4 }, percussion: { enabled: false, volume: 0.3 } },
  }
}
export function validateMusicConfig(input: unknown): MusicConfig {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Configuração musical inválida.')
  const value = input as Record<string, unknown>
  if (value.version !== 1) throw Error('Versão de configuração não suportada.')
  const number = (name: string, min: number, max: number, integer = false): number => {
    const n = value[name]
    if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))) throw Error(`Valor inválido: ${name} (${min} a ${max}).`)
    return n
  }
  const bpm = number('bpm', 48, 140, true), key = number('key', 0, 11, true), seed = number('seed', 0, 2147483647, true)
  if (value.beatsPerBar !== 3 && value.beatsPerBar !== 4) throw Error('Use compasso 3/4 ou 4/4.')
  if (![4, 8, 16].includes(value.bars as number)) throw Error('O ciclo deve ter 4, 8 ou 16 compassos.')
  if (value.mode !== 'major' && value.mode !== 'minor') throw Error('Escolha tonalidade maior ou menor.')
  const source = value.instruments as Record<string, unknown>
  if (!source || typeof source !== 'object' || Array.isArray(source)) throw Error('Instrumentos inválidos.')
  const instruments = {} as MusicConfig['instruments']
  for (const id of INSTRUMENTS) {
    const layer = source[id] as Record<string, unknown>
    if (!layer || typeof layer.enabled !== 'boolean' || typeof layer.volume !== 'number' || !Number.isFinite(layer.volume) || layer.volume < 0 || layer.volume > 1) throw Error(`Configuração inválida para ${INSTRUMENT_NAMES[id]}.`)
    instruments[id] = { enabled: layer.enabled, volume: layer.volume }
  }
  return { version: 1, bpm, key, seed, beatsPerBar: value.beatsPerBar, bars: value.bars as MusicConfig['bars'], mode: value.mode,
    variation: number('variation', 0, 1), solo: number('solo', 0, 1), volume: number('volume', 0, 1), ambience: number('ambience', 0, 1), instruments }
}
export function parseMusicConfig(json: string): MusicConfig {
  if (json.length > 65536) throw Error('O arquivo deve ter no máximo 64 KB.')
  let value: unknown
  try { value = JSON.parse(json) } catch { throw Error('O arquivo não contém JSON válido.') }
  return validateMusicConfig(value)
}
export function loadMusicConfig(storage?: Pick<Storage, 'getItem'>): MusicConfig {
  try {
    const raw = (storage ?? localStorage).getItem(MUSIC_KEY)
    return raw ? parseMusicConfig(raw) : defaultMusicConfig()
  } catch { return defaultMusicConfig() }
}
export function saveMusicConfig(config: MusicConfig, storage?: Pick<Storage, 'setItem'>): void {
  const valid = validateMusicConfig(config)
  try { (storage ?? localStorage).setItem(MUSIC_KEY, JSON.stringify(valid)) }
  catch { throw Error('Não foi possível salvar neste navegador. Exporte o JSON para guardar sua música.') }
}
export function musicPreset(id: string): MusicConfig {
  const config = defaultMusicConfig()
  if (id === 'breeze') {
    config.bpm = 92; config.key = 7; config.seed = 182; config.variation = 0.55; config.solo = 0.8
    config.instruments.pluck.enabled = config.instruments.percussion.enabled = true
  } else if (id === 'moon') {
    config.bpm = 60; config.key = 9; config.mode = 'minor'; config.beatsPerBar = 3; config.seed = 807; config.solo = 0.2
    config.instruments.bass.enabled = false; config.ambience = 0.35
  } else if (id === 'meadow') { config.seed = 1042 }
  else throw Error('Preset desconhecido.')
  return config
}
