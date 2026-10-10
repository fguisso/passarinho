import * as THREE from 'three'

/** Keep every feather vertex and its normals; replace only the exposed face/comb. */
export function softenRoosterHead(geometry: THREE.BufferGeometry, original: THREE.BufferGeometry): { group: THREE.Group; eyes: THREE.Group[] } {
  const source = original.getAttribute('position')
  const index = geometry.getIndex()!
  const retained: number[] = []
  for (let i = 0; i < index.count; i += 3) {
    const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
    const head = ids.every(id => source.getY(id) > 0.435 && source.getZ(id) > 0.145)
    if (!head) retained.push(...ids)
  }
  geometry.setIndex(retained)
  // Deliberately do not recompute the feather normals after trimming the face.
  const group = new THREE.Group()
  group.name = 'Rounded face and cartoon eyes'
  const cream = new THREE.MeshStandardMaterial({ color: 0xffe9c9, roughness: 0.72 })
  const rose = new THREE.MeshStandardMaterial({ color: 0xf3a8bd, roughness: 0.68 })
  const beak = new THREE.MeshStandardMaterial({ color: 0xf4cf95, roughness: 0.65 })
  const white = new THREE.MeshStandardMaterial({ color: 0xfffaf1, roughness: 0.36 })
  const pupil = new THREE.MeshStandardMaterial({ color: 0x23393e, roughness: 0.18 })
  const shine = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.2 })
  function oval(parent: THREE.Group, mat: THREE.Material, at: number[], size: number[]): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), mat)
    mesh.position.set(at[0], at[1], at[2])
    mesh.scale.set(size[0], size[1], size[2])
    parent.add(mesh)
    return mesh
  }
  // Low, broad cheeks blend into the existing spherical torso.
  oval(group, cream, [0.41, 0.48, 0], [0.255, 0.24, 0.24])
  for (let i = 0; i < 4; i++) {
    const x = 0.23 + i * 0.115
    const height = [0.105, 0.15, 0.145, 0.10][i]
    oval(group, rose, [x, 0.69 + height * 0.28, 0], [0.085, height, 0.075])
  }
  // Rounded upper and lower bill retain a small mouth seam.
  oval(group, beak, [0.66, 0.43, 0], [0.145, 0.070, 0.09])
  oval(group, beak, [0.65, 0.383, 0], [0.105, 0.034, 0.074])
  for (const side of [-1, 1]) {
    oval(group, rose, [0.60, 0.305, side * 0.052], [0.065, 0.10, 0.058])
  }
  const eyes: THREE.Group[] = []
  for (const side of [-1, 1]) {
    const eye = new THREE.Group()
    eye.position.set(0.53, 0.54, side * 0.18)
    // Face outward and forward, so both eyes read from the presentation angle.
    eye.rotation.y = side * 0.55
    oval(eye, white, [0, 0, side * 0.010], [0.098, 0.112, 0.044])
    oval(eye, pupil, [0.024, -0.004, side * 0.047], [0.052, 0.071, 0.025])
    oval(eye, shine, [0.014, 0.029, side * 0.069], [0.017, 0.022, 0.009])
    oval(eye, shine, [0.041, -0.024, side * 0.067], [0.008, 0.010, 0.006])
    group.add(eye)
    eyes.push(eye)
    oval(group, rose, [0.52, 0.395, side * 0.205], [0.063, 0.032, 0.025])
  }
  return { group, eyes }
}
