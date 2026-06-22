let ctx: AudioContext | null = null

export function getCtx(): AudioContext {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    ctx = new AC()
  }
  return ctx
}

/** iOS/Chrome só liberam áudio depois de um gesto do usuário. */
export function unlockAudio(): void {
  const c = getCtx()
  if (c.state === 'suspended') void c.resume()
}

export function midiToFreq(m: number): number {
  return 440 * Math.pow(2, (m - 69) / 12)
}
