import assert from 'node:assert/strict'
import { SceneManager } from '../src/render/scene.ts'

// Exercise the production viewport synchronizer with browser chrome taking up
// space that remains part of the larger layout viewport.
const styles = new Map(), attributes = new Map(), sizes = []
globalThis.document = { documentElement: {
  style: { setProperty(name, value) { styles.set(name, value) } },
  toggleAttribute(name, value) { attributes.set(name, value) },
} }
globalThis.window = {
  innerWidth: 844, innerHeight: 390,
  visualViewport: { width: 844, height: 240, offsetLeft: 0, offsetTop: 45 },
}
const manager = { width: 1, height: 1, renderer: { setSize(...args) { sizes.push(args) } } }
const resize = () => SceneManager.prototype.resize.call(manager)
resize()
assert.deepEqual(sizes.at(-1), [844, 240, false])
assert.equal(styles.get('--app-height'), '240px')
assert.equal(styles.get('--app-top'), '45px')
assert.equal(attributes.get('data-compact-landscape'), true)
resize()
assert.equal(sizes.length, 1, 'Scroll-only updates do not reallocate the drawing buffer')
window.visualViewport = { width: 390, height: 690, offsetLeft: 0, offsetTop: 0 }
resize()
assert.deepEqual(sizes.at(-1), [390, 690, false])
assert.equal(attributes.get('data-compact-landscape'), false, 'Rotation restores portrait layout')
window.visualViewport = { width: 844, height: 200, offsetLeft: 12, offsetTop: 0 }
resize()
assert.equal(styles.get('--app-left'), '12px')
assert.equal(manager.height, 200)
assert.equal(attributes.get('data-compact-landscape'), true)
window.visualViewport = undefined
window.innerWidth = 1280
window.innerHeight = 800
resize()
assert.deepEqual(sizes.at(-1), [1280, 800, false])
assert.equal(styles.get('--app-top'), '0px')
assert.equal(attributes.get('data-compact-landscape'), false)
console.log('Viewport OK: visible height, offsets, rotation, stable drawing buffer and desktop fallback.')
