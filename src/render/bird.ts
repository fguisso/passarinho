import * as THREE from 'three'

/** formato do penacho: tufinhos, espigão de cardeal, crista alta de calopsita ou tufos de sobrancelha (pinguim-saltador) */
export type CrestStyle = 'tuft' | 'spike' | 'tall' | 'brows'

export interface CharacterDef {
  id: number
  name: string
  /** 'ghost' = fantasma-gato, construção própria (sem asas/bico) */
  kind?: 'ghost'
  body: number
  belly: number
  beak: number
  wing: number
  /** cor do topete/penacho (null = sem topete) */
  crest: number | null
  crestStyle: CrestStyle
  /** bochecha — blush kawaii ou bolinha de calopsita (null = sem) */
  cheek: number | null
  /** boina de cor no topo da cabeça, estilo chapim-azul (null = sem) */
  cap: number | null
  /** sobrancelha expressiva (null = sem) */
  brow: number | null
  /** fator de gordurinha do corpo */
  round: number
  tail: number
}

export const CHARACTERS: CharacterDef[] = [
  // paleta pastel kawaii — 1 cor dominante por pássaro + detalhes que dão identidade:
  // Tico = chapim/chickadee (boina + bochecha clara + sobrancelha curiosa)
  // Pitanga = cardeal (espigão no topo + blush)
  // Juriti = pinguim-saltador (tufos amarelos de sobrancelha, rabão)
  // Lilás = calopsita (crista alta + bolinha laranja na bochecha)
  { id: 0, name: 'Tico', body: 0x8fd9c8, belly: 0xfffaf0, beak: 0xffba7a, wing: 0x6dbcab, crest: null, crestStyle: 'tuft', cheek: 0xfff3ea, cap: 0x55b2a0, brow: null, round: 1.0, tail: 1.0 },
  { id: 1, name: 'Pitanga', body: 0xffaaa0, belly: 0xfff0e4, beak: 0xffd08a, wing: 0xf08c84, crest: 0xff8f96, crestStyle: 'spike', cheek: 0xff8da4, cap: null, brow: null, round: 1.12, tail: 0.85 },
  { id: 2, name: 'Juriti', body: 0xd9e3a2, belly: 0xfdfbed, beak: 0xffb069, wing: 0xb9c682, crest: 0xffd96e, crestStyle: 'brows', cheek: 0xffc0a0, cap: null, brow: null, round: 0.92, tail: 1.25 },
  { id: 3, name: 'Lilás', body: 0xcdb5ee, belly: 0xf9f3ff, beak: 0xffc88f, wing: 0xb298dd, crest: 0xa98fdb, crestStyle: 'tall', cheek: 0xffb36b, cap: null, brow: null, round: 1.05, tail: 1.0 },
  // o intruso: fantasma-gato — body = pelagem, beak = orelha interna, brow = marcas do rosto
  { id: 4, name: 'Nandi', kind: 'ghost', body: 0xe2e2ea, belly: 0xf6f6fa, beak: 0xf2b8c0, wing: 0xc9c9d4, crest: null, crestStyle: 'tuft', cheek: null, cap: null, brow: 0x3c3c46, round: 1.0, tail: 1.0 },
]

export type BirdMode = 'fly' | 'dive' | 'slide' | 'crouch' | 'idle' | 'swim' | 'sleep'

export interface BirdView {
  group: THREE.Group
  setMode(mode: BirdMode): void
  /** squash rápido ao tocar — feedback visual imediato do input */
  pulse(): void
  update(dt: number): void
  dispose(): void
}

function shade(color: number, f: number): number {
  return new THREE.Color(color).multiplyScalar(f).getHex()
}

