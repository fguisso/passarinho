import * as THREE from 'three'
import { Terrain } from '../game/terrain'
import { mulberry32 } from '../util/rng'

interface Coin {
  x: number
  y: number
  taken: boolean
}

interface Cloud {
  x: number
  y: number
  touched: boolean
  mesh: THREE.Group | null
}

const COIN_R = 1.4
const CLOUD_R = 3.4
const CLOUD_Z = -1.2 // na frente do terreno (-2), atrás do pássaro (0)
const MAX_COIN_INSTANCES = 2048

function makeCloudMesh(): THREE.Group {
  const g = new THREE.Group()
  // barriga sombreada por baixo destaca a nuvem do céu claro
  const shade = new THREE.MeshBasicMaterial({ color: 0xc3dcef, transparent: true, opacity: 0.95 })
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.97 })
  const blobs: [number, number, number, THREE.MeshBasicMaterial][] = [
    [0, -0.55, 2.0, shade],
    [-1.9, -0.75, 1.45, shade],
    [1.9, -0.7, 1.55, shade],
    [0, 0, 2.1, white],
    [-1.8, -0.35, 1.5, white],
    [1.8, -0.3, 1.6, white],
    [0.7, 0.8, 1.25, white],
  ]
  for (const [x, y, r, m] of blobs) {
    const c = new THREE.Mesh(new THREE.CircleGeometry(r, 18), m)
    c.position.set(x, y, 0)
    g.add(c)
  }
  g.position.z = CLOUD_Z
  return g
}

/** Sementes (moedas) e nuvens - geradas por ilha, desenhadas com instancing/pooling. */
export class Collectibles {
  private coins: Coin[] = []
  private clouds: Cloud[] = []
  private generatedUpTo = -1 // índice da última ilha gerada
  private coinMesh: THREE.InstancedMesh
  private cloudPool: THREE.Group[] = []
  private dummy = new THREE.Object3D()
  private time = 0
  private fixed = false

  constructor(private scene: THREE.Scene, private terrain: Terrain, private seed: number) {
    const geo = new THREE.SphereGeometry(0.4, 8, 6)
    geo.scale(1, 1, 0.4)
    const mat = new THREE.MeshStandardMaterial({ color: 0xffdf91, emissive: 0x6e5a20, flatShading: true, roughness: 0.4 })
    this.coinMesh = new THREE.InstancedMesh(geo, mat, MAX_COIN_INSTANCES)
    this.coinMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.coinMesh.count = 0
    this.coinMesh.frustumCulled = false
    this.coinMesh.position.z = -1
    scene.add(this.coinMesh)
    for (let i = 0; i < 8; i++) this.cloudPool.push(makeCloudMesh())
  }

  snapshot(islands: number): { coins: { x: number; y: number }[]; clouds: { x: number; y: number }[] } {
    for (let i = this.generatedUpTo + 1; i < islands; i++) this.generateIsland(i)
    return { coins: this.coins.map(({ x, y }) => ({ x, y })), clouds: this.clouds.map(({ x, y }) => ({ x, y })) }
  }

  load(data: { coins: { x: number; y: number }[]; clouds: { x: number; y: number }[] }): void {
    for (const c of this.clouds) if (c.mesh) { this.scene.remove(c.mesh); this.cloudPool.push(c.mesh) }
    this.coins = data.coins.map(p => ({ ...p, taken: false }))
    this.clouds = data.clouds.map(p => ({ ...p, touched: false, mesh: null }))
    while (this.cloudPool.length < Math.min(200, data.clouds.length)) this.cloudPool.push(makeCloudMesh())
    this.fixed = true
  }

