import { TutorialFlight } from '../game/tutorial'

const captions = {
  hold: 'segure na descida para ganhar embalo',
  release: 'agora solte e deixe o embalo levar você',
  air: 'asas abertas. continue sem tocar!',
  success: 'isso! você transformou a descida em voo',
  retry: 'quase! segure até o vale e solte na subida',
}

export class FlightTutorial {
  private lesson = new TutorialFlight()
  private demo = true
  private elapsed = 0
  private endTime = 0
  private pointer: number | null = null
  private keyboard = false
  private caption = document.getElementById('tutorial-caption')!
  private primary = document.getElementById('tutorial-try') as HTMLButtonElement
  private canvas = document.getElementById('tutorial-canvas') as HTMLCanvasElement
  private ctx = this.canvas.getContext('2d')!
  private active = false

  constructor(private finish: () => void, private back: () => void, private rules: () => void) {
    document.getElementById('tutorial-skip')!.addEventListener('click', () => this.finish())
    document.getElementById('tutorial-back')!.addEventListener('click', () => this.back())
    document.getElementById('tutorial-rules')!.addEventListener('click', () => this.rules())
    document.getElementById('tutorial-replay')!.addEventListener('click', () => this.show())
    this.primary.addEventListener('click', () => {
      if (this.lesson.cue === 'success' && !this.demo) { this.finish(); return }
      this.demo = false
      this.lesson.reset()
      this.cancelInput()
      this.refresh()
      this.canvas.focus()
    })
    this.canvas.addEventListener('pointerdown', e => {
      e.stopPropagation()
      if (e.button !== 0 || this.pointer !== null || this.demo) return
      this.pointer = e.pointerId
      this.canvas.setPointerCapture(e.pointerId)
      this.lesson.setHolding(true)
      this.refresh()
    })
    this.canvas.addEventListener('pointerup', e => {
      if (e.pointerId !== this.pointer) return
      this.pointer = null
      this.lesson.setHolding(this.keyboard)
    })
    this.canvas.addEventListener('pointercancel', () => this.cancelInput())
    this.canvas.addEventListener('lostpointercapture', () => { if (this.pointer !== null) this.cancelInput() })
    this.canvas.addEventListener('keydown', e => {
      if ((e.code === 'Space' || e.code === 'ArrowDown') && !this.demo) {
        e.preventDefault()
        this.keyboard = true
        this.lesson.setHolding(true)
      }
    })
    this.canvas.addEventListener('keyup', e => {
      if (e.code === 'Space' || e.code === 'ArrowDown') {
        e.preventDefault()
        this.keyboard = false
        this.lesson.setHolding(this.pointer !== null)
      }
    })
    this.canvas.addEventListener('blur', () => this.cancelInput())
  }

  show(): void {
    this.active = true
    this.demo = true
    this.elapsed = this.endTime = 0
    this.lesson.reset()
    this.cancelInput()
    this.refresh()
  }
  hide(): void { this.active = false; this.cancelInput() }
  cancelInput(): void { this.pointer = null; this.keyboard = false; this.lesson.cancelInput() }

  private refresh(): void {
    const instruction = !this.lesson.holding && this.lesson.cue === 'release' ? 'deixe o embalo subir a colina' : captions[this.lesson.cue]
    const text = this.demo ? `observe: ${instruction}` : !this.lesson.started ? 'sua vez: toque e segure na descida' : instruction
    if (this.caption.textContent !== text) this.caption.textContent = text
    this.primary.textContent = this.demo ? 'minha vez' : this.lesson.cue === 'success' ? 'começar voo' : 'tentar de novo'
    document.getElementById('tutorial-mode')!.textContent = this.demo ? '1 · observe' : '2 · sua vez'
  }

  update(dt: number): void {
    if (!this.active) return
    this.elapsed += dt
    this.lesson.update(dt, this.demo)
    if (this.demo && (this.lesson.cue === 'success' || this.lesson.cue === 'retry')) {
      this.endTime += dt
      if (this.endTime > 1.5) { this.lesson.reset(); this.endTime = 0 }
    }
    this.refresh()
    this.draw()
  }

