import './style.css'
import { registerSW } from 'virtual:pwa-register'
import { SceneManager } from './render/scene'
import { Game } from './game/game'
import { UI } from './ui/screens'
import { CharSelect } from './ui/charSelect'
import { LevelEditor } from './ui/editor'
import { FlightTutorial } from './ui/tutorial'
import { requestGameFullscreen, exitGameFullscreen } from './ui/fullscreen'
import { MusicEditor } from './ui/musicEditor'
import { Music } from './audio/music'
import { Sfx } from './audio/sfx'
import { unlockAudio } from './audio/ctx'
import { nestLevel } from './game/missions'
import { save, persist } from './util/storage'

registerSW({ immediate: true })

type AppState = 'music' | 'tutorial' | 'help' | 'editor' | 'title' | 'select' | 'playing' | 'paused' | 'gameover'

const canvas = document.getElementById('game') as HTMLCanvasElement
const sceneMgr = new SceneManager(canvas)
const ui = new UI()
const music = new Music()
const sfx = new Sfx()
sfx.enabled = !save.muted && !save.effectsMuted
const game = new Game(ui, music, sfx)
const charSelect = new CharSelect()

let state: AppState = 'title'
let editor: LevelEditor | null = null
let audioStarted = false
let musicEditor: MusicEditor | null = null
const isAdmin = () => location.pathname.replace(/\/$/, '') === `${import.meta.env.BASE_URL}admin`
function openMusic(): void {
  if (starting || !isAdmin()) return
  state = 'music'
  tutorial.hide(); resetFlightInput(); sfx.setWind(0)
  music.setFever(false); music.setIsland(0)
  if (!musicEditor) musicEditor = new MusicEditor(music, () => {
    goTitle()
  }, () => { unlockAudio(); audioStarted = true; applyAudioSettings() },
  () => save.muted || save.musicMuted, value => {
    save.musicMuted = value
    if (!value) save.muted = false
    persist(); unlockAudio(); audioStarted = true; applyAudioSettings()
  })
  ui.show('music'); musicEditor.show()
}
window.addEventListener('popstate', () => {
  goTitle()
})
const tutorial = new FlightTutorial(() => {
  save.tutorialSeen = true
  persist()
  tutorial.hide()
  void startGame(true)
}, goTitle, () => {
  tutorial.hide()
  state = 'help'
  ui.show('help')
})

document.getElementById('tutorial')!.addEventListener('pointerdown', () => {
  unlockAudio()
  audioStarted = true
  applyAudioSettings()
})

function openTutorial(): void {
  if (starting) return
  void requestGameFullscreen()
  resetFlightInput()
  state = 'tutorial'
  sfx.setWind(0)
  ui.show('tutorial')
  tutorial.show()
  applyAudioSettings()
}

function goTitle(): void {
  if (state === 'music') musicEditor?.hide()
  for (const id of ['btn-music', 'btn-editor']) document.getElementById(id)!.hidden = !isAdmin()
  if (game.testLevel) game.loadLevel(null)
  document.getElementById('btn-return-editor')!.hidden = true
  document.getElementById('btn-pause-editor')!.hidden = true
  state = 'title'
  music.setFever(false)
  tutorial.hide()
  resetFlightInput()
  sfx.setWind(0)
  game.setHolding(false)
  setPauseUI(false)
  game.resetRun()
  ui.setTitleInfo(save.bestScore, nestLevel())
  applyAudioSettings()
  ui.show('title')
}

let starting = false
async function startGame(skipTutorial = false): Promise<void> {
  if (starting) return
  void requestGameFullscreen()
  if (!skipTutorial && !save.tutorialSeen && !game.testLevel) { openTutorial(); return }
  starting = true
  setPauseBusy(true)
  document.getElementById('pause-error')!.hidden = true
  unlockAudio()
  audioStarted = true
  tutorial.hide()
  resetFlightInput()
  const play = document.getElementById('btn-play') as HTMLButtonElement
  play.disabled = true
  play.textContent = 'preparando voo...'
  // Rebuild on each attempt so a transient model download failure can be retried.
  game.setCharacter(save.character)
  try {
    await game.characterReady
  } catch {
    play.disabled = false
    play.textContent = 'falha ao carregar. tentar novamente'
    starting = false
    setPauseBusy(false)
    const error = document.getElementById('pause-error')!
    error.textContent = 'Não foi possível carregar. Tente reiniciar novamente.'
    error.hidden = false
    return
  }
  play.disabled = false
  play.textContent = 'tocar para voar'
  starting = false
  setPauseBusy(false)
  game.resetRun()
  music.setFever(false)
  game.startRun()
  state = 'playing'
  applyAudioSettings()
  setPauseUI(false)
  ui.show('hud')
}

