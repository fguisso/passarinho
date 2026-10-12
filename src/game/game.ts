import * as THREE from 'three'
import { Terrain } from './terrain'
import { generatedLevel, validateLevel, type LevelDocument } from './level'
import { Bird, makeBird, stepBird, birdSpeed, MAX_SPEED, releaseDive } from './physics'
import { Sun } from './sun'
import { Scoring } from './scoring'
import { nestLevel, evaluateRun, RunEvaluation } from './missions'
import { GameCamera, makeLights } from '../render/scene'
import { TerrainRenderer } from '../render/terrainMesh'
import { Sky } from '../render/sky'
import { Collectibles } from '../render/collectibles'
import { Effects } from '../render/effects'
import { buildBird, BirdView, CHARACTERS } from '../render/bird'
import { UI } from '../ui/screens'
import { BuildOverlay } from '../ui/build'
import { Music } from '../audio/music'
import { Sfx } from '../audio/sfx'
import { save, persist } from '../util/storage'
import { dailySeed } from '../util/rng'

const PHYS_DT = 1 / 120
const MAX_SPEED_REF = MAX_SPEED

export type RunState = 'idle' | 'playing' | 'ending' | 'ended'

export class Game {
  scene = new THREE.Scene()
  cam = new GameCamera()
  terrain: Terrain
  private terrainR: TerrainRenderer
  private sky: Sky
  private collectibles: Collectibles
  private effects: Effects
  private dirLight: THREE.DirectionalLight

  bird!: Bird
  private birdView!: BirdView
  // posição de render interpolada entre substeps da física (anti-tremor)
  private prevX = 0
  private prevY = 0
  private renderX = 0
  private renderY = 0
  private sun = new Sun()
  private scoring = new Scoring(1)
  private holding = false
  private accumulator = 0
  private coinStreak = 0
  private coinStreakTimer = 0
  private endTimer = 0
  private timeScale = 1
  testLevel: LevelDocument | null = null
  testResult = ''
  state: RunState = 'idle'
  lastEvaluation: RunEvaluation | null = null
  isRecord = false
  buildPaused = false
  private buildOverlay = new BuildOverlay(() => this.toggleBuildPause())

  constructor(private ui: UI, private music: Music, private sfx: Sfx) {
    this.scene.background = new THREE.Color('#8fcdec')
    const seed = dailySeed()
    this.terrain = new Terrain(seed)
    this.terrainR = new TerrainRenderer(this.scene, this.terrain)
    this.sky = new Sky(this.scene, seed)
    this.collectibles = new Collectibles(this.scene, this.terrain, seed)
    this.effects = new Effects(this.scene)
    this.dirLight = makeLights(this.scene).dir
    this.setCharacter(save.character)
    this.resetRun()
  }

  createEditorLevel(): LevelDocument {
    const level = generatedLevel()
    const terrain = new Terrain(level.seed)
    terrain.island(2)
    const items = new Collectibles(new THREE.Scene(), terrain, level.seed)
    Object.assign(level, items.snapshot(3))
    items.dispose()
    return level
  }

  loadLevel(level: LevelDocument | null): void {
    const document = level ? validateLevel(level) : null
    this.terrainR.dispose()
    this.collectibles.dispose()
    this.testLevel = document
    this.terrain = new Terrain(document?.seed ?? dailySeed())
    if (document) this.terrain.load(document.points, document.islands)
    this.terrainR = new TerrainRenderer(this.scene, this.terrain)
    this.collectibles = new Collectibles(this.scene, this.terrain, document?.seed ?? dailySeed())
    if (document) this.collectibles.load(document)
    this.buildOverlay.setEnabled(false)
    this.buildPaused = false
    this.resetRun()
  }

  setCharacter(i: number): void {
    if (this.birdView) {
      this.scene.remove(this.birdView.group)
      this.birdView.dispose()
    }
    this.birdView = buildBird(CHARACTERS[i] ?? CHARACTERS[0])
    this.birdView.group.scale.setScalar(1.5)
    this.scene.add(this.birdView.group)
    if (this.bird) this.syncBirdView()
  }

  get characterReady(): Promise<void> {
    return this.birdView.ready ?? Promise.resolve()
  }

  setHolding(h: boolean): void {
    if (h && !this.holding && this.state === 'playing') {
      // feedback imediato do toque: o pássaro "se encolhe" e dá um tic sonoro
      this.birdView.pulse()
      this.sfx.dive()
    }
    this.holding = h
    if (!h) releaseDive(this.bird)
  }

