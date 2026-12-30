/**
 * The phone's queue rows under a finger (Up next, mm/panels.tsx):
 * - dragged left, the song's card gives way to the red with the × under it; past a third of the row, or with a flick,
 *   letting go takes the song out of the queue. No message;
 * - dragged right, the same on the other side in blue: letting go likes the song, or takes the like away;
 * - held, the song's menu opens.
 * The grip reorders, so it doesn't start a swipe. The current song can be liked but not removed; a preview can't be liked.
 * Listeners live on the list; the look is in styles/mm-app.css (`.qr[data-sw]`, `.qr[data-lk]`), where `--sw` is how much
 * of the red or the blue shows.
 */
import { still } from './fx'

export interface QueueSwipe {
  /** the row at this place in the queue */
  remove: (abs: number) => void
  /** likes it, or takes the like away */
  like: (abs: number) => void
  menu: (abs: number) => void
}

const HOLD = 500
/** past this part of the row, letting go does it */
const FAR = 0.35
/** to the right it comes back anyway, so past that point it follows less */
const eased = (x: number, far: number) => (x > far ? far + (x - far) * 0.4 : x)

export function installQueueSwipe(el: HTMLElement, act: () => QueueSwipe): () => void {
  interface G { id: number; x: number; y: number; row: HTMLElement; timer: number; /** the finger moves the row */ on: boolean; /** to the right */ right: boolean; /** nothing more to do with this finger */ done: boolean; held: boolean; l: number; v: number; at: number }
  let g: G | null = null
  let eat = 0
  /** ends the row that is leaving, at once */
  let finish: (() => void) | null = null
  let back: (() => void) | null = null

  const show = (row: HTMLElement, x: number, how: 'on' | 'go' | 'out', right = false) => {
    row.style.setProperty('--sw', `${Math.max(0, x)}px`)
    row.dataset[right ? 'lk' : 'sw'] = how
  }
  const wipe = (row: HTMLElement) => {
    for (const a of row.getAnimations()) a.cancel()
    delete row.dataset.sw
    delete row.dataset.lk
    row.style.removeProperty('--sw')
  }
  const glide = (row: HTMLElement, from: number, to: number, ms: number, how: 'on' | 'go' | 'out', then: () => void, right = false) => {
    const t0 = performance.now()
    let raf = requestAnimationFrame(function step(t) {
      const k = Math.min(1, Math.max(0, (t - t0) / ms))
      show(row, from + (to - from) * (1 - (1 - k) ** 3), how, right)
      if (k < 1) raf = requestAnimationFrame(step)
      else then()
    })
    return () => cancelAnimationFrame(raf)
  }

  const leave = (row: HTMLElement, x: number) => {
    let stop = () => {}
    const end = () => {
      if (finish !== end) return
      finish = null
      stop()
      // it may have started playing meanwhile
      if (!row.isConnected || row.classList.contains('cur')) return wipe(row)
      act().remove(Number(row.dataset.i))
      // another device holds the queue and never answered: the song is still there
      window.setTimeout(() => row.isConnected && wipe(row), 2500)
    }
    finish = end
    if (still()) return end()
    stop = glide(row, x, row.offsetWidth, 180, 'out', () => {
      const a = row.animate([{ height: `${row.offsetHeight}px`, marginBottom: '4px', opacity: 1 }, { height: '0px', marginBottom: '0px', opacity: 0 }], { duration: 200, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' })
      a.onfinish = end
    })
  }

  const down = (e: PointerEvent) => {
    if (!e.isPrimary || e.button || g) return
    const t = e.target as Element
    const row = t.closest<HTMLElement>('.qr')
    if (!row || t.closest('.grip') || row.dataset.sw === 'out') return
    finish?.()
    const me: G = { id: e.pointerId, x: e.clientX, y: e.clientY, row, timer: 0, on: false, right: false, done: false, held: false, l: 0, v: 0, at: e.timeStamp }
    me.timer = window.setTimeout(() => {
      if (g !== me || me.on || me.done || !row.isConnected) return
      me.done = me.held = true
      act().menu(Number(row.dataset.i))
    }, HOLD)
    g = me
  }
  const move = (e: PointerEvent) => {
    if (!g || g.id !== e.pointerId || g.done) return
    if (!g.on) {
      const dx = e.clientX - g.x
      const dy = e.clientY - g.y
      if (Math.hypot(dx, dy) < 7) return
      window.clearTimeout(g.timer)
      if (Math.abs(dy) >= Math.abs(dx) || (dx > 0 ? 'nolike' in g.row.dataset : g.row.classList.contains('cur'))) return void (g.done = true)
      back?.()
      g.on = true
      g.right = dx > 0
      g.x = e.clientX
      el.setPointerCapture(e.pointerId)
    }
    const x = Math.max(0, g.right ? e.clientX - g.x : g.x - e.clientX)
    // a busy screen delays the events, so their own time counts
    const n = e.timeStamp
    g.v = g.v * 0.5 + ((x - g.l) / Math.max(1, n - g.at)) * 0.5
    g.at = n
    g.l = x
    const far = g.row.offsetWidth * FAR
    show(g.row, g.right ? eased(x, far) : x, x > far ? 'go' : 'on', g.right)
  }
  const up = (e: PointerEvent) => {
    const q = g
    if (!q || q.id !== e.pointerId) return
    g = null
    window.clearTimeout(q.timer)
    if (q.on || q.held) eat = performance.now()
    if (!q.on) return
    const v = e.timeStamp - q.at > 90 ? 0 : q.v
    const { row, right } = q
    const far = row.offsetWidth * FAR
    const yes = e.type === 'pointerup' && ((v > 0.3 && q.l > 24) || (v > -0.3 && q.l > far))
    if (yes && !right) return leave(row, q.l)
    // liked once the row is back, so the heart it shows doesn't change on the way
    const end = () => {
      wipe(row)
      if (yes && row.isConnected) act().like(Number(row.dataset.i))
    }
    if (still()) return end()
    const stop = glide(row, right ? eased(q.l, far) : q.l, 0, 240, right && yes ? 'go' : 'on', () => back?.(), right)
    back = () => {
      back = null
      stop()
      end()
    }
  }
  // the list doesn't scroll under a swipe; and the finger that opened the menu must not drag the queue's own sheet
  const touch = (e: TouchEvent) => {
    if (!g?.on && !g?.held) return
    if (e.cancelable) e.preventDefault()
    if (g.held) e.stopPropagation()
  }
  const click = (e: MouseEvent) => {
    if (performance.now() - eat > 80) return
    e.preventDefault()
    e.stopPropagation()
  }

  el.addEventListener('pointerdown', down)
  el.addEventListener('pointermove', move)
  el.addEventListener('pointerup', up)
  el.addEventListener('pointercancel', up)
  el.addEventListener('touchmove', touch, { passive: false })
  el.addEventListener('click', click, true)
  return () => {
    window.clearTimeout(g?.timer)
    // closed while a song was leaving: it still leaves
    finish?.()
    back?.()
    el.removeEventListener('pointerdown', down)
    el.removeEventListener('pointermove', move)
    el.removeEventListener('pointerup', up)
    el.removeEventListener('pointercancel', up)
    el.removeEventListener('touchmove', touch)
    el.removeEventListener('click', click, true)
  }
}