  private draw(): void {
    const rect = this.canvas.getBoundingClientRect()
    if (rect.width < 1 || rect.height < 1) return
    const dpr = Math.min(devicePixelRatio, 2)
    const width = Math.round(rect.width * dpr), height = Math.round(rect.height * dpr)
    if (this.canvas.width !== width || this.canvas.height !== height) { this.canvas.width = width; this.canvas.height = height }
    const c = this.ctx, w = rect.width, h = rect.height
    c.setTransform(dpr, 0, 0, dpr, 0, 0)
    c.clearRect(0, 0, w, h)
    const sky = c.createLinearGradient(0, 0, 0, h)
    sky.addColorStop(0, '#b8e5f5'); sky.addColorStop(1, '#eef8e7')
    c.fillStyle = sky; c.fillRect(0, 0, w, h)
    const px = (x: number) => 18 + (x / 76) * (w - 36)
    const py = (y: number) => h - 6 - (y / 42) * (h - 12)
    c.beginPath(); c.moveTo(0, h)
    for (let x = 0; x <= 76; x += 0.4) c.lineTo(px(x), py(this.lesson.terrain.heightAt(x)))
    c.lineTo(w, h); c.closePath(); c.fillStyle = '#a6cf8c'; c.fill()
    c.strokeStyle = '#edf7d8'; c.lineWidth = 3; c.stroke()
    for (const [start, end, color] of [[0, 24, '#66b97c'], [24, 48, '#edac6c']] as const) {
      c.beginPath()
      for (let x = start; x <= end; x += 0.4) {
        if (x === start) c.moveTo(px(x), py(this.lesson.terrain.heightAt(x)))
        else c.lineTo(px(x), py(this.lesson.terrain.heightAt(x)))
      }
      c.strokeStyle = color; c.lineWidth = 5; c.stroke()
    }
    c.font = '700 12px system-ui'; c.textAlign = 'center'
    c.fillStyle = '#3f7251'; c.fillText('segure', px(12), Math.max(15, py(26)))
    c.fillStyle = '#9a592f'; c.fillText('solte', px(38), Math.max(15, py(30)))
    c.setLineDash([4, 5]); c.strokeStyle = '#598b71'; c.lineWidth = 1.5
    c.beginPath(); c.moveTo(px(10), py(26)); c.lineTo(px(19), py(12)); c.stroke()
    c.beginPath(); c.moveTo(px(33), py(15)); c.quadraticCurveTo(px(45), py(36), px(60), py(33)); c.stroke(); c.setLineDash([])
    const bird = this.lesson.bird, x = px(bird.x), y = py(bird.y)
    const radius = Math.max(6, Math.min(18, h * 0.075))
    c.save(); c.translate(x, y - radius)
    c.rotate(this.lesson.holding ? 0.22 : -0.08)
    // Tico's mint body, darker cap and ivory belly carry through from the game.
    const ellipse = (cx: number, cy: number, rx: number, ry: number, angle: number, color: string) => {
      c.fillStyle = color; c.beginPath(); c.ellipse(cx * radius, cy * radius, rx * radius, ry * radius, angle, 0, Math.PI * 2); c.fill()
    }
    ellipse(-1.03, 0.15, 0.55, 0.19, 0.4, '#6dbcab')
    ellipse(-0.97, -0.02, 0.49, 0.17, 0.7, '#55b2a0')
    const body = c.createLinearGradient(0, -radius, 0, radius)
    body.addColorStop(0, '#a3e5d4'); body.addColorStop(1, '#6dbcab')
    c.fillStyle = body; c.beginPath(); c.ellipse(0, 0, radius * 1.05, radius * (this.lesson.holding ? 0.8 : 1), 0, 0, Math.PI * 2); c.fill()
    ellipse(0.2, 0.38, 0.72, 0.52, -0.15, '#fffaf0')
    ellipse(0.08, -0.72, 0.73, 0.23, -0.08, '#55b2a0')
    ellipse(-0.4, 0.1, 0.57, this.lesson.holding ? 0.22 : 0.34, this.lesson.holding ? 0.2 : 0.6 + Math.sin(this.elapsed * 12) * 0.35, '#61b29f')
    c.fillStyle = '#ffba7a'; c.beginPath(); c.moveTo(radius * 0.82, -radius * 0.12); c.quadraticCurveTo(radius * 1.65, radius * 0.04, radius * 1.02, radius * 0.32); c.closePath(); c.fill()
    ellipse(0.57, 0.13, 0.23, 0.17, 0, '#fff3ea')
    ellipse(0.48, -0.25, 0.16, 0.2, 0, '#293837')
    ellipse(0.51, -0.32, 0.055, 0.065, 0, '#ffffff')
    c.restore()
    // A visible fingertip follows the demonstration; its ring fills with pressure.
    const fingerX = w * 0.81, fingerY = Math.max(25, h * 0.29)
    c.font = `${Math.max(21, Math.min(36, h * 0.17))}px system-ui`; c.textAlign = 'center'
    c.globalAlpha = this.lesson.holding ? 1 : 0.45
    c.fillText(this.lesson.holding ? '👇' : '☝️', fingerX, fingerY)
    c.globalAlpha = 1; c.strokeStyle = this.lesson.holding ? '#558c74' : '#ffffff'; c.lineWidth = 3
    c.beginPath(); c.arc(fingerX, fingerY + 9, 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (this.lesson.holding ? this.lesson.bird.divePressure : 1)); c.stroke()

  }
}