/** Constrói um passarinho (ou fantasma-gato) procedural — nenhum asset externo. */
export function buildBird(def: CharacterDef): BirdView {
  if (def.kind === 'ghost') return buildGhostCat(def)
  const group = new THREE.Group()
  const inner = new THREE.Group() // animações de squash sem mexer na rotação externa
  group.add(inner)

  // materiais compartilhados por cor dentro deste pássaro
  const mats = new Map<number, THREE.MeshStandardMaterial>()
  function mat(color: number): THREE.MeshStandardMaterial {
    let m = mats.get(color)
    if (!m) {
      // liso e fosco, com leve brilho de vinil — estilo bonequinho de brinquedo
      m = new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0 })
      mats.set(color, m)
    }
    return m
  }

  const r = def.round
  const wingMat = mat(def.wing)

  // corpo em forma de pera: esfera com a metade de baixo alargada (gordinho embaixo)
  const bodyGeo = new THREE.SphereGeometry(0.6, 28, 20)
  const bp = bodyGeo.attributes.position
  for (let i = 0; i < bp.count; i++) {
    const y = bp.getY(i)
    if (y < 0) {
      const k = 1 + (-y / 0.6) * 0.18
      bp.setX(i, bp.getX(i) * k)
      bp.setZ(i, bp.getZ(i) * k)
    }
  }
  bodyGeo.computeVertexNormals()
  const body = new THREE.Mesh(bodyGeo, mat(def.body))
  body.scale.set(1.1 * r, 1.02 * r, 0.92 * r)
  inner.add(body)

  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.48, 24, 18), mat(def.belly))
  belly.scale.set(0.95 * r, 0.86 * r, 0.78 * r)
  belly.position.set(0.12, -0.17, 0)
  inner.add(belly)

  // capuz de cor no topo da cabeça (chapim-azul / chickadee)
  if (def.cap !== null) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 16), mat(def.cap))
    cap.position.set(0.0, 0.3, 0)
    cap.scale.set(1.16 * r, 0.76, 1.02 * r)
    inner.add(cap)
  }

  // bico curto e largo em duas partes (de cima maior, de baixo menor e mais escuro)
  // bico pequeno e discreto, como nos bonequinhos — duas partes bem sutis
  const beakTop = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.26, 24), mat(def.beak))
  beakTop.rotation.z = -Math.PI / 2
  beakTop.position.set(0.68 * r, 0.06, 0)
  beakTop.scale.set(1, 1, 0.8)
  inner.add(beakTop)
  const beakBot = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.13, 24), mat(shade(def.beak, 0.8)))
  beakBot.rotation.z = -Math.PI / 2
  beakBot.position.set(0.66 * r, -0.01, 0)
  beakBot.scale.set(1, 1, 0.72)
  inner.add(beakBot)

  // olhos de botão pretos e brilhantes (estilo boneco de vinil) com highlight branco
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x241c16, roughness: 0.25, metalness: 0 })
  const glintMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, emissive: 0x777777 })
  const eyes: THREE.Group[] = []
  for (const side of [-1, 1]) {
    const eye = new THREE.Group()
    eye.position.set(0.46 * r, 0.25, 0.3 * r * side)
    const button = new THREE.Mesh(new THREE.SphereGeometry(0.125, 18, 14), eyeMat)
    eye.add(button)
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), glintMat)
    glint.position.set(0.085, 0.055, 0.045 * side)
    eye.add(glint)
    inner.add(eye)
    eyes.push(eye)
  }

  // sobrancelhas: barrinhas levantadas pra fora = curioso/fofo
  if (def.brow !== null) {
    for (const side of [-1, 1]) {
      // afastada do olho = curioso; colada = bravo
      const brow = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 8), mat(def.brow))
      brow.scale.set(0.7, 0.55, 1.5)
      brow.position.set(0.47 * r, 0.52, 0.27 * r * side)
      brow.rotation.x = -side * 0.3
      inner.add(brow)
    }
  }

  // bochechas (blush kawaii ou patch de calopsita)
  if (def.cheek !== null) {
    for (const side of [-1, 1]) {
      // disco achatado contra a lateral do rosto, logo abaixo do olho
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), mat(def.cheek))
      cheek.position.set(0.36 * r, 0.04, 0.43 * r * side)
      cheek.scale.set(0.9, 0.7, 0.5)
      inner.add(cheek)
    }
  }

  // penacho no topo, com estilo por personagem
  if (def.crest !== null) {
    const crestMat = mat(def.crest)
    // gotas arredondadas em vez de cones — penacho macio de brinquedo
    const tuft = (rad: number, h: number, x: number, y: number, z: number, rz: number, rx = 0): void => {
      const c = new THREE.Mesh(new THREE.SphereGeometry(rad, 12, 10), crestMat)
      c.scale.y = h / (rad * 2)
      c.position.set(x, y, z)
      c.rotation.z = rz
      c.rotation.x = rx
      inner.add(c)
    }
    switch (def.crestStyle) {
      case 'tuft':
        for (let i = 0; i < 3; i++) tuft(0.07, 0.27, 0.16 - i * 0.13, 0.62, 0, 0.28 - i * 0.34)
        break
      case 'spike': // espigão de cardeal varrido pra trás + peninha de apoio
        tuft(0.11, 0.44, 0.0, 0.66, 0, 0.55)
        tuft(0.075, 0.26, 0.16, 0.6, 0, 0.15)
        break
      case 'tall': // crista alta e fina de calopsita, bem enraizada na cabeça
        tuft(0.06, 0.52, 0.08, 0.66, 0, -0.18)
        tuft(0.05, 0.38, 0.19, 0.58, 0, -0.4)
        tuft(0.045, 0.3, -0.03, 0.6, 0, 0.25)
        break
      case 'brows': // tufos espetados acima dos olhos (pinguim-saltador)
        for (const side of [-1, 1]) {
          tuft(0.05, 0.24, 0.4 * r, 0.5, 0.3 * r * side, -0.15, side * 0.55)
          tuft(0.04, 0.18, 0.46 * r, 0.48, 0.24 * r * side, -0.3, side * 0.3)
        }
        break
    }
  }

  // asas com pivô no ombro para bater, com pontinha mais escura (peninhas)
  const wings: THREE.Group[] = []
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group()
    pivot.position.set(-0.05, 0.12, 0.48 * r * side)
    const wing = new THREE.Mesh(new THREE.SphereGeometry(0.34, 20, 14), wingMat)
    wing.scale.set(1.2, 0.3, 0.82)
    wing.position.set(-0.12, 0, 0.2 * side)
    pivot.add(wing)
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), mat(shade(def.wing, 0.82)))
    tip.scale.set(1.25, 0.5, 0.66)
    tip.position.set(-0.44, -0.01, 0.25 * side)
    pivot.add(tip)
    inner.add(pivot)
    wings.push(pivot)
  }

  // rabo em leque de 3 penas, com pivô para abanar e dobrar
  const tailPivot = new THREE.Group()
  tailPivot.position.set(-0.5 * r, 0.1, 0)
  inner.add(tailPivot)
  for (const k of [-1, 0, 1]) {
    const holder = new THREE.Group()
    holder.rotation.y = k * 0.4
    holder.rotation.z = -0.45 // rabinho empinado
    // pétala macia em vez de tabuinha
    const len = 0.52 * def.tail * (k === 0 ? 1.15 : 1)
    const feather = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), k === 0 ? mat(shade(def.wing, 0.85)) : wingMat)
    feather.scale.set(len * 0.55, 0.035, 0.085)
    feather.position.x = -len / 2 - 0.04
    holder.add(feather)
    tailPivot.add(holder)
  }

  let mode: BirdMode = 'idle'
  let t = Math.random() * 10
  let pressPulse = 0
  let blinkTimer = 1.2 + Math.random() * 2.5
  let blinkPhase = 0

  function setMode(m: BirdMode): void {
    mode = m
  }

  function pulse(): void {
    pressPulse = 1
  }

  function update(dt: number): void {
    t += dt

    // piscada periódica (e olhos fechados dormindo) — charme barato
    if (mode !== 'sleep') {
      blinkTimer -= dt
      if (blinkTimer <= 0) {
        blinkTimer = 1.8 + Math.random() * 3.2
        blinkPhase = 1
      }
    }
    blinkPhase = Math.max(0, blinkPhase - dt * 7)
    const closed = mode === 'sleep' ? 0.9 : Math.sin(Math.min(1, blinkPhase) * Math.PI) * 0.92
    for (const e of eyes) e.scale.y = 1 - closed

    const tuck = 1.25 // asas coladas no corpo
    let tailSpread = 1 // 1 = leque aberto, <1 = penas juntas
    let tailY = 0
    let tailZ = 0

    switch (mode) {
      case 'fly': {
        // voando livre = batendo asas, com batida ampla e legível
        const flap = Math.sin(t * 11) * 1.0
        wings[0].rotation.x = -flap - 0.25
        wings[1].rotation.x = flap + 0.25
        inner.scale.setScalar(1)
        inner.rotation.z = 0
        tailZ = Math.sin(t * 11) * 0.08 // rabo rebate a batida de leve
        break
      }
      case 'dive': {
        // asas coladas, sem bater — flecha discreta, rabo fechado
        wings[0].rotation.x = -tuck
        wings[1].rotation.x = tuck
        inner.scale.set(1.12, 0.9, 0.95)
        inner.rotation.z = -0.18
        tailSpread = 0.4
        break
      }
      case 'slide': {
        wings[0].rotation.x = -tuck
        wings[1].rotation.x = tuck
        inner.scale.set(1.04, 0.96, 1)
        inner.rotation.z = 0
        tailSpread = 0.6
        break
      }
      case 'crouch': {
        // grudado na encosta com o dedo na tela: levemente agachado
        wings[0].rotation.x = -tuck - 0.15
        wings[1].rotation.x = tuck + 0.15
        inner.scale.set(1.08, 0.88, 1.04)
        inner.rotation.z = 0.08
        tailSpread = 0.7
        break
      }
      case 'swim': {
        const paddle = Math.sin(t * 7) * 0.4
        wings[0].rotation.x = -0.9 - paddle
        wings[1].rotation.x = 0.9 + paddle
        inner.scale.setScalar(1)
        inner.rotation.z = 0.1
        tailY = Math.sin(t * 7) * 0.12 // rabo remando junto
        break
      }
      case 'sleep': {
        wings[0].rotation.x = -tuck
        wings[1].rotation.x = tuck
        const breathe = 1 + Math.sin(t * 1.6) * 0.025
        inner.scale.set(breathe, 1 / breathe, 1)
        inner.rotation.z = 0
        tailSpread = 0.75
        break
      }
      default: {
        // idle: respiração suave + asinha ajeitando + rabinho abanando feliz
        const breathe = 1 + Math.sin(t * 2.2) * 0.02
        inner.scale.set(breathe, 1 / breathe, 1)
        const settle = Math.max(0, Math.sin(t * 0.7)) ** 6
        wings[0].rotation.x = -1.1 - settle * 0.3
        wings[1].rotation.x = 1.1 + settle * 0.3
        inner.rotation.z = 0
        const wag = Math.max(0, Math.sin(t * 0.5)) ** 8
        tailY = Math.sin(t * 2.2) * 0.07 + Math.sin(t * 13) * 0.3 * wag
      }
    }

    // transições suaves de rabo e patinhas entre modos
    const k = 1 - Math.exp(-10 * dt)
    tailPivot.scale.z += (tailSpread - tailPivot.scale.z) * k
    tailPivot.rotation.y += (tailY - tailPivot.rotation.y) * (tailY !== 0 ? 1 : k)
    tailPivot.rotation.z += (tailZ - tailPivot.rotation.z) * (tailZ !== 0 ? 1 : k)

    // squash do toque por cima da pose do modo — sutil, só uma confirmação
    if (pressPulse > 0.01) {
      inner.scale.x *= 1 + 0.07 * pressPulse
      inner.scale.y *= 1 - 0.1 * pressPulse
      pressPulse *= Math.exp(-9 * dt)
    }
  }

  function dispose(): void {
    group.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.geometry) m.geometry.dispose()
    })
    for (const m of mats.values()) m.dispose()
    eyeMat.dispose()
    glintMat.dispose()
  }

  return { group, setMode, pulse, update, dispose }
}