  resetRun(): void {
    this.testResult = ''
    this.accumulator = 0
    this.bird = makeBird(this.testLevel?.startX ?? 4, this.terrain)
    this.sun = new Sun()
    this.scoring = new Scoring(nestLevel())
    this.collectibles.reset()
    this.coinStreak = 0
    this.timeScale = 1
    this.endTimer = 0
    this.state = 'idle'
    this.holding = false
    this.lastEvaluation = null
    this.isRecord = false
    this.prevX = this.renderX = this.bird.x
    this.prevY = this.renderY = this.bird.y
    this.birdView.setMode('idle')
    this.syncBirdView()
  }

  startRun(): void {
    this.state = 'playing'
  }

  private syncBirdView(): void {
    this.birdView.group.position.set(this.renderX, this.renderY + 0.75, 0)
    if (this.bird.grounded || this.bird.inWater) {
      const s = this.terrain.slopeAt(this.renderX)
      this.birdView.group.rotation.z = this.bird.inWater ? 0 : Math.atan(s) * 0.85
    } else {
      const ang = Math.atan2(this.bird.vy, Math.max(8, this.bird.vx))
      this.birdView.group.rotation.z = THREE.MathUtils.clamp(ang, -1.0, 0.7)
    }
  }

  private onPhysicsEvents(ev: ReturnType<typeof stepBird>): void {
    if (ev.tookOff && birdSpeed(this.bird) > 26) this.sfx.takeoff()
    if (ev.splash) {
      this.sfx.splash()
      this.effects.splash(this.bird.x)
      const ended = this.scoring.badLanding()
      if (ended) {
        this.music.setFever(false)
        this.sfx.feverEnd()
      }
    }
    if (ev.landed) {
      this.sfx.land(ev.impact)
      if (ev.great) {
        const [pts, feverStarted] = this.scoring.greatSlide()
        this.ui.toast(`perfeita! +${pts}`, 'toast-great')
        this.sfx.great()
        this.effects.feathers(this.bird.x, this.bird.y, 4, 0.8)
        if (feverStarted) {
          this.music.setFever(true)
          this.sfx.feverStart()
          // decolagem de foguete: faíscas e estrelas para trás do pássaro
          this.effects.feverBurst(this.bird.x, this.bird.y + 0.75, this.bird.vx, this.bird.vy)
        }
      } else {
        if (ev.impact > 0.5) this.effects.feathers(this.bird.x, this.bird.y, 6, 1.2)
        const feverEnded = this.scoring.badLanding()
        if (feverEnded) {
          this.music.setFever(false)
          this.sfx.feverEnd()
        }
      }
    }
  }

