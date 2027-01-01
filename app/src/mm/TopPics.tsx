/**
 * The pictures of the playlist of the month and of the year (1 Jan 2027, chosen by Ivan): the Day mix's style, one flat
 * colour, one dark Material shape and one symbol in two flat tones. Each month has its own, the year always the trophy.
 * `TopDial` is the shape alone, for places that paint the ground themselves (Home).
 */
import { useMemo } from 'react'
import type { TopList } from '../lib/topLists'
import { shape, type FlatLook } from './DaySky'

interface Drawn extends FlatLook {
  /** the lighter of the symbol's tones; the other is the ground */
  light: string
  /** the colour it gives off on its page (oklch) */
  hue: number
  /** drawn on 100 × 100 */
  symbol: (c: FlatLook & { light: string }) => string
}

const MONTH: Drawn[] = [
  // January
  { bg: '#f1dcae', dark: '#38240a', light: '#fdfaf4', hue: 86, symbol: ({ bg: g, light: l }) => `<path d="M62 47h3.5a7.5 7.5 0 0 1 0 15H62" fill="none" stroke="${g}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M33 42H61a3 3 0 0 1 3 3V60a13 13 0 0 1-13 13H43A13 13 0 0 1 30 60V45a3 3 0 0 1 3-3Z" fill="${l}"/><path d="M41 34c-3-3.5 3-5.5 0-9.5" fill="none" stroke="${g}" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M53 34c-3-3.5 3-5.5 0-9.5" fill="none" stroke="${g}" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/>` },
  // February
  { bg: '#e3a9f7', dark: '#380e47', light: '#fbf4fe', hue: 317, symbol: ({ bg: g, dark: k, light: l }) => `<path d="M50 41C44 35.5 33 33.5 24.5 37.5C23 51 30 64.5 39.5 64.5C45.5 64.5 46.5 58.5 50 58.5C53.5 58.5 54.5 64.5 60.5 64.5C70 64.5 77 51 75.5 37.5C67 33.5 56 35.5 50 41Z" fill="${l}"/><path d="M32.5 48.5C36 44.5 42 45.5 44 51.5C39.5 54 34.5 53 32.5 48.5Z" fill="${k}"/><path d="M67.5 48.5C64 44.5 58 45.5 56 51.5C60.5 54 65.5 53 67.5 48.5Z" fill="${k}"/><circle cx="50" cy="31" r="4.6" fill="${g}"/><circle cx="39.5" cy="29" r="3.4" fill="${g}"/><circle cx="60.5" cy="29" r="3.4" fill="${g}"/>` },
  // March
  { bg: '#b2df87', dark: '#1d3a0b', light: '#f5fbef', hue: 131, symbol: ({ bg: g, light: l }) => `<path d="M50 74V47" fill="none" stroke="${g}" stroke-width="5.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M50 52C34 53 27 44 26.5 31.5C41 30.5 50 37 50 52Z" fill="${l}"/><path d="M50 46C50 33 57.5 26.5 72 27C72.5 39 64.5 47 50 46Z" fill="${g}"/>` },
  // April
  { bg: '#8ccff3', dark: '#07304a', light: '#f0f9fd', hue: 233, symbol: ({ bg: g, light: l }) => `<path d="M50 48V68a5.5 5.5 0 0 1-11 0" fill="none" stroke="${g}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M24 50a26 25 0 0 1 52 0c-3.5-4.5-9.5-4.5-13 0c-3.5-4.5-9.5-4.5-13 0c-3.5-4.5-9.5-4.5-13 0c-3.5-4.5-9.5-4.5-13 0Z" fill="${l}"/><path d="M50 24.5V23" fill="none" stroke="${g}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>` },
  // May
  { bg: '#ffa8cd', dark: '#4d0b2d', light: '#fff4f8', hue: 353, symbol: ({ bg: g, light: l }) => `<circle cx="50" cy="34.5" r="11" fill="${l}"/><circle cx="64.7" cy="45.2" r="11" fill="${l}"/><circle cx="59.1" cy="62.5" r="11" fill="${l}"/><circle cx="40.9" cy="62.5" r="11" fill="${l}"/><circle cx="35.3" cy="45.2" r="11" fill="${l}"/><circle cx="50" cy="50" r="10" fill="${l}"/><circle cx="50" cy="50" r="7.6" fill="${g}"/>` },
  // June
  { bg: '#d2e36c', dark: '#313905', light: '#f9fbec', hue: 116, symbol: ({ bg: g, light: l }) => `<path d="M38 57C39 44 47 33 60 27C60 38 62 46 63.5 54" fill="none" stroke="${g}" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M60 27C51 20.5 41 22 36 29C44 34.5 54 34 60 27Z" fill="${g}"/><circle cx="37" cy="63" r="11" fill="${l}"/><circle cx="64" cy="62" r="11" fill="${l}"/>` },
  // July
  { bg: '#ffd560', dark: '#3d2a00', light: '#fffaea', hue: 89, symbol: ({ bg: g, light: l }) => `<path d="M50 64V76" fill="none" stroke="${g}" stroke-width="6.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M50 23a15 15 0 0 1 15 15V61a4 4 0 0 1-4 4H39a4 4 0 0 1-4-4V38a15 15 0 0 1 15-15Z" fill="${l}"/><path d="M44.5 39V53M55.5 39V53" fill="none" stroke="${g}" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/>` },
  // August
  { bg: '#85dd9c', dark: '#083a1e', light: '#effbf2', hue: 151, symbol: ({ bg: g, dark: k, light: l }) => `<g transform="translate(0 -4)"><path d="M21.5 40H78.5a28.5 29 0 0 1-57 0Z" fill="${g}"/><path d="M28.5 40H71.5a21.5 21.5 0 0 1-43 0Z" fill="${l}"/><ellipse cx="41" cy="46.5" rx="1.9" ry="2.9" fill="${k}"/><ellipse cx="50" cy="52" rx="1.9" ry="2.9" fill="${k}"/><ellipse cx="59" cy="46.5" rx="1.9" ry="2.9" fill="${k}"/></g>` },
  // September
  { bg: '#c2acff', dark: '#25104f', light: '#f7f4ff', hue: 296, symbol: ({ bg: g, light: l }) => `<path d="M50 36V25" fill="none" stroke="${g}" stroke-width="4.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M51.5 32C54 23 62 20.5 70 23.5C68.5 32 60 36.5 51.5 32Z" fill="${g}"/><circle cx="36" cy="42" r="6.6" fill="${l}"/><circle cx="50" cy="42" r="6.6" fill="${l}"/><circle cx="64" cy="42" r="6.6" fill="${l}"/><circle cx="43" cy="54" r="6.6" fill="${l}"/><circle cx="57" cy="54" r="6.6" fill="${l}"/><circle cx="50" cy="66" r="6.6" fill="${l}"/>` },
  // October
  { bg: '#ffb45f', dark: '#452100', light: '#fff5ea', hue: 67, symbol: ({ bg: g, light: l }) => `<g transform="translate(50 50) scale(1.12) translate(-50 -48.5)"><path d="M45.5 41.5C47 36 46.5 31.5 43.5 28.5L50.5 25C54 29.5 54.5 35.5 54.5 41.5Z" fill="${l}" stroke="${l}" stroke-width="2.4" stroke-linejoin="round"/><ellipse cx="33.5" cy="55" rx="11.5" ry="14.5" fill="${g}"/><ellipse cx="66.5" cy="55" rx="11.5" ry="14.5" fill="${g}"/><ellipse cx="41.5" cy="55" rx="12" ry="16.5" fill="${g}"/><ellipse cx="58.5" cy="55" rx="12" ry="16.5" fill="${g}"/><ellipse cx="50" cy="55.5" rx="11" ry="16.5" fill="${g}"/><path d="M40 47.5L45 54H35Z" fill="${l}" stroke="${l}" stroke-width="2" stroke-linejoin="round"/><path d="M60 47.5L65 54H55Z" fill="${l}" stroke="${l}" stroke-width="2" stroke-linejoin="round"/><path d="M34.5 59.5C42 63 58 63 65.5 59.5C62.5 68 37.5 68 34.5 59.5Z" fill="${l}" stroke="${l}" stroke-width="2" stroke-linejoin="round"/></g>` },
  // November
  { bg: '#e2bd92', dark: '#3c2209', light: '#fbf6f1', hue: 71, symbol: ({ bg: g, light: l }) => `<path d="M70.5 27C47 25 30 35 30 53C30 62 36 69.5 45.5 69.5C64 69.5 72.5 51 70.5 27Z" fill="${l}"/><path d="M58 41C46 50 36 62 29.5 74.5" fill="none" stroke="${g}" stroke-width="4.8" stroke-linecap="round" stroke-linejoin="round"/>` },
  // December
  { bg: '#86dfcb', dark: '#06352e', light: '#effbf8', hue: 178, symbol: ({ bg: g, light: l }) => `<g stroke-linecap="round" stroke-linejoin="round"><g transform="rotate(0 50 50)"><path d="M50 50V24" stroke="${l}" stroke-width="5.6"/><path d="M43.4 29.6 50 36.2 56.6 29.6" stroke="${g}" stroke-width="5.6" fill="none"/></g><g transform="rotate(60 50 50)"><path d="M50 50V24" stroke="${l}" stroke-width="5.6"/><path d="M43.4 29.6 50 36.2 56.6 29.6" stroke="${g}" stroke-width="5.6" fill="none"/></g><g transform="rotate(120 50 50)"><path d="M50 50V24" stroke="${l}" stroke-width="5.6"/><path d="M43.4 29.6 50 36.2 56.6 29.6" stroke="${g}" stroke-width="5.6" fill="none"/></g><g transform="rotate(180 50 50)"><path d="M50 50V24" stroke="${l}" stroke-width="5.6"/><path d="M43.4 29.6 50 36.2 56.6 29.6" stroke="${g}" stroke-width="5.6" fill="none"/></g><g transform="rotate(240 50 50)"><path d="M50 50V24" stroke="${l}" stroke-width="5.6"/><path d="M43.4 29.6 50 36.2 56.6 29.6" stroke="${g}" stroke-width="5.6" fill="none"/></g><g transform="rotate(300 50 50)"><path d="M50 50V24" stroke="${l}" stroke-width="5.6"/><path d="M43.4 29.6 50 36.2 56.6 29.6" stroke="${g}" stroke-width="5.6" fill="none"/></g></g><circle cx="50" cy="50" r="5.6" fill="${l}"/>` },
]
const YEAR: Drawn = { bg: '#ff937d', dark: '#4b120a', light: '#fff3ee', hue: 32, symbol: ({ bg: g, light: l }) => `<path d="M37 34H30.5a3 3 0 0 0-3 3.2C28 44.5 32.5 49 39.5 49.6M63 34h6.5a3 3 0 0 1 3 3.2C72 44.5 67.5 49 60.5 49.6" fill="none" stroke="${g}" stroke-width="5" stroke-linecap="round"/><path d="M50 56V68" stroke="${g}" stroke-width="7"/><rect x="37" y="66" width="26" height="8.5" rx="4.25" fill="${l}"/><path d="M39 27H61a4 4 0 0 1 4 4V44a15 15 0 0 1-30 0V31a4 4 0 0 1 4-4Z" fill="${l}"/>` }

