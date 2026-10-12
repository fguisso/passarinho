const KEY = 'passarinho-save-v1'

export interface SaveData {
  bestScore: number
  character: number
  missionsDone: string[]
  muted: boolean
  musicMuted: boolean
  effectsMuted: boolean
  tutorialSeen: boolean
}

const defaults: SaveData = { bestScore: 0, character: 0, missionsDone: [], muted: false, musicMuted: false, effectsMuted: false, tutorialSeen: false }

function load(): SaveData {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { ...defaults }
    return { ...defaults, ...JSON.parse(raw) }
  } catch {
    return { ...defaults }
  }
}

export const save: SaveData = load()

export function persist(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(save))
  } catch {
    /* armazenamento indisponível (modo privado) - o jogo segue sem salvar */
  }
}
