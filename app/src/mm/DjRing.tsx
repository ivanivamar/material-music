/**
 * The ring of the DJ button (Ivan, 1 Jan 2027, after Spotify's DJ). Off: a thin ring in the logo's colours. On: thicker,
 * and its top left loosens into two strands that wave, larger and quicker with the DJ's voice. The ring itself never
 * turns, and the wave fades away round it, so it has no start or end. Paused: a plain ring again, with its tint.
 * Under the mouse the ring fills a little, and when it is still it starts to wave, smaller than when the DJ plays.
 */
import { useEffect, useRef } from 'react'
import { introLevel } from '../dj/live'
import { isIntroId, playerStore } from '../state/player'
import { still } from './fx'

const TURN = Math.PI * 2
/** drawn on 60 × 60: the button is 44 of it */
const BOX = 60
/** the middle of the wave */
const AT = (-TURN * 3) / 8
const LOGO = { dark: ['#5b8dff', '#8f8bff', '#ff8fb8'], light: ['#2f62f0', '#7a63f2', '#ee5f97'] }
const RECAP = { dark: ['#ff937d', '#ffc3b4', '#ff5c36'], light: ['#e04a26', '#f2684a', '#ff937d'] }

/** how loud the DJ is right now, 0 to 1 */
function level() {
  const p = playerStore.get()
  const id = p.queue[p.index]
  return p.playing && isIntroId(id) ? introLevel(id) : 0
}

export function DjRing({ live, run, recap, theme }: { live: boolean; /** it waves */ run: boolean; recap: boolean; theme: 'dark' | 'light' }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const want = useRef({ live, run, recap, theme })
  const wake = useRef<() => void>(undefined)
  useEffect(() => {
    want.current = { live, run, recap, theme }
    wake.current?.()
  }, [live, run, recap, theme])
  useEffect(() => {
    const el = ref.current
    const g = el?.getContext('2d')
    if (!el || !g) return
    let raf = 0
    let was = 0
    let amp = 0
    /** the mouse is on the button, and how far the ring has answered to it */
    let hot = false
    let near = 0
    let lit = want.current.live ? 1 : 0
    let loud = 0
    let phase = 0
    const size = Math.round(BOX * Math.min(4, Math.max(2, window.devicePixelRatio * 1.1)))
    el.width = el.height = size

    const draw = (now: number) => {
      const w = want.current
      const calm = still()
      const dt = Math.min(50, now - (was || now)) / 1000
      was = now
      const k = calm ? 1 : 1 - Math.exp(-dt * 5)
      const to = w.run ? 1 : hot && !calm ? 0.6 : 0
      const on = w.live ? 1 : 0
      const by = hot ? 1 : 0
      amp += (to - amp) * k
      lit += (on - lit) * k
      near += (by - near) * (calm ? 1 : 1 - Math.exp(-dt * 9))
      if (Math.abs(by - near) < 0.004) near = by
      if (Math.abs(to - amp) < 0.004) amp = to
      if (Math.abs(on - lit) < 0.004) lit = on
      loud += ((w.run && !calm ? level() : 0) - loud) * 0.25
      phase += calm ? 0 : dt * (2.1 + loud * 4) * amp
      raf = ((w.run || hot) && !calm) || amp !== to || lit !== on || near !== by ? requestAnimationFrame(draw) : 0

      const c = (w.recap ? RECAP : LOGO)[w.theme]
      const tall = amp * (2.9 + loud * 1.9)
      g.setTransform(size / BOX, 0, 0, size / BOX, 0, 0)
      g.clearRect(0, 0, BOX, BOX)
      g.lineJoin = 'round'
      const line = (shift: number, by: number) => {
        g.beginPath()
        for (let i = 0; i < 180; i++) {
          const a = (TURN * i) / 180
          const d = a - AT
          const r = 20.7 + tall * by * ((1 + Math.cos(d)) / 2) ** 2.6 * Math.sin(3 * d - phase + shift)
          g[i ? 'lineTo' : 'moveTo'](30 + r * Math.cos(a), 30 + r * Math.sin(a))
        }
        g.closePath()
      }
      if (lit + near > 0) {
        line(0, 1)
        g.globalAlpha = 0.14 * Math.min(1, lit + near) + 0.1 * near * lit
        g.fillStyle = c[0]
        g.fill()
      }
      if (amp > 0.02) {
        line(2.3, 1.05)
        g.globalAlpha = Math.min(1, amp * 1.2)
        g.strokeStyle = c[2]
        g.lineWidth = 2
        g.stroke()
      }
      g.globalAlpha = 1
      const q = g.createConicGradient(-TURN / 4, 30, 30)
      q.addColorStop(0, c[0])
      q.addColorStop(0.28, c[1])
      q.addColorStop(0.52, c[2])
      q.addColorStop(0.76, c[1])
      q.addColorStop(1, c[0])
      line(0, 1)
      g.strokeStyle = q
      g.lineWidth = 2.1 + 0.4 * Math.max(lit, near)
      g.stroke()
    }
    wake.current = () => {
      if (raf) return
      was = 0
      raf = requestAnimationFrame(draw)
    }
    wake.current()
    const box = el.parentElement!
    const over = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      hot = e.type === 'pointerenter'
      wake.current?.()
    }
    box.addEventListener('pointerenter', over)
    box.addEventListener('pointerleave', over)
    return () => {
      box.removeEventListener('pointerenter', over)
      box.removeEventListener('pointerleave', over)
      cancelAnimationFrame(raf)
      wake.current = undefined
    }
  }, [])
  return <canvas ref={ref} className="djr" aria-hidden="true" />
}
