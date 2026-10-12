import assert from 'node:assert/strict'
import { requestGameFullscreen, exitGameFullscreen } from '../src/ui/fullscreen.ts'

let calls = 0, resolve
const root = { requestFullscreen(options) {
  calls++
  assert.deepEqual(options, { navigationUI: 'hide' })
  return new Promise(done => { resolve = done })
} }
const doc = { fullscreenEnabled: true, fullscreenElement: null, documentElement: root }
const entering = requestGameFullscreen(doc, true)
assert.equal(calls, 1, 'Fullscreen is requested synchronously, before any await')
assert.equal(await requestGameFullscreen(doc, true), false, 'Tutorial transition does not duplicate a pending request')
resolve()
assert.equal(await entering, true)
doc.fullscreenElement = root
assert.equal(await requestGameFullscreen(doc, true), true)
assert.equal(calls, 1, 'Already fullscreen does not request again')
doc.exitFullscreen = async () => { doc.fullscreenElement = null }
assert.equal(await exitGameFullscreen(doc), true)
assert.equal(doc.fullscreenElement, null)
assert.equal(await requestGameFullscreen(doc, false), false, 'Programmatic startup does not request without user activation')
doc.fullscreenEnabled = false
assert.equal(await requestGameFullscreen(doc, true), false)
doc.fullscreenEnabled = true
root.requestFullscreen = undefined
assert.equal(await requestGameFullscreen(doc, true), false, 'Missing API is a silent fallback')
root.requestFullscreen = () => Promise.reject(new Error('permission denied'))
assert.equal(await requestGameFullscreen(doc, true), false, 'Browser rejection is handled')
root.requestFullscreen = () => { throw new Error('not supported') }
assert.equal(await requestGameFullscreen(doc, true), false, 'Synchronous rejection is handled')
root.requestFullscreen = () => Promise.resolve()
assert.equal(await requestGameFullscreen(doc, true), true, 'A rejected attempt does not block a later gesture')
doc.fullscreenElement = root
doc.exitFullscreen = () => Promise.reject(new Error('exit unavailable'))
assert.equal(await exitGameFullscreen(doc), false)
console.log('Fullscreen OK: synchronous gesture, hidden navigation request, document root, deduplication, exit, missing API and rejection fallback.')
