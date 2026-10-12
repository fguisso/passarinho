import assert from 'node:assert/strict'
import fs from 'node:fs'
import * as THREE from 'three'
import { roundRooster, animateRoosterWings } from '../src/render/rooster.ts'
import { softenRoosterHead } from '../src/render/roosterSoft.ts'

// Node 22.18+ supports the TypeScript import without a separate test dependency.
const file = fs.readFileSync(new URL('../public/models/ze/rooster-base.glb', import.meta.url))
assert.equal(file.readUInt32LE(0), 0x46546c67)
const jsonLength = file.readUInt32LE(12)
const gltf = JSON.parse(file.subarray(20, 20 + jsonLength).toString())
const bin = file.subarray(28 + jsonLength)
const primitive = gltf.meshes[0].primitives[0]
const original = new THREE.BufferGeometry()
const components = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }
const types = { 5121: Uint8Array, 5123: Uint16Array, 5126: Float32Array }
function attribute(index) {
  const accessor = gltf.accessors[index], view = gltf.bufferViews[accessor.bufferView]
  const Type = types[accessor.componentType]
  const bytes = bin.subarray(view.byteOffset, view.byteOffset + view.byteLength)
  return new THREE.BufferAttribute(new Type(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)), components[accessor.type], !!accessor.normalized)
}
for (const [name, index] of Object.entries(primitive.attributes)) {
  original.setAttribute(({ POSITION: 'position', NORMAL: 'normal', TEXCOORD_0: 'uv', COLOR_0: 'color', _PART: '_part' })[name], attribute(index))
}
original.setIndex(attribute(primitive.indices))
const originalPositions = original.attributes.position.array.slice()
const model = roundRooster(original)
assert.equal(model.attributes.position.count, 6756)
assert.ok(model.index.count < original.index.count, 'Remove collapsed leg faces')
const sourceFaces = new Set()
for(let i=0;i<original.index.count;i+=3) sourceFaces.add(Array.from(original.index.array.slice(i,i+3)).join(','))
for(let i=0;i<model.index.count;i+=3) assert.ok(sourceFaces.has(Array.from(model.index.array.slice(i,i+3)).join(',')), 'Retain original faces outside the removed legs')
for(let i=0;i<original.attributes.position.count;i++) {
  const y=original.attributes.position.getY(i)
  if(y>=0.19) {
    assert.equal(model.attributes.uv.getX(i),original.attributes.uv.getX(i))
    assert.equal(model.attributes.uv.getY(i),original.attributes.uv.getY(i))
  }
  if(y<=0.14) {
    assert.ok(Math.abs(model.attributes.position.getX(i))<1e-6)
    assert.ok(Math.abs(model.attributes.position.getZ(i))<1e-6)
    assert.ok(Math.abs(model.attributes.position.getY(i)+0.585)<1e-6, 'Close the underside without feet')
  }
}
assert.deepEqual(model.attributes.color.array, original.attributes.color.array, 'Preserve source vertex colors')
assert.deepEqual(original.attributes.position.array, originalPositions, 'Do not mutate the cached source')
for (const name of ['position', 'normal', 'skinWeight']) assert.ok([...model.attributes[name].array].every(Number.isFinite), name)
for (let i = 0; i < model.attributes.skinWeight.count; i++) {
  const weights = model.attributes.skinWeight.array.slice(i * 4, i * 4 + 4)
  assert.ok(weights.every(w => w >= 0 && w <= 1))
  assert.ok(Math.abs(weights.reduce((a,b) => a+b,0) - 1) < 1e-6)
}
// Isolate the source torso and verify it is rounded, excluding head/feet/feathers.
const torso = new THREE.Box3()
const op = original.attributes.position, p = model.attributes.position
for (let i=0;i<op.count;i++) {
  if (original.attributes._part.getX(i) !== 0 || op.getY(i)<0.16 || op.getY(i)>0.36 || Math.abs(op.getX(i))>0.105) continue
  if (model.attributes.skinWeight.getY(i)>0.1 || model.attributes.skinWeight.getZ(i)>0.1) continue
  torso.expandByPoint(new THREE.Vector3().fromBufferAttribute(p,i))
}
const size = torso.getSize(new THREE.Vector3())
assert.ok(Math.max(size.x,size.y,size.z)/Math.min(size.x,size.y,size.z)<1.5, `Round torso: ${size.toArray()}`)
console.log(`Zé OK: original face/feather UVs preserved; legs removed; ${model.index.count/3} triangles; normalized rig weights; torso ${size.toArray().map(v=>v.toFixed(2)).join(' x ')}`)

