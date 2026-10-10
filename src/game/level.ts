import { Terrain, type ControlPt, type IslandInfo } from './terrain'
import { dailySeed } from '../util/rng'

export interface LevelObject { x: number; y: number }
export interface LevelDocument {
  version: 1
  name: string
  seed: number
  points: ControlPt[]
  islands: IslandInfo[]
  coins: LevelObject[]
  clouds: LevelObject[]
  startX: number
  finishX: number
}
export function generatedLevel(): LevelDocument {
  const seed = dailySeed(), terrain = new Terrain(seed)
  terrain.island(2)
  const islands = structuredClone(terrain.islands.slice(0, 3))
  const end = islands.at(-1)!.endX
  return { version: 1, name: 'Meu percurso', seed, points: structuredClone(terrain.pts.filter(p => p.x <= end)), islands, coins: [], clouds: [], startX: 4, finishX: end - 24 }
}
export function validateLevel(value: unknown): LevelDocument {
  const d = value as LevelDocument
  if (!d || d.version !== 1 || typeof d.name !== 'string' || d.name.length > 80 || !Number.isFinite(d.seed)
    || !Array.isArray(d.points) || d.points.length < 2 || d.points.length > 2000
    || !Array.isArray(d.islands) || !d.islands.length || d.islands.length > 50) throw Error('Arquivo de percurso inválido.')
  if (d.points.some((p, i) => !Number.isFinite(p.x) || !Number.isFinite(p.y) || Math.abs(p.x) > 100000 || p.y < -5 || p.y > 100 || typeof p.peak !== 'boolean' || (i > 0 && p.x - d.points[i - 1].x < 1))) throw Error('Os pontos das colinas precisam estar em ordem e separados.')
  for (const list of [d.coins, d.clouds]) if (!Array.isArray(list) || list.length > 2000 || list.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y) || p.x < d.points[0].x || p.x > d.points.at(-1)!.x || p.y < 0 || p.y > 150)) throw Error('Sementes ou nuvens fora do percurso.')
  if (d.clouds.length > 200) throw Error('Use até 200 nuvens por percurso.')
  if (d.islands.some((i, n) => i.index !== n || ![i.startX, i.beachX, i.endX, i.gapEndX].every(Number.isFinite) || i.startX > i.beachX || i.beachX >= i.endX || i.endX > i.gapEndX || (n > 0 && i.startX < d.islands[n - 1].gapEndX))) throw Error('Ilhas inválidas.')
  if (!Number.isFinite(d.startX) || !Number.isFinite(d.finishX) || d.startX < d.points[0].x || d.finishX <= d.startX || d.finishX > d.points.at(-1)!.x) throw Error('Início ou chegada inválidos.')
  return structuredClone(d)
}
