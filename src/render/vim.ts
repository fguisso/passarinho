import * as THREE from 'three'
import type { BirdMode, BirdView } from './bird'
import ears from './vimEars.json' with { type: 'json' }

const SEGMENTS = 64
const ROWS = 28
const smooth = (a: number, b: number, x: number): number => THREE.MathUtils.smoothstep(x, a, b)
function radius(v: number): number {
  const dome = Math.max(0, 1 - v / 0.52)
  return 0.59 * Math.sqrt(1 - dome * dome) + 0.055 * smooth(0.55, 1, v)
}

/** A hollow floating sheet, with the reference's V, I and M drawn on its surface. */
export function buildVim(): BirdView {
  const group = new THREE.Group()
  const inner = new THREE.Group()
  inner.rotation.y = -0.45
  group.add(inner)
  const clothMaterial = new THREE.MeshStandardMaterial({ color: 0xdcdde3, roughness: 0.93, side: THREE.DoubleSide })
  const ink = new THREE.MeshStandardMaterial({ color: 0x24252c, roughness: 0.48, side: THREE.DoubleSide })
  const earMaterial = clothMaterial.clone()
  earMaterial.vertexColors = true
  const cloth = new THREE.BufferGeometry()
  const positions = new Float32Array((ROWS + 1) * (SEGMENTS + 1) * 3)
  const indices: number[] = []
  for (let row = 0; row < ROWS; row++) for (let col = 0; col < SEGMENTS; col++) {
    const a = row * (SEGMENTS + 1) + col, b = a + SEGMENTS + 1
    indices.push(a, a + 1, b, a + 1, b + 1, b)
  }
  cloth.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage))
  cloth.setIndex(indices)
  const sheet = new THREE.Mesh(cloth, clothMaterial)
  sheet.name = 'Continuous open cloth'
  inner.add(sheet)

  const earGeometry = new THREE.BufferGeometry()
  earGeometry.setAttribute('position', new THREE.Float32BufferAttribute(ears.positions, 3))
  earGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(ears.normals, 3))
  earGeometry.setIndex(ears.indices)
  const earPositions = earGeometry.attributes.position
  // The extracted rim must meet the dome around its entire perimeter.
  const edgeCounts = new Map<string, number>()
  const neighbors = Array.from({ length: earPositions.count }, () => new Set<number>())
  for (let i = 0; i < ears.indices.length; i += 3) {
    const triangle = ears.indices.slice(i, i + 3)
    for (let j = 0; j < 3; j++) {
      const a = triangle[j], b = triangle[(j + 1) % 3]
      const key = `${Math.min(a, b)},${Math.max(a, b)}`
      edgeCounts.set(key, (edgeCounts.get(key) ?? 0) + 1)
      neighbors[a].add(b); neighbors[b].add(a)
    }
  }
  const distance = new Float32Array(earPositions.count).fill(Infinity)
  const queue: number[] = []
  for (const [key, count] of edgeCounts) if (count === 1) {
    for (const vertex of key.split(',').map(Number)) if (distance[vertex] !== 0) {
      distance[vertex] = 0; queue.push(vertex)
    }
  }
  for (let i = 0; i < queue.length; i++) {
    const a = queue[i]
    for (const b of neighbors[a]) if (distance[b] > distance[a] + 1) {
      distance[b] = distance[a] + 1; queue.push(b)
    }
  }
  const blendWeights: number[] = []
  const colors: number[] = []
  for (let i = 0; i < earPositions.count; i++) {
    const x = earPositions.getX(i), y = earPositions.getY(i), z = earPositions.getZ(i)
    const t = (y - 0.48) / 0.28
    const center = 0.34 + 0.13 * t
    const width = 0.105 * (1 - t)
    const inset = smooth(0, 0.035, y - 0.48) * (1 - smooth(0.88, 1, t))
      * smooth(0, 0.025, width - Math.abs(Math.abs(z) - center))
      * smooth(-0.04, 0.07, x)
    const shade = 1 - inset * 0.77
    colors.push(shade, shade, shade)
    const shiftedZ = z - Math.sign(z) * 0.025
    const radial = Math.hypot(x / 0.88, shiftedZ)
    const domeY = -0.0344 + 0.6344 * Math.sqrt(Math.max(0, 1 - (radial / 0.59) ** 2))
    const blend = Math.max(1 - smooth(0, 6, distance[i]), 1 - smooth(0.10, 0.32, Math.abs(shiftedZ)))
    blendWeights.push(blend)
    earPositions.setXYZ(i, x, THREE.MathUtils.lerp(y - 0.055, domeY - 0.008, blend), shiftedZ)
  }
  earGeometry.computeVertexNormals()
  const earNormals = earGeometry.attributes.normal
  const domeNormal = new THREE.Vector3(), earNormal = new THREE.Vector3()
  for (let i = 0; i < earPositions.count; i++) {
    domeNormal.set(earPositions.getX(i) / 0.5192 ** 2,
      (earPositions.getY(i) + 0.0344) / 0.6344 ** 2, earPositions.getZ(i) / 0.59 ** 2).normalize()
    earNormal.fromBufferAttribute(earNormals, i).lerp(domeNormal, blendWeights[i]).normalize()
    earNormals.setXYZ(i, earNormal.x, earNormal.y, earNormal.z)
  }
  earGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  const earMesh = new THREE.Mesh(earGeometry, earMaterial)
  earMesh.name = 'Ears from kitten+ghost'
  inner.add(earMesh)

  const faceX = (y: number, z: number): number => {
    const r = radius((0.60 - y) / 1.22)
    return 0.88 * Math.sqrt(Math.max(0.001, r * r - z * z)) + 0.016
  }
  function mark(name: string, points: number[][], thickness: number): void {
    const points2 = points.map(([z, y]) => new THREE.Vector2(z, y))
    const centerline = new THREE.Path()
    centerline.moveTo(points2[0].x, points2[0].y)
    for (let i = 1; i < points2.length - 1; i++) {
      const entry = points2[i].clone().lerp(points2[i - 1], 0.36)
      const exit = points2[i].clone().lerp(points2[i + 1], 0.36)
      centerline.lineTo(entry.x, entry.y)
      centerline.quadraticCurveTo(points2[i].x, points2[i].y, exit.x, exit.y)
    }
    const end = points2.at(-1)!
    centerline.lineTo(end.x, end.y)
    const samples = centerline.getSpacedPoints(96)
    const normals = samples.map((_, i) => {
      const direction = samples[Math.min(i + 1, 96)].clone().sub(samples[Math.max(0, i - 1)]).normalize()
      return new THREE.Vector2(-direction.y, direction.x)
    })
    // Sweep one rounded volume along the filleted path, with hemispherical tips.
    const rings: { center: THREE.Vector2; normal: THREE.Vector2; radius: number }[] = []
    const startTangent = samples[1].clone().sub(samples[0]).normalize()
    const endTangent = samples[96].clone().sub(samples[95]).normalize()
    for (let i = 0; i < 8; i++) {
      const angle = i / 8 * Math.PI / 2
      rings.push({ center: samples[0].clone().addScaledVector(startTangent, -thickness * Math.cos(angle)),
        normal: normals[0], radius: thickness * Math.sin(angle) })
    }
    samples.forEach((center, i) => rings.push({ center, normal: normals[i], radius: thickness }))
    for (let i = 1; i <= 8; i++) {
      const angle = i / 8 * Math.PI / 2
      rings.push({ center: end.clone().addScaledVector(endTangent, thickness * Math.sin(angle)),
        normal: normals[96], radius: thickness * Math.cos(angle) })
    }
    const vertices: number[] = [], indices: number[] = []
    const sides = 24
    for (const ring of rings) for (let j = 0; j <= sides; j++) {
      const angle = j / sides * Math.PI * 2
      const z = ring.center.x + ring.normal.x * Math.sin(angle) * ring.radius
      const y = ring.center.y + ring.normal.y * Math.sin(angle) * ring.radius
      vertices.push(faceX(y, z) + Math.cos(angle) * ring.radius, y, z)
    }
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < sides; j++) {
      const a = i * (sides + 1) + j, b = a + sides + 1
      indices.push(a, b, a + 1, a + 1, b, b + 1)
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    const mesh = new THREE.Mesh(geometry, ink)
    mesh.name = name
    inner.add(mesh)
  }
  mark('Eye V', [[0.31, 0.24], [0.23, 0.14], [0.15, 0.24]], 0.026)
  mark('Eye I', [[-0.23, 0.25], [-0.23, 0.11]], 0.027)
  mark('Mouth M', [[0.27, -0.20], [0.16, -0.09], [0, -0.19], [-0.16, -0.09], [-0.27, -0.20]], 0.027)

  // Thin translucent shells follow the animated silhouette, including the ears.
  // Opaque cloth occludes them, leaving only a soft green fringe outside it.
  const auraMaterials: THREE.ShaderMaterial[] = []
  for (let layer = 0; layer < 5; layer++) {
    const t = layer / 4
    const material = new THREE.ShaderMaterial({
      uniforms: {
        glowColor: { value: new THREE.Color('#8df768') },
        expansion: { value: 0.014 + t * 0.068 },
        strength: { value: 0.09 * (1 - t * 0.85) ** 1.5 },
      },
      vertexShader: `
        uniform float expansion;
        varying vec3 viewNormal;
        varying vec3 viewPosition;
        void main() {
          vec4 p = modelViewMatrix * vec4(position + normal * expansion, 1.0);
          viewNormal = normalize(normalMatrix * normal);
          viewPosition = p.xyz;
          gl_Position = projectionMatrix * p;
        }
      `,
      fragmentShader: `
        uniform vec3 glowColor;
        uniform float strength;
        varying vec3 viewNormal;
        varying vec3 viewPosition;
        void main() {
          float rim = 1.0 - abs(dot(normalize(viewNormal), normalize(-viewPosition)));
          gl_FragColor = vec4(glowColor, strength * pow(rim, 1.4));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
    })
    auraMaterials.push(material)
    for (const geometry of [cloth, earGeometry]) {
      const aura = new THREE.Mesh(geometry, material)
      aura.name = `Vim green aura ${layer}`
      aura.renderOrder = 1
      inner.add(aura)
    }
  }

  const blinkingEye = inner.getObjectByName('Eye I') as THREE.Mesh<THREE.BufferGeometry>
  const eyeVertices = blinkingEye.geometry.attributes.position
  const eyeRest = Float32Array.from(eyeVertices.array)
  function blink(): void {
    // A complete quick blink: I, dot, horizontal stroke, dot, I.
    const phase = (time + 1.7) % 3.2
    const keys = [[1, 1], [0.28, 1], [0.28, 3.4], [0.28, 1], [1, 1]]
    let sy = 1, sz = 1
    if (phase < 0.28) {
      const segment = Math.min(3, Math.floor(phase / 0.07))
      const t = smooth(0, 1, (phase - segment * 0.07) / 0.07)
      sy = THREE.MathUtils.lerp(keys[segment][0], keys[segment + 1][0], t)
      sz = THREE.MathUtils.lerp(keys[segment][1], keys[segment + 1][1], t)
    }
    for (let i = 0; i < eyeVertices.count; i++) {
      const oldY = eyeRest[i * 3 + 1], oldZ = eyeRest[i * 3 + 2]
      const y = 0.18 + (oldY - 0.18) * sy, z = -0.23 + (oldZ + 0.23) * sz
      const depth = eyeRest[i * 3] - faceX(oldY, oldZ)
      eyeVertices.setXYZ(i, faceX(y, z) + depth, y, z)
    }
    eyeVertices.needsUpdate = true
    blinkingEye.geometry.computeVertexNormals()
    blinkingEye.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(faceX(0.18, -0.23), 0.18, -0.23), 0.16)
  }

  let mode: BirdMode = 'idle'
  let time = 0
  let pressPulse = 0
  function update(dt: number): void {
    time += dt
    blink()
    const wind = mode === 'fly' ? 1 : mode === 'dive' ? 1.35 : mode === 'sleep' ? 0.2 : 0.45
    for (let row = 0; row <= ROWS; row++) {
      const v = row / ROWS
      const lower = smooth(0.48, 1, v)
      for (let col = 0; col <= SEGMENTS; col++) {
        const angle = col / SEGMENTS * Math.PI * 2
        const fold = Math.sin(angle * 6 + v * 2) * 0.022 * lower
        const flutter = Math.sin(angle * 3 - time * (2.5 + wind) + v * 5) * 0.04 * lower * lower * wind
        const r = radius(v) + fold + flutter
        const i = (row * (SEGMENTS + 1) + col) * 3
        positions[i] = Math.cos(angle) * r * 0.88 - lower * lower * wind * 0.07
        positions[i + 1] = 0.60 - 1.22 * v + Math.cos(angle * 6) * 0.052 * lower ** 3
          + Math.sin(angle * 2 - time * 3.4) * 0.045 * lower ** 3 * wind
        positions[i + 2] = Math.sin(angle) * r
      }
    }
    cloth.attributes.position.needsUpdate = true
    cloth.computeVertexNormals()
    // Match normals across the duplicated wrap seam.
    const normals = cloth.attributes.normal
    const seamNormal = new THREE.Vector3()
    for (let row = 0; row <= ROWS; row++) {
      const a = row * (SEGMENTS + 1), b = a + SEGMENTS
      seamNormal.set(normals.getX(a) + normals.getX(b), normals.getY(a) + normals.getY(b), normals.getZ(a) + normals.getZ(b)).normalize()
      normals.setXYZ(a, seamNormal.x, seamNormal.y, seamNormal.z)
      normals.setXYZ(b, seamNormal.x, seamNormal.y, seamNormal.z)
    }
    // Fixed conservative bounds include the wind-driven hem in every mode.
    cloth.boundingSphere ??= new THREE.Sphere(new THREE.Vector3(), 1.1)
    inner.position.y = Math.sin(time * 2) * (mode === 'sleep' ? 0.018 : 0.04)
    const dive = mode === 'dive'
    const crouch = mode === 'crouch'
    const breathe = 1 + Math.sin(time * 1.8) * 0.012
    pressPulse *= Math.exp(-9 * dt)
    inner.scale.set((dive ? 1.08 : 1) + 0.04 * pressPulse, (dive || crouch ? 0.90 : breathe) - 0.06 * pressPulse, 1)
    inner.rotation.z = dive ? -0.13 : mode === 'swim' ? 0.06 : Math.sin(time * 1.6) * 0.018
  }
  update(0)
  function dispose(): void {
    const geometries = new Set<THREE.BufferGeometry>()
    inner.traverse(object => { if (object instanceof THREE.Mesh) geometries.add(object.geometry) })
    geometries.forEach(geometry => geometry.dispose())
    auraMaterials.forEach(material => material.dispose())
    clothMaterial.dispose()
    ink.dispose()
    earMaterial.dispose()
  }
  return { group, setMode(next) { mode = next }, pulse() { pressPulse = 1 }, update, dispose }
}