  /** retorna true enquanto a partida segue viva */
  update(dt: number): boolean {
    if (this.testLevel && this.state === 'playing' && this.bird.x >= this.testLevel.finishX) {
      this.testResult = 'Percurso concluído! Você voltou à edição.'
      this.state = 'ended'
      this.setHolding(false)
      return false
    }
    const playing = this.state === 'playing'
    const ending = this.state === 'ending'

    if (playing || ending) {
      if (ending) {
        this.endTimer += dt
        this.timeScale = Math.max(0, 1 - this.endTimer / 1.4)
        if (this.endTimer > 2.2) {
          this.state = 'ended'
          this.finishRun()
          return false
        }
      }
      const scaled = dt * this.timeScale
      this.accumulator += scaled
      const wasIsland = this.scoring.stats.maxIsland
      while (this.accumulator >= PHYS_DT) {
        this.accumulator -= PHYS_DT
        this.prevX = this.bird.x
        this.prevY = this.bird.y
        const ev = stepBird(this.bird, this.terrain, this.holding && playing, PHYS_DT)
        if (playing) this.onPhysicsEvents(ev)
      }
      const alpha = Math.min(1, this.accumulator / PHYS_DT)
      this.renderX = this.prevX + (this.bird.x - this.prevX) * alpha
      this.renderY = this.prevY + (this.bird.y - this.prevY) * alpha

      // chegou numa ilha nova?
      const idx = this.terrain.islandIndexAt(this.bird.x)
      if (playing && idx > wasIsland) {
        this.scoring.islandReached(idx)
        this.sun.pushBack(this.scoring.fever)
        this.music.setIsland(idx) // cada ilha tem seu clima musical
        this.ui.toast(`ilha ${idx + 1}! o sol dá uma voltinha`, 'toast-island')
        this.sfx.island()
      }

      if (playing) {
        this.sun.update(scaled, Math.max(0, idx))
        this.scoring.tick(scaled)
        if (this.sun.night) {
          this.state = 'ending'
          this.setHolding(false)
          this.sfx.night()
          this.ui.toast('a noite chegou…', 'toast-island')
        }
      }

      // moedas/nuvens
      this.coinStreakTimer -= dt
      if (this.coinStreakTimer <= 0) this.coinStreak = 0
      this.collectibles.update(
        this.cam.camera.position.x,
        this.cam.viewW,
        this.bird.x,
        this.bird.y + 0.75,
        dt,
        () => {
          this.coinStreak++
          this.coinStreakTimer = 1.4
          this.scoring.coin()
          this.sfx.coin(this.coinStreak)
        },
        (x, y) => {
          const pts = this.scoring.cloud()
          this.ui.toast(`nuvem! +${pts}`, 'toast-island')
          this.sfx.cloud()
          this.effects.cloudPuff(x, y)
        }
      )
    }

    // visual do pássaro
    const spd = birdSpeed(this.bird)
    if (this.state === 'ending' || this.state === 'ended') {
      this.birdView.setMode('sleep')
    } else if (this.bird.inWater) {
      this.birdView.setMode('swim')
    } else if (this.bird.grounded) {
      // agachado quando o jogador segura - o toque fica legível no pássaro
      this.birdView.setMode(this.state === 'idle' ? 'idle' : this.holding ? 'crouch' : 'slide')
    } else {
      this.birdView.setMode(this.holding ? 'dive' : 'fly')
    }
    this.birdView.update(dt)
    this.syncBirdView()
    this.effects.feverTrail(this.renderX, this.renderY + 0.75, dt, this.scoring.fever)
    this.effects.update(dt)

    // câmera + cenário + luz - o chão de referência olha também para onde o
    // pássaro vai cair, para o vale de pouso nunca sair da tela
    const groundNow = this.terrain.heightAt(this.renderX)
    const groundAhead = this.terrain.heightAt(this.renderX + Math.max(0, this.bird.vx) * 0.45)
    const groundY = Math.min(groundNow, groundAhead)
    this.cam.follow(this.renderX, this.renderY, groundY, spd, this.lastAspect, dt)
    const night = this.sky.nightMix(this.sun.progress)
    this.sky.update(this.cam.camera.position.x, this.cam.camera.position.y, this.cam.viewW, this.cam.viewH, this.sun.progress)
    this.terrainR.setNight(night)
    this.terrainR.update(this.cam.camera.position.x, this.cam.viewW, this.cam.camera.position.y, this.cam.viewH)
    this.dirLight.intensity = 2.2 * (1 - night * 0.75)
    this.dirLight.position.set(this.cam.camera.position.x - 14, this.cam.camera.position.y + 26, 30)
    this.dirLight.target.position.set(this.cam.camera.position.x, this.cam.camera.position.y, 0)
    this.dirLight.target.updateMatrixWorld()

    // HUD + vento
    if (playing || ending) {
      this.ui.updateHud(this.scoring.score, this.scoring.mult, Math.max(0, idxSafe(this.terrain, this.bird.x), this.scoring.stats.maxIsland), this.sun.progress, this.scoring.fever)
    }
    this.sfx.setWind(this.bird.grounded || this.bird.inWater ? 0 : Math.min(1, spd / MAX_SPEED_REF))

    this.buildOverlay.update(
      this.terrain,
      this.collectibles.debugClouds(),
      this.cam.camera,
      this.cam.camera.position.x,
      this.cam.viewW,
      this.bird.x,
      this.bird.y,
      spd
    )

    return this.state !== 'ended'
  }

  toggleBuild(): void {
    const on = !this.buildOverlay.enabled
    this.buildOverlay.setEnabled(on)
    if (!on && this.buildPaused) this.toggleBuildPause()
  }

  toggleBuildPause(): void {
    if (!this.buildOverlay.enabled) return
    this.buildPaused = !this.buildPaused
    this.buildOverlay.setPaused(this.buildPaused)
  }

  private lastAspect = 16 / 9
  setAspect(a: number): void {
    this.lastAspect = a
  }

  private finishRun(): void {
    if (this.testLevel) { this.testResult = 'O sol se pôs. Ajuste o percurso ou tente novamente.'; return }
    const stats = this.scoring.stats
    this.isRecord = stats.score > save.bestScore
    if (this.isRecord) {
      save.bestScore = Math.floor(stats.score)
      persist()
    }
    this.lastEvaluation = evaluateRun(stats)
    this.ui.showGameOver(stats, save.bestScore, this.isRecord, this.lastEvaluation)
  }

  render(renderer: THREE.WebGLRenderer): void {
    renderer.render(this.scene, this.cam.camera)
  }
}

function idxSafe(t: Terrain, x: number): number {
  const i = t.islandIndexAt(x)
  return i < 0 ? 0 : i
}