  dispose(): void {
    const meshes = [...this.cloudPool, ...this.clouds.flatMap(c => c.mesh ? [c.mesh] : []), this.coinMesh]
    const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>()
    for (const mesh of meshes) {
      this.scene.remove(mesh)
      mesh.traverse(o => { if (o instanceof THREE.Mesh) { geometries.add(o.geometry); for (const m of Array.isArray(o.material) ? o.material : [o.material]) materials.add(m) } })
    }
    geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose())
  }

  /** nuvens para o modo construtor */
  debugClouds(): { x: number; y: number; touched: boolean }[] {
    return this.clouds
  }

  /** recomeça um voo: tudo volta a ser coletável */
  reset(): void {
    for (const c of this.coins) c.taken = false
    for (const c of this.clouds) c.touched = false
  }

  private generateIsland(i: number): void {
    const il = this.terrain.island(i)
    const rng = mulberry32((this.seed ^ Math.imul(i + 7, 0x85ebca6b)) >>> 0)
    const pts = this.terrain.pointsIn(il.beachX, il.endX)
    for (let k = 1; k < pts.length - 1; k++) {
      const p = pts[k]
      if (!p.peak) continue
      const next = pts[k + 1]
      // fileira de sementes na descida (a linha do "great slide")
      if (rng() < 0.45 && next) {
        for (let j = 0; j < 6; j++) {
          const t = 0.2 + (j / 6) * 0.65
          const x = p.x + (next.x - p.x) * t
          this.coins.push({ x, y: this.terrain.heightAt(x) + 1.3, taken: false })
        }
      }
      // arco de sementes por cima do topo (recompensa de voo)
      if (rng() < 0.3) {
        for (let j = 0; j < 7; j++) {
          const t = j / 6
          const x = p.x - 6 + t * 12
          const arc = Math.sin(t * Math.PI) * 5
          this.coins.push({ x, y: p.y + 2.5 + arc, taken: false })
        }
      }
      // nuvem numa altura consistente, logo acima dos topos - alcançável
      // num bom lançamento e sempre enquadrada pela câmera
      if (rng() < 0.25) {
        this.clouds.push({ x: p.x + (rng() - 0.5) * 6, y: p.y + 8 + rng() * 2, touched: false, mesh: null })
      }
    }
    this.generatedUpTo = i
  }

  update(
    camX: number,
    viewW: number,
    birdX: number,
    birdY: number,
    dt: number,
    onCoin: (x: number, y: number) => void,
    onCloud: (x: number, y: number) => void
  ): void {
    this.time += dt
    // gera ilhas conforme a câmera avança
    const aheadIsland = this.terrain.islands.findIndex((il) => il.gapEndX > camX + viewW)
    const needed = aheadIsland === -1 ? this.terrain.islands.length - 1 : aheadIsland
    for (let i = this.generatedUpTo + 1; !this.fixed && i <= needed; i++) this.generateIsland(i)

    const from = camX - viewW * 0.7
    const to = camX + viewW * 0.7

    // sementes visíveis → matrizes da instância
    let n = 0
    const spin = this.time * 2.6
    for (const c of this.coins) {
      if (c.taken || c.x < from || c.x > to) continue
      if (!c.taken && Math.hypot(c.x - birdX, c.y - birdY) < COIN_R) {
        c.taken = true
        onCoin(c.x, c.y)
        continue
      }
      if (n < MAX_COIN_INSTANCES) {
        this.dummy.position.set(c.x, c.y + Math.sin(this.time * 2 + c.x) * 0.12, 0)
        this.dummy.rotation.set(0, spin + c.x * 0.4, 0)
        this.dummy.updateMatrix()
        this.coinMesh.setMatrixAt(n, this.dummy.matrix)
        n++
      }
    }
    this.coinMesh.count = n
    this.coinMesh.instanceMatrix.needsUpdate = true

    // nuvens: aloca/recolhe do pool conforme a janela
    for (const c of this.clouds) {
      const visible = !c.touched && c.x > from - 8 && c.x < to + 8
      if (visible && !c.mesh && this.cloudPool.length) {
        c.mesh = this.cloudPool.pop()!
        c.mesh.position.set(c.x, c.y, CLOUD_Z)
        this.scene.add(c.mesh)
      } else if (!visible && c.mesh) {
        this.scene.remove(c.mesh)
        this.cloudPool.push(c.mesh)
        c.mesh = null
      }
      if (!c.touched && Math.hypot(c.x - birdX, c.y - birdY) < CLOUD_R) {
        c.touched = true
        onCloud(c.x, c.y)
        if (c.mesh) {
          this.scene.remove(c.mesh)
          this.cloudPool.push(c.mesh)
          c.mesh = null
        }
      }
    }
  }
}
