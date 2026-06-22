import * as THREE from 'three'
import { Terrain } from '../game/terrain'

export interface BuildCloud {
  x: number
  y: number
  touched: boolean
}

/**
 * Modo construtor: numera ilhas e montanhas e marca as nuvens na tela,
 * para conferir terreno/moedas/nuvens fora do lugar. Liga/desliga com a
 * tecla B ou ?build na URL.
 */
export class BuildOverlay {
  enabled = false
  private el: HTMLDivElement
  private info: HTMLDivElement
  private pauseBtn: HTMLButtonElement
  private pool: HTMLDivElement[] = []
  private used = 0
  private v = new THREE.Vector3()

  constructor(onTogglePause: () => void) {
    this.el = document.createElement('div')
    this.el.id = 'build-overlay'
    this.info = document.createElement('div')
    this.info.id = 'build-info'
    this.el.appendChild(this.info)

    // pause de desenvolvedor: congela o jogo para anotar o que está na tela
    this.pauseBtn = document.createElement('button')
    this.pauseBtn.id = 'build-pause'
    this.pauseBtn.textContent = '⏸ pausar'
    this.pauseBtn.addEventListener('pointerdown', (e) => e.stopPropagation())
    this.pauseBtn.addEventListener('pointerup', (e) => {
      e.stopPropagation()
      onTogglePause()
    })
    this.el.appendChild(this.pauseBtn)

    document.body.appendChild(this.el)
    this.setEnabled(false)
  }

  setPaused(p: boolean): void {
    this.pauseBtn.textContent = p ? '▶ continuar' : '⏸ pausar'
  }

  setEnabled(on: boolean): void {
    this.enabled = on
    this.el.style.display = on ? 'block' : 'none'
  }

  private place(wx: number, wy: number, camera: THREE.Camera, text: string, cls: string): void {
    this.v.set(wx, wy, 0).project(camera)
    if (this.v.x < -1.1 || this.v.x > 1.1 || this.v.y < -1.2 || this.v.y > 1.2) return
    let label = this.pool[this.used]
    if (!label) {
      label = document.createElement('div')
      this.pool.push(label)
      this.el.appendChild(label)
    }
    this.used++
    label.className = `build-label ${cls}`
    label.textContent = text
    label.style.display = 'block'
    label.style.left = `${((this.v.x + 1) / 2) * window.innerWidth}px`
    label.style.top = `${((1 - this.v.y) / 2) * window.innerHeight}px`
  }

  update(
    terrain: Terrain,
    clouds: BuildCloud[],
    camera: THREE.Camera,
    camX: number,
    viewW: number,
    birdX: number,
    birdY: number,
    speed: number
  ): void {
    if (!this.enabled) return
    this.used = 0
    const from = camX - viewW * 0.6
    const to = camX + viewW * 0.6

    for (const il of terrain.islands) {
      if (il.gapEndX < from || il.startX > to) continue
      // marco de início da ilha
      this.place(il.beachX, terrain.heightAt(il.beachX) + 2, camera, `⛳ ilha ${il.index + 1}`, 'b-island')
      // montanhas numeradas (topos)
      let n = 0
      for (const p of terrain.pointsIn(il.startX, il.endX)) {
        if (!p.peak) continue
        n++
        if (p.x >= from && p.x <= to) {
          this.place(p.x, p.y + 1.2, camera, `m${n} · y${p.y.toFixed(0)}`, 'b-peak')
        }
      }
      // marco da poça
      if (il.endX >= from && il.endX <= to) {
        this.place(il.endX + 3, 2.5, camera, `💧 ${(il.gapEndX - il.endX).toFixed(0)}u`, 'b-water')
      }
    }

    for (const c of clouds) {
      if (c.x < from || c.x > to) continue
      this.place(c.x, c.y + 3, camera, `☁ y${c.y.toFixed(0)}${c.touched ? ' ✓' : ''}`, 'b-cloud')
    }

    for (let i = this.used; i < this.pool.length; i++) this.pool[i].style.display = 'none'

    const il = terrain.islandIndexAt(birdX)
    this.info.textContent = `🐦 x=${birdX.toFixed(0)} y=${birdY.toFixed(1)} v=${speed.toFixed(1)} · ${il < 0 ? 'água' : `ilha ${il + 1}`} · alt=${(birdY - terrain.heightAt(birdX)).toFixed(1)}`
  }
}
