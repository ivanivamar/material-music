/**
 * The dot grid behind every page of the desktop. Near the mouse the dots swell, move aside and take the logo's
 * colours; a press on the empty page sends a small wave. Over a card, a row or a text it calms down. Only the part that changes is
 * drawn again, and nothing runs while the mouse rests. The phone has none: it has no mouse.
 */
import { useEffect, useRef } from 'react'
import { box, px } from '../design/scale'
import { still } from './fx'

const GAP = 30
const REACH = 210
const FAINT = 0.24
const LOGO = [
  [91, 141, 255],
  [143, 139, 255],
  [255, 143, 184],
  [255, 194, 122],
]
/** a press: how strong, how far (px), how wide (px) and how fast (px per ms) its wave is. It leaves from the
 *  mouse: the light there dims while it does, or the ring would only be seen once it is out of the light */
const WAVE = { a: 0.95, far: 290, wide: 56, speed: 0.42 }
const CALM = 'button, a, input, h1, h2, h3, p, .pill, .srow, .mtx, [role=row]'

const THINGS = `button, a, input, .pill, .srow, .mtx, [role=row], .srb, header, footer, aside, form, label, select, textarea, img, svg, li, .card, .ringw, .rrow, .uprow, .grow, .trow, [role=button], [role=dialog], [role=menu], [role=listbox], [draggable=true]`

/** Is this the empty page itself: nothing to press, no text and no surface of its own? */
function empty(e: PointerEvent, pane: Element) {
  const el = e.target as Element
  if (el === pane) return true
  if (el.closest(THINGS)) return false
  // a heading's box is as wide as the page: only its words count
  if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) {
    const words = document.createRange()
    words.selectNodeContents(el)
    if ([...words.getClientRects()].some((r) => e.clientX > r.left - 8 && e.clientX < r.right + 8 && e.clientY > r.top - 4 && e.clientY < r.bottom + 4)) return false
  }
  if (getComputedStyle(el).cursor === 'pointer') return false
  // on a card or a group of rows, whatever it is
  for (let x: Element | null = el; x && x !== pane; x = x.parentElement) {
    const c = getComputedStyle(x)
    if (c.backgroundImage !== 'none' || !/^(transparent|rgba\(.*, 0\))$/.test(c.backgroundColor)) return false
  }
  return true
}

type Area = [number, number, number, number]
const NONE: Area = [1e9, 1e9, -1e9, -1e9]

const colour = (at: number) => {
  const t = Math.max(0, Math.min(0.999, at)) * 3
  const i = Math.floor(t)
  return LOGO[i].map((c, k) => c + (LOGO[i + 1][k] - c) * (t - i))
}