function openEditor(message = ''): void {
  if (starting || !isAdmin()) return
  state = 'editor'
  tutorial.hide()
  resetFlightInput()
  music.stop()
  sfx.setWind(0)
  setPauseUI(false)
  if (!editor) editor = new LevelEditor(() => game.createEditorLevel(), async level => {
    game.loadLevel(level)
    await startGame()
    if (state !== 'playing') throw Error('Não foi possível carregar o personagem. Tente testar novamente.')
    document.getElementById('btn-return-editor')!.hidden = false
    document.getElementById('btn-pause-editor')!.hidden = false
  }, goTitle)
  ui.show('editor')
  editor.show(message)
}

function openSelect(): void {
  state = 'select'
  charSelect.setCharacter(charSelect.current)
  ui.show('select')
}

const pauseButton = document.getElementById('btn-pause') as HTMLButtonElement
const pauseNotice = document.getElementById('pause-notice')!
function setPauseUI(paused: boolean): void {
  pauseButton.innerHTML = paused ? '<span aria-hidden="true">▶</span> continuar' : '<span aria-hidden="true">⏸</span> pausar'
  pauseButton.setAttribute('aria-label', paused ? 'Continuar jogo' : 'Pausar jogo')
  pauseButton.setAttribute('aria-pressed', String(paused))
  pauseNotice.hidden = !paused
  pauseButton.inert = paused
  if (paused) {
    syncAudioSettings()
    document.getElementById('btn-resume')!.focus()
  } else if (state === 'playing') canvas.focus({ preventScroll: true })
}
function togglePause(): void {
  if (starting || (state !== 'playing' && state !== 'paused')) return
  const paused = state === 'playing'
  resetFlightInput()
  state = paused ? 'paused' : 'playing'
  setPauseUI(paused)
  if (paused) {
    music.stop()
    sfx.setWind(0)
  } else {
    unlockAudio()
    applyAudioSettings()
  }
}
pauseButton.addEventListener('pointerdown', e => e.stopPropagation())
pauseButton.addEventListener('click', e => {
  e.stopPropagation()
  togglePause()
})

function setPauseBusy(busy: boolean): void {
  for (const id of ['btn-pause', 'btn-resume', 'btn-restart', 'btn-pause-menu']) {
    (document.getElementById(id) as HTMLButtonElement).disabled = busy
  }
  document.getElementById('btn-restart')!.textContent = busy ? 'preparando voo...' : 'reiniciar voo'
}
const musicSetting = document.getElementById('pause-music') as HTMLInputElement
const effectsSetting = document.getElementById('pause-effects') as HTMLInputElement
function syncAudioSettings(): void {
  musicSetting.checked = !save.muted && !save.musicMuted
  effectsSetting.checked = !save.muted && !save.effectsMuted
}
function applyAudioSettings(): void {
  sfx.enabled = !save.muted && !save.effectsMuted
  if (audioStarted && !document.hidden && state !== 'paused' && state !== 'editor' && (state !== 'music' || musicEditor?.isPreviewing) && !save.muted && !save.musicMuted) music.start()
  else music.stop()
  if (state === 'playing' && sfx.enabled) sfx.startWind()
  else sfx.setWind(0)
  ui.setSoundLabel(!save.muted && (!save.musicMuted || !save.effectsMuted))
}
for (const setting of [musicSetting, effectsSetting]) setting.addEventListener('change', () => {
  save.musicMuted = !musicSetting.checked
  save.effectsMuted = !effectsSetting.checked
  save.muted = false
  persist()
  applyAudioSettings()
})
const fullscreenExit = document.getElementById('btn-exit-fullscreen') as HTMLButtonElement
fullscreenExit.addEventListener('click', () => { void exitGameFullscreen() })
function syncFullscreen(): void {
  const wasExitFocused = document.activeElement === fullscreenExit
  fullscreenExit.hidden = !document.fullscreenElement
  if (wasExitFocused && fullscreenExit.hidden && state === 'paused') document.getElementById('btn-resume')!.focus()
  resetFlightInput()
  sceneMgr.resize()
  // Chrome may finish updating its viewport after fullscreenchange fires.
  requestAnimationFrame(() => sceneMgr.resize())
}
document.addEventListener('fullscreenchange', syncFullscreen)
fullscreenExit.hidden = !document.fullscreenElement

