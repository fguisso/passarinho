import assert from 'node:assert/strict'
import { buildVim } from '../src/render/vim.ts'

const vim = buildVim()
const sheet = vim.group.getObjectByName('Continuous open cloth')
assert(sheet?.isMesh)
for (const name of ['Eye V', 'Eye I', 'Mouth M', 'Ears from kitten+ghost']) {
  assert(vim.group.getObjectByName(name), name)
}
const before = sheet.geometry.attributes.position.array.slice()
vim.setMode('fly')
vim.update(0.4)
const after = sheet.geometry.attributes.position.array
assert.deepEqual(after.slice(0, 12 * 65 * 3), before.slice(0, 12 * 65 * 3), 'Upper face stays stable')
assert.notDeepEqual(after.slice(-65 * 3), before.slice(-65 * 3), 'Hem responds to wind')
assert.equal(sheet.geometry.index.count, 28 * 64 * 6, 'Open sheet has no bottom cap')
for (const mode of ['fly', 'dive', 'slide', 'crouch', 'idle', 'swim', 'sleep']) {
  vim.setMode(mode)
  vim.pulse()
  for (let frame = 0; frame < 60; frame++) vim.update(1 / 60)
  assert([...sheet.geometry.attributes.position.array].every(Number.isFinite), mode)
  assert([...sheet.geometry.attributes.normal.array].every(Number.isFinite), mode)
}
const geometries = new Set(), materials = new Set()
vim.group.traverse(object => {
  if (!object.isMesh) return
  geometries.add(object.geometry)
  materials.add(object.material)
})
let disposed = 0
for (const resource of [...geometries, ...materials]) resource.addEventListener('dispose', () => disposed++)
vim.dispose()
assert.equal(disposed, geometries.size + materials.size)
console.log('Vim: face, moving hem, seven modes and resource disposal passed.')

const blinking = buildVim()
const eye = blinking.group.getObjectByName('Eye I')
const size = () => {
  eye.geometry.computeBoundingBox()
  const { min, max } = eye.geometry.boundingBox
  return { height: max.y - min.y, width: max.z - min.z }
}
const open = size()
blinking.update(1.57)
const dot = size()
blinking.update(0.07)
const horizontal = size()
blinking.update(0.07)
const dotAgain = size()
blinking.update(0.07)
const reopened = size()
assert(open.height > open.width * 3)
assert(Math.abs(dot.height - dot.width) < 0.005)
assert(horizontal.width > horizontal.height * 3)
assert(Math.abs(dotAgain.width - dot.width) < 0.001)
assert(Math.abs(reopened.height - open.height) < 0.001)
blinking.dispose()
console.log('Vim blink: I, dot, horizontal, dot, I in 280 ms passed.')
