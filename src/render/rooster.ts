import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { BirdMode, BirdView } from './bird'
import { softenRoosterHead } from './roosterSoft.ts'

let source: Promise<THREE.BufferGeometry> | undefined
let sourceMaterial: THREE.MeshStandardMaterial
function loadSource(): Promise<THREE.BufferGeometry> {
  return source ??= new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/ze/rooster-base.glb`).then(gltf => {
    const mesh = gltf.scene.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
    sourceMaterial = mesh.material
    sourceMaterial.roughness = 0.94
    sourceMaterial.metalness = 0
    return mesh.geometry
  }).catch(error => {
    source = undefined
    throw error
  })
}

function smooth(a: number, b: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Sculpt the supplied Rooster mesh, retaining its topology, UVs and texture. */
export function roundRooster(original: THREE.BufferGeometry): THREE.BufferGeometry {
  const geometry = original.clone()
  const p = geometry.getAttribute('position')
  const joints: number[] = []
  const weights: number[] = []
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const part = original.getAttribute('_part').getX(i)
    const wing = part === 1 || part === 2 ? 1 : part === 3 ? 0 : smooth(0.065, 0.13, Math.abs(x)) * smooth(0.27, 0.30, y) * (1 - smooth(0.36, 0.39, y)) * smooth(-0.065, -0.015, z)
    const tail = part === 3 ? 1 : part !== 0 ? 0 : (1 - smooth(-0.13, -0.045, z)) * smooth(0.29, 0.36, y)
    const head = smooth(0.36, 0.46, y) * smooth(0.08, 0.17, z)

    // Inflate the torso sideways and round its vertical profile.
    const vx = x / 0.105, vy = (y - 0.26) / 0.145, vz = (z - 0.025) / 0.16
    const distance = Math.sqrt(vx * vx + vy * vy + vz * vz)
    const radius = 0.195 * Math.pow(Math.max(0.01, distance), 0.18)
    const factor = radius / Math.max(0.01, distance)
    const bodyX = THREE.MathUtils.lerp(vx * factor, x * 1.82, head)
    let bodyY = vy * factor
    // Bring the head down into the shoulder line instead of stretching a neck.
    bodyY = THREE.MathUtils.lerp(bodyY, 0.127 + (y - 0.43) * 0.86, head)
    let bodyZ = vz * factor
    bodyZ = THREE.MathUtils.lerp(bodyZ, 0.157 + (z - 0.22) * 0.90, head)
    let nx = bodyX
    let ny = bodyY
    let nz = bodyZ
    // Preserve the actual feather vanes and reposition their shoulder roots.
    nx = THREE.MathUtils.lerp(nx, Math.sign(x) * (0.165 + (Math.abs(x) - 0.075) * 0.80), wing)
    ny = THREE.MathUtils.lerp(ny, 0.075 + (y - 0.33) * 0.85, wing)
    nz = THREE.MathUtils.lerp(nz, (z - 0.035) * 0.9, wing)
    // Keep the original sickle-shaped tail, in a more compact fan.
    nx = THREE.MathUtils.lerp(nx, x * 1.15, tail)
    ny = THREE.MathUtils.lerp(ny, 0.08 + (y - 0.34) * 0.88, tail)
    nz = THREE.MathUtils.lerp(nz, -0.11 + (z + 0.075) * 0.78, tail)
    // Remove the legs by closing their roots into a smooth spherical underside.
    // All toe/shank vertices collapse into the belly; degenerate faces are removed.
    if (y < 0.20) {
      const root = smooth(0.14, 0.20, y)
      nx *= root
      nz *= root
      const underside = -Math.sqrt(Math.max(0.002, 0.195 ** 2 - nx * nx - nz * nz))
      ny = THREE.MathUtils.lerp(underside, ny, smooth(0.18, 0.20, y))
    }
    // glTF faces +Z. The game flies toward +X.
    p.setXYZ(i, nz * 3, ny * 3, -nx * 3)
    const w = Math.min(1, wing)
    const tailWeight = tail * (1 - w)
    joints.push(0, x < 0 ? 1 : 2, 3, 0)
    weights.push(1 - w - tailWeight, w, tailWeight, 0)
  }
  // Carry dark breast plumage across the closed underside, replacing leg skin.
  const sourcePositions = original.getAttribute('position')
  const uv = geometry.getAttribute('uv')
  let bellyVertex = 0, nearest = Infinity
  for (let i = 0; i < p.count; i++) {
    const distance = sourcePositions.getX(i) ** 2 + (sourcePositions.getY(i) - 0.23) ** 2 + (sourcePositions.getZ(i) - 0.13) ** 2
    if (distance < nearest) { nearest = distance; bellyVertex = i }
  }
  for (let i = 0; i < p.count; i++) {
    if (sourcePositions.getY(i) < 0.19) uv.setXY(i, uv.getX(bellyVertex), uv.getY(bellyVertex))
  }
  const indices: number[] = []
  const index = geometry.getIndex()!
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  for (let i = 0; i < index.count; i += 3) {
    const ia = index.getX(i), ib = index.getX(i + 1), ic = index.getX(i + 2)
    a.fromBufferAttribute(p, ia)
    b.fromBufferAttribute(p, ib).sub(a)
    c.fromBufferAttribute(p, ic).sub(a)
    if (b.cross(c).lengthSq() > 1e-14) indices.push(ia, ib, ic)
  }
  geometry.setIndex(indices)
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(joints, 4))
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4))
  geometry.computeVertexNormals()
  // Smooth only the torso's split UV seams. Keep the face, comb and feather edges.
  const normals = geometry.getAttribute('normal')
  const seams = new Map<string, { sum: THREE.Vector3; vertices: number[] }>()
  for (let i = 0; i < p.count; i++) {
    if (sourcePositions.getY(i) > 0.46 || weights[i * 4 + 1] > 0.1 || weights[i * 4 + 2] > 0.1) continue
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(5)).join(',')
    const seam = seams.get(key) ?? { sum: new THREE.Vector3(), vertices: [] }
    seam.sum.add(new THREE.Vector3().fromBufferAttribute(normals, i))
    seam.vertices.push(i)
    seams.set(key, seam)
  }
  for (const { sum, vertices } of seams.values()) {
    sum.normalize()
    for (const i of vertices) normals.setXYZ(i, sum.x, sum.y, sum.z)
  }
  geometry.computeBoundingSphere()
  return geometry
}

/** Recolor the original plumage in the shader, leaving the shared texture intact. */
function pastelMaterial(): THREE.MeshStandardMaterial {
  const material = sourceMaterial.clone()
  material.vertexColors = false
  material.roughness = 0.82
  material.emissive.set(0x39c9c9)
  material.emissiveIntensity = 0.10
  material.customProgramCacheKey = () => 'ze-pastel-v1'
  material.onBeforeCompile = shader => {
    shader.uniforms.pastelTeal = { value: new THREE.Color(0x39c9c9) }
    shader.uniforms.pastelRose = { value: new THREE.Color(0xf3a8bd) }
    shader.uniforms.pastelCream = { value: new THREE.Color(0xffe9c9) }
    shader.vertexShader = 'attribute vec3 sourcePosition; varying vec3 vSourcePosition;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSourcePosition = sourcePosition;')
    shader.fragmentShader = 'uniform vec3 pastelTeal; uniform vec3 pastelRose; uniform vec3 pastelCream; varying vec3 vSourcePosition;\n' + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      vec3 originalColor = diffuseColor.rgb;
      float lightness = dot(originalColor, vec3(0.2126, 0.7152, 0.0722));
      float warm = smoothstep(1.15, 1.8, originalColor.r / max(0.002, originalColor.b));
      float neck = smoothstep(0.30, 0.38, vSourcePosition.y)
        * smoothstep(-0.02, 0.10, vSourcePosition.z);
      vec3 palette = mix(pastelTeal, pastelCream, neck * warm);
      float wing = smoothstep(0.075, 0.14, abs(vSourcePosition.x));
      palette = mix(palette, pastelRose, warm * wing);
      float face = smoothstep(0.43, 0.465, vSourcePosition.y)
        * smoothstep(0.12, 0.19, vSourcePosition.z);
      palette = mix(palette, pastelRose, face);
      float beak = smoothstep(0.265, 0.28, vSourcePosition.z)
        * (1.0 - smoothstep(0.515, 0.53, vSourcePosition.y));
      palette = mix(palette, pastelCream, beak);
      // Preserve only the small original eye area, not baked facial shadows.
      vec3 eyeDistance = (vec3(abs(vSourcePosition.x), vSourcePosition.yz)
        - vec3(0.023, 0.522, 0.227)) / vec3(0.010, 0.008, 0.010);
      float eyeRegion = 1.0 - smoothstep(1.0, 1.5, length(eyeDistance));
      float eye = eyeRegion * (1.0 - smoothstep(0.009, 0.030, lightness));
      float detail = 0.84 + 0.20 * smoothstep(0.0, 0.4, lightness);
      diffuseColor.rgb = mix(palette * detail, originalColor, eye);
    `)
  }
  return material
}