pauseNotice.addEventListener('pointerdown', e => e.stopPropagation())
pauseNotice.addEventListener('click', e => e.stopPropagation())
for (const [id, action] of [
  ['btn-resume', togglePause], ['btn-restart', startGame], ['btn-pause-menu', goTitle],
] as const) document.getElementById(id)!.addEventListener('click', () => { void action() })
pauseNotice.addEventListener('keydown', e => {
  if (e.key !== 'Tab') return
  const controls = Array.from(pauseNotice.querySelectorAll<HTMLElement>('button:not(:disabled), summary, input'))
    .filter(control => control.getClientRects().length > 0)
  const first = controls[0], last = controls.at(-1)!
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
})

// ---------- botões ----------
const on = (id: string, fn: () => void) => {
  const e = document.getElementById(id)!
  e.addEventListener('click', (ev) => {
    ev.stopPropagation()
    unlockAudio()
    audioStarted = true
    sfx.uiTap()
    fn()
    applyAudioSettings()
  })
  // o pointerdown não pode virar "segurar para mergulhar"
  e.addEventListener('pointerdown', (ev) => ev.stopPropagation())
}

on('btn-play', startGame)
on('btn-chars', openSelect)
on('btn-music', openMusic)
on('btn-editor', () => openEditor())
for (const id of ['btn-return-editor', 'btn-pause-editor']) {
  const button = document.getElementById(id)!
  button.addEventListener('pointerdown', e => e.stopPropagation())
  button.addEventListener('click', e => { e.stopPropagation(); openEditor('Teste encerrado. Suas alterações estão preservadas.') })
}
on('btn-help', openTutorial)
on('btn-help-back', openTutorial)
on('btn-sound', () => {
  const anySound = !save.muted && (!save.musicMuted || !save.effectsMuted)
  save.muted = anySound
  if (!anySound) { save.musicMuted = false; save.effectsMuted = false }
  persist()
  applyAudioSettings()
})
on('btn-back', goTitle)
on('btn-prev', () => charSelect.next(-1))
on('btn-next', () => charSelect.next(1))
on('btn-choose', () => {
  charSelect.choose()
  game.setCharacter(charSelect.current)
  goTitle()
})
on('btn-again', startGame)
on('btn-menu', goTitle)

// ---------- controle de voo: segurar em qualquer lugar ----------
function press(down: boolean): void {
  if (state === 'playing') game.setHolding(down)
}
let flightPointer: number | null = null
let flightKeyboard = false
function resetFlightInput(): void {
  flightPointer = null
  flightKeyboard = false
  game.setHolding(false)
  tutorial.cancelInput()
}
window.addEventListener('pointerdown', e => {
  if (state !== 'playing' || e.button !== 0 || flightPointer !== null) return
  unlockAudio()
  flightPointer = e.pointerId
  canvas.setPointerCapture(e.pointerId)
  press(true)
})
window.addEventListener('pointerup', e => {
  if (flightPointer !== e.pointerId) return
  flightPointer = null
  press(flightKeyboard)
})
window.addEventListener('pointercancel', resetFlightInput)
canvas.addEventListener('lostpointercapture', () => { if (flightPointer !== null) resetFlightInput() })
window.addEventListener('blur', resetFlightInput)
window.addEventListener('keydown', (e) => {
  if (state === 'music' || state === 'editor' || state === 'tutorial') return
  if (e.code === 'Escape') {
    if (!e.repeat) togglePause()
    return
  }
  if ((e.target as HTMLElement).closest('button, input, summary')) return
  if (e.code === 'KeyB') game.toggleBuild() // modo construtor
  if (e.code === 'KeyP') game.toggleBuildPause() // pause de dev (só no construtor)
  if (e.code === 'Space' || e.code === 'ArrowDown') {
    e.preventDefault()
    if (state === 'title') { audioStarted = true; unlockAudio(); void startGame() }
    else if (state === 'playing') { flightKeyboard = true; press(true) }
  }
})
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space' || e.code === 'ArrowDown') { flightKeyboard = false; press(flightPointer !== null) }
})

