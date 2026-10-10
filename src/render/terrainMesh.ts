import * as THREE from 'three'
import { Terrain } from '../game/terrain'
import { mulberry32 } from '../util/rng'

const CHUNK_W = 100
const SEG = 0.8
const COLS = Math.round(CHUNK_W / SEG)
const BOTTOM = -42

const VERT = /* glsl */ `
attribute float depth;
varying vec2 vWorld;
varying float vDepth;
void main() {
  vWorld = position.xy;
  vDepth = depth;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const FRAG = /* glsl */ `
uniform vec3 cols[4];
uniform vec3 darkCol;
uniform float period;
uniform vec2 dir;
uniform float nightMix;
varying vec2 vWorld;
varying float vDepth;
void main() {
  float band = fract(dot(vWorld, dir) / period);
  int idx = int(floor(band * 4.0));
  vec3 c = cols[0];
  if (idx == 1) c = cols[1];
  else if (idx == 2) c = cols[2];
  else if (idx == 3) c = cols[3];
  float d = clamp(vDepth / 24.0, 0.0, 1.0);
  c = mix(c, darkCol, d * 0.8);
  c = mix(vec3(1.0, 0.985, 0.93), c, smoothstep(0.0, 0.8, vDepth));
  c = mix(c, c * vec3(0.55, 0.55, 0.74), nightMix);
  gl_FragColor = vec4(c, 1.0);
}
`

interface Chunk {
  mesh: THREE.Mesh
  key: number
}

export interface IslandPalette {
  cols: THREE.Color[]
  dark: THREE.Color
  period: number
  dir: THREE.Vector2
}

export function paletteFor(terrain: Terrain, island: number): IslandPalette {
  const rng = mulberry32(terrain.islandSeed(Math.max(0, island)) ^ 0x5f17)
  const hue = rng()
  const c = (h: number, s: number, l: number) => new THREE.Color().setHSL(((h % 1) + 1) % 1, s, l)
  // listras pastéis: saturação baixa, luminosidade alta (clima kawaii)
  const cols = [
    c(hue, 0.46, 0.68),
    c(hue + 0.05, 0.5, 0.79),
    c(hue - 0.04, 0.42, 0.59),
    c(hue + 0.12, 0.55, 0.87),
  ]
  const angle = (rng() * 0.5 + 0.45) * (rng() < 0.5 ? 1 : -1) // diagonais variadas
  const dir = new THREE.Vector2(Math.cos(angle), Math.sin(angle))
  return { cols, dark: c(hue, 0.32, 0.34), period: 6 + rng() * 4, dir }
}

export class TerrainRenderer {
  private chunks = new Map<number, Chunk>()
  private pool: THREE.Mesh[] = []
  private materials = new Map<number, THREE.ShaderMaterial>()
  private group = new THREE.Group()
  water: THREE.Mesh

  constructor(private scene: THREE.Scene, private terrain: Terrain) {
    this.group.position.z = -2
    scene.add(this.group)

    const waterGeo = new THREE.PlaneGeometry(1, 1)
    const waterMat = new THREE.MeshBasicMaterial({ color: 0x8fd0ec, transparent: true, opacity: 0.62 })
    this.water = new THREE.Mesh(waterGeo, waterMat)
    this.water.position.z = 1.4
    scene.add(this.water)
  }

  dispose(): void {
    this.scene.remove(this.group, this.water)
    for (const mesh of [...this.pool, ...Array.from(this.chunks.values(), c => c.mesh)]) mesh.geometry.dispose()
    this.materials.forEach(m => m.dispose())
    this.water.geometry.dispose()
    ;(this.water.material as THREE.Material).dispose()
  }

  private materialFor(island: number): THREE.ShaderMaterial {
    const key = Math.max(0, island)
    let m = this.materials.get(key)
    if (!m) {
      const p = paletteFor(this.terrain, key)
      m = new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: {
          cols: { value: p.cols },
          darkCol: { value: p.dark },
          period: { value: p.period },
          dir: { value: p.dir },
          nightMix: { value: 0 },
        },
      })
      this.materials.set(key, m)
    }
    return m
  }

  setNight(mix: number): void {
    for (const m of this.materials.values()) m.uniforms.nightMix.value = mix
  }

  private buildChunk(key: number): THREE.Mesh {
    let mesh = this.pool.pop()
    if (!mesh) {
      const geo = new THREE.BufferGeometry()
      const verts = (COLS + 1) * 2
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts * 3), 3))
      geo.setAttribute('depth', new THREE.BufferAttribute(new Float32Array(verts), 1))
      const idx: number[] = []
      for (let i = 0; i < COLS; i++) {
        const a = i * 2
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
      }
      geo.setIndex(idx)
      mesh = new THREE.Mesh(geo, this.materialFor(0))
      mesh.frustumCulled = false
    }
    const x0 = key * CHUNK_W
    const geo = mesh.geometry as THREE.BufferGeometry
    const pos = geo.getAttribute('position') as THREE.BufferAttribute
    const dep = geo.getAttribute('depth') as THREE.BufferAttribute
    for (let i = 0; i <= COLS; i++) {
      const x = x0 + i * SEG
      const y = this.terrain.heightAt(x)
      pos.setXYZ(i * 2, x, y, 0)
      pos.setXYZ(i * 2 + 1, x, BOTTOM, 0)
      dep.setX(i * 2, 0)
      dep.setX(i * 2 + 1, y - BOTTOM)
    }
    pos.needsUpdate = true
    dep.needsUpdate = true
    mesh.material = this.materialFor(this.terrain.islandIndexAt(x0 + CHUNK_W / 2))
    return mesh
  }

  update(camX: number, viewW: number, camY: number, viewH: number): void {
    const from = Math.floor((camX - viewW * 0.7) / CHUNK_W)
    const to = Math.floor((camX + viewW * 0.9) / CHUNK_W)
    for (const [key, c] of this.chunks) {
      if (key < from || key > to) {
        this.group.remove(c.mesh)
        this.pool.push(c.mesh)
        this.chunks.delete(key)
      }
    }
    for (let k = from; k <= to; k++) {
      if (!this.chunks.has(k)) {
        const mesh = this.buildChunk(k)
        this.group.add(mesh)
        this.chunks.set(k, { mesh, key: k })
      }
    }
    // água acompanha a câmera, cobrindo da base da tela até y=0
    const wTop = 0
    const wBottom = camY - viewH
    this.water.scale.set(viewW * 2.4, Math.max(1, wTop - wBottom), 1)
    this.water.position.set(camX, (wTop + wBottom) / 2, 1.4)
  }
}