/** Broad shoulder strokes remain visible from the game's side camera. */
export function animateRoosterWings(left: THREE.Bone, right: THREE.Bone, mode: BirdMode, time: number, dt: number): void {
  let fold = 1.2, sweep = 0
  if (mode === 'fly') {
    // Raise the feather tips above the silhouette, then push down decisively.
    fold = -0.12 + Math.sin(time * 12) * 1.12
    sweep = Math.cos(time * 12) * 0.16
  } else if (mode === 'dive') fold = 1.38
  else if (mode === 'crouch') fold = 1.3
  else if (mode === 'swim') fold = 0.8 + Math.sin(time * 7) * 0.3
  // Keep mode changes continuous and leave a paused frame completely still.
  left.rotation.x = THREE.MathUtils.damp(left.rotation.x, fold, 28, dt)
  right.rotation.x = -left.rotation.x
  left.rotation.y = THREE.MathUtils.damp(left.rotation.y, sweep, 28, dt)
  right.rotation.y = -left.rotation.y
}

export function buildRooster(palette: 'original' | 'pastel' = 'original', style?: 'soft'): BirdView {
  const group = new THREE.Group()
  const inner = new THREE.Group()
  group.add(inner)
  let mesh: THREE.SkinnedMesh | undefined
  let skeleton: THREE.Skeleton | undefined
  let softHead: ReturnType<typeof softenRoosterHead> | undefined
  let disposed = false
  let mode: BirdMode = 'idle'
  let t = 0
  let pulseAmount = 0
  const left = new THREE.Bone(), right = new THREE.Bone(), tail = new THREE.Bone()
  const root = new THREE.Bone()
  root.add(left, right, tail)
  left.position.set(0, 0.225, 0.495)
  right.position.set(0, 0.225, -0.495)
  tail.position.set(-0.33, 0.24, 0)

  const ready = loadSource().then(original => {
    if (disposed) return
    const geometry = roundRooster(original)
    if (palette === 'pastel') geometry.setAttribute('sourcePosition', original.getAttribute('position').clone())
    if (style === 'soft') {
      softHead = softenRoosterHead(geometry, original)
      inner.add(softHead.group)
    }
    mesh = new THREE.SkinnedMesh(geometry, palette === 'pastel' ? pastelMaterial() : sourceMaterial.clone())
    mesh.add(root)
    // Loading may finish after several animation frames. Bind in the rest pose.
    for (const bone of [left, right, tail]) bone.rotation.set(0, 0, 0)
    skeleton = new THREE.Skeleton([root, left, right, tail])
    mesh.bind(skeleton)
    left.rotation.x = 1.2
    right.rotation.x = -1.2
    mesh.frustumCulled = false
    inner.add(mesh)
    update(0)
  })

  void ready.catch(() => {})

  function update(dt: number): void {
    t += dt
    if (softHead) {
      const blink = mode === 'sleep' ? 0.10 : (t % 4.1 < 0.14 ? 0.18 : 1)
      for (const eye of softHead.eyes) eye.scale.y = blink
    }
    let sx = 1, sy = 1, tilt = 0
    if (mode === 'dive') { sx = 1.06; sy = 0.94; tilt = -0.12 }
    else if (mode === 'crouch') { sx = 1.04; sy = 0.93 }
    else if (mode === 'swim') { tilt = 0.08 }
    else if (mode !== 'fly') { sy = 1 + Math.sin(t * (mode === 'sleep' ? 1.5 : 2)) * 0.012 }
    animateRoosterWings(left, right, mode, t, dt)
    tail.rotation.x = Math.sin(t * 2) * 0.055
    tail.rotation.z = mode === 'dive' ? 0.13 : Math.sin(t * 3) * 0.025
    pulseAmount *= Math.exp(-9 * dt)
    inner.scale.set(sx + pulseAmount * 0.04, sy - pulseAmount * 0.06, 1)
    inner.rotation.z = tilt + (mode === 'idle' ? Math.sin(t * 1.8) * 0.012 : 0)
  }
  function dispose(): void {
    disposed = true
    mesh?.geometry.dispose()
    if (mesh) (mesh.material as THREE.Material).dispose()
    skeleton?.dispose()
    if (softHead) {
      const materials = new Set<THREE.Material>()
      softHead.group.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return
        object.geometry.dispose()
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material)
      })
      for (const material of materials) material.dispose()
    }
    // Source geometry and texture are shared by the cached loader, not instances.
  }
  return { group, ready, setMode(m) { mode = m }, pulse() { pulseAmount = 1 }, update, dispose }
}
