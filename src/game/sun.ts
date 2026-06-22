/**
 * O relógio do dia: progress vai de 0 (manhã) a 1 (noite = fim de jogo).
 * Alcançar uma ilha nova empurra o sol de volta — mais ainda em fever.
 */
export class Sun {
  progress = 0.1
  private baseRate = 1 / 85

  update(dt: number, islandIndex: number): void {
    const rate = this.baseRate * (1 + Math.max(0, islandIndex) * 0.05)
    this.progress = Math.min(1, this.progress + rate * dt)
  }

  pushBack(fever: boolean): void {
    this.progress = Math.max(0.04, this.progress - (fever ? 0.34 : 0.2))
  }

  get night(): boolean {
    return this.progress >= 1
  }
}