export const topLook = (l: TopList): Drawn => (l.month === null ? YEAR : MONTH[l.month])

const drawn = new Map<number, string>()
function dial(l: TopList): string {
  const key = l.month ?? 12
  let s = drawn.get(key)
  if (!s) {
    const look = topLook(l)
    // a lobe at the top; the year's has twelve
    const d = shape(45, l.month === null ? [12, 0.035] : [6, 0.06])
    drawn.set(key, (s = `<path d="${d}" fill="${look.dark}" transform="rotate(30)"/><g transform="translate(-50 -50)">${look.symbol(look)}</g>`))
  }
  return s
}

/** The shape without its ground, up to its own edges. */
export function TopDial({ l }: { l: TopList }) {
  const inside = useMemo(() => dial(l), [l])
  return <svg viewBox="-50 -50 100 100" aria-hidden="true" dangerouslySetInnerHTML={{ __html: inside }} />
}

/** The whole square picture, a cover like any other. */
export function TopCover({ l }: { l: TopList }) {
  const inside = useMemo(() => dial(l), [l])
  return (
    <span className="mm-drawn" style={{ background: topLook(l).bg }}>
      <svg viewBox="-63 -63 126 126" aria-hidden="true" dangerouslySetInnerHTML={{ __html: inside }} />
    </span>
  )
}