/**
 * Fantasma-gato: corpo de fantasma com barra ondulada, orelhas de gato,
 * olhos de tracinho e boquinha em zigue-zague (W) — cara de poucos amigos.
 */
function buildGhostCat(def: CharacterDef): BirdView {
  const group = new THREE.Group()
  const inner = new THREE.Group()
  group.add(inner)

  const mats = new Map<number, THREE.MeshStandardMaterial>()
  function mat(color: number): THREE.MeshStandardMaterial {
    let m = mats.get(color)
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0 })
      mats.set(color, m)
    }
    return m
  }
  const bodyMat = mat(def.body)
  const markMat = mat(def.brow ?? 0x3c3c46)

  // corpo: domo de fantasma gordinho — topo redondo, saia levemente afunilada
  const bodyGeo = new THREE.SphereGeometry(0.6, 28, 20)
  const bp = bodyGeo.attributes.position
  for (let i = 0; i < bp.count; i++) {
    const y = bp.getY(i)
    if (y < 0) {
      const f = -y / 0.6
      bp.setY(i, y * 1.1)
      bp.setX(i, bp.getX(i) * (1 - f * 0.08))
      bp.setZ(i, bp.getZ(i) * (1 - f * 0.08))
    }
  }
  bodyGeo.computeVertexNormals()
  const body = new THREE.Mesh(bodyGeo, bodyMat)
  body.scale.set(1.08, 0.95, 1.0)
  inner.add(body)

  // barra ondulada: bolinhas em volta da borda de baixo
  const hem: THREE.Mesh[] = []
  const HEM_N = 7
  const HEM_Y = -0.6
  for (let i = 0; i < HEM_N; i++) {
    const a = (i / HEM_N) * Math.PI * 2
    const bump = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), bodyMat)
    bump.position.set(Math.cos(a) * 0.46, HEM_Y, Math.sin(a) * 0.42)
    bump.scale.set(1, 0.8, 1)
    inner.add(bump)
    hem.push(bump)
  }

  // orelhas de gato: triângulos largos nas laterais do topo, com parte interna rosada
  const ears: THREE.Group[] = []
  for (const side of [-1, 1]) {
    const ear = new THREE.Group()
    ear.position.set(0.02, 0.44, 0.4 * side)
    ear.rotation.x = 0.45 * side
    const outer = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.36, 16), bodyMat)
    outer.scale.set(0.8, 1, 0.7) // com profundidade: lê como triângulo de frente E de perfil
    ear.add(outer)
    const innerEar = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.22, 14), mat(def.beak))
    innerEar.scale.set(0.35, 0.85, 0.55)
    innerEar.position.set(0.12, -0.03, 0)
    ear.add(innerEar)
    inner.add(ear)
    ears.push(ear)
  }

  // ponto na superfície frontal do corpo (elipsoide ~0.648 × 0.57 × 0.6)
  const faceX = (y: number, z: number): number =>
    0.648 * Math.sqrt(Math.max(0.05, 1 - (y / 0.57) ** 2 - (z / 0.6) ** 2))

  // olhos assimétricos como no avatar: um em V e o outro um tracinho reto (I)
  const eyeY = 0.16
  for (const side of [-1, 1]) {
    const eyeG = new THREE.Group()
    eyeG.position.set(faceX(eyeY, 0.42) + 0.01, eyeY, 0.42 * side)
    eyeG.rotation.y = -side * 0.85 // tangente à superfície — legível também de perfil
    if (side === 1) {
      // V: dois tracinhos formando bico pra baixo
      for (const k of [-1, 1]) {
        const seg = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), markMat)
        seg.scale.set(0.6, 0.42, 1.35)
        seg.position.set(0, 0.02, k * 0.055)
        seg.rotation.x = -k * 0.7
        eyeG.add(seg)
      }
    } else {
      // I: tracinho deitado simples
      const dash = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 8), markMat)
      dash.scale.set(0.7, 0.45, 2.0)
      eyeG.add(dash)
    }
    inner.add(eyeG)
  }

  // boquinha em zigue-zague (M): 4 tracinhos alternando inclinação, picos pra cima
  const MOUTH_Z = [-0.16, -0.055, 0.055, 0.16]
  for (let i = 0; i < MOUTH_Z.length; i++) {
    const seg = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), markMat)
    seg.scale.set(0.55, 0.4, 1.15)
    seg.position.set(faceX(-0.1, MOUTH_Z[i]) + 0.01, -0.1, MOUTH_Z[i])
    seg.rotation.y = -MOUTH_Z[i] * 1.8 // acompanha a curva do rosto
    seg.rotation.x = (i % 2 === 0 ? -1 : 1) * 0.55
    inner.add(seg)
  }

  let mode: BirdMode = 'idle'
  let t = Math.random() * 10
  let pressPulse = 0

  function setMode(m: BirdMode): void {
    mode = m
  }

  function pulse(): void {
    pressPulse = 1
  }

  function update(dt: number): void {
    t += dt

    // a barra ondula sempre — é o que vende o "fantasma"
    for (let i = 0; i < hem.length; i++) {
      hem[i].position.y = HEM_Y + Math.sin(t * 3 + i * 1.7) * 0.025
    }
    // flutuação etérea constante
    inner.position.y = Math.sin(t * 2.1) * 0.045

    switch (mode) {
      case 'fly': {
        // fantasma não bate asa: ondula o corpo e abana o rabo de pano
        inner.scale.set(1, 1 + Math.sin(t * 5.5) * 0.03, 1)
        inner.rotation.z = Math.sin(t * 5.5) * 0.07
        break
      }
      case 'dive': {
        inner.scale.set(1.12, 0.9, 0.95)
        inner.rotation.z = -0.18
        break
      }
      case 'slide': {
        inner.scale.set(1.04, 0.96, 1)
        inner.rotation.z = 0
        break
      }
      case 'crouch': {
        inner.scale.set(1.08, 0.88, 1.04)
        inner.rotation.z = 0.08
        break
      }
      case 'swim': {
        inner.scale.setScalar(1)
        inner.rotation.z = 0.1 + Math.sin(t * 7) * 0.06
        break
      }
      case 'sleep': {
        const breathe = 1 + Math.sin(t * 1.6) * 0.025
        inner.scale.set(breathe, 1 / breathe, 1)
        inner.rotation.z = 0
        break
      }
      default: {
        // idle: respira e dá uma tremidinha de orelha de vez em quando
        const breathe = 1 + Math.sin(t * 2.2) * 0.02
        inner.scale.set(breathe, 1 / breathe, 1)
        inner.rotation.z = 0
        const twitch = Math.max(0, Math.sin(t * 0.9)) ** 8
        ears[0].rotation.x = -0.45 - twitch * Math.sin(t * 30) * 0.12
        ears[1].rotation.x = 0.45
      }
    }

    if (pressPulse > 0.01) {
      inner.scale.x *= 1 + 0.07 * pressPulse
      inner.scale.y *= 1 - 0.1 * pressPulse
      pressPulse *= Math.exp(-9 * dt)
    }
  }

  function dispose(): void {
    group.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.geometry) m.geometry.dispose()
    })
    for (const m of mats.values()) m.dispose()
  }

  return { group, setMode, pulse, update, dispose }
}
