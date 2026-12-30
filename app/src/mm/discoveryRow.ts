/**
 * Discovery's page, what moves in it: the row of covers, round and round, and the light behind them.
 * `at` is where the row is (2.5 is between the third and the fourth cover), `to` where it is going. React draws the
 * covers; this only places them, and paints the light in one tiny canvas that the stylesheet stretches over the page
 * (a blur of that size would be far too slow).
 */
import { px } from '../design/scale'
import { fetchDzImage } from '../lib/deezer'
import { still } from './fx'

export interface RowSource {
  /** the cover of each song, null = none */
  covers: () => (string | null)[]
  /** Discovery is what plays: the light moves */
  playing: () => boolean
  light: () => boolean
  /** another song is in the middle now (it changes while the row moves) */
  onMid: (i: number) => void
  /** he moved to a song */
  onGo: (i: number) => void
}
export interface Row {
  /** Move by `d` songs, the way his finger would. */
  step: (d: number) => void
  /** Go to song `i` the short way, without telling anyone (the player changed). */
  follow: (i: number) => void
  /** Be at song `i` at once. */
  put: (i: number) => void
  /** Song `i` as seen from the middle: -1 is the one at its left. */
  from: (i: number) => number
  /** A drag has just ended: the click that comes with it isn't a press. */
  dragged: () => boolean
  /** The playing state or the theme changed. */
  wake: () => void
  destroy: () => void
}

const SCALE = { phone: [1, 0.8, 0.64, 0.5], desk: [1, 0.66, 0.47, 0.34] }
const OPACITY = [1, 0.62, 0.34, 0.12]

/* ── The light of a cover ───────────────────────────── */

const lights = new Map<string, HTMLCanvasElement | 'loading'>()
const square = (n: number) => {
  const c = document.createElement('canvas')
  c.width = c.height = n
  return c
}
const picture = (src: string) =>
  new Promise<HTMLImageElement>((ok, no) => {
    const im = new Image()
    im.onload = () => ok(im)
    im.onerror = no
    im.src = src
  })

/** How bright a picture is, 0 to 1. */
function brightness(c: HTMLCanvasElement): number {
  const p = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height).data
  let s = 0
  for (let i = 0; i < p.length; i += 4) s += 0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2]
  return s / ((p.length / 4) * 255)
}

/** A cover's colours in a small blurred patch that fades out to its edges, about as bright for every cover. */
async function makeLight(src: string, light: boolean): Promise<HTMLCanvasElement> {
  const small = square(48)
  const s = small.getContext('2d', { willReadFrequently: true })!
  let mean = 0.3
  // Deezer's pictures can be shown but not read; through the app's own server they can
  const blob = await fetchDzImage(src).catch(() => null)
  if (blob) {
    const url = URL.createObjectURL(blob)
    try {
      s.drawImage(await picture(url), 0, 0, 48, 48)
      mean = brightness(small)
    } finally {
      URL.revokeObjectURL(url)
    }
  } else s.drawImage(await picture(src), 0, 0, 48, 48)
  const out = square(64)
  const c = out.getContext('2d')!
  const gain = Math.min(light ? 5 : 3.4, Math.max(0.6, (light ? 0.78 : 0.36) / (mean + 0.02)))
  c.filter = `blur(7px) saturate(1.7) brightness(${gain.toFixed(2)})`
  c.drawImage(small, -14, -14, 92, 92)
  c.filter = 'none'
  if (light) {
    c.globalAlpha = 0.5
    c.fillStyle = '#fff'
    c.fillRect(0, 0, 64, 64)
    c.globalAlpha = 1
  }
  c.globalCompositeOperation = 'destination-in'
  c.fillStyle = fadeOut(c, 32, 32, 32, [1, 0.85, 0.3], [0, 0.35, 0.7])
  c.fillRect(0, 0, 64, 64)
  return out
}
function fadeOut(c: CanvasRenderingContext2D, x: number, y: number, r: number, alpha: number[], at: number[]) {
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  alpha.forEach((a, i) => g.addColorStop(at[i], `rgba(0,0,0,${a})`))
  g.addColorStop(1, 'transparent')
  return g
}

/* ── The row ────────────────────────────────────────── */

