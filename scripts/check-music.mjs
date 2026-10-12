import { build } from 'esbuild'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
const directory = await mkdtemp(join(tmpdir(), 'passarinho-music-'))
try {
  const file = join(directory, 'test.mjs')
  await build({ stdin: { contents: `
    import assert from 'node:assert/strict'
    import { Music } from './src/audio/music'
    import { arrangeStep, chordForBar, eighthSeconds, stepsPerBar } from './src/audio/melody'
    import { defaultMusicConfig, validateMusicConfig, parseMusicConfig, loadMusicConfig, saveMusicConfig, musicPreset, INSTRUMENTS } from './src/audio/musicConfig'
    const config = musicPreset('breeze')
    for (const mode of ['major', 'minor']) for (let key = 0; key < 12; key++) for (const beatsPerBar of [3, 4]) for (const bars of [4, 8, 16]) {
      const c = {...config, mode, key, beatsPerBar, bars}
      const count = stepsPerBar(c), total = count * bars
      for (let step = 0; step < total; step++) {
        const notes = arrangeStep(c, step, 1), chord = chordForBar(c, Math.floor(step / count))
        const pitches = chord.map(n => n % 12)
        assert.equal(new Set(notes.map(n => n.instrument + ':' + n.midi)).size, notes.length, 'No duplicate layer/pitch on the same tick')
        for (const note of notes) {
          assert(note.steps > 0 && note.steps <= count - step % count, 'Notes end before the next chord')
          assert(Number.isFinite(note.gain) && note.gain > 0)
          if (note.instrument !== 'percussion') assert(pitches.includes(note.midi % 12), 'All tonal layers share the current chord')
        }
        assert.deepEqual(notes, arrangeStep(c, step + total, 1), 'Seeded phrases repeat after the configured cycle')
      }
      assert.equal(eighthSeconds(c) * 2 * c.bpm, 60)
    }
    for (const id of INSTRUMENTS) {
      const c = structuredClone(config); c.instruments[id].enabled = false
      for (let i = 0; i < 128; i++) assert(!arrangeStep(c, i).some(n => n.instrument === id), 'Disabled layers are not scheduled')
    }
    const leadCount = c => Array.from({length:64}, (_,i) => arrangeStep(c,i)).flat().filter(n => n.instrument === 'lead').length
    assert(leadCount({...config, solo:1}) > leadCount({...config, solo:0}), 'Solo presence changes phrase density')
    assert.notDeepEqual(Array.from({length:64}, (_,i) => arrangeStep(config,i)), Array.from({length:64}, (_,i) => arrangeStep({...config, seed:config.seed+1},i)), 'Regeneration changes the music')
    let stored = null
    const storage = {getItem:()=>stored, setItem:(_,v)=>{stored=v}}
    saveMusicConfig(config, storage)
    assert.deepEqual(loadMusicConfig(storage), config)
    assert.deepEqual(parseMusicConfig(stored), config)
    for (const invalid of ['{', 'null', '[]', '{}', JSON.stringify({...config,bpm:141}), JSON.stringify({...config,key:1.5}), JSON.stringify({...config,beatsPerBar:5}), JSON.stringify({...config,instruments:{}})]) assert.throws(()=>parseMusicConfig(invalid))
    assert.throws(()=>validateMusicConfig({...config,volume:NaN}))
    assert.throws(()=>parseMusicConfig(' '.repeat(65537)))
    assert.throws(()=>saveMusicConfig(config,{setItem:()=>{throw Error('quota')}}), /Exporte/)
    stored = '{'; assert.equal(loadMusicConfig(storage).version, 1, 'Corrupt saved data recovers to defaults')
    const timers = new Map(); let id = 0
    globalThis.window = { setInterval: fn => { timers.set(++id, fn); return id } }
    globalThis.clearInterval = id => timers.delete(id)
    class Param {
      value = 0
      setValueAtTime(v) { assert(Number.isFinite(v)); this.value = v }
      setTargetAtTime(v) { this.setValueAtTime(v) }
      linearRampToValueAtTime(v) { this.setValueAtTime(v) }
      exponentialRampToValueAtTime(v) { assert(v > 0); this.setValueAtTime(v) }
      cancelScheduledValues() {}
    }
    class Node {
      gain = new Param(); frequency = new Param(); detune = new Param()
      stops = []; starts = []
      connect() {} disconnect() {} start(t) { this.starts.push(t) }
      stop(t) { this.stops.push(t) }
    }
    const oscillators = []
    const ctx = {
      currentTime: 0, sampleRate: 8000, destination: new Node(),
      createGain: () => new Node(), createConvolver: () => new Node(),
      createOscillator: () => { const node = new Node(); oscillators.push(node); return node },
      createBuffer: (channels, len) => ({ getChannelData: () => new Float32Array(len) }),
    }
    const music = new Music(() => ctx, defaultMusicConfig())
    music.start()
    const master = music.master, first = music.eighth
    music.start()
    assert.equal(timers.size, 1, 'Repeated play creates no duplicate scheduler')
    for (let i = 0; i < 800; i++) {
      ctx.currentTime += .09
      music.setFever(i > 300 && i < 600)
      for (const tick of timers.values()) tick()
    }
    const cursor = music.eighth
    assert(cursor > 128)
    const active = [...music.voices]
    music.stop()
    assert.equal(timers.size, 0)
    assert.equal(master.gain.value, 0)
    for (const voice of active) assert.equal(voice.stops.at(-1), ctx.currentTime+.04, 'Pause ends every active or pending voice')
    ctx.currentTime += 10
    music.start()
    assert.equal(music.master, master, 'Resume reuses the audio graph')
    assert(music.eighth >= cursor && music.eighth > first)
    const before = music.eighth
    ctx.currentTime += 100
    for (const tick of timers.values()) tick()
    assert(music.eighth - before < 3, 'Throttled tabs cannot schedule a backlog burst')
    for (let i=0;i<20;i++) { music.stop(); music.start(); assert.equal(timers.size,1) }
    music.configure(config)
    assert.equal(timers.size,1, 'Tempo/key changes keep exactly one scheduler')
    assert.notEqual(music.master,master, 'Old harmony/reverb is retired on configuration changes')
    assert.deepEqual(music.settings,config)
    const currentMaster = music.master; music.configure(config); assert.equal(music.master,currentMaster)
    music.stop(); assert.equal(timers.size,0)
    console.log('Music OK: 12 keys, both scales/meters, 4/8/16 bars, shared harmony/tempo, solo/seed, layers, JSON/storage validation, pause/mute/resume, no duplicate scheduler or backlog.')
  `, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', outfile: file })
  await import(pathToFileURL(file).href)
} finally { await rm(directory, { recursive: true, force: true }) }
