import { Terrain, WATER_Y } from './terrain'

export const G = 30
const DIVE_G = 70 // aceleração extra máxima com as asas fechadas
export const PRESSURE_RAMP_SECONDS = 0.65
export const MAX_FALL_SPEED = 85
const SLIDE_PUSH = 35 // empurrão extra ao mergulhar numa descida
export const MAX_SPEED = 62
const MIN_RUN = 10.5 // perninhas: o pássaro nunca para de correr
const AIR_DRAG = 0.03
const SLIDE_FRICTION = 0.06
// só conta como "pouso" depois desse tempo no ar — micro-descolamentos ao
// rolar sobre o terreno não podem zerar a sequência de perfeitas
const MIN_AIR_TIME = 0.12

export interface Bird {
  x: number
  y: number
  vx: number
  vy: number
  grounded: boolean
  inWater: boolean
  airTime: number
  divePressure: number
}

export interface StepEvents {
  landed: boolean
  /** pouso suave numa descida, com o dedo na tela = deslizada perfeita */
  great: boolean
  /** fração da velocidade perdida no impacto (0 = tangente perfeita) */
  impact: number
  tookOff: boolean
  splash: boolean
  leftWater: boolean
}

export function makeBird(x: number, terrain: Terrain): Bird {
  return { x, y: terrain.heightAt(x), vx: MIN_RUN, vy: 0, grounded: true, inWater: false, airTime: 0, divePressure: 0 }
}

export function birdSpeed(b: Bird): number {
  return Math.hypot(b.vx, b.vy)
}

/** Releasing changes acceleration, never velocity. Also used on input cancellation. */
export function releaseDive(b: Bird): void { b.divePressure = 0 }

export function stepBird(b: Bird, t: Terrain, holding: boolean, dt: number): StepEvents {
  const ev: StepEvents = {
    landed: false,
    great: false,
    impact: 0,
    tookOff: false,
    splash: false,
    leftWater: false,
  }
  if (!holding || b.inWater) releaseDive(b)
  const previousPressure = b.divePressure
  if (holding && !b.inWater) b.divePressure = Math.min(1, b.divePressure + dt / PRESSURE_RAMP_SECONDS)
  const pressure = (previousPressure + b.divePressure) * 0.5
  const strength = holding ? 0.18 + 0.82 * pressure * pressure * (3 - 2 * pressure) : 0
  t.ensure(b.x + 300)

  if (b.inWater) {
    // nadando: arrasto leve, atravessa a poça rapidinho
    b.vx *= Math.exp(-1.2 * dt)
    if (b.vx < 11) b.vx = 11
    b.vy = 0
    b.x += b.vx * dt
    b.y = WATER_Y + 0.15 + Math.sin(b.x * 2.1) * 0.1
    const hy = t.heightAt(b.x)
    if (hy >= b.y - 0.2) {
      b.inWater = false
      b.grounded = true
      b.airTime = 0
      b.y = hy
      ev.leftWater = true
    }
    return ev
  }

  if (b.grounded && holding) {
    // segurar = colado na encosta, mesmo passando por cima dos topos
    const s = t.slopeAt(b.x)
    const il = Math.hypot(1, s)
    const ty = s / il
    let spd = birdSpeed(b)
    let a = -G * ty
    if (ty < 0) a += SLIDE_PUSH * strength * -ty
    a -= SLIDE_FRICTION * spd
    spd = Math.min(MAX_SPEED, Math.max(MIN_RUN, spd + a * dt))

    b.x += (spd / il) * dt
    b.y = t.heightAt(b.x)
    const s2 = t.slopeAt(b.x)
    const il2 = Math.hypot(1, s2)
    b.vx = spd / il2
    b.vy = (spd * s2) / il2

    if (b.y <= WATER_Y + 0.05 && t.islandIndexAt(b.x) === -1) {
      b.grounded = false
      b.inWater = true
      ev.splash = true
    }
    return ev
  }

  // sem segurar (ou já no ar): o pássaro é um projétil; se a trajetória
  // termina abaixo do terreno, ele gruda — o vôo no topo da colina emerge daqui
  const wasGrounded = b.grounded
  const g = G + DIVE_G * strength
  b.vy = Math.max(-MAX_FALL_SPEED, b.vy - g * dt)
  b.vx *= Math.exp(-AIR_DRAG * dt)
  b.x += b.vx * dt
  b.y += b.vy * dt

  const hy = t.heightAt(b.x)
  if (b.y > hy) {
    // no ar de verdade
    if (wasGrounded) ev.tookOff = true
    b.grounded = false
    b.airTime += dt
    return ev
  }

  // contato com o chão (ou com o mar)
  if (hy < WATER_Y - 0.5 && b.y <= WATER_Y + 0.1) {
    b.grounded = false
    b.inWater = true
    b.y = WATER_Y
    b.vx = Math.max(b.vx * 0.4, 6.5)
    b.vy = 0
    ev.splash = true
    return ev
  }

  const s = t.slopeAt(b.x)
  const il = Math.hypot(1, s)
  const tx = 1 / il
  const ty = s / il
  const vmag = Math.hypot(b.vx, b.vy)
  const along = b.vx * tx + b.vy * ty
  const normal = Math.abs(b.vx * -ty + b.vy * tx)

  if (!wasGrounded && b.airTime >= MIN_AIR_TIME) {
    ev.landed = true
    ev.impact = vmag > 0.01 ? normal / vmag : 0
    ev.great = holding && ty < -0.1 && ev.impact < 0.45 && vmag > 14
  }

  b.grounded = true
  b.airTime = 0
  b.y = hy
  const spd = Math.min(MAX_SPEED, Math.max(along, MIN_RUN))
  b.vx = tx * spd
  b.vy = ty * spd
  return ev
}