// Verify the rendered skin, not just a changing bone angle. Body and feather
// topology stay intact while both tips traverse a visible vertical stroke.
const rigRoot = new THREE.Bone(), wingLeft = new THREE.Bone(), wingRight = new THREE.Bone(), rigTail = new THREE.Bone()
rigRoot.add(wingLeft, wingRight, rigTail)
wingLeft.position.set(0, .225, .495)
wingRight.position.set(0, .225, -.495)
rigTail.position.set(-.33, .24, 0)
const rigMesh = new THREE.SkinnedMesh(model, new THREE.MeshBasicMaterial())
rigMesh.add(rigRoot)
rigMesh.bind(new THREE.Skeleton([rigRoot, wingLeft, wingRight, rigTail]))
const tips = [1, 2].map(part => {
  let tip = -1
  for (let i = 0; i < p.count; i++) {
    if (original.attributes._part.getX(i) === part && (tip < 0 || Math.abs(p.getZ(i)) > Math.abs(p.getZ(tip)))) tip = i
  }
  return tip
})
const tipRanges = tips.map(() => [Infinity, -Infinity])
for (let frame = 0; frame < 180; frame++) {
  animateRoosterWings(wingLeft, wingRight, 'fly', frame / 60, 1 / 60)
  rigMesh.updateMatrixWorld(true)
  tips.forEach((tip, side) => {
    const v = rigMesh.applyBoneTransform(tip, new THREE.Vector3().fromBufferAttribute(p, tip))
    tipRanges[side][0] = Math.min(tipRanges[side][0], v.y)
    tipRanges[side][1] = Math.max(tipRanges[side][1], v.y)
  })
}
for (const [low, high] of tipRanges) assert.ok(high - low > 1.1, `Visible wing stroke: ${high - low}`)
for (let i = 0; i < p.count; i++) {
  if (model.attributes.skinWeight.getX(i) !== 1) continue
  const rest = new THREE.Vector3().fromBufferAttribute(p, i)
  assert.ok(rigMesh.applyBoneTransform(i, rest.clone()).distanceTo(rest) < 1e-6, 'Flight keeps the torso stable')
}
const pausedPose = wingLeft.rotation.clone()
animateRoosterWings(wingLeft, wingRight, 'fly', 3, 0)
assert.deepEqual(wingLeft.rotation.toArray(), pausedPose.toArray(), 'Pause freezes wing motion')
for (let frame = 0; frame < 60; frame++) animateRoosterWings(wingLeft, wingRight, 'dive', 3 + frame / 60, 1 / 60)
assert.ok(Math.abs(wingLeft.rotation.x - 1.38) < 1e-6, 'Diving folds the wings')
assert.ok(Math.abs(wingLeft.rotation.y) < 1e-6)
rigMesh.material.dispose()
rigMesh.skeleton.dispose()
console.log('Zé flight OK: both feather tips move over 1.1 units; torso stable; pause freezes; dive folds.')

// The soft copy may change the head, but must leave every feather untouched.
const softGeometry = model.clone()
const softHead = softenRoosterHead(softGeometry, original)
assert.equal(softHead.eyes.length, 2)
assert.ok(softGeometry.index.count < model.index.count)
assert.deepEqual(softGeometry.attributes.position.array, model.attributes.position.array, 'Preserve all feather positions')
assert.deepEqual(softGeometry.attributes.normal.array, model.attributes.normal.array, 'Preserve feather lighting normals')
assert.deepEqual(softGeometry.attributes.uv.array, model.attributes.uv.array, 'Preserve feather texture coordinates')
const softFaces = new Set()
for(let i=0;i<softGeometry.index.count;i+=3) softFaces.add(Array.from(softGeometry.index.array.slice(i,i+3)).join(','))
for(let i=0;i<model.index.count;i+=3) {
  const ids=Array.from(model.index.array.slice(i,i+3))
  if(ids.some(id=>original.attributes._part.getX(id)!==0)) {
    assert.ok(softFaces.has(ids.join(',')), 'Keep every original wing and tail triangle')
  }
}
const softMaterials = new Set()
softHead.group.traverse(object=>{
  if(!object.isMesh)return
  object.geometry.dispose()
  for(const material of Array.isArray(object.material)?object.material:[object.material])softMaterials.add(material)
})
softMaterials.forEach(material=>material.dispose())
softGeometry.dispose()
console.log('Zé Fofo OK: two cartoon eyes; feather vertices, normals, UVs and triangles unchanged.')

