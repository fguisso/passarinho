import * as THREE from 'three'

/** Renderer compartilhado + câmera ortográfica do jogo com zoom dinâmico. */
export class SceneManager {
  renderer: THREE.WebGLRenderer
  width = 1
  height = 1

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.resize()
    window.addEventListener('resize', () => this.resize())
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 250))
    window.visualViewport?.addEventListener('resize', () => this.resize())
    window.visualViewport?.addEventListener('scroll', () => this.resize())
  }

  resize(): void {
    const viewport = window.visualViewport
    const width = Math.max(1, Math.round(viewport?.width ?? window.innerWidth))
    const height = Math.max(1, Math.round(viewport?.height ?? window.innerHeight))
    const root = document.documentElement
    root.style.setProperty('--app-width', `${width}px`)
    root.style.setProperty('--app-height', `${height}px`)
    root.style.setProperty('--app-left', `${viewport?.offsetLeft ?? 0}px`)
    root.style.setProperty('--app-top', `${viewport?.offsetTop ?? 0}px`)
    root.toggleAttribute('data-selection-landscape', width > height && height <= 600)
    root.toggleAttribute('data-compact-landscape', width > height && height <= 300)
    if (width !== this.width || height !== this.height) {
      this.width = width
      this.height = height
      this.renderer.setSize(width, height, false)
    }
  }

  get aspect(): number {
    return this.width / this.height
  }
}

export class GameCamera {
  camera: THREE.OrthographicCamera
  viewH = 30
  y = 10
  private altEnv = 0
  private groundS = 10

  constructor() {
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 300)
    this.camera.position.z = 60
  }

  get viewW(): number {
    return this.viewH * this.lastAspect
  }
  private lastAspect = 16 / 9

  follow(bx: number, by: number, groundY: number, speed: number, aspect: number, dt: number): void {
    this.lastAspect = aspect
    // o chão de referência (com look-ahead) varre colinas e oscila — suaviza
    this.groundS += (groundY - this.groundS) * (1 - Math.exp(-2.5 * dt))
    // envelope de altitude: sobe na hora (pássaro nunca sai da tela),
    // desce devagar (sem "bombear" o zoom a cada colina)
    const alt = Math.max(0, by - this.groundS)
    this.altEnv = Math.max(alt, this.altEnv - this.altEnv * 1.2 * dt)
    const target = Math.max(26 + speed * 0.3, this.altEnv * 1.5 + 18)
    // abrir a câmera é urgente; fechar pode ser preguiçoso
    const k = 1 - Math.exp((target > this.viewH ? -4.5 : -1.2) * dt)
    this.viewH += (target - this.viewH) * k

    const w = this.viewH * aspect
    // o chão fica a ~28% do fundo da tela; o pássaro nunca passa de ~86% do topo
    let targetY = Math.max(this.groundS + this.viewH * 0.22, this.viewH * 0.5 - 9)
    targetY = Math.max(targetY, by - this.viewH * 0.36)
    this.y += (targetY - this.y) * (1 - Math.exp(-4 * dt))
    // trava dura de emergência: subida mais rápida que a suavização
    this.y = Math.max(this.y, by - this.viewH * 0.42)

    const cx = bx + w * 0.21 // pássaro a ~29% da borda esquerda
    this.camera.left = -w / 2
    this.camera.right = w / 2
    this.camera.top = this.viewH / 2
    this.camera.bottom = -this.viewH / 2
    this.camera.position.x = cx
    this.camera.position.y = this.y
    this.camera.updateProjectionMatrix()
  }
}

export function makeLights(scene: THREE.Scene): { dir: THREE.DirectionalLight; hemi: THREE.HemisphereLight } {
  const hemi = new THREE.HemisphereLight(0xfff8e8, 0xc6e2bd, 1.1)
  scene.add(hemi)
  const dir = new THREE.DirectionalLight(0xfff4da, 2.2)
  dir.position.set(-14, 26, 30)
  scene.add(dir)
  return { dir, hemi }
}
