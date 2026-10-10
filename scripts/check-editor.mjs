import { build } from 'esbuild'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
const directory = await mkdtemp(join(tmpdir(), 'passarinho-editor-'))
try {
  const file = join(directory, 'test.mjs')
  await build({ stdin: { contents: `
    import assert from 'node:assert/strict'
    import { generatedLevel, validateLevel } from './src/game/level'
    import { Terrain } from './src/game/terrain'
    import { makeBird, stepBird } from './src/game/physics'
    const document = generatedLevel()
    assert.equal(document.islands.length, 3)
    const level = validateLevel(JSON.parse(JSON.stringify(document)))
    const terrain = new Terrain(level.seed)
    terrain.load(level.points, level.islands)
    const count = terrain.pts.length
    terrain.ensure(100000)
    assert.equal(terrain.pts.length, count, 'Custom maps must not grow procedurally')
    const index = level.points.findIndex(p => p.peak && p.x > 10)
    level.points[index].y += 12
    terrain.load(level.points, level.islands)
    assert.equal(terrain.heightAt(level.points[index].x), level.points[index].y)
    assert.notEqual(document.points[index].y, level.points[index].y, 'Test edits do not mutate source documents')
    for (let x = level.startX; x < level.finishX; x += 2) {
      const eps = 0.0001
      const slope = (terrain.heightAt(x + eps) - terrain.heightAt(x - eps)) / (2 * eps)
      assert(Math.abs(slope - terrain.slopeAt(x)) < 0.002, 'Collision slope matches edited terrain')
    }
    const bird = makeBird(level.startX, terrain)
    for (let frame = 0; frame < 120 * 40; frame++) {
      stepBird(bird, terrain, terrain.slopeAt(bird.x) < -0.05, 1 / 120)
      assert([bird.x, bird.y, bird.vx, bird.vy].every(Number.isFinite))
    }
    assert(bird.x > level.startX + 100)
    const broken = structuredClone(level); broken.points[2].x = broken.points[1].x
    assert.throws(() => validateLevel(broken))
    assert.throws(() => validateLevel({ ...level, finishX: Infinity }))
    assert.throws(() => validateLevel({ ...level, coins: [{ x: 2, y: NaN }] }))
    console.log('Editor OK: generated world, serialization, independent test copy, fixed map, edited collision slopes, 40s physics and invalid imports.')
  `, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', outfile: file })
  await import(pathToFileURL(file).href)
} finally { await rm(directory, { recursive: true, force: true }) }