// Optional portable snapshot of the rounded model in its folded-wing pose.
if (process.argv.includes('--export')) {
  const positions = model.attributes.position
  const weights = model.attributes.skinWeight
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  const n = new THREE.Vector3(), rotatedNormal = new THREE.Vector3()
  const left = new THREE.Vector3(0,0.225,0.495), right = new THREE.Vector3(0,0.225,-0.495)
  const axis = new THREE.Vector3(1,0,0)
  for (let i=0;i<positions.count;i++) {
    a.fromBufferAttribute(positions,i)
    const side = model.attributes.skinIndex.getY(i) === 1 ? 1 : -1
    const pivot = side === 1 ? left : right
    b.copy(a).sub(pivot).applyAxisAngle(axis,side*1.2).add(pivot)
    c.copy(a).lerp(b,weights.getY(i))
    positions.setXYZ(i,c.x,c.y,c.z)
    n.fromBufferAttribute(model.attributes.normal,i)
    rotatedNormal.copy(n).applyAxisAngle(axis,side*1.2)
    n.lerp(rotatedNormal,weights.getY(i)).normalize()
    model.attributes.normal.setXYZ(i,n.x,n.y,n.z)
  }
  model.computeBoundingBox()
  const outputBin = Buffer.from(bin)
  for (const [name, attrName] of [['POSITION','position'],['NORMAL','normal'],['TEXCOORD_0','uv']]) {
    const accessor = gltf.accessors[primitive.attributes[name]]
    const view = gltf.bufferViews[accessor.bufferView]
    const values = model.attributes[attrName].array
    Buffer.from(values.buffer,values.byteOffset,values.byteLength).copy(outputBin,view.byteOffset)
  }
  const indicesAccessor=gltf.accessors[primitive.indices]
  indicesAccessor.count=model.index.count
  const indexValues=model.index.array
  Buffer.from(indexValues.buffer,indexValues.byteOffset,indexValues.byteLength).copy(outputBin,gltf.bufferViews[indicesAccessor.bufferView].byteOffset)
  gltf.materials[0].pbrMetallicRoughness.roughnessFactor=0.94
  const positionAccessor = gltf.accessors[primitive.attributes.POSITION]
  positionAccessor.min = model.boundingBox.min.toArray()
  positionAccessor.max = model.boundingBox.max.toArray()
  gltf.nodes[0].name = 'Zé'
  gltf.asset.generator = 'Passarinho: Zé sculpted from the supplied Rooster mesh'
  const raw = Buffer.from(JSON.stringify(gltf)), json = Buffer.alloc(Math.ceil(raw.length/4)*4,32)
  raw.copy(json)
  const header = Buffer.alloc(20)
  header.writeUInt32LE(0x46546c67);header.writeUInt32LE(2,4);header.writeUInt32LE(28+json.length+outputBin.length,8);header.writeUInt32LE(json.length,12);header.writeUInt32LE(0x4e4f534a,16)
  const binHeader=Buffer.alloc(8);binHeader.writeUInt32LE(outputBin.length);binHeader.writeUInt32LE(0x004e4942,4)
  const directory=new URL('../artifacts/',import.meta.url)
  fs.mkdirSync(directory,{recursive:true})
  fs.writeFileSync(new URL('ze.glb',directory),Buffer.concat([header,json,binHeader,outputBin]))
  console.log('Exported artifacts/ze.glb (rounded model, folded wings, original texture).')
}
model.dispose()
original.dispose()
