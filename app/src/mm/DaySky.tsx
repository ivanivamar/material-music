/**
 * The Day mix's picture (28 Dec 2026): one sky over one sea, and the light changes with the part of the day.
 * The sun is a Material shape with soft copies of itself around it; the horizon, the waves and the reflection are the
 * app's wavy line. It is drawn for the size it is shown at, never cropped, and with a title over it (`titled`, Home)
 * the water starts where the title does, so the words are always on the dark part.
 */
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { px } from '../design/scale'
import type { PartId } from '../lib/daymix'

interface Sky {
  sky: string[]
  sea: string[]
  body: string[]
  glow: string
  halo: string
  rim: string
  /** points of the sun's shape and how deep they are */
  lobes: number[]
  /** where the sun or the moon is: along the sky, and above the horizon in its own radii */
  x: number
  up: number
  r: number
  /** height of the waves */
  amp: number
  stars?: number
  crescent?: boolean
  clouds?: boolean
}

const SKY: Record<PartId, Sky> = {
  early: { sky: ['#2b3b8f', '#7d6fc4', '#f19bb0', '#ffd0a6'], sea: ['#c06f9e', '#7f579f', '#4a4391', '#20265e'], body: ['#fff6dc', '#ffb27a'], glow: '#ffd9a0', halo: '#ffe0b0', rim: '#ffe3bd', lobes: [14, 0.035], x: 0.7, up: 0.12, r: 0.27, amp: 0.55 },
  morning: { sky: ['#1f7fe0', '#58adf5', '#a9dbff', '#e9f7ff'], sea: ['#6cc0ee', '#2f8fd6', '#1663ad', '#0b3c78'], body: ['#fffdf0', '#ffe38a'], glow: '#ffffff', halo: '#fff6cf', rim: '#ffffff', lobes: [12, 0.05], x: 0.65, up: 1.5, r: 0.19, amp: 0.8, clouds: true },
  afternoon: { sky: ['#f08a24', '#ffb03b', '#ffd46b', '#fff0b8'], sea: ['#3bb9a2', '#1a9a94', '#0f7480', '#0a4757'], body: ['#ffffff', '#fff0a8'], glow: '#fff7d6', halo: '#fff6c8', rim: '#fff3c4', lobes: [8, 0.1], x: 0.7, up: 1.65, r: 0.185, amp: 1 },
  evening: { sky: ['#3a1e78', '#a02f8c', '#f2506a', '#ff9a4d'], sea: ['#d8466f', '#8a2f86', '#4d2273', '#24124c'], body: ['#ffe9a8', '#ff6a4a'], glow: '#ffb066', halo: '#ffb27a', rim: '#ffc48a', lobes: [16, 0.028], x: 0.74, up: 0.22, r: 0.35, amp: 1.1 },
  night: { sky: ['#0a1240', '#18277a', '#2f4bb8', '#6f8df0'], sea: ['#3f5fd0', '#233a9a', '#131f63', '#090f38'], body: ['#ffffff', '#c4d2ff'], glow: '#a9c0ff', halo: '#b9caff', rim: '#dbe5ff', lobes: [1, 0], x: 0.68, up: 1.3, r: 0.21, amp: 0.75, stars: 26 },
  late: { sky: ['#05060f', '#0e1030', '#231f5c', '#4a3a8c'], sea: ['#33297a', '#1c1a52', '#100f34', '#07071b'], body: ['#f4edff', '#b9a6ff'], glow: '#8f7be0', halo: '#a590f5', rim: '#c9baff', lobes: [1, 0], x: 0.8, up: 1.7, r: 0.17, amp: 0.35, stars: 60, crescent: true },
}

const n1 = (v: number) => String(Math.round(v * 10) / 10)
const TAU = Math.PI * 2

/** A circle whose edge goes in and out `n` times. */
function shape(cx: number, cy: number, r: number, n = 1, a = 0) {
  if (!a) return `M${n1(cx - r)} ${n1(cy)}a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(2 * r).toFixed(2)} 0a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(-2 * r).toFixed(2)} 0Z`
  const p = Array.from({ length: n * 14 }, (_, i) => {
    const t = (TAU * i) / (n * 14)
    const q = r * (1 + a * Math.cos(n * t))
    return [cx + q * Math.cos(t), cy + q * Math.sin(t)]
  })
  const mid = (u: number[], v: number[]) => `${n1((u[0] + v[0]) / 2)} ${n1((u[1] + v[1]) / 2)}`
  return `M${mid(p[p.length - 1], p[0])}${p.map((u, i) => `Q${n1(u[0])} ${n1(u[1])} ${mid(u, p[(i + 1) % p.length])}`).join('')}Z`
}

