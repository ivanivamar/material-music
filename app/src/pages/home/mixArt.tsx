/**
 * LeakCover, Discovery's cover (Nov 2026): diagonal film light-leak bands, colours changing every week. Grain.
 * The grain is an feTurbulence filter whose frequency follows the drawn size, so it stays about a pixel wide at any
 * size. The Day mix's picture is mm/DaySky.tsx.
 */
import { useId } from 'react'
import { hash } from '../../lib/mixing'

const S = 400

/**
 * Grain: fine noise added to the picture — a texture, not a veil (Ivan, Nov 9: the first version hid
 * the sun and the bands). About one CSS pixel per grain whatever the drawn size, low contrast.
 */
function Grain({ id, size, amount }: { id: string; size: number; amount: number }) {
  const freq = Math.min(1.4, Math.max(0.35, (1.1 * size) / S))
  return (
    <filter id={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency={freq} numOctaves={3} seed={5} stitchTiles="stitch" result="n" />
      <feColorMatrix in="n" type="matrix" values="1 0 0 0 0  1 0 0 0 0  1 0 0 0 0  0 0 0 0 1" result="g" />
      <feComposite in="SourceGraphic" in2="g" operator="arithmetic" k1={0} k2={1} k3={amount} k4={-amount / 2} />
    </filter>
  )
}

const stops = (list: [number, string, number][]) => list.map(([o, c, a], i) => <stop key={i} offset={o} stopColor={c} stopOpacity={a} />)

/* ── Discovery: light leak ──────────────────────────── */

/** Weekly colourways: base + four bands. */
const LEAKS: { base: string; bands: [string, string, string, string] }[] = [
  { base: '#1a1220', bands: ['#5b2a6e', '#e0566b', '#F39A7D', '#ffd39a'] },
  { base: '#0f1620', bands: ['#1f4f7a', '#3fa0b0', '#b9e0c8', '#f2e7b8'] },
  { base: '#16131f', bands: ['#3b2a6b', '#8f7bd6', '#e6a2c8', '#ffe1c2'] },
  { base: '#14170f', bands: ['#2f5a3a', '#9cc06a', '#f0d47a', '#fff0c8'] },
  { base: '#1c1010', bands: ['#7a2a2a', '#e06a3f', '#f7b267', '#fde7c0'] },
  { base: '#0e1418', bands: ['#24486b', '#c25a7c', '#f39a7d', '#f8e3c4'] },
]

const leakFor = (week: string) => LEAKS[hash(week) % LEAKS.length]

/** the colour a week's cover gives off */
export const leakTint = (week: string) => leakFor(week).bands[1]

export function LeakCover({ week, size, radius }: { week: string; size: number; radius: number }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const id = (n: string) => `lk${uid}${n}`
  const pal = leakFor(week)
  return (
    <svg className="mix-art-svg" viewBox={`0 0 ${S} ${S}`} width={size} height={size} style={{ borderRadius: radius, display: 'block' }} aria-hidden>
      <defs>
        <Grain id={id('gr')} size={size} amount={0.21} />
        <filter id={id('big')} x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="55" />
        </filter>
        <filter id={id('band')} x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="34" />
        </filter>
        <radialGradient id={id('vig')} cx="0.5" cy="0.5" r="0.75">
          {stops([
            [0, '#000', 0],
            [0.7, '#000', 0],
            [1, '#000', 0.4],
          ])}
        </radialGradient>
      </defs>
      <g filter={`url(#${id('gr')})`}>
        <rect width={S} height={S} fill={pal.base} />
        {pal.bands.map((col, i) => (
          <rect key={i} x={-80 + i * 110} y={-200} width={90 + i * 12} height={800} fill={col} opacity={0.85} transform="rotate(24 200 200)" filter={`url(#${id('band')})`} />
        ))}
        <circle cx={320} cy={60} r={120} fill="#fff6e8" opacity={0.25} filter={`url(#${id('big')})`} />
        <rect width={S} height={S} fill={`url(#${id('vig')})`} />
      </g>
    </svg>
  )
}
