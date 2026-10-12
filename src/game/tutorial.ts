import { Terrain } from './terrain'
import { makeBird, releaseDive, stepBird } from './physics'

export type LessonCue = 'hold' | 'release' | 'air' | 'success' | 'retry'
export function practiceTerrain(): Terrain {
  const terrain = new Terrain(1)
  terrain.load([
    { x: -20, y: 20, peak: true }, { x: 0, y: 20, peak: true },
    { x: 24, y: 4, peak: false }, { x: 48, y: 20, peak: true },
    { x: 76, y: 4, peak: false }, { x: 120, y: 4, peak: false },
  ], [{ index: 0, startX: -20, beachX: -20, endX: 120, gapEndX: 120 }])
  return terrain
}

/** Isolated practice: same physics as a run, without scores, sun or saved missions. */
export class TutorialFlight {
  readonly terrain = practiceTerrain()
  bird = makeBird(2, this.terrain)
  cue: LessonCue = 'hold'
  holding = false
  started = false
  private accumulator = 0
  private charged = false
  private releasedOnRise = false

  reset(): void {
    this.bird = makeBird(2, this.terrain)
    this.cue = 'hold'
    this.started = this.holding = this.charged = this.releasedOnRise = false
    this.accumulator = 0
  }

  setHolding(on: boolean): void {
    if (this.cue === 'success' || this.cue === 'retry') return
    if (!on && this.holding && this.charged && this.bird.x >= 24 && this.bird.x <= 42) this.releasedOnRise = true
    this.holding = on
    if (on) this.started = true
    else releaseDive(this.bird)
  }

  cancelInput(): void {
    // A cancellation must not count as a successful release gesture.
    this.holding = false
    releaseDive(this.bird)
  }

  update(dt: number, demonstration = false): void {
    if (this.cue === 'success' || this.cue === 'retry') return
    if (demonstration) this.setHolding(this.bird.x < 29)
    if (!this.started) return
    this.accumulator += dt * 0.6
    while (this.accumulator + 1e-10 >= 1 / 120) {
      this.accumulator -= 1 / 120
      if (demonstration) this.setHolding(this.bird.x < 29)
      const event = stepBird(this.bird, this.terrain, this.holding, 1 / 120)
      if (this.bird.divePressure > 0.4 && this.bird.x < 26) this.charged = true
      if (event.tookOff && this.releasedOnRise && this.bird.vx > 14) this.cue = 'air'
      else if (this.bird.x >= 24 && this.cue !== 'air') this.cue = 'release'
      if (this.cue === 'air' && this.bird.y - this.terrain.heightAt(this.bird.x) > 3) {
        this.cue = 'success'
        this.cancelInput()
        break
      }
      if (this.bird.x > 52 || (!this.holding && this.bird.x < 24 && this.started)) {
        this.cue = 'retry'
        this.cancelInput()
        break
      }
    }
  }
}
