import { RunStats } from '../game/scoring'
import { Mission, currentMissions, RunEvaluation } from '../game/missions'
import { todayLabel } from '../util/rng'
import { save } from '../util/storage'

export type ScreenName = 'music' | 'tutorial' | 'editor' | 'title' | 'select' | 'hud' | 'gameover' | 'help'

function el<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T
}

export class UI {
  private screens: Record<ScreenName, HTMLElement> = {
    music: el('music'),
    tutorial: el('tutorial'),
    editor: el('editor'),
    title: el('title'),
    select: el('select'),
    hud: el('hud'),
    gameover: el('gameover'),
    help: el('help'),
  }
  private score = el('hud-score')
  private mult = el('hud-mult')
  private island = el('hud-island')
  private sunDot = el('sun-dot')
  private fever = el('fever-banner')
  private toasts = el('toasts')
  private lastScore = -1

  show(name: ScreenName): void {
    for (const [k, s] of Object.entries(this.screens)) {
      s.classList.toggle('visible', k === name)
    }
  }

  updateHud(score: number, mult: number, island: number, sunProgress: number, fever: boolean): void {
    const s = Math.floor(score)
    if (s !== this.lastScore) {
      this.lastScore = s
      this.score.textContent = s.toLocaleString('pt-BR')
    }
    this.mult.textContent = `ninho ×${mult}`
    this.island.textContent = `ilha ${island + 1}`
    this.sunDot.style.left = `${(sunProgress * 100).toFixed(1)}%`
    this.sunDot.textContent = sunProgress > 0.8 ? '🌙' : '☀️'
    this.fever.classList.toggle('on', fever)
  }

  toast(text: string, cls = ''): void {
    const t = document.createElement('div')
    t.className = `toast ${cls}`
    t.textContent = text
    this.toasts.appendChild(t)
    setTimeout(() => t.remove(), 1600)
  }

  setTitleInfo(best: number, nestLevel: number): void {
    el('title-day').textContent = `mundo de hoje: ${todayLabel()} · ninho ×${nestLevel}`
    el('title-best').textContent = best > 0 ? `recorde: ${best.toLocaleString('pt-BR')}` : 'seu primeiro voo te espera'
  }

  setSoundLabel(on: boolean): void {
    el('btn-sound').textContent = on ? 'som: lig.' : 'som: desl.'
  }

  showGameOver(stats: RunStats, best: number, isRecord: boolean, evaluation: RunEvaluation): void {
    el('go-score').textContent = Math.floor(stats.score).toLocaleString('pt-BR')
    el('go-best').textContent = isRecord ? '🎉 novo recorde!' : `recorde: ${best.toLocaleString('pt-BR')}`
    el('go-stats').innerHTML = [
      `🌱 ${stats.coins} sementes`,
      `💫 ${stats.greatSlides} perfeitas`,
      `🔥 ${Math.round(stats.feverTime)}s de fever`,
      `☁️ ${stats.clouds} nuvens`,
      `🏝️ ilha ${stats.maxIsland + 1}`,
    ]
      .map((s) => `<span>${s}</span>`)
      .join('')

    const box = el('go-missions')
    const trio = currentMissions()
    const newIds = new Set(evaluation.newlyDone.map((m: Mission) => m.id))
    if (evaluation.leveledUp) {
      box.innerHTML = `<div class="m-title">ninho melhorou! agora ×${evaluation.level} 🪺</div>`
    } else {
      box.innerHTML = ''
    }
    if (trio) {
      const done = new Set(save.missionsDone)
      box.innerHTML += `<div class="m-title">missões do ninho</div>`
      for (const m of trio) {
        const isDone = done.has(m.id)
        const isNew = newIds.has(m.id)
        box.innerHTML += `<div class="m ${isDone ? 'done' : ''} ${isNew ? 'new' : ''}">${isDone ? '✓' : '○'} ${m.text}${isNew ? ' - feito!' : ''}</div>`
      }
    } else {
      box.innerHTML += `<div class="m-title">todas as missões completas! 🏆</div>`
    }
    this.show('gameover')
  }
}
