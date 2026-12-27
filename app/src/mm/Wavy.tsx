/**
 * Material's wavy progress, as a line or as a ring around a 44px button. The wave travels while something
 * runs, and goes flat when it is paused, near either end, or motion is reduced.
 */
import { useEffect, useRef } from 'react'
import { still } from './fx'

const TURN = Math.PI * 2

export function Wavy({ pct, run, ring, plain }: { pct: number; run: boolean; ring?: boolean; plain?: boolean }) {
  const ref = useRef<SVGSVGElement>(null)
  const want = useRef({ p: pct / 100, run })
  useEffect(() => {
    want.current = { p: Math.max(0, Math.min(1, pct / 100)), run }
  }, [pct, run])
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const [track, line] = [...el.children]
    let raf = 0
    let was = 0
    let q = want.current.p
    let amp = 0
    let phase = 0
    let drawn = ''
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw)
      const w = want.current
      const dt = Math.min(50, now - (was || now)) / 1000
      was = now
      const k = Math.min(1, dt * 5)
      const live = w.run && !still()
      q += (w.p - q) * k
      amp += ((live && q > 0.04 && q < 0.96 ? 1 : 0) - amp) * k
      if (live) phase += dt
      let d = ''
      let rest = ''
      if (ring) {
        const at = (th: number, r: number) => `${(22 + r * Math.sin(th)).toFixed(2)} ${(22 - r * Math.cos(th)).toFixed(2)}`
        const end = TURN * q
        const n = Math.max(1, Math.ceil(q * 120))
        for (let i = 0; i <= n; i++) {
          const th = (end * i) / n
          d += (i ? 'L' : 'M') + at(th, 19.5 + 1.3 * amp * Math.sin(th * 11 - phase * 4))
        }
        const [a, b] = [end + 0.36, TURN - 0.36]
        if (b > a) rest = `M${at(a, 19.5)}A19.5 19.5 0 ${b - a > Math.PI ? 1 : 0} 1 ${at(b, 19.5)}`
      } else {
        const wide = el.clientWidth
        const end = 2 + (wide - 4) * q
        for (let x = 2; ; x = Math.min(end, x + 1.5)) {
          d += `${d ? 'L' : 'M'}${x.toFixed(2)} ${(7 + 3 * amp * Math.sin(((x - phase * 26) * TURN) / 26)).toFixed(2)}`
          if (x >= end) break
        }
        if (end + 8 < wide - 2) rest = `M${(end + 8).toFixed(2)} 7H${wide - 2}`
      }
      if (d === drawn) return
      drawn = d
      line.setAttribute('d', d)
      track.setAttribute('d', rest)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [ring])
  return (
    <svg ref={ref} className={ring ? 'wavy upr' : plain ? 'wavy' : 'wavy ubar'} aria-hidden="true" {...(ring ? { width: 44, height: 44 } : null)} fill="none" strokeLinecap="round" strokeWidth={ring ? 3 : 4}>
      <path stroke="var(--ol)" />
      <path stroke="var(--blue)" />
    </svg>
  )
}
