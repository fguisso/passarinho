const pending = new WeakSet<Document>()

/** Call synchronously inside the user's gesture, before loading any assets. */
export function requestGameFullscreen(
  doc: Document = document,
  activated = navigator.userActivation?.isActive ?? true,
): Promise<boolean> {
  if (doc.fullscreenElement) return Promise.resolve(true)
  if (!activated || doc.fullscreenEnabled === false || !doc.documentElement.requestFullscreen || pending.has(doc)) return Promise.resolve(false)
  pending.add(doc)
  try {
    // The entire document includes the HUD, pause menu and tutorial controls.
    const request = doc.documentElement.requestFullscreen({ navigationUI: 'hide' })
    return Promise.resolve(request).then(() => true, () => false).finally(() => pending.delete(doc))
  } catch {
    pending.delete(doc)
    return Promise.resolve(false)
  }
}

export function exitGameFullscreen(doc: Document = document): Promise<boolean> {
  if (!doc.fullscreenElement || !doc.exitFullscreen) return Promise.resolve(false)
  try { return Promise.resolve(doc.exitFullscreen()).then(() => true, () => false) }
  catch { return Promise.resolve(false) }
}
