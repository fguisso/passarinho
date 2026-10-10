import './style.css'
import { registerSW } from 'virtual:pwa-register'
import { SceneManager } from './render/scene'
import { Game } from './game/game'
import { UI } from './ui/screens'
import { CharSelect } from './ui/charSelect'
import { Music } from './audio/music'
import { Sfx } from './audio/sfx'
import { unlockAudio } from './audio/ctx'
import { nestLevel } from './game/missions'
import { save, persist } from './util/storage'

registerSW({ immediate: true })

type AppState = 'title' | 'select' | 'playing' | 'gameover'

const canvas = document.getElementById('game') as HTMLCanvasElement
const sceneMgr = new SceneManager(canvas)
const ui = new UI()
const music = new Music()
const sfx = new Sfx()
sfx.enabled = !save.muted
const game = new Game(ui, music, sfx)
const charSelect = new CharSelect()

let state: AppState = 'title'

function goTitle(): void {
  state = 'title'
  game.resetRun()
  ui.setTitleInfo(save.bestScore, nestLevel())
  ui.setSoundLabel(!save.muted)
  ui.show('title')
}

let starting = false
async function startGame(): Promise<void> {
  if (starting) return
  starting = true
  unlockAudio()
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
    return
  }
  play.disabled = false
  play.textContent = 'tocar para voar'
  starting = false
  if (!save.muted) {
    music.start()
    sfx.startWind()
  }
  game.resetRun()
  game.startRun()
  state = 'playing'
  ui.show('hud')
}

function openSelect(): void {
  state = 'select'
  charSelect.setCharacter(charSelect.current)
  ui.show('select')
}

// ---------- botões ----------
const on = (id: string, fn: () => void) => {
  const e = document.getElementById(id)!
  e.addEventListener('pointerup', (ev) => {
    ev.stopPropagation()
    sfx.uiTap()
    fn()
  })
  // o pointerdown não pode virar "segurar para mergulhar"
  e.addEventListener('pointerdown', (ev) => ev.stopPropagation())
}

let helpOpen = false
on('btn-play', startGame)
on('btn-chars', openSelect)
on('btn-help', () => {
  helpOpen = true
  ui.show('help')
})
on('btn-help-back', () => {
  helpOpen = false
  goTitle()
})
on('btn-sound', () => {
  save.muted = !save.muted
  persist()
  sfx.enabled = !save.muted
  ui.setSoundLabel(!save.muted)
  if (save.muted) music.stop()
  else if (state === 'playing') music.start()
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
window.addEventListener('pointerdown', () => {
  unlockAudio()
  press(true)
})
window.addEventListener('pointerup', () => press(false))
window.addEventListener('pointercancel', () => press(false))
window.addEventListener('blur', () => press(false))
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyB') game.toggleBuild() // modo construtor
  if (e.code === 'KeyP') game.toggleBuildPause() // pause de dev (só no construtor)
  if (e.code === 'Space' || e.code === 'ArrowDown') {
    if (state === 'title' && !helpOpen) startGame()
    else if (state === 'playing') press(true)
  }
})
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space' || e.code === 'ArrowDown') press(false)
})

// evita gestos de zoom/scroll do navegador durante o jogo
// (exceto dentro do painel "como jogar", que precisa rolar)
document.addEventListener(
  'touchmove',
  (e) => {
    if (!(e.target as HTMLElement).closest('.help-card')) e.preventDefault()
  },
  { passive: false }
)
document.addEventListener('gesturestart', (e) => e.preventDefault())

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    press(false)
    music.stop()
  } else if (state === 'playing' && !save.muted) {
    music.start()
  }
})

// ---------- loop principal ----------
let last = performance.now()
function loop(now: number): void {
  requestAnimationFrame(loop)
  const dt = Math.min(1 / 30, (now - last) / 1000)
  last = now

  game.setAspect(sceneMgr.aspect)
  if (autopilot && state === 'playing') {
    game.setHolding(game.terrain.slopeAt(game.bird.x) < -0.05)
  }
  if (state === 'select') {
    charSelect.update(dt)
    charSelect.render(sceneMgr.renderer, sceneMgr.aspect)
    return
  }

  // pause do modo construtor: dt=0 congela física, sol e câmera, mas o
  // overlay continua atualizando para leitura
  const alive = game.update(game.buildPaused ? 0 : dt)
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
if (testParams.has('fly')) await startGame()
else if (testParams.has('select')) openSelect()
const autopilot = testParams.has('auto')
if (testParams.has('build')) game.toggleBuild()
// ?sim=N: simula N segundos de jogo com o piloto automático, de uma vez,
// logando o estado - verificação determinística para testes headless
const simSecs = Number(testParams.get('sim') ?? 0)
if (simSecs > 0) {
  await startGame()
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
