import * as THREE from 'three'
import { CHARACTERS, buildBird, BirdView } from '../render/bird'
import { makeLights } from '../render/scene'
import { save, persist } from '../util/storage'

/**
 * Viewer 3D do personagem: arraste (toque ou mouse) para girar de qualquer
 * lado, com inércia. Perspectiva de verdade - aqui o 3D brilha.
 */
export class CharSelect {
  scene = new THREE.Scene()
  camera: THREE.PerspectiveCamera
  current = save.character
  private birds: (BirdView | null)[] = CHARACTERS.map(() => null)
  private active: BirdView | null = null
  private holder = new THREE.Group()
  private rotY = 0
  private rotX = 0
  private velY = 0
  private dragging = false
  private lastX = 0
  private lastY = 0
  private nameEl = document.getElementById('char-name')!
  private chooseEl = document.getElementById('btn-choose') as HTMLButtonElement
  private dotsEl = document.getElementById('char-dots')!

  constructor() {
    this.camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 50)
    this.camera.position.set(0, 0.8, 6.8)
    this.camera.lookAt(0, 0.1, 0)
    this.scene.background = new THREE.Color('#b5e0f5')
    makeLights(this.scene)

    // montinho de grama como "palco"
    const mound = new THREE.Mesh(
      new THREE.SphereGeometry(1.6, 10, 7),
      new THREE.MeshStandardMaterial({ color: 0xaede9d, flatShading: true, roughness: 1 })
    )
    mound.position.y = -1.85
    mound.scale.set(1.3, 0.55, 1.3)
    this.scene.add(mound)

    this.holder.position.y = 0.15
    this.scene.add(this.holder)

    this.dotsEl.innerHTML = CHARACTERS.map(() => '<span></span>').join('')
    this.setCharacter(this.current)

    const zone = document.getElementById('drag-zone')!
    zone.addEventListener('pointerdown', (e) => {
      this.dragging = true
      this.lastX = e.clientX
      this.lastY = e.clientY
      zone.setPointerCapture(e.pointerId)
    })
    zone.addEventListener('pointermove', (e) => {
      if (!this.dragging) return
      const dx = e.clientX - this.lastX
      const dy = e.clientY - this.lastY
      this.lastX = e.clientX
      this.lastY = e.clientY
      this.rotY += dx * 0.012
      this.velY = dx * 0.012 * 60
      this.rotX = THREE.MathUtils.clamp(this.rotX + dy * 0.008, -0.6, 0.7)
    })
    const stop = () => (this.dragging = false)
    zone.addEventListener('pointerup', stop)
    zone.addEventListener('pointercancel', stop)
  }

  setCharacter(i: number): void {
    this.current = ((i % CHARACTERS.length) + CHARACTERS.length) % CHARACTERS.length
    if (this.active) this.holder.remove(this.active.group)
    if (!this.birds[this.current]) {
      this.birds[this.current] = buildBird(CHARACTERS[this.current])
      this.birds[this.current]!.group.scale.setScalar(1.2)
    }
    this.active = this.birds[this.current]!
    this.active.setMode('idle')
    this.holder.add(this.active.group)
    this.nameEl.textContent = CHARACTERS[this.current].name
    const active = this.active
    const index = this.current
    this.chooseEl.disabled = !!active.ready
    this.chooseEl.textContent = active.ready ? 'carregando personagem...' : 'voar com este'
    if (active.ready) {
      void active.ready.then(() => {
        if (this.active !== active) return
        this.chooseEl.disabled = false
        this.chooseEl.textContent = 'voar com este'
      }).catch(() => {
        this.birds[index] = null
        if (this.active !== active) return
        this.nameEl.textContent = `${CHARACTERS[index].name} não carregou. Volte e tente novamente.`
        this.chooseEl.textContent = 'personagem indisponível'
        this.chooseEl.disabled = true
      })
    }
    Array.from(this.dotsEl.children).forEach((d, k) => d.classList.toggle('on', k === this.current))
    // giradinha de apresentação que termina de frente (integral de velY·e^-2.2t ≈ velY/2.2)
    this.rotY = CHARACTERS[this.current].kind === 'ghost' ? -2.0 : CHARACTERS[this.current].kind === 'rooster' ? -1.45 : -0.9
    this.velY = 2
  }

  next(dir: number): void {
    this.setCharacter(this.current + dir)
  }

  choose(): void {
    if (this.chooseEl.disabled) return
    save.character = this.current
    persist()
  }

  update(dt: number): void {
    if (!this.dragging) {
      this.rotY += this.velY * dt
      this.velY *= Math.exp(-2.2 * dt)
      this.rotX *= Math.exp(-1.5 * dt)
    }
    this.holder.rotation.y = this.rotY
    this.holder.rotation.x = this.rotX
    this.active?.update(dt)
  }

  render(renderer: THREE.WebGLRenderer, aspect: number): void {
    const compact = document.documentElement.hasAttribute('data-selection-landscape')
    if (compact) {
      // Render in the left column using its actual visible dimensions.
      const canvas = renderer.domElement.getBoundingClientRect()
      const zone = document.getElementById('drag-zone')!.getBoundingClientRect()
      const width = Math.max(1, zone.width), height = Math.max(1, zone.height)
      const x = zone.left - canvas.left, y = canvas.bottom - zone.bottom
      renderer.setClearColor(this.scene.background as THREE.Color)
      renderer.clear()
      renderer.setViewport(x, y, width, height)
      renderer.setScissor(x, y, width, height)
      renderer.setScissorTest(true)
      this.camera.aspect = width / height
      this.camera.position.set(0, 0.65, 4.9)
      this.camera.lookAt(0, 0.1, 0)
      this.camera.updateProjectionMatrix()
      renderer.render(this.scene, this.camera)
      renderer.setScissorTest(false)
      renderer.setViewport(0, 0, canvas.width, canvas.height)
    } else {
      this.camera.aspect = aspect
      this.camera.position.set(0, 0.8, 6.8)
      this.camera.lookAt(0, 0.1, 0)
      this.camera.updateProjectionMatrix()
      renderer.render(this.scene, this.camera)
    }
  }
}
