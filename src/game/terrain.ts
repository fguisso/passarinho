import { mulberry32 } from '../util/rng'

export const WATER_Y = 0
export const SEABED_Y = -2.5

export interface ControlPt {
  x: number
  y: number
  /** true se este ponto é um topo de colina */
  peak: boolean
}

export interface IslandInfo {
  index: number
  /** x onde a terra começa a subir da água */
  startX: number
  /** x da praia (primeiro ponto acima da água) */
  beachX: number
  /** x onde a terra volta para a água */
  endX: number
  /** fim do oceano que segue a ilha */
  gapEndX: number
}

/**
 * Terreno definido por pontos de controle (vales e topos) com interpolação
 * cosseno - derivada zero em cada extremo, colinas suaves perfeitas para
 * deslizar. Tudo determinístico a partir da seed do dia.
 */
export class Terrain {
  readonly pts: ControlPt[] = []
  readonly islands: IslandInfo[] = []
  private genX = 0
  private fixed = false

  constructor(private seed: number) {
    // plataforma inicial suave antes da primeira ilha
    this.pts.push({ x: -240, y: 7, peak: false })
    this.genX = -240
    this.ensure(600)
  }

  load(points: ControlPt[], islands: IslandInfo[]): void {
    this.pts.splice(0, this.pts.length, ...structuredClone(points))
    this.islands.splice(0, this.islands.length, ...structuredClone(islands))
    this.fixed = true
  }

  islandSeed(i: number): number {
    return (this.seed ^ Math.imul(i + 1, 0x9e3779b9)) >>> 0
  }

  ensure(x: number): void {
    if (this.fixed) return
    while (this.genX < x + 400) this.generateIsland()
  }

  private generateIsland(): void {
    const i = this.islands.length
    const rng = mulberry32(this.islandSeed(i))
    const first = i === 0

    const startX = this.genX
    const width = Math.min(620 + i * 150, 1900) * (0.9 + rng() * 0.2)

    let x = startX
    let beachX: number
    if (first) {
      // a primeira ilha já começa em terra firme (o pássaro nasce nela);
      // desloca o primeiro vale para não duplicar o ponto do construtor
      x += 30
      beachX = startX
    } else {
      // rampa saindo da água
      this.pts.push({ x, y: SEABED_Y, peak: false })
      x += 16 + rng() * 6
      beachX = x
    }
    let valleyY = 4.5 + rng() * 2
    this.pts.push({ x, y: valleyY, peak: false })

    // colinas: amplitude e comprimento crescem com o índice da ilha
    const ampBase = Math.min(6.5 + i * 2.0, 26)
    const targetEnd = startX + width
    while (x < targetEnd) {
      const hw = (11 + rng() * 9) * Math.min(1 + i * 0.05, 1.8)
      const amp = Math.max(3.5, ampBase * (0.55 + rng() * 0.75))
      x += hw
      this.pts.push({ x, y: valleyY + amp, peak: true })
      valleyY = 3.5 + rng() * 3.5
      x += hw * (0.95 + rng() * 0.25)
      this.pts.push({ x, y: valleyY, peak: false })
    }

    // último topo de lançamento e descida para o mar
    const launchHw = 13 + rng() * 6
    x += launchHw
    this.pts.push({ x, y: valleyY + ampBase * 0.9 + 2, peak: true })
    x += launchHw + 6
    const endX = x
    this.pts.push({ x, y: SEABED_Y, peak: false })

    // poça entre ilhas - curta: cair é uma pausa de ~1s, não uma travessia
    const gap = 12 + Math.min(i * 2, 10) + rng() * 5
    const gapEndX = endX + gap

    this.islands.push({ index: i, startX, beachX, endX, gapEndX })
    this.genX = gapEndX
  }

  private segmentAt(x: number): number {
    // busca binária pelo segmento [pts[k], pts[k+1]] que contém x
    const pts = this.pts
    let lo = 0
    let hi = pts.length - 1
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1
      if (pts[mid].x <= x) lo = mid
      else hi = mid
    }
    return lo
  }

  heightAt(x: number): number {
    this.ensure(x)
    x = Math.max(this.pts[0].x, Math.min(this.pts.at(-1)!.x, x))
    const k = this.segmentAt(x)
    const a = this.pts[k]
    const b = this.pts[k + 1]
    if (!b) return a.y
    const t = (x - a.x) / (b.x - a.x)
    return a.y + ((b.y - a.y) * (1 - Math.cos(Math.PI * t))) / 2
  }

  slopeAt(x: number): number {
    this.ensure(x)
    x = Math.max(this.pts[0].x, Math.min(this.pts.at(-1)!.x, x))
    const k = this.segmentAt(x)
    const a = this.pts[k]
    const b = this.pts[k + 1]
    if (!b) return 0
    const t = (x - a.x) / (b.x - a.x)
    return ((b.y - a.y) * Math.PI * Math.sin(Math.PI * t)) / (2 * (b.x - a.x))
  }

  /** índice da ilha que contém x, ou -1 sobre o oceano */
  islandIndexAt(x: number): number {
    this.ensure(x)
    for (let i = this.islands.length - 1; i >= 0; i--) {
      const il = this.islands[i]
      if (x >= il.startX) return x <= il.endX ? il.index : -1
    }
    return 0
  }

  island(i: number): IslandInfo {
    if (this.fixed) return this.islands[Math.min(i, this.islands.length - 1)]
    while (this.islands.length <= i) this.generateIsland()
    return this.islands[i]
  }

  /** pontos de controle dentro de uma faixa (para posicionar moedas/nuvens) */
  pointsIn(a: number, b: number): ControlPt[] {
    this.ensure(b)
    return this.pts.filter((p) => p.x >= a && p.x <= b)
  }
}