/** The wavy line from x0 to x1. */
function wave(x0: number, x1: number, y: number, a: number, len: number, ph: number) {
  const f = (x: number) => y + a * Math.sin((TAU * x) / len + ph)
  const g = (x: number) => ((a * TAU) / len) * Math.cos((TAU * x) / len + ph)
  let d = `M${n1(x0)} ${n1(f(x0))}`
  for (let x = x0; x < x1 - 0.01; ) {
    const e = Math.min(x1, x + len / 4)
    const h = (e - x) / 3
    d += `C${n1(x + h)} ${n1(f(x) + h * g(x))} ${n1(e - h)} ${n1(f(e) - h * g(e))} ${n1(e)} ${n1(f(e))}`
    x = e
  }
  return d
}

function rng(seed: number) {
  let s = seed
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
}

interface Size {
  w: number
  h: number
  /** the title over it: where it starts from the top, and where it ends at the right */
  title?: { top: number; right: number }
}

/** The picture's inside, as SVG. Everything in it is made here. */
function draw(part: PartId, I: string, { w, h, title }: Size): string {
  const p = SKY[part]
  const small = h < 90
  const u = Math.min(h, w * 0.72)
  const H = h * (title ? Math.min(0.6, Math.max(0.36, (title.top - 6) / h)) : 0.62)
  const high = p.up > 1
  let r = p.r * u * (title ? 1 : 1.06) * (small ? 1.25 : 1)
  // little sky left over a long title: the sun gets smaller, not cut
  r = Math.min(r, high ? H * 0.41 : (H * 0.88) / (1 + p.up))
  const cx = Math.min(Math.max(w * (w > h * 1.2 ? p.x : 0.5 + (p.x - 0.5) * 0.62), r * 1.15), w - r * 1.15)
  const cy = high ? Math.max(Math.min(H - p.up * r, small ? H - r * 1.1 : H), r * (1.1 + p.lobes[1])) : H - p.up * r
  const stop = (o: number, c: string, a = 1) => `<stop offset="${o}" stop-color="${c}"${a < 1 ? ` stop-opacity="${a}"` : ''}/>`
  const down = (id: string, y0: number, y1: number, s: string) => `<linearGradient id="${I}${id}" x1="0" y1="${n1(y0)}" x2="0" y2="${n1(y1)}" gradientUnits="userSpaceOnUse">${s}</linearGradient>`
  const round = (id: string, y: number, R: number, s: string) => `<radialGradient id="${I}${id}" cx="${n1(cx)}" cy="${n1(y)}" r="${n1(R)}" gradientUnits="userSpaceOnUse">${s}</radialGradient>`
  const all = `width="${n1(w)}" height="${n1(h)}"`
  let defs =
    down('s', 0, H, [0, 0.38, 0.76, 1].map((o, i) => stop(o, p.sky[i])).join('')) +
    round('g', cy, r * 3.4, stop(0, p.glow, 0.95) + stop(0.3, p.glow, 0.62) + stop(0.6, p.glow, 0.2) + stop(1, p.glow, 0)) +
    down('b', cy - r, cy + r, stop(0, p.body[0]) + stop(1, p.body[1])) +
    `<clipPath id="${I}c"><rect width="${n1(w)}" height="${n1(H + h * 0.05)}"/></clipPath>`
  let out = `<rect ${all} fill="url(#${I}s)"/>`

  if (p.stars && !small) {
    const next = rng(77)
    const many = p.stars * (w / h) ** 0.7
    for (let i = 0; i < many; ) {
      const x = next() * w
      const y = next() * H * 0.86
      const z = next()
      if (Math.hypot(x - cx, y - cy) < r * 1.7) {
        if (next() < 0.02) i++
        continue
      }
      i++
      const s = u * 0.02
      out +=
        z > 0.88
          ? `<path d="M${n1(x)} ${n1(y - s)}Q${n1(x)} ${n1(y)} ${n1(x + s)} ${n1(y)}Q${n1(x)} ${n1(y)} ${n1(x)} ${n1(y + s)}Q${n1(x)} ${n1(y)} ${n1(x - s)} ${n1(y)}Q${n1(x)} ${n1(y)} ${n1(x)} ${n1(y - s)}Z" fill="#fff" opacity=".9"/>`
          : `<circle cx="${n1(x)}" cy="${n1(y)}" r="${(u * (0.0022 + 0.0022 * z)).toFixed(2)}" fill="#fff" opacity="${(0.35 + 0.5 * z).toFixed(2)}"/>`
    }
  }

  out += `<g clip-path="url(#${I}c)"><rect ${all} fill="url(#${I}g)"/>`
  const [n, a] = p.lobes
  if (p.crescent) {
    defs += `<mask id="${I}m"><path d="${shape(cx, cy, r)}" fill="#fff"/><path d="${shape(cx - r * 0.42, cy - r * 0.26, r * 0.9)}" fill="#000"/></mask>`
    out += `<path d="${shape(cx, cy, r * 1.5)}" fill="${p.halo}" opacity=".1"/><path d="${shape(cx, cy, r)}" fill="${p.halo}" opacity=".16"/><rect ${all} fill="url(#${I}b)" mask="url(#${I}m)"/>`
  } else {
    out += `<path d="${shape(cx, cy, r * 2.05, n, a)}" fill="${p.halo}" opacity=".13"/><path d="${shape(cx, cy, r * 1.5, n, a)}" fill="${p.halo}" opacity=".24"/><path d="${shape(cx, cy, r, n, a)}" fill="url(#${I}b)"/>`
  }
  out += '</g>'
  if (p.clouds && !small) {
    const t = u * 0.065
    for (const [x, y, l, o] of [
      [0.1, 0.34, 0.17, 0.8],
      [0.15, 0.45, 0.2, 0.5],
      [0.8, 0.2, 0.15, 0.7],
      [0.76, 0.3, 0.12, 0.45],
    ])
      out += `<rect x="${n1(x * w)}" y="${n1(y * H * 1.15)}" width="${n1(l * w)}" height="${n1(t)}" rx="${n1(t / 2)}" fill="#fff" opacity="${o}"/>`
  }

  // the sea: four waves, each nearer, wider and darker
  const A = p.amp * u * 0.016
  for (let i = 0; i < 4; i++) {
    const y = H + (h - H) * [0, 0.2, 0.46, 0.74][i]
    const aa = A * [0.75, 1.15, 1.6, 2][i]
    const line = wave(0, w, y, aa, u * 0.34 * [0.62, 0.9, 1.25, 1.6][i], [0, 1.9, 0.7, 3.1][i])
    defs += down(`w${i}`, y - aa, y + (h - H) * 0.42, stop(0, p.sea[i]) + stop(1, p.sea[Math.min(3, i + 1)])) + round(`r${i}`, y, r * [3, 2.6, 2.2, 1.8][i], stop(0, p.rim, [0.95, 0.7, 0.4, 0.22][i]) + stop(1, p.rim, 0))
    out += `<path d="${line}V${n1(h)}H0Z" fill="url(#${I}w${i})"/><path d="${line}" fill="none" stroke="url(#${I}r${i})" stroke-width="${n1(Math.max(1, u * 0.006))}"/>`
    if (small || i > (title ? 1 : 2)) continue
    for (let j = 0; j < (title || !i ? 1 : 2); j++) {
      const half = r * [0.95, 0.72, 0.5][i] * (1 - j * 0.4)
      const x = cx + (-1) ** (i + j) * r * 0.14 * (i + j)
      // never through the title
      if (title && x - half < title.right + 8) continue
      out += `<path d="${wave(x - half, x + half, y + (h - H) * ([0.1, 0.075, 0.09][i] + j * 0.085), Math.max(1.1, A * 0.55), u * 0.34 * 0.36, i + j)}" fill="none" stroke="${p.rim}" stroke-opacity="${[0.8, 0.5, 0.3][i]}" stroke-width="${n1(u * 0.0125)}" stroke-linecap="round"/>`
    }
  }
  if (title) {
    const deep = p.sea[3]
    defs += down('k', H, h, stop(0, deep, 0) + stop(0.27, deep, 0.4) + stop(1, deep, 0.8))
    out += `<rect y="${n1(H)}" width="${n1(w)}" height="${n1(h - H)}" fill="url(#${I}k)"/>`
  }
  return `<defs>${defs}</defs>${out}`
}

