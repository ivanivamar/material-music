/**
 * The Day mix's picture (30 Dec 2026, after Discovery's): one flat colour, one dark Material shape and the time of day in
 * two flat tones, no gradients. `DayDial` is the shape alone, for places that paint the ground themselves (Home).
 */
import { useMemo } from 'react'
import type { PartId } from '../lib/daymix'

export interface FlatLook {
  /** the ground, and the dark one: the shape and the words over the ground */
  bg: string
  dark: string
}
/** `light`: the lighter of the symbol's tones (the other is the ground); `shape`: points of the Material shape and how deep they are */
export const DAY_LOOK: Record<PartId, FlatLook & { light: string; shape: [number, number] }> = {
  early: { bg: '#ffb0a8', dark: '#45112f', light: '#ffe9bd', shape: [10, 0.045] },
  morning: { bg: '#93d2ff', dark: '#08315f', light: '#ffe07d', shape: [12, 0.035] },
  afternoon: { bg: '#ffc34d', dark: '#4b2003', light: '#fff4d2', shape: [6, 0.07] },
  evening: { bg: '#ff8f66', dark: '#4a0f3d', light: '#ffd9a0', shape: [14, 0.026] },
  night: { bg: '#86a2ff', dark: '#0d1652', light: '#f1f4ff', shape: [8, 0.045] },
  late: { bg: '#b49cf5', dark: '#120b33', light: '#ffe3c4', shape: [4, 0.13] },
}

const n2 = (v: number) => String(Math.round(v * 100) / 100)
const rad = (deg: number) => (deg * Math.PI) / 180

/** A circle whose edge goes in and out `n` times. */
export function shape(r: number, [n, a]: [number, number]) {
  const p = Array.from({ length: n * 14 }, (_, i) => {
    const t = (2 * Math.PI * i) / (n * 14)
    // four points stand on the corners, not on the sides
    const q = r * (1 + a * Math.cos(n * t + (n === 4 ? Math.PI : 0)))
    return [q * Math.cos(t), q * Math.sin(t)]
  })
  const mid = (u: number[], v: number[]) => `${n2((u[0] + v[0]) / 2)} ${n2((u[1] + v[1]) / 2)}`
  return `M${mid(p[p.length - 1], p[0])}${p.map((u, i) => `Q${n2(u[0])} ${n2(u[1])} ${mid(u, p[(i + 1) % p.length])}`).join('')}Z`
}

const bar = (x: number, y: number, w: number, h: number, c: string, turn = 0) => `<rect x="${n2(x - w / 2)}" y="${n2(y - h / 2)}" width="${n2(w)}" height="${n2(h)}" rx="${n2(Math.min(w, h) / 2)}" fill="${c}"${turn ? ` transform="rotate(${turn} ${n2(x)} ${n2(y)})"` : ''}/>`
const disc = (x: number, y: number, r: number, c: string) => `<circle cx="${n2(x)}" cy="${n2(y)}" r="${n2(r)}" fill="${c}"/>`
const half = (y: number, r: number, c: string, line: number) => `<path d="M${n2(-r)} ${n2(y)}A${n2(r)} ${n2(r)} 0 0 1 ${n2(r)} ${n2(y)}Z" fill="${c}" stroke="${c}" stroke-width="${n2(line)}" stroke-linejoin="round"/>`

