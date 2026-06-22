import { RunStats } from './scoring'
import { save, persist } from '../util/storage'

export interface Mission {
  id: string
  text: string
  check: (s: RunStats) => boolean
}

/** Trios de missões; completar um trio melhora o ninho (multiplicador +1). */
export const NEST_LEVELS: Mission[][] = [
  [
    { id: 'l1-island2', text: 'chegue à ilha 2', check: (s) => s.maxIsland >= 1 },
    { id: 'l1-coins15', text: 'pegue 15 sementes em um voo', check: (s) => s.coins >= 15 },
    { id: 'l1-great1', text: 'faça 1 deslizada perfeita', check: (s) => s.greatSlides >= 1 },
  ],
  [
    { id: 'l2-island3', text: 'chegue à ilha 3', check: (s) => s.maxIsland >= 2 },
    { id: 'l2-great5', text: '5 deslizadas perfeitas em um voo', check: (s) => s.greatSlides >= 5 },
    { id: 'l2-cloud1', text: 'toque em 1 nuvem', check: (s) => s.clouds >= 1 },
  ],
  [
    { id: 'l3-fever', text: 'entre em fever (3 perfeitas seguidas)', check: (s) => s.maxStreak >= 3 },
    { id: 'l3-coins30', text: 'pegue 30 sementes em um voo', check: (s) => s.coins >= 30 },
    { id: 'l3-score', text: 'faça 1.500 pontos', check: (s) => s.score >= 1500 },
  ],
  [
    { id: 'l4-island4', text: 'chegue à ilha 4', check: (s) => s.maxIsland >= 3 },
    { id: 'l4-fever10', text: 'fique 10s em fever em um voo', check: (s) => s.feverTime >= 10 },
    { id: 'l4-cloud3', text: 'toque em 3 nuvens em um voo', check: (s) => s.clouds >= 3 },
  ],
  [
    { id: 'l5-island5', text: 'chegue à ilha 5', check: (s) => s.maxIsland >= 4 },
    { id: 'l5-great12', text: '12 deslizadas perfeitas em um voo', check: (s) => s.greatSlides >= 12 },
    { id: 'l5-score', text: 'faça 8.000 pontos', check: (s) => s.score >= 8000 },
  ],
  [
    { id: 'l6-island6', text: 'chegue à ilha 6', check: (s) => s.maxIsland >= 5 },
    { id: 'l6-coins60', text: 'pegue 60 sementes em um voo', check: (s) => s.coins >= 60 },
    { id: 'l6-score', text: 'faça 25.000 pontos', check: (s) => s.score >= 25000 },
  ],
]

function doneSet(): Set<string> {
  return new Set(save.missionsDone)
}

/** nível do ninho = 1 + trios completos (também é o multiplicador) */
export function nestLevel(): number {
  const done = doneSet()
  let lvl = 1
  for (const trio of NEST_LEVELS) {
    if (trio.every((m) => done.has(m.id))) lvl++
    else break
  }
  return lvl
}

/** missões do trio atual (null se acabaram todas) */
export function currentMissions(): Mission[] | null {
  const done = doneSet()
  for (const trio of NEST_LEVELS) {
    if (!trio.every((m) => done.has(m.id))) return trio
  }
  return null
}

export interface RunEvaluation {
  newlyDone: Mission[]
  leveledUp: boolean
  level: number
}

/** avalia o voo: marca missões cumpridas do trio atual e persiste */
export function evaluateRun(stats: RunStats): RunEvaluation {
  const before = nestLevel()
  const trio = currentMissions()
  const newlyDone: Mission[] = []
  if (trio) {
    const done = doneSet()
    for (const m of trio) {
      if (!done.has(m.id) && m.check(stats)) {
        save.missionsDone.push(m.id)
        newlyDone.push(m)
      }
    }
    if (newlyDone.length) persist()
  }
  const level = nestLevel()
  return { newlyDone, leveledUp: level > before, level }
}
