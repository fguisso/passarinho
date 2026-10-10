import { Terrain } from '../game/terrain'
import { validateLevel, type LevelDocument, type LevelObject } from '../game/level'

type Kind = 'points' | 'coins' | 'clouds'
type Tool = 'select' | 'hill' | 'coin' | 'cloud' | 'pan'
const KEY = 'passarinho-editor-v1'
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export class LevelEditor {
  document: LevelDocument
  private terrain: Terrain
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private tool: Tool = 'select'
  private selected: { kind: Kind; index: number } | null = null
  private undo: string[] = []
  private redo: string[] = []
  private saved = ''
  private centerX = 35
  private centerY = 16
  private zoom = 5
  private width = 1
  private height = 1
  private drag: { x: number; y: number; cx: number; cy: number; snapshot: string; pan: boolean; pointer: number } | null = null
  private onTest: (level: LevelDocument) => Promise<void>

  constructor(generate: () => LevelDocument, test: (level: LevelDocument) => Promise<void>, back: () => void) {
    this.document = generate()
    this.onTest = test
    let loadError = false
    try {
      const raw = localStorage.getItem(KEY)
      if (raw) { this.document = validateLevel(JSON.parse(raw)); this.saved = JSON.stringify(this.document) }
    } catch { loadError = true }
    this.terrain = new Terrain(this.document.seed)
    el('editor').innerHTML = `
      <header class="editor-header">
        <div class="editor-heading"><button id="ed-back" class="btn btn-soft">← menu</button><div><h1>atelier de percursos</h1><span id="ed-save-state">rascunho local</span></div></div>
        <div class="editor-actions"><button id="ed-save" class="btn btn-soft">salvar</button><button id="ed-test" class="btn">▶ testar percurso</button></div>
      </header>
      <div class="editor-workspace">
        <div class="editor-stage">
          <nav class="editor-tools" aria-label="Ferramentas do editor">
            <button data-tool="select" aria-pressed="true">↖ selecionar</button><button data-tool="hill" aria-pressed="false">⌁ colina</button>
            <button data-tool="coin" aria-pressed="false">● semente</button><button data-tool="cloud" aria-pressed="false">☁ nuvem</button><button data-tool="pan" aria-pressed="false">✥ mover vista</button>
          </nav>
          <canvas id="editor-canvas" tabindex="0" aria-label="Mapa editável. Arraste pontos para editar colinas. Use as ferramentas para colocar sementes e nuvens."></canvas>
          <div class="editor-navigation"><button id="ed-undo" title="Desfazer (Ctrl+Z)" aria-label="Desfazer">↶</button><button id="ed-redo" title="Refazer (Ctrl+Shift+Z)" aria-label="Refazer">↷</button><span></span><button id="ed-minus" aria-label="Diminuir zoom">−</button><button id="ed-fit">ver percurso</button><button id="ed-plus" aria-label="Aumentar zoom">+</button></div>
          <label class="editor-map-position">posição no percurso <input id="ed-position" type="range" min="0" max="1000" value="0" /></label>
        </div>
        <aside class="editor-inspector">
          <label class="editor-field">nome do percurso<input id="ed-name" maxlength="80" /></label>
          <section><h2 id="ed-selection-title">selecione um item</h2><p id="ed-hint">Arraste um topo ou vale para remodelar a colina. Use semente ou nuvem e toque no mapa para adicionar.</p>
            <div id="ed-properties" hidden><label class="editor-field">posição horizontal<input id="ed-x" type="number" step="0.5" /></label><label class="editor-field">altura<input id="ed-y" type="number" step="0.5" /></label><button id="ed-delete" class="btn btn-soft">remover item</button></div>
          </section>
          <section><h2>percurso</h2><p id="ed-summary"></p><p>Colinas suaves, com a mesma física do jogo. O teste não altera recordes nem missões.</p></section>
          <details><summary>arquivos e rascunho</summary><div class="editor-file-actions"><button id="ed-export" class="btn btn-soft">exportar arquivo</button><label class="btn btn-soft" for="ed-import">importar arquivo</label><input id="ed-import" type="file" accept=".json,application/json" hidden /><button id="ed-new" class="btn btn-soft">restaurar mundo gerado</button></div></details>
          <p class="editor-shortcuts">Roda do mouse: zoom · arraste o fundo: navegar · Ctrl+Z: desfazer</p>
        </aside>
      </div><footer id="ed-status" role="status">Comece pelo mundo de hoje. Suas mudanças só são salvas ao tocar em salvar.</footer>`
    this.canvas = el('editor-canvas')
    this.ctx = this.canvas.getContext('2d')!
    const action = (id: string, fn: () => void) => el(id).addEventListener('click', fn)
    action('ed-back', back)
    action('ed-save', () => this.save())
    action('ed-test', () => void this.test())
    action('ed-undo', () => this.history(false)); action('ed-redo', () => this.history(true))
    action('ed-plus', () => { this.zoom = Math.min(24, this.zoom * 1.3); this.draw() })
    action('ed-minus', () => { this.zoom = Math.max(0.15, this.zoom / 1.3); this.draw() })
    action('ed-fit', () => { const a = this.document.startX - 15, b = this.document.finishX + 15; this.centerX = (a + b) / 2; this.zoom = Math.max(0.15, this.width / (b - a)); this.draw() })
    action('ed-delete', () => this.remove())
    action('ed-new', () => {
      if (!confirm('Substituir a edição pelo mundo gerado de hoje? Você pode desfazer esta ação.')) return
      this.change(() => { this.document = generate(); this.selected = null; this.centerX = 35; this.zoom = 5 })
      this.status('Mundo gerado restaurado. Salve para substituir o rascunho local.')
    })
    el<HTMLInputElement>('ed-name').addEventListener('change', () => this.change(() => { this.document.name = el<HTMLInputElement>('ed-name').value.trim() || 'Meu percurso' }))
    for (const id of ['ed-x', 'ed-y']) el(id).addEventListener('change', () => this.change(() => {
      const x = Number(el<HTMLInputElement>('ed-x').value), y = Number(el<HTMLInputElement>('ed-y').value)
      if (Number.isFinite(x) && Number.isFinite(y)) this.moveSelected(x, y)
    }))
    el<HTMLInputElement>('ed-position').addEventListener('input', e => { const t = Number((e.target as HTMLInputElement).value) / 1000; this.centerX = this.document.startX + t * (this.document.finishX - this.document.startX); this.draw() })
    el('editor').querySelectorAll<HTMLButtonElement>('[data-tool]').forEach(button => button.addEventListener('click', () => {
      this.tool = button.dataset.tool as Tool
      el('editor').querySelectorAll('[data-tool]').forEach(b => b.setAttribute('aria-pressed', String(b === button)))
      this.canvas.style.cursor = this.tool === 'pan' ? 'grab' : this.tool === 'select' ? 'default' : 'crosshair'
      this.status({ select: 'Selecione e arraste um item. Arraste o fundo para navegar.', hill: 'Arraste um ponto existente ou toque no terreno para adicionar um ponto.', coin: 'Toque no mapa para colocar uma semente.', cloud: 'Toque no mapa para colocar uma nuvem.', pan: 'Arraste o mapa para navegar pelo percurso.' }[this.tool])
    }))
    action('ed-export', () => {
      const blob = new Blob([JSON.stringify(this.document, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = 'passarinho-percurso.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
    })
    el<HTMLInputElement>('ed-import').addEventListener('change', async e => {
      const input = e.target as HTMLInputElement, file = input.files?.[0]
      if (!file) return
      try {
        if (file.size > 2_000_000) throw Error('O arquivo é grande demais.')
        const level = validateLevel(JSON.parse(await file.text()))
        this.change(() => { this.document = level; this.selected = null })
        this.status('Arquivo importado. Salve para manter este rascunho.')
      } catch (error) { this.status(error instanceof Error ? error.message : 'Falha ao importar.') }
      input.value = ''
    })
    this.canvas.addEventListener('pointerdown', e => this.pointerDown(e))
    this.canvas.addEventListener('pointermove', e => this.pointerMove(e))
    for (const event of ['pointerup', 'pointercancel']) this.canvas.addEventListener(event, e => {
      if (!this.drag || this.drag.pointer !== (e as PointerEvent).pointerId) return
      this.commit(this.drag.snapshot); this.drag = null; this.refresh()
    })
    this.canvas.addEventListener('wheel', e => {
      e.preventDefault(); const p = this.world(e.offsetX, e.offsetY)
      this.zoom = Math.max(0.15, Math.min(24, this.zoom * Math.exp(-e.deltaY * 0.0015)))
      this.centerX = p.x - (e.offsetX - this.width / 2) / this.zoom
      this.centerY = p.y + (e.offsetY - this.height / 2) / this.zoom
      this.draw()
    }, { passive: false })
    el('editor').addEventListener('keydown', e => {
      if ((e.target as HTMLElement).matches('input')) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); this.history(e.shiftKey) }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); this.remove() }
    })
    new ResizeObserver(() => this.resize()).observe(this.canvas)
    window.addEventListener('beforeunload', e => { if (this.dirty) { e.preventDefault(); e.returnValue = '' } })
    this.refresh()
    if (loadError) this.status('Não foi possível abrir o rascunho salvo. O mundo gerado está disponível; o arquivo antigo não foi sobrescrito.')
  }
  get dirty(): boolean { return JSON.stringify(this.document) !== this.saved }
  show(message = ''): void { this.resize(); this.refresh(); if (message) this.status(message) }
  private status(text: string): void { el('ed-status').textContent = text }
  private save(): void {
    try { const valid = validateLevel(this.document); const json = JSON.stringify(valid); localStorage.setItem(KEY, json); this.saved = json; this.refresh(); this.status('Percurso salvo neste navegador.') }
    catch (e) { this.status(e instanceof Error ? e.message : 'Não foi possível salvar. Exporte o arquivo para guardar suas mudanças.') }
  }
  private async test(): Promise<void> {
    const button = el<HTMLButtonElement>('ed-test'); el<HTMLButtonElement>('ed-back').disabled = true; button.disabled = true; button.textContent = 'preparando voo...'
    try { await this.onTest(validateLevel(this.document)) }
    catch (e) { this.status(e instanceof Error ? e.message : 'Não foi possível testar.') }
    finally { el<HTMLButtonElement>('ed-back').disabled = false; button.disabled = false; button.textContent = '▶ testar percurso' }
  }
  private change(fn: () => void): void { const before = JSON.stringify(this.document); fn(); this.commit(before); this.refresh() }
  private commit(before: string): void { if (before !== JSON.stringify(this.document)) { this.undo.push(before); if (this.undo.length > 80) this.undo.shift(); this.redo = [] } }
  private history(redo: boolean): void {
    const from = redo ? this.redo : this.undo, to = redo ? this.undo : this.redo, value = from.pop()
    if (!value) return
    to.push(JSON.stringify(this.document)); this.document = JSON.parse(value); this.selected = null; this.refresh()
  }
  private remove(): void {
    if (!this.selected) return
    if (this.selected.kind === 'points') {
      const p = this.document.points[this.selected.index]
      if (this.selected.index === 0 || this.selected.index === this.document.points.length - 1 || p.y <= 0 || this.document.islands.some(i => i.beachX === p.x)) return
    }
    this.change(() => { this.document[this.selected!.kind].splice(this.selected!.index, 1); this.selected = null })
  }
  private moveSelected(x: number, y: number): void {
    if (!this.selected) return
    const { kind, index } = this.selected, point = this.document[kind][index]
    if (kind === 'points') {
      const prev = this.document.points[index - 1], next = this.document.points[index + 1]
      if (!prev || !next || point.y <= 0 || this.document.islands.some(i => i.beachX === point.x)) return
      point.x = Math.max(prev.x + 1, Math.min(next.x - 1, x)); point.y = Math.max(1, Math.min(80, y))
    } else { point.x = Math.max(this.document.points[0].x, Math.min(this.document.points.at(-1)!.x, x)); point.y = Math.max(0.5, Math.min(120, y)) }
  }
  private world(x: number, y: number): LevelObject { return { x: this.centerX + (x - this.width / 2) / this.zoom, y: this.centerY - (y - this.height / 2) / this.zoom } }
  private screen(p: LevelObject): LevelObject { return { x: (p.x - this.centerX) * this.zoom + this.width / 2, y: (this.centerY - p.y) * this.zoom + this.height / 2 } }
  private hit(x: number, y: number): { kind: Kind; index: number } | null {
    let best = 15, found: { kind: Kind; index: number } | null = null
    for (const kind of ['points', 'coins', 'clouds'] as Kind[]) this.document[kind].forEach((p, index) => {
      if (kind === 'points' && (p.y <= 0 || index === 0 || index === this.document.points.length - 1 || this.document.islands.some(i => i.beachX === p.x))) return
      const q = this.screen(p), d = Math.hypot(q.x - x, q.y - y)
      if (d < best) { best = d; found = { kind, index } }
    })
    return found
  }
  private pointerDown(e: PointerEvent): void {
    if (this.drag || e.button !== 0) return
    this.canvas.focus(); this.canvas.setPointerCapture(e.pointerId)
    const before = JSON.stringify(this.document), p = this.world(e.offsetX, e.offsetY)
    const hit = this.hit(e.offsetX, e.offsetY)
    if (this.tool === 'select') this.selected = hit
    else if (this.tool === 'hill') {
      this.selected = hit?.kind === 'points' ? hit : null
      if (!this.selected && this.terrain.heightAt(p.x) > 0) {
        const index = this.document.points.findIndex(v => v.x > p.x)
        if (index > 0 && p.x - this.document.points[index - 1].x >= 1 && this.document.points[index].x - p.x >= 1) {
          this.document.points.splice(index, 0, { x: p.x, y: Math.max(1, Math.min(80, p.y)), peak: true }); this.selected = { kind: 'points', index }
        }
      }
    } else if (this.tool === 'coin' || this.tool === 'cloud') {
      this.selected = null
      const kind = this.tool === 'coin' ? 'coins' : 'clouds'
      if (p.x >= this.document.points[0].x && p.x <= this.document.points.at(-1)!.x && this.document[kind].length < (kind === 'clouds' ? 200 : 2000)) {
        this.document[kind].push({ x: p.x, y: Math.max(0.5, Math.min(120, p.y)) }); this.selected = { kind, index: this.document[kind].length - 1 }
      }
    }
    this.drag = { x: e.offsetX, y: e.offsetY, cx: this.centerX, cy: this.centerY, snapshot: before, pan: this.tool === 'pan' || !this.selected, pointer: e.pointerId }
    this.refresh()
  }
  private pointerMove(e: PointerEvent): void {
    if (!this.drag || e.pointerId !== this.drag.pointer) return
    if (this.drag.pan) { this.centerX = this.drag.cx - (e.offsetX - this.drag.x) / this.zoom; this.centerY = this.drag.cy + (e.offsetY - this.drag.y) / this.zoom }
    else { const p = this.world(e.offsetX, e.offsetY); this.moveSelected(p.x, p.y) }
    this.refresh()
  }
  private resize(): void {
    const box = this.canvas.getBoundingClientRect(); if (!box.width || !box.height) return
    this.width = box.width; this.height = box.height
    const dpr = Math.min(devicePixelRatio || 1, 2)
    this.canvas.width = Math.round(box.width * dpr); this.canvas.height = Math.round(box.height * dpr)
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0); this.draw()
  }
  private refresh(): void {
    this.terrain = new Terrain(this.document.seed); this.terrain.load(this.document.points, this.document.islands)
    el<HTMLInputElement>('ed-name').value = this.document.name
    el('ed-save-state').textContent = this.dirty ? 'alterações não salvas' : 'salvo neste navegador'
    el<HTMLButtonElement>('ed-undo').disabled = !this.undo.length; el<HTMLButtonElement>('ed-redo').disabled = !this.redo.length
    el('ed-summary').textContent = `${this.document.islands.length} ilhas · ${this.document.coins.length} sementes · ${this.document.clouds.length} nuvens`
    const p = this.selected && this.document[this.selected.kind][this.selected.index]
    el('ed-properties').hidden = !p
    el('ed-hint').hidden = !!p
    el('ed-selection-title').textContent = p ? ({ points: 'ponto da colina', coins: 'semente', clouds: 'nuvem' }[this.selected!.kind]) : 'selecione um item'
    if (p) { el<HTMLInputElement>('ed-x').value = p.x.toFixed(1); el<HTMLInputElement>('ed-y').value = p.y.toFixed(1); el('ed-delete').hidden = false
      el<HTMLButtonElement>('ed-delete').disabled = this.selected!.kind === 'points' && this.document.islands.some(i => i.beachX === p.x) }
    this.draw()
  }
  private draw(): void {
    const c = this.ctx, w = this.width, h = this.height
    c.clearRect(0, 0, w, h); c.fillStyle = '#cce7ee'; c.fillRect(0, 0, w, h)
    const from = this.world(0, 0).x, to = this.world(w, 0).x
    const grid = this.zoom < 1 ? 100 : this.zoom < 3 ? 25 : 10
    c.strokeStyle = '#668c9822'; c.lineWidth = 1
    for (let x = Math.floor(from / grid) * grid; x < to; x += grid) { const p = this.screen({ x, y: 0 }); c.beginPath(); c.moveTo(p.x, 0); c.lineTo(p.x, h); c.stroke() }
    const bottom = this.world(0, h).y, top = this.world(0, 0).y
    for (let y = Math.floor(bottom / grid) * grid; y < top; y += grid) { const p = this.screen({ x: 0, y }); c.beginPath(); c.moveTo(0, p.y); c.lineTo(w, p.y); c.stroke() }
    c.beginPath(); c.moveTo(0, h)
    for (let px = 0; px <= w; px += 2) { const x = this.world(px, 0).x; c.lineTo(px, this.screen({ x, y: this.terrain.heightAt(x) }).y) }
    c.lineTo(w, h); c.closePath(); c.fillStyle = '#afc99b'; c.fill(); c.strokeStyle = '#6e9567'; c.lineWidth = 2; c.stroke()
    const sea = this.screen({ x: 0, y: 0 }).y; c.fillStyle = '#8acbdfb0'; c.fillRect(0, sea, w, Math.max(0, h - sea))
    c.font = '12px system-ui'; c.textAlign = 'center'
    this.document.islands.forEach(i => { const p = this.screen({ x: (i.beachX + i.endX) / 2, y: 0 }); if (p.x > -100 && p.x < w + 100) { c.fillStyle = '#486b64'; c.fillText(`ILHA ${i.index + 1}`, p.x, h - 14) } })
    for (const kind of ['coins', 'clouds', 'points'] as Kind[]) this.document[kind].forEach((p, index) => {
      const q = this.screen(p); if (q.x < -30 || q.x > w + 30 || q.y < -30 || q.y > h + 30) return
      const selected = this.selected?.kind === kind && this.selected.index === index
      if (kind === 'points' && (p.y <= 0 || index === 0 || index === this.document.points.length - 1 || this.document.islands.some(i => i.beachX === p.x))) return
      c.fillStyle = kind === 'coins' ? '#ffd57d' : kind === 'clouds' ? '#fffdf8' : '#fff4e6'
      c.strokeStyle = selected ? '#aa5d82' : kind === 'coins' ? '#bb8a31' : '#73908a'; c.lineWidth = selected ? 3 : 1.5
      c.beginPath()
      if (kind === 'clouds') { c.ellipse(q.x, q.y, 13, 8, 0, 0, Math.PI * 2) } else c.arc(q.x, q.y, kind === 'coins' ? 4 : 5, 0, Math.PI * 2)
      c.fill(); c.stroke()
      if (selected) { c.beginPath(); c.arc(q.x, q.y, 18, 0, Math.PI * 2); c.strokeStyle = '#aa5d8270'; c.stroke() }
    })
    for (const [x, text] of [[this.document.startX, 'INÍCIO'], [this.document.finishX, 'CHEGADA']] as const) {
      const q = this.screen({ x, y: this.terrain.heightAt(x) }); c.strokeStyle = '#866983'; c.setLineDash([5, 5]); c.beginPath(); c.moveTo(q.x, 0); c.lineTo(q.x, h); c.stroke(); c.setLineDash([]); c.fillStyle = '#6b5b66'; c.fillText(text, q.x, 24)
    }
    el<HTMLInputElement>('ed-position').value = String(Math.max(0, Math.min(1000, (this.centerX - this.document.startX) / (this.document.finishX - this.document.startX) * 1000)))
  }
}