export function DaySky({ part, titled }: { part: PartId; titled?: boolean }) {
  const I = `ds${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const at = useRef<HTMLSpanElement>(null)
  const [size, setSize] = useState<Size | null>(null)
  useLayoutEffect(() => {
    const el = at.current!
    const words = titled ? el.closest('.cov')?.querySelector<HTMLElement>('.htx b') : null
    const measure = () => {
      const w = el.offsetWidth
      const h = el.offsetHeight
      if (!w || !h) return
      let title: Size['title']
      if (words) {
        const o = el.getBoundingClientRect()
        const range = document.createRange()
        range.selectNodeContents(words)
        title = { top: Math.round(px(words.getBoundingClientRect().top - o.top)), right: Math.round(px(range.getBoundingClientRect().right - o.left)) }
      }
      setSize((s) => (s && s.w === w && s.h === h && s.title?.top === title?.top && s.title?.right === title?.right ? s : { w, h, title }))
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    if (words) watch.observe(words)
    return () => watch.disconnect()
  }, [titled, part])
  const inside = useMemo(() => (size ? draw(part, I, size) : ''), [part, I, size])
  return (
    <span ref={at} className="mm-drawn">
      {size && <svg viewBox={`0 0 ${size.w} ${size.h}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: inside }} />}
    </span>
  )
}
