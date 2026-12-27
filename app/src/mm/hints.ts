/**
 * One-time hints for things that can't be seen: what holding the DJ button does, that a song can be swiped.
 * Each shows once per device, right after the longer way was used, and never once the shortcut itself has been used.
 */
import type { useToast } from '../components/ui'

const KEY = 'material-music.hints.v1'
const HINTS = {
  'dj-hold': 'Hold the DJ button to choose what it plays',
  'dj-right': 'Right-click the DJ button to choose what it plays',
  swipe: 'You can also swipe a song to the right to like it',
}
type Hint = keyof typeof HINTS

const known = (): string[] => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

/** He has found it himself, or has been told. */
export function learned(...ids: Hint[]) {
  const k = known()
  if (ids.every((id) => k.includes(id))) return
  try {
    localStorage.setItem(KEY, JSON.stringify([...new Set([...k, ...ids])]))
  } catch {
    /* storage unavailable */
  }
}

let waiting = 0
/** Shows it once no other message is up (they may hold an Undo); after 20 seconds it waits for another day. */
export function hint(toast: ReturnType<typeof useToast>, id: Hint) {
  if (known().includes(id)) return
  window.clearInterval(waiting)
  let left = 20
  waiting = window.setInterval(() => {
    if (known().includes(id) || !left--) return window.clearInterval(waiting)
    if (document.querySelector('.mm-toasts .snack')) return
    window.clearInterval(waiting)
    learned(id)
    toast.show({ text: HINTS[id], duration: 7000 })
  }, 1000)
}
