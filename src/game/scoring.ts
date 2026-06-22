export interface RunStats {
  coins: number
  greatSlides: number
  clouds: number
  maxIsland: number
  feverTime: number
  maxStreak: number
  score: number
}

export const POINTS = { coin: 3, cloud: 20, great: 10 }

export class Scoring {
  score = 0
  streak = 0
  fever = false
  stats: RunStats = {
    coins: 0,
    greatSlides: 0,
    clouds: 0,
    maxIsland: 0,
    feverTime: 0,
    maxStreak: 0,
    score: 0,
  }

  constructor(public mult: number) {}

  /** retorna os pontos efetivamente ganhos (para mostrar no toast) */
  private add(base: number): number {
    const pts = base * this.mult * (this.fever ? 2 : 1)
    this.score += pts
    this.stats.score = this.score
    return pts
  }

  coin(): number {
    this.stats.coins++
    return this.add(POINTS.coin)
  }

  cloud(): number {
    this.stats.clouds++
    return this.add(POINTS.cloud)
  }

  /** retorna [pontos, feverComeçou] */
  greatSlide(): [number, boolean] {
    this.streak++
    this.stats.greatSlides++
    this.stats.maxStreak = Math.max(this.stats.maxStreak, this.streak)
    const started = !this.fever && this.streak >= 3
    if (started) this.fever = true
    return [this.add(POINTS.great), started]
  }

  /** pouso ruim: zera a sequência; retorna true se o fever acabou */
  badLanding(): boolean {
    this.streak = 0
    const ended = this.fever
    this.fever = false
    return ended
  }

  islandReached(i: number): void {
    this.stats.maxIsland = Math.max(this.stats.maxIsland, i)
  }

  tick(dt: number): void {
    if (this.fever) this.stats.feverTime += dt
  }
}
