/**
 * The phone's gestures, on the app root (listeners live once; they read the page as it is):
 * - every `.sheet` follows the finger: down to close, up to make a scrolling one taller. A long one opens to a bit more
 *   than the middle of the screen (`data-half`); pulled up, by its list too, or typed in, it opens whole (`data-tall`);
 * - the mini player swipes sideways to the next or previous song and pulls up into the full player, the full player pulls down into it, its cover swipes to the
 *   next or previous song, and a pull up on it brings Up next (or the DJ) with the finger.
 * A sheet is always preceded by its scrim: the scrim fades with the drag, and pressing it closes the sheet.
 */
import { djStore } from '../state/dj'
import { nowPlayingStore } from '../state/nowPlaying'
import { playerStore } from '../state/player'
import { still } from './fx'
import { holdFull, settleFull } from './fullMove'

const EASE = 'cubic-bezier(.2,.8,.2,1)'
const scrolls = (q: Element) => q.scrollHeight > q.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(q).overflowY)
const fade = (v: number, o: Element | null) => (o as HTMLElement | null)?.style.setProperty('opacity', String(v))
const put = (s: HTMLElement, y: number, ms: number) => {
  s.style.animation = 'none'
  s.style.transition = ms ? `transform ${ms}ms ${EASE}, max-height ${ms}ms ${EASE}` : 'none'
  s.style.transform = y ? `translateY(${y}px)` : 'none'
}

type Move = (x: number, y: number, e: Event) => void

/** One finger or the mouse, the same way. */
function track(el: HTMLElement, down: (x: number, y: number, t: Element) => boolean, move: Move, up: (e?: Event) => void) {
  const ts = (e: TouchEvent) => (e.touches.length === 1 ? void down(e.touches[0].clientX, e.touches[0].clientY, e.target as Element) : up())
  const tm = (e: TouchEvent) => move(e.touches[0].clientX, e.touches[0].clientY, e)
  const pd = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.button || !down(e.clientX, e.clientY, e.target as Element)) return
    const m = (k: PointerEvent) => move(k.clientX, k.clientY, k)
    const u = (k: Event) => {
      window.removeEventListener('pointermove', m)
      window.removeEventListener('pointerup', u)
      window.removeEventListener('pointercancel', u)
      up(k)
    }
    window.addEventListener('pointermove', m)
    window.addEventListener('pointerup', u)
    window.addEventListener('pointercancel', u)
  }
  el.addEventListener('touchstart', ts, { passive: true })
  el.addEventListener('touchmove', tm, { passive: false })
  el.addEventListener('touchend', up)
  el.addEventListener('touchcancel', up)
  el.addEventListener('pointerdown', pd)
  return () => {
    el.removeEventListener('touchstart', ts)
    el.removeEventListener('touchmove', tm)
    el.removeEventListener('touchend', up)
    el.removeEventListener('touchcancel', up)
    el.removeEventListener('pointerdown', pd)
  }
}

