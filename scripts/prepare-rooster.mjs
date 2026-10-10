import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execFileSync } from 'node:child_process'

// Usage: node scripts/prepare-rooster.mjs /path/to/Rooster
// Retains the first supplied mesh and its original UVs and texture.
const input = process.argv[2]
if (!input) throw new Error('Supply the directory containing Rooster.gltf and its textures.')
const source = JSON.parse(fs.readFileSync(path.join(input, 'Rooster.gltf'), 'utf8'))
const binary = fs.readFileSync(path.join(input, decodeURIComponent(source.buffers[0].uri)))
const primitive = source.meshes[0].primitives[0]
function data(index) {
  const a = source.accessors[index], v = source.bufferViews[a.bufferView]
  return binary.subarray((v.byteOffset ?? 0) + (a.byteOffset ?? 0), (v.byteOffset ?? 0) + v.byteLength)
}
const positions = data(primitive.attributes.POSITION)
const count = source.accessors[primitive.attributes.POSITION].count
const indices = data(primitive.indices)
const points = Array.from({length: count}, (_, i) => [0,1,2].map(k => positions.readFloatLE(i*12+k*4)))
const parents = Array.from({length: count}, (_, i) => i)
function root(i) { while (parents[i] !== i) { parents[i] = parents[parents[i]]; i = parents[i] } return i }
function join(a,b) { parents[root(a)] = root(b) }
const welded = new Map()
points.forEach((p,i) => {
  const key = p.map(v => v.toFixed(5)).join(',')
  if (welded.has(key)) join(i,welded.get(key))
  else welded.set(key,i)
})
for (let i=0;i<indices.length;i+=6) { join(indices.readUInt16LE(i),indices.readUInt16LE(i+2)); join(indices.readUInt16LE(i),indices.readUInt16LE(i+4)) }
const groups = new Map()
points.forEach((_, i) => { const r=root(i); if(!groups.has(r)) groups.set(r,[]); groups.get(r).push(i) })
const parts = Buffer.alloc(count * 4)
for (const ids of groups.values()) {
  if (ids.length > 1000) continue // Main connected body, with continuous wing-root weights.
  const minX = Math.min(...ids.map(i=>points[i][0]))
  const maxX = Math.max(...ids.map(i=>points[i][0]))
  const maxZ = Math.max(...ids.map(i=>points[i][2]))
  const part = maxZ < 0 ? 3 : minX > 0.065 ? 2 : maxX < -0.065 ? 1 : 0
  ids.forEach(i=>parts.writeFloatLE(part,i*4))
}
const chunks=[], views=[], accessors=[]
let offset=0
function addView(bytes,target) {
  const padded=Buffer.alloc(Math.ceil(bytes.length/4)*4);bytes.copy(padded);chunks.push(padded)
  views.push({buffer:0,byteOffset:offset,byteLength:bytes.length,...(target?{target}:{})});offset+=padded.length
  return views.length-1
}
function copyAccessor(index,target) {
  const a={...source.accessors[index],bufferView:addView(data(index),target)}
  delete a.byteOffset;accessors.push(a);return accessors.length-1
}
const attributes={}
for(const name of ['POSITION','NORMAL','TEXCOORD_0','COLOR_0']) {
  if(primitive.attributes[name]!==undefined) attributes[name]=copyAccessor(primitive.attributes[name],34962)
}
const indexAccessor=copyAccessor(primitive.indices,34963)
attributes._PART=accessors.length
accessors.push({bufferView:addView(parts,34962),componentType:5126,count,type:'SCALAR'})
const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'ze-texture-'))
let image
try {
  const file=path.join(temporary,'rooster.jpg')
  execFileSync('sips',['-s','format','jpeg','-s','formatOptions','90',path.join(input,'Rooster 1.png'),'--out',file],{stdio:'ignore'})
  image=fs.readFileSync(file)
} finally {fs.rmSync(temporary,{recursive:true,force:true})}
const imageView=addView(image)
const gltf={asset:{version:'2.0',generator:'Passarinho: supplied Rooster mesh, first texture variant'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0,name:'Rooster source'}],meshes:[{primitives:[{attributes,indices:indexAccessor,material:0}]}],materials:[{name:'Rooster original plumage',doubleSided:true,pbrMetallicRoughness:{baseColorTexture:{index:0},metallicFactor:0,roughnessFactor:0.88}}],textures:[{source:0}],images:[{bufferView:imageView,mimeType:'image/jpeg'}],accessors,bufferViews:views,buffers:[{byteLength:offset}]}
const jsonBytes=Buffer.from(JSON.stringify(gltf));const json=Buffer.alloc(Math.ceil(jsonBytes.length/4)*4,32);jsonBytes.copy(json)
const bin=Buffer.concat(chunks);const header=Buffer.alloc(12);header.writeUInt32LE(0x46546c67,0);header.writeUInt32LE(2,4);header.writeUInt32LE(12+8+json.length+8+bin.length,8)
const jsonHeader=Buffer.alloc(8);jsonHeader.writeUInt32LE(json.length);jsonHeader.writeUInt32LE(0x4e4f534a,4)
const binHeader=Buffer.alloc(8);binHeader.writeUInt32LE(bin.length);binHeader.writeUInt32LE(0x004e4942,4)
const output=new URL('../public/models/ze/rooster-base.glb',import.meta.url)
fs.mkdirSync(path.dirname(output.pathname),{recursive:true})
fs.writeFileSync(output,Buffer.concat([header,jsonHeader,json,binHeader,bin]))
console.log(`Rooster source: ${count} vertices, ${indices.length/6} triangles, ${fs.statSync(output).size} bytes`)
