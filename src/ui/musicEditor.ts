import { Music } from '../audio/music'
import { chordForBar } from '../audio/melody'
import { INSTRUMENTS, INSTRUMENT_NAMES, loadMusicConfig, saveMusicConfig, parseMusicConfig, validateMusicConfig, musicPreset, type MusicConfig } from '../audio/musicConfig'

const KEYS = ['Dó', 'Dó♯', 'Ré', 'Mi♭', 'Mi', 'Fá', 'Fá♯', 'Sol', 'Lá♭', 'Lá', 'Si♭', 'Si']
export class MusicEditor {
  private root = document.getElementById('music')!
  private draft = loadMusicConfig()
  private saved = JSON.stringify(this.draft)
  private preview = false
  private bar = -1
  private beat = -1
  get isPreviewing(): boolean { return this.preview }

  constructor(private music: Music, private leave: () => void, private audioChanged: () => void, private muted: () => boolean, private setMuted: (value: boolean) => void) {
    this.root.innerHTML = `
      <header class="music-header">
        <div><span class="music-eyebrow">PASSARINHO · TRILHA PROCEDURAL</span><h1>estúdio de música</h1></div>
        <div class="music-actions"><button class="btn btn-soft" id="music-back">← jogo</button><button class="btn" id="music-preview">▶ ouvir prévia</button><button class="btn btn-big" id="music-save">salvar no jogo</button></div>
      </header>
      <div class="music-body">
        <section class="music-overview music-card">
          <div class="music-overview-top"><div><h2>um tema, muitas possibilidades</h2><p>Escolha o clima. Os instrumentos criam a música juntos.</p></div><label class="music-mute"><input type="checkbox" id="music-mute"> silenciar música</label></div>
          <div id="music-bars" class="music-bars" aria-label="Progressão harmônica gerada"></div>
          <p id="music-transport">Prévia parada</p>
          <div class="music-preset-row"><label>ponto de partida<select id="music-preset"><option value="">personalizado</option><option value="meadow">campo tranquilo</option><option value="breeze">brisa animada</option><option value="moon">lua mansa</option></select></label><button class="btn btn-soft" id="music-regenerate">↻ gerar outra melodia</button></div>
        </section>
        <div class="music-grid">
          <section class="music-card"><h2>ritmo e harmonia</h2><p>Uma só pulsação e um acorde compartilhado por todas as camadas.</p>
            <div class="music-fields">
              <label>andamento · BPM<input id="music-bpm" type="number" min="48" max="140" step="1"></label>
              <label>compasso<select id="music-meter"><option value="4">4/4 · quatro tempos</option><option value="3">3/4 · três tempos</option></select></label>
              <label>compassos por ciclo<select id="music-length"><option>4</option><option>8</option><option>16</option></select></label>
              <label>tom<select id="music-key">${KEYS.map((name, i) => `<option value="${i}">${name}</option>`).join('')}</select></label>
              <label>clima<select id="music-mode"><option value="major">maior · luminoso</option><option value="minor">menor · contemplativo</option></select></label>
              <label>semente da melodia<input id="music-seed" type="number" min="0" max="2147483647" step="1"></label>
            </div>
            ${this.slider('variation', 'variação das frases')}${this.slider('solo', 'presença de solos')}
          </section>
          <section class="music-card"><div class="music-section-title"><h2>instrumentos</h2><span id="music-count"></span></div><p>Desative uma camada para ouvir melhor as outras.</p>
            <label class="music-ensemble">formação<select id="music-size">${[0, 1, 2, 3, 4, 5].map(n => `<option value="${n}">${n} instrumento${n === 1 ? '' : 's'}</option>`).join('')}</select></label>
            <div class="music-layers">${INSTRUMENTS.map(id => `<div class="music-layer"><label><input type="checkbox" id="music-${id}-enabled"> ${INSTRUMENT_NAMES[id]}</label><input aria-label="Volume de ${INSTRUMENT_NAMES[id]}" id="music-${id}-volume" type="range" min="0" max="100" step="1"><output id="music-${id}-value"></output></div>`).join('')}</div>
            ${this.slider('volume', 'volume geral')}${this.slider('ambience', 'ambiente / reverberação')}
          </section>
        </div>
        <section class="music-card music-files"><div><h2>leve sua configuração</h2><p>O salvamento vale só neste navegador e endereço. Exporte o JSON para levar a música ao celular ou a outro navegador.</p></div><div class="music-actions"><button class="btn btn-soft" id="music-load">recarregar salvo</button><button class="btn btn-soft" id="music-export">exportar JSON</button><button class="btn btn-soft" id="music-import">importar JSON</button><input id="music-file" type="file" accept=".json,application/json" hidden></div></section>
      </div>
      <footer class="music-status" id="music-status" role="status" aria-live="polite"></footer>`
    this.el('music-back').addEventListener('click', () => { this.hide(); this.leave() })
    this.el('music-preview').addEventListener('click', () => {
      this.preview = !this.preview
      this.audioChanged()
      this.update()
    })
    this.el('music-save').addEventListener('click', () => {
      if (!this.read()) return
      try {
        saveMusicConfig(this.draft); this.saved = JSON.stringify(this.draft)
        this.status('Salvo. O jogo usará esta configuração neste navegador.')
      } catch (error) { this.status((error as Error).message, true) }
    })
    this.el('music-load').addEventListener('click', () => {
      this.draft = loadMusicConfig(); this.saved = JSON.stringify(this.draft); this.refresh()
      this.status('Configuração salva carregada.')
    })
    this.el('music-preset').addEventListener('change', () => {
      const id = this.input('music-preset').value
      if (!id) return
      this.draft = musicPreset(id); this.refresh(id); this.status('Preset pronto para ouvir. Salve para usar no jogo.')
    })
    this.el('music-regenerate').addEventListener('click', () => {
      this.draft.seed = Math.floor(Math.random() * 2147483648); this.refresh(); this.status('Nova melodia, com o mesmo ritmo, tom e instrumentos. Ainda não salva.')
    })
    this.el('music-size').addEventListener('change', () => {
      const size = Number(this.input('music-size').value)
      INSTRUMENTS.forEach((id, i) => { this.draft.instruments[id].enabled = i < size })
      this.refresh(); this.status('Formação ajustada. Ainda não salva.')
    })
    this.el('music-mute').addEventListener('change', () => {
      this.setMuted(this.input('music-mute').checked); this.update()
    })
    for (const control of this.root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('.music-fields input, .music-fields select, .music-slider input, .music-layer input')) {
      control.addEventListener('change', () => { if (this.read()) this.status('Prévia atualizada. Salve para usar no jogo.') })
      if (control.type === 'range') control.addEventListener('input', () => {
        const output = control.parentElement!.querySelector('output')
        if (output) output.textContent = `${control.value}%`
      })
    }
    this.el('music-export').addEventListener('click', () => {
      if (!this.read()) return
      const url = URL.createObjectURL(new Blob([JSON.stringify(this.draft, null, 2)], { type: 'application/json' }))
      const link = document.createElement('a'); link.href = url; link.download = 'passarinho-musica.json'; link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      this.status('JSON exportado. Importe no outro navegador e toque em salvar.')
    })
    this.el('music-import').addEventListener('click', () => this.input('music-file').click())
    this.input('music-file').addEventListener('change', async () => {
      const input = this.input('music-file'), file = input.files?.[0]
      if (!file) return
      try {
        if (file.size > 65536) throw Error('O arquivo deve ter no máximo 64 KB.')
        this.draft = parseMusicConfig(await file.text()); this.refresh()
        this.status('JSON validado e carregado para prévia. Salve para usar no jogo.')
      } catch (error) { this.status((error as Error).message, true) }
      input.value = ''
    })
  }
  private el(id: string): HTMLElement { return document.getElementById(id)! }
  private input(id: string): HTMLInputElement { return this.el(id) as HTMLInputElement }
  private slider(id: string, label: string): string { return `<label class="music-slider">${label}<input id="music-${id}" type="range" min="0" max="100" step="1"><output id="music-${id}-value"></output></label>` }
  private status(text: string, error = false): void { const el = this.el('music-status'); el.textContent = text; el.classList.toggle('error', error) }
  show(): void {
    this.preview = false; this.music.stop(); this.draft = loadMusicConfig(); this.saved = JSON.stringify(this.draft)
    this.refresh(); this.status('Configuração carregada. Toque em ouvir prévia para começar.')
  }
  hide(): void { this.preview = false; this.music.stop(); this.music.configure(loadMusicConfig()) }
  private read(): boolean {
    const next = structuredClone(this.draft)
    next.bpm = Number(this.input('music-bpm').value); next.beatsPerBar = Number(this.input('music-meter').value) as 3 | 4
    next.bars = Number(this.input('music-length').value) as 4 | 8 | 16; next.key = Number(this.input('music-key').value)
    next.mode = this.input('music-mode').value as 'major' | 'minor'; next.seed = Number(this.input('music-seed').value)
    for (const id of ['variation', 'solo', 'volume', 'ambience'] as const) next[id] = Number(this.input(`music-${id}`).value) / 100
    for (const id of INSTRUMENTS) next.instruments[id] = { enabled: this.input(`music-${id}-enabled`).checked, volume: Number(this.input(`music-${id}-volume`).value) / 100 }
    try { this.draft = validateMusicConfig(next); this.refresh(); return true }
    catch (error) { this.status((error as Error).message, true); return false }
  }
  private refresh(preset = ''): void {
    const c = this.draft
    for (const [id, value] of Object.entries({ bpm: c.bpm, meter: c.beatsPerBar, length: c.bars, key: c.key, mode: c.mode, seed: c.seed, preset })) this.input(`music-${id}`).value = String(value)
    for (const id of ['variation', 'solo', 'volume', 'ambience'] as const) {
      this.input(`music-${id}`).value = String(Math.round(c[id] * 100)); this.el(`music-${id}-value`).textContent = `${Math.round(c[id] * 100)}%`
    }
    for (const id of INSTRUMENTS) {
      this.input(`music-${id}-enabled`).checked = c.instruments[id].enabled
      this.input(`music-${id}-volume`).value = String(Math.round(c.instruments[id].volume * 100))
      this.el(`music-${id}-value`).textContent = `${Math.round(c.instruments[id].volume * 100)}%`
    }
    const count = INSTRUMENTS.filter(id => c.instruments[id].enabled).length
    this.el('music-count').textContent = `${count} ativos`; this.input('music-size').value = String(count)
    this.el('music-bars').innerHTML = Array.from({ length: c.bars }, (_, i) => {
      const chord = chordForBar(c, i), minor = chord[1] - chord[0] === 3
      return `<div class="music-bar"><span>${i + 1}</span><b>${KEYS[chord[0] % 12]}${minor ? 'm' : ''}</b><i>${Array.from({ length: c.beatsPerBar }, () => '<em></em>').join('')}</i></div>`
    }).join('')
    this.bar = this.beat = -1
    this.music.configure(c); this.update()
  }
  update(): void {
    this.input('music-mute').checked = this.muted()
    this.el('music-preview').textContent = this.preview ? 'Ⅱ pausar prévia' : '▶ ouvir prévia'
    this.el('music-save').textContent = JSON.stringify(this.draft) === this.saved ? 'salvo no jogo' : 'salvar no jogo'
    const position = this.music.transport
    this.el('music-transport').textContent = !this.preview ? 'Prévia parada' : this.muted() ? 'Música silenciada. Desmarque silenciar para ouvir.' : `Compasso ${position.bar + 1}/${this.draft.bars} · tempo ${position.beat + 1}/${this.draft.beatsPerBar} · ${this.draft.bpm} BPM`
    if (this.bar !== position.bar || this.beat !== position.beat) {
      for (const [i, el] of Array.from(this.el('music-bars').children).entries()) {
        el.classList.toggle('active', this.preview && i === position.bar)
        for (const [j, dot] of Array.from(el.querySelectorAll('em')).entries()) dot.classList.toggle('active', this.preview && i === position.bar && j === position.beat)
      }
      this.bar = position.bar; this.beat = position.beat
    }
  }
}