function run(cv: HTMLCanvasElement, dark: boolean) {
  const pane = cv.parentElement!
  const g = cv.getContext('2d')!
  const base = dark ? [150, 170, 220] : [70, 90, 140]
  let W = 0
  let H = 0
  let raf = 0
  let last = 0
  // where the mouse is, where the light is on its way to it, how strong it is and should be
  let mx = 0
  let my = 0
  let x = 0
  let y = 0
  let s = 0
  let want = 0
  let dim = 1
  let waves: { x: number; y: number; r: number; a: number }[] = []
  let drawn: Area | null = null

  const draw = (whole: boolean) => {
    const x0 = (W % GAP) / 2
    const y0 = 18
    let now: Area = NONE
    const add = (a: number, b: number, q: number) => (now = [Math.min(now[0], a - q), Math.min(now[1], b - q), Math.max(now[2], a + q), Math.max(now[3], b + q)])
    if (s > 0.01) add(x, y, REACH + GAP)
    waves.forEach((v) => add(v.x, v.y, v.r + WAVE.wide + GAP))
    const u: Area = whole ? [0, 0, W, H] : drawn ? [Math.min(now[0], drawn[0]), Math.min(now[1], drawn[1]), Math.max(now[2], drawn[2]), Math.max(now[3], drawn[3])] : now
    drawn = now[2] > now[0] ? now : null
    if (u[2] < u[0]) return
    const i0 = Math.max(0, Math.floor((u[0] - x0) / GAP))
    const j0 = Math.max(0, Math.floor((u[1] - y0) / GAP))
    const i1 = Math.min(Math.ceil((W - x0) / GAP) - 1, Math.ceil((u[2] - x0) / GAP))
    const j1 = Math.min(Math.ceil((H - y0) / GAP) - 1, Math.ceil((u[3] - y0) / GAP))
    if (whole) g.clearRect(0, 0, W, H)
    else g.clearRect(x0 + (i0 - 0.5) * GAP, y0 + (j0 - 0.5) * GAP, (i1 - i0 + 1) * GAP, (j1 - j0 + 1) * GAP)
    const lit: [number, number, number, number][] = []
    g.fillStyle = `rgba(${base},${FAINT})`
    g.beginPath()
    for (let b = j0; b <= j1; b++)
      for (let a = i0; a <= i1; a++) {
        const i = x0 + a * GAP
        const j = y0 + b * GAP
        const dx = i - x
        const dy = j - y
        const d = Math.hypot(dx, dy) || 1
        const near = s > 0.01 && d < REACH ? (1 - d / REACH) ** 1.6 * s * dim : 0
        let p = near
        let ux = dx / d
        let uy = dy / d
        for (const v of waves) {
          const e = Math.hypot(i - v.x, j - v.y) || 1
          const q = 1 - Math.abs(e - v.r) / WAVE.wide
          if (q <= 0 || q * q * v.a <= p) continue
          p = Math.max(near, q * q * v.a)
          ux = (i - v.x) / e
          uy = (j - v.y) / e
        }
        if (p > 0.015) lit.push([i + ux * p * 9, j + uy * p * 9, p, 0.5 + (i - (waves.at(-1)?.x ?? x)) / REACH / 1.5])
        else {
          g.moveTo(i + 1.1, j)
          g.arc(i, j, 1.1, 0, 6.3)
        }
      }
    g.fill()
    for (const [i, j, p, t] of lit) {
      const k = Math.min(1, p * 1.5)
      const c = colour(t).map((v, n) => Math.round(base[n] + ((dark ? v : v * 0.8) - base[n]) * k))
      g.fillStyle = `rgba(${c},${FAINT + (0.95 - FAINT) * k})`
      g.beginPath()
      g.arc(i, j, 1.1 + p * 2.6, 0, 6.3)
      g.fill()
    }
  }

  const size = () => {
    const w = pane.offsetWidth
    const h = pane.offsetHeight
    const d = Math.min(2, window.devicePixelRatio || 1) / px(1)
    if (!w || !h || (w === W && h === H && cv.width === Math.round(w * d))) return
    W = w
    H = h
    cv.width = Math.round(w * d)
    cv.height = Math.round(h * d)
    g.setTransform(d, 0, 0, d, 0, 0)
    draw(true)
  }

  const step = (at: number) => {
    const dt = Math.min(40, at - (last || at))
    last = at
    const e = 1 - 0.86 ** (dt / 16)
    x += (mx - x) * e
    y += (my - y) * e
    s += (want - s) * (1 - 0.9 ** (dt / 16))
    for (const v of waves) {
      v.r += dt * WAVE.speed
      v.a = WAVE.a * Math.max(0, 1 - v.r / WAVE.far) ** 1.4
    }
    waves = waves.filter((v) => v.a > 0.02)
    dim += (1 - 0.85 * Math.max(0, ...waves.map((v) => v.a / WAVE.a)) - dim) * (1 - 0.74 ** (dt / 16))
    const busy = waves.length > 0 || dim < 0.99 || Math.abs(want - s) > 0.01 || Math.hypot(mx - x, my - y) > 0.3
    if (!busy && !want) s = 0
    draw(false)
    raf = busy ? requestAnimationFrame(step) : 0
  }
  const go = () => {
    if (raf) return
    last = 0
    raf = requestAnimationFrame(step)
  }
  const at = (e: PointerEvent) => {
    const r = box(cv)
    return [px(e.clientX) - r.left, px(e.clientY) - r.top] as const
  }
  const leave = () => {
    if (!want && !s) return
    want = 0
    go()
  }
  const move = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || still()) return leave()
    ;[mx, my] = at(e)
    if (s < 0.02 && !want) [x, y] = [mx, my]
    want = (e.target as Element).closest?.(CALM) ? 0.35 : 1
    go()
  }
  const down = (e: PointerEvent) => {
    if (e.button || e.pointerType === 'touch' || still() || !empty(e, pane)) return
    const [a, b] = at(e)
    waves.push({ x: a, y: b, r: 0, a: WAVE.a })
    go()
  }

  const ro = new ResizeObserver(size)
  ro.observe(pane)
  size()
  pane.addEventListener('pointermove', move)
  pane.addEventListener('pointerleave', leave)
  pane.addEventListener('pointerdown', down)
  return () => {
    cancelAnimationFrame(raf)
    ro.disconnect()
    pane.removeEventListener('pointermove', move)
    pane.removeEventListener('pointerleave', leave)
    pane.removeEventListener('pointerdown', down)
  }
}

export function Dots({ dark }: { dark: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => run(ref.current!, dark), [dark])
  return <canvas ref={ref} className="dots" aria-hidden="true" />
}
