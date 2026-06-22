import * as THREE from 'three'

interface ColorStop {
  p: number
  top: THREE.Color
  bot: THREE.Color
}

const STOPS: ColorStop[] = [
  { p: 0.0, top: new THREE.Color('#8fcdec'), bot: new THREE.Color('#eef9fd') },
  { p: 0.55, top: new THREE.Color('#9cc3ec'), bot: new THREE.Color('#ffeed8') },
  { p: 0.8, top: new THREE.Color('#b89ad8'), bot: new THREE.Color('#ffcca8') },
  { p: 1.0, top: new THREE.Color('#3d4274'), bot: new THREE.Color('#7a6a9e') },
]

function lerpStops(p: number, top: THREE.Color, bot: THREE.Color): void {
  let a = STOPS[0]
  let b = STOPS[STOPS.length - 1]
  for (let i = 0; i < STOPS.length - 1; i++) {
    if (p >= STOPS[i].p && p <= STOPS[i + 1].p) {
      a = STOPS[i]
      b = STOPS[i + 1]
      break
    }
  }
  const t = (p - a.p) / Math.max(0.0001, b.p - a.p)
  top.copy(a.top).lerp(b.top, t)
  bot.copy(a.bot).lerp(b.bot, t)
}

function glowTexture(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64)
  grad.addColorStop(0, 'rgba(255,240,190,0.9)')
  grad.addColorStop(0.4, 'rgba(255,225,150,0.35)')
  grad.addColorStop(1, 'rgba(255,220,140,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 128, 128)
  const tex = new THREE.CanvasTexture(c)
  return tex
}

/** parallax: silhuetas periódicas de colinas distantes */
class ParallaxLayer {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  constructor(scene: THREE.Scene, public factor: number, public period: number, amp: number, baseY: number, z: number, public dayColor: THREE.Color, public nightColor: THREE.Color, seedPhase: number) {
    const segs = 160
    const span = period * 3
    const positions: number[] = []
    const idx: number[] = []
    for (let i = 0; i <= segs; i++) {
      const x = -span / 2 + (i / segs) * span
      const k1 = (2 * Math.PI) / period
      const y =
        baseY +
        amp * (0.6 * Math.sin(x * k1 + seedPhase) + 0.3 * Math.sin(x * k1 * 2.0 + seedPhase * 2.3) + 0.1 * Math.sin(x * k1 * 3.0))
      positions.push(x, y, 0, x, -50, 0)
      if (i < segs) {
        const a = i * 2
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3))
    geo.setIndex(idx)
    this.mat = new THREE.MeshBasicMaterial({ color: dayColor.clone() })
    this.mesh = new THREE.Mesh(geo, this.mat)
    this.mesh.position.z = z
    this.mesh.frustumCulled = false
    scene.add(this.mesh)
  }

  update(camX: number, nightMix: number): void {
    const drift = (camX * this.factor) % this.period
    this.mesh.position.x = camX - drift
    this.mat.color.copy(this.dayColor).lerp(this.nightColor, nightMix)
  }
}

export class Sky {
  private skyMesh: THREE.Mesh
  private skyColors: THREE.BufferAttribute
  private top = new THREE.Color()
  private bot = new THREE.Color()
  private sun: THREE.Mesh
  private glow: THREE.Sprite
  private stars: THREE.Points
  private starsMat: THREE.PointsMaterial
  private layers: ParallaxLayer[]

  constructor(scene: THREE.Scene, seed: number) {
    // quad gradiente com cores por vértice (0/1 = topo, 2/3 = base)
    const geo = new THREE.PlaneGeometry(2, 2)
    const colors = new Float32Array(12)
    this.skyColors = new THREE.BufferAttribute(colors, 3)
    geo.setAttribute('color', this.skyColors)
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true })
    this.skyMesh = new THREE.Mesh(geo, mat)
    this.skyMesh.position.z = -80
    this.skyMesh.frustumCulled = false
    scene.add(this.skyMesh)

    this.sun = new THREE.Mesh(
      new THREE.CircleGeometry(3.4, 28),
      new THREE.MeshBasicMaterial({ color: 0xfff4c9 })
    )
    this.sun.position.z = -70
    scene.add(this.sun)

    this.glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false })
    )
    this.glow.scale.set(22, 22, 1)
    this.glow.position.z = -69
    scene.add(this.glow)

    // estrelas para o anoitecer
    const starPos = new Float32Array(60 * 3)
    for (let i = 0; i < 60; i++) {
      starPos[i * 3] = (Math.sin(i * 127.3) * 0.5 + 0.5) * 240 - 120
      starPos[i * 3 + 1] = (Math.sin(i * 311.7) * 0.5 + 0.5) * 60 + 8
      starPos[i * 3 + 2] = -75
    }
    const starGeo = new THREE.BufferGeometry()
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3))
    this.starsMat = new THREE.PointsMaterial({ color: 0xfff8e0, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0 })
    this.stars = new THREE.Points(starGeo, this.starsMat)
    this.stars.frustumCulled = false
    scene.add(this.stars)

    const phase = (seed % 1000) / 1000 * Math.PI * 2
    this.layers = [
      new ParallaxLayer(scene, 0.12, 260, 9, 4, -60, new THREE.Color('#d3ecf7'), new THREE.Color('#565a8e'), phase),
      new ParallaxLayer(scene, 0.3, 180, 12, -2, -45, new THREE.Color('#b3dcef'), new THREE.Color('#454877'), phase * 1.7),
    ]
  }

  /** nightMix: 0 = dia pleno, 1 = noite (para escurecer terreno também) */
  nightMix(progress: number): number {
    return THREE.MathUtils.smoothstep(progress, 0.72, 1)
  }

  update(camX: number, camY: number, viewW: number, viewH: number, progress: number): void {
    lerpStops(progress, this.top, this.bot)
    const c = this.skyColors
    c.setXYZ(0, this.top.r, this.top.g, this.top.b)
    c.setXYZ(1, this.top.r, this.top.g, this.top.b)
    c.setXYZ(2, this.bot.r, this.bot.g, this.bot.b)
    c.setXYZ(3, this.bot.r, this.bot.g, this.bot.b)
    c.needsUpdate = true
    this.skyMesh.position.set(camX, camY, -80)
    this.skyMesh.scale.set(viewW * 1.2, viewH * 1.2, 1)

    // o sol desce na tela conforme o dia passa
    const frac = THREE.MathUtils.lerp(0.8, 0.06, THREE.MathUtils.smoothstep(progress, 0, 1))
    const sx = camX + viewW * 0.3
    const sy = camY - viewH / 2 + viewH * frac
    this.sun.position.set(sx, sy, -70)
    this.glow.position.set(sx, sy, -69)
    const sunCol = new THREE.Color('#fff4c9').lerp(new THREE.Color('#ff9a5c'), THREE.MathUtils.smoothstep(progress, 0.5, 0.95))
    ;(this.sun.material as THREE.MeshBasicMaterial).color.copy(sunCol)

    const night = this.nightMix(progress)
    this.starsMat.opacity = night * 0.9
    this.stars.position.x = camX
    this.stars.position.y = camY - 30

    for (const l of this.layers) l.update(camX, night)
  }
}