/** The time of day, around 0 0 in a shape of radius R. */
function symbol(part: PartId, R: number): string {
  const { bg, dark, light } = DAY_LOOK[part]
  switch (part) {
    case 'early': {
      // half over the line, with its first light
      const y = R * 0.24
      const rays = [-72, -36, 0, 36, 72].map((q) => bar(Math.cos(rad(q - 90)) * R * 0.56, y + Math.sin(rad(q - 90)) * R * 0.56, R * 0.1, R * 0.2, bg, q)).join('')
      return half(y, R * 0.33, light, R * 0.05) + rays + bar(0, y + R * 0.17, R * 1.22, R * 0.1, bg)
    }
    case 'morning': {
      // a cloud in front of it
      const [x, y] = [R * -0.1, R * 0.2]
      const cloud = (e: number, c: string) => bar(x, y + R * 0.13, R * 0.98 + e * 2, R * 0.3 + e * 2, c) + disc(x - R * 0.16, y, R * 0.215 + e, c) + disc(x + R * 0.16, y - R * 0.08, R * 0.27 + e, c)
      return disc(R * 0.2, R * -0.2, R * 0.37, light) + cloud(R * 0.065, dark) + cloud(0, bg)
    }
    case 'afternoon':
      return Array.from({ length: 8 }, (_, i) => bar(Math.cos(rad(i * 45)) * R * 0.56, Math.sin(rad(i * 45)) * R * 0.56, R * 0.24, R * 0.115, bg, i * 45)).join('') + disc(0, 0, R * 0.34, light)
    case 'evening': {
      // going down behind the lines
      const r = R * 0.55
      const lines: [number, number][] = [
        [0.115, 0.115],
        [0.29, 0.1],
        [0.44, 0.075],
      ]
      return half(0, r, light, R * 0.03) + lines.map(([y, h]) => bar(0, y * R, 2 * Math.sqrt(r * r - (y * R) ** 2), h * R, bg)).join('')
    }
    case 'night':
      return disc(0, 0, R * 0.54, light) + disc(R * -0.2, R * -0.14, R * 0.135, bg) + disc(R * 0.17, R * 0.2, R * 0.17, bg) + disc(R * 0.21, R * -0.24, R * 0.075, bg) + disc(R * -0.17, R * 0.27, R * 0.06, bg)
    case 'late': {
      // a thin moon and one star
      const [x, y, r] = [R * -0.07, R * 0.04, R * 0.5]
      const [a, r2, e] = [rad(-38), r * 0.8, r * 0.52]
      const d = (r * r - r2 * r2 + e * e) / (2 * e)
      const h = Math.sqrt(r * r - d * d)
      const [mx, my] = [x + Math.cos(a) * d, y + Math.sin(a) * d]
      const p = (k: number) => `${n2(mx - k * Math.sin(a) * h)} ${n2(my + k * Math.cos(a) * h)}`
      const [u, v, s] = [x + Math.cos(a) * e + r2 * 0.12, y + Math.sin(a) * e - r2 * 0.02, R * 0.2]
      const k = s * 0.16
      const moon = `<path d="M${p(1)}A${n2(r)} ${n2(r)} 0 1 1 ${p(-1)}A${n2(r2)} ${n2(r2)} 0 1 0 ${p(1)}Z" fill="${light}" stroke="${light}" stroke-width="${n2(R * 0.03)}" stroke-linejoin="round"/>`
      return `${moon}<path d="M${n2(u)} ${n2(v - s)}Q${n2(u + k)} ${n2(v - k)} ${n2(u + s)} ${n2(v)}Q${n2(u + k)} ${n2(v + k)} ${n2(u)} ${n2(v + s)}Q${n2(u - k)} ${n2(v + k)} ${n2(u - s)} ${n2(v)}Q${n2(u - k)} ${n2(v - k)} ${n2(u)} ${n2(v - s)}Z" fill="${bg}"/>`
    }
  }
}

const drawn = new Map<PartId, string>()
function dial(part: PartId): string {
  let s = drawn.get(part)
  if (!s) drawn.set(part, (s = `<path d="${shape(37, DAY_LOOK[part].shape)}" fill="${DAY_LOOK[part].dark}"/>${symbol(part, 37)}`))
  return s
}

/** The shape without its ground, up to its own edges. */
export function DayDial({ part }: { part: PartId }) {
  const inside = useMemo(() => dial(part), [part])
  return <svg viewBox="-40 -40 80 80" aria-hidden="true" dangerouslySetInnerHTML={{ __html: inside }} />
}

/** The whole square picture, a cover like any other. */
export function DaySky({ part }: { part: PartId }) {
  const inside = useMemo(() => dial(part), [part])
  return (
    <span className="mm-drawn" style={{ background: DAY_LOOK[part].bg }}>
      <svg viewBox="-50 -50 100 100" aria-hidden="true" dangerouslySetInnerHTML={{ __html: inside }} />
    </span>
  )
}
