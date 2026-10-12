import { build } from 'esbuild'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
const directory = await mkdtemp(join(tmpdir(), 'passarinho-flight-'))
try {
  const file = join(directory, 'test.mjs')
  await build({ stdin: { contents: `
    import assert from 'node:assert/strict'
    import { makeBird, stepBird, releaseDive, MAX_FALL_SPEED } from './src/game/physics'
    import { TutorialFlight, practiceTerrain } from './src/game/tutorial'
    import { Game } from './src/game/game'
    import { Terrain } from './src/game/terrain'
    const terrain = practiceTerrain()
    function simulate(fps, heldUntil) {
      const bird = makeBird(2, terrain); bird.y = 1000; bird.grounded = false; bird.vx = 25
      let accumulator = 0, steps = 0
      for (let frame = 0; frame < fps * 2; frame++) {
        accumulator += 1 / fps
        while (accumulator + 1e-10 >= 1 / 120) {
          const held = steps / 120 < heldUntil
          stepBird(bird, terrain, held, 1 / 120)
          steps++; accumulator -= 1 / 120
          assert(bird.divePressure >= 0 && bird.divePressure <= 1)
          assert(bird.vy >= -MAX_FALL_SPEED)
        }
      }
      return bird
    }
    const short = simulate(60, .1), long = simulate(60, .8)
    assert(long.y < short.y - 15, 'Long pressure adds meaningfully more dive than a tap')
    for (const fps of [20, 30, 60, 120, 144]) {
      const b = simulate(fps, .8)
      for (const key of ['x', 'y', 'vx', 'vy']) assert(Math.abs(b[key] - long[key]) < 1e-7, 'Fixed-step physics independent of render FPS')
    }
    const bird = makeBird(2, terrain); bird.y = 1000; bird.grounded = false
    for (let i = 0; i < 90; i++) stepBird(bird, terrain, true, 1 / 120)
    const velocity = [bird.vx, bird.vy]
    releaseDive(bird)
    assert.equal(bird.divePressure, 0)
    assert.deepEqual([bird.vx, bird.vy], velocity, 'Release does not brake or reset momentum')
    bird.divePressure = 1
    Game.prototype.setHolding.call({ bird, holding: true, state: 'playing' }, false)
    assert.equal(bird.divePressure, 0, 'Game cancellation/pause release resets pressure immediately')
    const demo = new TutorialFlight()
    for (let i = 0; i < 1200 && demo.cue !== 'success'; i++) demo.update(1 / 120, true)
    assert.equal(demo.cue, 'success', 'Animated example completes with real flight physics')
    for (const fps of [30, 60, 120]) {
      const lesson = new TutorialFlight()
      for (let i = 0; i < fps * 10 && lesson.cue !== 'success'; i++) {
        lesson.setHolding(lesson.bird.x < 29)
        lesson.update(1 / fps)
      }
      assert.equal(lesson.cue, 'success', 'Guided descent and release can succeed')
      lesson.reset(); lesson.setHolding(true); lesson.update(.3); lesson.setHolding(false); lesson.update(.1)
      assert.equal(lesson.cue, 'retry', 'Early release provides retry feedback')
      lesson.reset(); lesson.setHolding(true); lesson.update(.5); lesson.cancelInput()
      assert.equal(lesson.bird.divePressure, 0)
      assert.equal(lesson.holding, false)
      assert.notEqual(lesson.cue, 'success', 'Cancel is not counted as a learned release')
    }
    for (const seed of [1, 42, 20261011]) {
      const world = new Terrain(seed), runner = makeBird(4, world)
      let flights = 0
      for (let i = 0; i < 120 * 40; i++) {
        const ev = stepBird(runner, world, world.slopeAt(runner.x) < -.05, 1 / 120)
        if (ev.tookOff) flights++
        assert([runner.x, runner.y, runner.vx, runner.vy].every(Number.isFinite))
      }
      assert(flights >= 5, 'Generated worlds still allow repeated launches')
      assert(runner.x > 400, 'Progressive pressure keeps the course traversable')
    }
    console.log('Flight OK: tap vs hold, terminal speed, 20/30/60/120/144 FPS, momentum, pause/cancel reset, demo and guided practice.')
  `, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', outfile: file })
  await import(pathToFileURL(file).href)
} finally { await rm(directory, { recursive: true, force: true }) }
