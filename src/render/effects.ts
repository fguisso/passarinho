import * as THREE from 'three'

interface Particle {
  mesh: THREE.Mesh
  vx: number
  vy: number
  spin: number
  life: number
  maxLife: number
  grow: number
}

function starGeometry(): THREE.ShapeGeometry {
  const shape = new THREE.Shape()
  const outer = 0.5
  const inner = 0.21
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2
    const x = Math.cos(a) * r
    const y = Math.sin(a) * r
    if (i === 0) shape.moveTo(x, y)
    else shape.lineTo(x, y)
  }
  shape.closePath()
  return new THREE.ShapeGeometry(shape)
}

/** Peninhas no pouso, espuma no splash, rastro e foguete do fever — tudo com pooling. */
export class Effects {
  private particles: Particle[] = []
  private pool: THREE.Mesh[] = []
  private planeGeo = new THREE.PlaneGeometry(1, 0.62)
  private starGeo = starGeometry()
  private featherMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, side: THREE.DoubleSide })
  private sparkMat = new THREE.MeshBasicMaterial({ color: 0xffdf91, transparent: true, side: THREE.DoubleSide })
  private foamMat = new THREE.MeshBasicMaterial({ color: 0xeefaff, transparent: true, side: THREE.DoubleSide })
  private starGold = new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, side: THREE.DoubleSide })
  private starPink = new THREE.MeshBasicMaterial({ color: 0xffb3c9, transparent: true, side: THREE.DoubleSide })
  private trailTimer = 0

  constructor(private scene: THREE.Scene) {}

  private spawn(
    x: number,
    y: number,
    mat: THREE.MeshBasicMaterial,
    size: number,
    vx: number,
    vy: number,
    life: number,
    grow: number,
    geo?: THREE.BufferGeometry
  ): void {
    if (this.particles.length > 110) return
    let mesh = this.pool.pop()
    if (!mesh) {
      mesh = new THREE.Mesh(this.planeGeo, this.featherMat)
      mesh.frustumCulled = false
    }
    mesh.geometry = geo ?? this.planeGeo
    mesh.material = mat
    mesh.scale.setScalar(size)
    mesh.position.set(x, y, 0.6)
    mesh.rotation.z = Math.random() * Math.PI
    this.scene.add(mesh)
    this.particles.push({ mesh, vx, vy, spin: (Math.random() - 0.5) * 8, life, maxLife: life, grow })
  }

  feathers(x: number, y: number, n: number, oomph: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI - Math.PI / 2
      const sp = (2 + Math.random() * 4) * oomph
      this.spawn(x, y + 0.3, this.featherMat, 0.22 + Math.random() * 0.12, Math.cos(a) * sp - 2, Math.abs(Math.sin(a)) * sp + 2, 0.7 + Math.random() * 0.4, 0)
    }
  }

  splash(x: number): void {
    for (let i = 0; i < 10; i++) {
      this.spawn(x + (Math.random() - 0.5) * 1.5, 0.2, this.foamMat, 0.3 + Math.random() * 0.25, (Math.random() - 0.5) * 6, 4 + Math.random() * 6, 0.6 + Math.random() * 0.3, 0)
    }
  }

  cloudPuff(x: number, y: number): void {
    for (let i = 0; i < 6; i++) {
      this.spawn(x + (Math.random() - 0.5) * 2, y + (Math.random() - 0.5) * 1.2, this.foamMat, 0.5, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, 0.8, 2.2)
    }
  }

  /** explosão de foguete ao entrar em fever: faíscas e estrelas para trás */
  feverBurst(x: number, y: number, vx: number, vy: number): void {
    const back = Math.atan2(vy, vx) + Math.PI
    for (let i = 0; i < 12; i++) {
      const a = back + (Math.random() - 0.5) * 1.3
      const sp = 6 + Math.random() * 9
      const mat = Math.random() < 0.5 ? this.sparkMat : this.featherMat
      this.spawn(x, y, mat, 0.16 + Math.random() * 0.12, Math.cos(a) * sp, Math.sin(a) * sp + 2, 0.55 + Math.random() * 0.3, 0)
    }
    for (let i = 0; i < 8; i++) {
      const a = back + (Math.random() - 0.5) * 1.6
      const sp = 4 + Math.random() * 6
      const mat = i % 2 === 0 ? this.starGold : this.starPink
      this.spawn(x, y, mat, 0.55 + Math.random() * 0.45, Math.cos(a) * sp, Math.sin(a) * sp + 3, 0.8 + Math.random() * 0.4, 0.6, this.starGeo)
    }
  }

  feverTrail(x: number, y: number, dt: number, active: boolean): void {
    if (!active) return
    this.trailTimer -= dt
    if (this.trailTimer <= 0) {
      this.trailTimer = 0.05
      // rastro de foguete: faíscas contínuas + estrelinha de vez em quando
      this.spawn(x - 0.6, y + (Math.random() - 0.5) * 0.5, this.sparkMat, 0.16 + Math.random() * 0.1, -3 - Math.random() * 2, (Math.random() - 0.5) * 2, 0.5, 1.5)
      if (Math.random() < 0.3) {
        const mat = Math.random() < 0.5 ? this.starGold : this.starPink
        this.spawn(x - 0.8, y + (Math.random() - 0.5) * 0.8, mat, 0.3 + Math.random() * 0.2, -2 - Math.random() * 2, (Math.random() - 0.5) * 3, 0.7, 0.8, this.starGeo)
      }
    }
  }

  update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]
      p.life -= dt
      if (p.life <= 0) {
        this.scene.remove(p.mesh)
        this.pool.push(p.mesh)
        this.particles.splice(i, 1)
        continue
      }
      p.vy -= 9 * dt
      p.mesh.position.x += p.vx * dt
      p.mesh.position.y += p.vy * dt
      p.mesh.rotation.z += p.spin * dt
      const f = p.life / p.maxLife
      const m = p.mesh.material as THREE.MeshBasicMaterial
      m.opacity = f
      if (p.grow > 0) p.mesh.scale.multiplyScalar(1 + p.grow * dt)
    }
  }
}