export function installRow(el: HTMLElement, src: RowSource): Row {
  const strip = el.querySelector<HTMLElement>('.dss')!
  const canvas = el.querySelector<HTMLCanvasElement>('.dsg')!
  let at = 0
  let to = 0
  let mid = -1
  let raf = 0
  let drag: { x: number; from: number; v: number; on: boolean } | null = null
  let dropped = 0
  let gone = false

  const count = () => src.covers().length || 1
  const wrap = (x: number) => ((x % count()) + count()) % count()
  /** how far song `i` is from the middle, the short way */
  const away = (i: number, p = at) => {
    const d = wrap(i - p)
    return d > count() / 2 ? d - count() : d
  }

  function draw() {
    const w = el.offsetWidth
    const slides = strip.querySelectorAll<HTMLElement>('.dsc')
    if (!w || !slides.length) return
    const phone = w < 600
    const size = slides[0].offsetWidth
    const gap = phone ? 14 : 44
    const scale = phone ? SCALE.phone : SCALE.desk
    const x = [0]
    for (let i = 1; i < 4; i++) x[i] = x[i - 1] + (size * (scale[i - 1] + scale[i])) / 2 + gap * (i === 1 ? 1 : 0.8)
    const mix = (t: number[], a: number) => {
      const i = Math.min(2, Math.floor(a))
      return t[i] + (t[i + 1] - t[i]) * Math.min(1, a - i)
    }
    slides.forEach((slide, i) => {
      const d = away(i)
      const a = Math.abs(d)
      const s = slide.style
      if (a >= 3.6) return void (s.visibility = 'hidden')
      const near = Math.min(3, a)
      s.visibility = 'visible'
      s.transform = `translateX(${(Math.sign(d) * (a > 3 ? x[3] + (a - 3) * size * 0.3 : mix(x, a))).toFixed(1)}px) scale(${mix(scale, near).toFixed(4)})`
      s.opacity = (mix(OPACITY, near) * Math.min(1, Math.max(0, (3.6 - a) / 0.6))).toFixed(3)
      s.zIndex = String(9 - Math.round(a))
    })
    paint()
    const m = wrap(Math.round(at))
    if (m !== mid) src.onMid((mid = m))
  }

  /* the light: two patches of the cover's colours turning against each other, and all of it wandering. `clock` runs while Discovery plays and slows down to a stop */
  let clock = 0
  let speed = 0
  let tick = 0
  function light(cover: string): HTMLCanvasElement | null {
    const l = src.light()
    const key = `${cover}${l ? '|light' : ''}`
    const hit = lights.get(key)
    if (hit) return hit === 'loading' ? null : hit
    lights.set(key, 'loading')
    makeLight(cover, l).then(
      (c) => (lights.set(key, c), !gone && paint()),
      () => {}, // no picture: it stays dark
    )
    return null
  }
  function paint() {
    const c = canvas.getContext('2d')
    const W = el.offsetWidth
    if (!c || !W) return
    const { sin, cos } = Math
    const phone = W < 600
    const w = phone ? 48 : 72
    const h = Math.round((w * el.offsetHeight) / W)
    const z = Math.max(w, h) * 1.45
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    c.globalCompositeOperation = 'source-over'
    c.globalAlpha = 1
    c.clearRect(0, 0, w, h)
    // on white, adding the two up would wash their colour out
    if (!src.light()) c.globalCompositeOperation = 'lighter'
    const patches = [
      [0.95, clock * 0.34, sin(clock * 0.43) * 0.2, cos(clock * 0.31) * 0.16],
      [0.85, 2.2 - clock * 0.27, cos(clock * 0.37 + 1) * 0.26, sin(clock * 0.49 + 2) * 0.2],
    ]
    src.covers().forEach((cover, i) => {
      const d = away(i)
      const near = 1 - Math.abs(d)
      const pic = near > 0 && cover ? light(cover) : null
      if (!pic) return
      for (const [alpha, turn, x, y] of patches) {
        c.globalAlpha = near * alpha
        c.save()
        c.translate(w / 2 + d * 7 + x * w, h * 0.46 + y * h)
        c.rotate(turn)
        c.drawImage(pic, -z / 2, -z / 2, z, z)
        c.restore()
      }
    })
    // the edges of the page stay black (white in light)
    c.globalAlpha = 1
    c.globalCompositeOperation = 'destination-in'
    c.save()
    c.translate(w * (0.5 + 0.13 * sin(clock * 0.41)), h * (0.46 + 0.1 * sin(clock * 0.29 + 1.1)))
    c.rotate(0.35 * sin(clock * 0.23))
    c.scale(1 + 0.12 * sin(clock * 0.53), (h / w) * (phone ? 0.92 : 1.06) * (1 + 0.12 * cos(clock * 0.47)))
    c.fillStyle = fadeOut(c, 0, 0, w * (phone ? 0.72 : 0.56), [1, 0.86, 0.36], [0, 0.3, 0.62])
    const far = 3 * (w + h)
    c.fillRect(-far, -far, 2 * far, 2 * far)
    c.restore()
  }
  function wake() {
    paint()
    if (tick || still()) return
    let last = 0
    const run = (now: number) => {
      tick = 0
      const on = src.playing()
      // thirty times a second is plenty for a light this slow
      if (!last || now - last >= 30) {
        const dt = last ? Math.min(0.1, (now - last) / 1000) : 0
        last = now
        speed += ((on ? 1 : 0) - speed) * Math.min(1, dt * 1.8)
        clock += dt * speed
        paint()
      }
      if (on || speed > 0.01) tick = requestAnimationFrame(run)
    }
    tick = requestAnimationFrame(run)
  }

  function slide(target: number) {
    to = target
    cancelAnimationFrame(raf)
    if (still()) {
      at = to
      return draw()
    }
    const from = at
    const time = 480 + 60 * Math.min(4, Math.abs(to - from))
    const began = performance.now()
    const run = (now: number) => {
      const t = Math.max(0, Math.min(1, (now - began) / time))
      at = from + (to - from) * (1 - (1 - t) ** 4)
      draw()
      if (t < 1) raf = requestAnimationFrame(run)
    }
    raf = requestAnimationFrame(run)
  }
  function go(target: number) {
    slide(target)
    src.onGo(wrap(target))
  }

  const down = (e: PointerEvent) => {
    if (!e.button && e.isPrimary) drag = { x: e.clientX, from: at, v: 0, on: false }
  }
  const move = (e: PointerEvent) => {
    if (!drag || !e.isPrimary) return
    const dx = px(e.clientX - drag.x)
    if (!drag.on && Math.abs(dx) < 7) return
    drag.on = true
    cancelAnimationFrame(raf)
    const p = drag.from - dx / (el.offsetWidth < 600 ? 250 : 400)
    drag.v = (p - at) * 0.5 + drag.v * 0.5
    at = p
    draw()
  }
  const up = (e: PointerEvent) => {
    const d = drag
    if (!d || !e.isPrimary) return
    drag = null
    if (!d.on) return
    dropped = performance.now()
    const start = Math.round(d.from)
    go(Math.round(Math.max(start - 2, Math.min(start + 2, at + (Math.abs(d.v) > 0.012 ? Math.sign(d.v) * 0.5 : 0)))))
  }
  let turned = 0
  let sum = 0
  const wheel = (e: WheelEvent) => {
    e.preventDefault()
    const now = performance.now()
    if (now - turned < 330) return
    sum += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
    if (Math.abs(sum) <= 24) return
    go(to + Math.sign(sum))
    sum = 0
    turned = now
  }
  const size = new ResizeObserver(draw)
  size.observe(el)
  strip.addEventListener('pointerdown', down)
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', up)
  el.addEventListener('wheel', wheel, { passive: false })

  return {
    step: (d) => go(to + d),
    follow: (i) => {
      const d = away(i, to)
      if (!drag && d) slide(to + d)
    },
    put: (i) => {
      cancelAnimationFrame(raf)
      at = to = i
      mid = -1
      draw()
    },
    from: (i) => Math.round(away(i, to)),
    dragged: () => performance.now() - dropped < 60,
    wake,
    destroy: () => {
      gone = true
      size.disconnect()
      cancelAnimationFrame(raf)
      cancelAnimationFrame(tick)
      strip.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      el.removeEventListener('wheel', wheel)
    },
  }
}