// evita gestos de zoom/scroll do navegador durante o jogo
// (exceto dentro do painel "como jogar", que precisa rolar)
document.addEventListener(
  'touchmove',
  (e) => {
    if (!(e.target as HTMLElement).closest('.title-card, #pause-notice, .editor-inspector, .editor-tools, #music')) e.preventDefault()
  },
  { passive: false }
)
document.addEventListener('gesturestart', (e) => e.preventDefault())

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    resetFlightInput()
    music.stop()
  } else applyAudioSettings()
})

// ---------- loop principal ----------
let last = performance.now()
function loop(now: number): void {
  requestAnimationFrame(loop)
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now

  if (document.hidden || state === 'editor') return
  if (state === 'music') { musicEditor?.update(); return }
  if (state === 'tutorial') { tutorial.update(dt); return }
  game.setAspect(sceneMgr.aspect)
  if (autopilot && state === 'playing') {
    game.setHolding(game.terrain.slopeAt(game.bird.x) < -0.05)
  }
  if (state === 'select') {
    charSelect.update(dt)
    charSelect.render(sceneMgr.renderer, sceneMgr.aspect)
    return
  }

  if (state === 'paused') {
    game.render(sceneMgr.renderer)
    return
  }

  // pause do modo construtor: dt=0 congela física, sol e câmera, mas o
  // overlay continua atualizando para leitura
  const alive = game.update(game.buildPaused ? 0 : dt)
  if (state === 'playing' && !alive && game.testLevel) { openEditor(game.testResult); return }
  if (state === 'playing' && !alive) {
    state = 'gameover'
    music.setFever(false)
  }
  game.render(sceneMgr.renderer)
}

goTitle()
// ganchos de teste: ?fly pula direto para o voo, ?select abre a seleção,
// ?auto liga um piloto automático (segura na descida, solta na subida)
const testParams = new URLSearchParams(location.search)
if (isAdmin() && testParams.has('music')) openMusic()
else if (isAdmin() && testParams.has('editor')) openEditor()
else if (testParams.has('tutorial')) openTutorial()
else if (testParams.has('fly')) await startGame(true)
else if (testParams.has('select')) openSelect()
const autopilot = testParams.has('auto')
if (testParams.has('build')) game.toggleBuild()
// ?sim=N: simula N segundos de jogo com o piloto automático, de uma vez,
// logando o estado - verificação determinística para testes headless
const simSecs = Number(testParams.get('sim') ?? 0)
if (simSecs > 0) {
  await startGame(true)
  let maxAir = 0
  let flights = 0
  let wasAir = false
  for (let i = 0; i < simSecs * 60; i++) {
    game.setHolding(game.terrain.slopeAt(game.bird.x) < -0.05)
    game.update(1 / 60)
    const air = !game.bird.grounded && !game.bird.inWater
    if (air) maxAir = Math.max(maxAir, game.bird.y - game.terrain.heightAt(game.bird.x))
    if (air && !wasAir) flights++
    wasAir = air
    if (i % 300 === 299) {
      console.log(
        `[sim] t=${((i + 1) / 60).toFixed(0)}s x=${game.bird.x.toFixed(0)} alt=${(game.bird.y - game.terrain.heightAt(game.bird.x)).toFixed(1)} voos=${flights} maxAlt=${maxAir.toFixed(1)} estado=${game.state}`
      )
    }
  }
  console.log(`[sim] FIM voos=${flights} maxAlt=${maxAir.toFixed(1)}`)
}
requestAnimationFrame(loop)