export function installSheets(el: HTMLElement): () => void {
  let eat = 0
  let pass = false

  /** Slide it away, then press the scrim (or its Close) for real. */
  const shut = (s: HTMLElement, press: HTMLElement, ms: number) => {
    if (s.dataset.bye) return
    s.dataset.bye = '1'
    const t = still() ? 1 : ms
    put(s, s.offsetHeight, t)
    const o = s.previousElementSibling as HTMLElement | null
    if (o) {
      o.style.animation = 'none'
      o.style.transition = `opacity ${ms}ms`
      fade(0, o)
    }
    window.setTimeout(() => {
      delete s.dataset.bye
      pass = true
      press.click()
      pass = false
    }, Math.max(1, t - 10))
  }

  /* sheets */
  const TALL = '90%'
  /** what its scrolling parts hide */
  const hidden = (s: HTMLElement) => [...s.querySelectorAll('*')].reduce((a, q) => (scrolls(q) ? a + q.scrollHeight - q.clientHeight : a), 0)
  /** one that fits in about three quarters of the screen shows all of it */
  const fit = () => {
    for (const s of el.querySelectorAll<HTMLElement>('.sheet:not([data-half]):not([data-tall])')) if (s.offsetHeight + hidden(s) > el.clientHeight * 0.73) s.dataset.half = '1'
  }
  const typing = (e: Event) => {
    const t = e.target as Element
    const s = t.matches('input:not([type=range]):not([type=checkbox]), textarea') ? t.closest<HTMLElement>('.sheet[data-half]:not([data-tall])') : null
    if (!s) return
    s.dataset.tall = '1'
    s.style.transition = `max-height ${still() ? 1 : 320}ms ${EASE}`
    s.style.setProperty('max-height', TALL, 'important')
  }
  interface S { s: HTMLElement; sc: Element | null; x: number; y: number; on: boolean; h: number; H: number; dy: number; /** where the finger was lately, by the clock of the touch itself */ seen: [number, number][]; tall: boolean; more: boolean }
  let d: S | null = null
  const sDown = (x: number, y: number, t: Element) => {
    const s = t.closest<HTMLElement>('.sheet')
    if (!s || s.dataset.bye || t.closest('input,textarea,select,.grip,[data-no-sheet-drag]')) return false
    let c: Element | null = t
    let sc: Element | null = null
    while (c && c !== s) {
      if (scrolls(c)) {
        sc = c
        break
      }
      c = c.parentElement
    }
    d = { s, sc, x, y, on: false, h: s.offsetHeight, H: el.clientHeight, dy: 0, seen: [], tall: !!s.dataset.tall, more: false }
    return true
  }
  const sMove: Move = (x, y, e) => {
    if (!d) return
    const dy = y - d.y
    const dx = x - d.x
    if (!d.on) {
      if (Math.hypot(dx, dy) < 7) return
      if (Math.abs(dx) > Math.abs(dy) || (d.sc && (dy < 0 ? d.tall || !d.s.dataset.half || !hidden(d.s) : d.sc.scrollTop > 0))) return void (d = null)
      d.on = true
      d.y += Math.sign(dy) * 7
      d.s.classList.add('drag')
      const o = d.s.previousElementSibling as HTMLElement | null
      if (o) {
        o.style.animation = 'none'
        o.style.transition = 'none'
      }
      d.more = !d.tall && hidden(d.s) > 0
      return sMove(x, y, e)
    }
    if (e.cancelable) e.preventDefault()
    d.seen = [...d.seen.filter(([at], i, all) => i === all.length - 1 || e.timeStamp - at < 100), [e.timeStamp, y]]
    d.dy = dy
    if (dy < 0 && d.more) {
      d.s.style.setProperty('max-height', `${Math.min(d.H * 0.9, d.h - dy)}px`, 'important')
      put(d.s, 0, 0)
    } else {
      if (d.more) d.s.style.setProperty('max-height', `${d.h}px`, 'important')
      put(d.s, dy < 0 ? -Math.sqrt(-dy) : dy, 0)
    }
    fade(Math.max(0, 1 - Math.max(0, dy) / d.h), d.s.previousElementSibling)
  }
  /** How fast it was going when let go, in px per ms. A busy screen delays the events, so their own time counts. */
  const speed = (seen: [number, number][], end: number) => {
    const a = seen[0]
    const b = seen.at(-1)
    return !a || !b || end - b[0] > 90 || b[0] - a[0] < 1 ? 0 : (b[1] - a[1]) / (b[0] - a[0])
  }
  const sUp = (e?: Event) => {
    const q = d
    d = null
    if (!q?.on) return
    const s = q.s
    const o = s.previousElementSibling as HTMLElement | null
    const v = e ? speed(q.seen, e.timeStamp) : 0
    eat = performance.now()
    s.classList.remove('drag')
    // a flick closes it from any height; a slower drag from the whole screen goes back to the middle first
    const mid = q.tall && !!s.dataset.half
    if (q.dy > 0 && (v > 0.4 || q.dy > q.h * (mid ? 0.6 : 0.33)) && o) return shut(s, o, Math.max(130, Math.min(260, (q.h - q.dy) / Math.max(v, 1.4))))
    if (q.more) {
      const t = q.dy < -60 || v < -0.4
      s.style.setProperty('max-height', t ? TALL : s.dataset.half ? '65%' : `${q.h}px`, 'important')
      if (t) s.dataset.tall = '1'
    } else if (q.tall && (q.dy > 50 || v > 0.4)) {
      s.style.setProperty('max-height', mid ? '65%' : '86%', 'important')
      delete s.dataset.tall
    }
    put(s, 0, 320)
    if (o) {
      o.style.transition = 'opacity .25s'
      fade(1, o)
    }
  }

  /* the full player */
  const fp = () => el.querySelector<HTMLElement>('.fp')
  const open = () => nowPlayingStore.get().open
  const intro = () => !!el.querySelector('.fpo')
  interface F { x: number; y: number; mini: boolean; cov: boolean; k: '' | 'open' | 'close' | 'swipe' | 'mini' | 'queue'; v: number; at: number; l: number }
  let f: F | null = null
  const span = () => el.clientHeight - 150
  const setT = (t: number) => {
    const s = fp()
    if (s) holdFull(s, t)
  }
  const let_ = (on: boolean) => {
    const s = fp()
    if (!s) return
    if (on === open()) settleFull(s, on, on)
    else if (on) nowPlayingStore.open()
    else nowPlayingStore.close()
  }
  const fDown = (x: number, y: number, t: Element) => {
    if (t.closest('.sheet,.dscrim,.fseek,input')) return false
    const mini = t.closest('.pmini')
    if (!mini && !t.closest('.fp')) return false
    f = { x, y, mini: !!mini, cov: !!t.closest('.fpw'), k: '', v: 0, at: performance.now(), l: 0 }
    return true
  }
  const strip = () => el.querySelector<HTMLElement>('.fpt')
  /** nothing to go to on that side */
  const atEnd = (dx: number) => {
    const p = playerStore.get()
    return dx < 0 ? p.index >= p.queue.length - 1 && p.repeat === 'off' : p.index === 0
  }
  /** One song on (1) or back (-1); false when there is none. */
  const step = (go: number) => {
    const p = playerStore.get()
    const to = p.index + go
    if (go && to >= 0 && to < p.queue.length) playerStore.jump(to)
    else if (go > 0 && p.repeat === 'all') playerStore.next()
    else return false
    return true
  }
  const side = (v: number, l: number, w: number) => (v < -0.3 || (v < 0.3 && l < -w * 0.35) ? 1 : v > 0.3 || (v > -0.3 && l > w * 0.35) ? -1 : 0)

  /* the mini player: its title and artist follow the finger sideways, and the next song's come in behind them */
  const words = () => [...el.querySelectorAll<HTMLElement>('.pmini .np-t > *')]
  const room = () => el.querySelector<HTMLElement>('.pmini .np-t')?.offsetWidth ?? 1
  const slide = (x: number, ms = 0) => {
    for (const w of words()) {
      w.style.transition = ms ? `transform ${ms}ms cubic-bezier(.2,.8,.2,1), opacity ${ms}ms` : 'none'
      w.style.transform = x ? `translateX(${x}px)` : ''
      w.style.opacity = x ? String(Math.max(0, 1 - Math.abs(x) / (room() * 0.8))) : ''
    }
  }
  const turn = (go: number) => {
    const w = room() * 0.8
    const quick = still()
    slide(-go * w, quick ? 0 : 110)
    window.setTimeout(
      () => {
        step(go)
        // the new title is in place: from the other side to the middle
        requestAnimationFrame(() => {
          slide(quick ? 0 : go * w * 0.6)
          words()[0]?.getBoundingClientRect()
          slide(0, quick ? 0 : 240)
        })
      },
      quick ? 0 : 110,
    )
  }
  const fMove: Move = (x, y, e) => {
    if (!f) return
    const dx = x - f.x
    const dy = y - f.y
    if (!f.k) {
      if (Math.hypot(dx, dy) < 7) return
      const h = Math.abs(dx) > Math.abs(dy)
      f.k = f.mini ? (h ? (el.querySelector('.pmini .np-t') ? 'mini' : '') : dy < 0 ? 'open' : '') : h ? (f.cov && !intro() ? 'swipe' : '') : dy > 0 ? 'close' : 'queue'
      if (!f.k) return void (f = null)
      if (h) f.x += Math.sign(dx) * 7
      else f.y += Math.sign(dy) * 7
      if (f.k === 'queue') {
        el.classList.add('pull')
        nowPlayingStore.setPanel(djStore.active() ? 'dj' : 'queue')
      }
      return fMove(x, y, e)
    }
    if (e.cancelable) e.preventDefault()
    const q = f.k === 'swipe' || f.k === 'mini' ? dx : dy
    const n = performance.now()
    f.v = f.v * 0.5 + ((q - f.l) / Math.max(1, n - f.at)) * 0.5
    f.at = n
    f.l = q
    if (f.k === 'open') setT(-dy / span())
    else if (f.k === 'close') setT(1 - dy / span())
    else if (f.k === 'mini') slide(atEnd(dx) ? dx * 0.28 : dx)
    else if (f.k === 'swipe') {
      const r = strip()
      const end = atEnd(dx)
      if (r) {
        r.style.transition = 'none'
        r.style.setProperty('--x', `${end ? dx * 0.28 : dx}px`)
      }
    } else {
      const b = el.querySelector<HTMLElement>('.sheet')
      if (!b) return
      const y0 = Math.max(0, b.offsetHeight + dy)
      put(b, y0, 0)
      const o = b.previousElementSibling as HTMLElement | null
      if (o) {
        o.style.animation = 'none'
        o.style.transition = 'none'
        fade(1 - y0 / b.offsetHeight, o)
      }
    }
  }
  const fUp = () => {
    const q = f
    f = null
    if (!q?.k) return
    eat = performance.now()
    const v = performance.now() - q.at > 90 ? 0 : q.v
    if (q.k === 'open') return let_(v < -0.35 || (v < 0.35 && -q.l / span() > 0.3))
    if (q.k === 'close') return let_(!(v > 0.35 || (v > -0.35 && q.l / span() > 0.28)))
    if (q.k === 'mini') {
      const go = side(v, q.l, room())
      return go && !atEnd(-go) ? turn(go) : slide(0, 260)
    }
    if (q.k === 'swipe') {
      const w = el.querySelector<HTMLElement>('.fpw')?.offsetWidth ?? 1
      if (step(side(v, q.l, w))) return
      const r = strip()
      if (r) {
        r.style.transition = 'transform .3s cubic-bezier(.2,.85,.25,1)'
        r.style.setProperty('--x', '0px')
      }
      return
    }
    const b = el.querySelector<HTMLElement>('.sheet')
    el.classList.remove('pull')
    if (!b) return
    const o = b.previousElementSibling as HTMLElement | null
    if (v < -0.35 || (v < 0.35 && -q.l > b.offsetHeight * 0.25)) {
      put(b, 0, 320)
      if (o) {
        o.style.transition = 'opacity .25s'
        fade(1, o)
      }
    } else if (o) shut(b, o, 200)
  }

  const offS = track(el, sDown, sMove, sUp)
  const offF = track(el, fDown, fMove, fUp)
  const click = (e: MouseEvent) => {
    if (pass) return
    if (performance.now() - eat < 60) {
      e.preventDefault()
      e.stopPropagation()
      return
    }
    const t = e.target as Element
    const o = t.closest<HTMLElement>('.dscrim')
    const k = o ?? t.closest<HTMLElement>('.sheet [aria-label="Close"]')
    const s = (o ? o.nextElementSibling : k?.closest('.sheet')) as HTMLElement | null
    if (k && s?.classList.contains('sheet')) {
      e.stopPropagation()
      shut(s, k, 230)
    }
  }
  const noDrag = (e: DragEvent) => (e.target as Element).closest?.('.sheet,.fp') && e.preventDefault()
  el.addEventListener('click', click, true)
  el.addEventListener('dragstart', noDrag)
  const typed = ['focusin', 'click', 'input']
  for (const k of typed) el.addEventListener(k, typing)
  const grown = new MutationObserver(fit)
  grown.observe(el, { childList: true, subtree: true })
  fit()

  /** The cover's size. */
  const measure = () => {
    const s = fp()
    const w = s?.querySelector<HTMLElement>('.fpw')
    if (!s || !w) return
    const W = el.clientWidth
    const H = el.clientHeight
    const c = Math.round(Math.max(180, Math.min(W - 72, H - 520)))
    s.style.setProperty('--W', `${W}px`)
    s.style.setProperty('--H', `${H}px`)
    s.style.setProperty('--c', `${c}px`)
    s.style.setProperty('--s0', '1')
    s.style.setProperty('--cy', '0px')
  }
  measure()
  const ro = new ResizeObserver(measure)
  ro.observe(el)
  const mo = new MutationObserver(measure)
  mo.observe(el, { childList: true })
  return () => {
    offS()
    offF()
    ro.disconnect()
    mo.disconnect()
    el.removeEventListener('click', click, true)
    el.removeEventListener('dragstart', noDrag)
    for (const k of typed) el.removeEventListener(k, typing)
    grown.disconnect()
  }
}
