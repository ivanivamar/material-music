/** The colours of the Flow background: the app's blue, or a cover's, evened out so that every cover gives about the same light. */
type Rgb = [number, number, number]

const BLUE = { dark: [22, 58, 190, 52, 104, 236, 130, 122, 246], light: [168, 214, 252, 156, 194, 252, 178, 180, 250] }

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const toSrgb = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)
function oklch(L: number, c: number, h: number): Rgb {
  const a = c * Math.cos((h * Math.PI) / 180)
  const b = c * Math.sin((h * Math.PI) / 180)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
  return rgb.map((v) => toSrgb(Math.max(0, Math.min(1, v)))) as Rgb
}
/** the same colour with no more light than `most` */
function atMost(rgb: Rgb, most: number): Rgb {
  const l = rgb.map(toLinear)
  const k = Math.min(1, most / (0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]))
  return l.map((v) => toSrgb(v * k)) as Rgb
}
/** The three colours of the light. `cover`: `oklch(.6 c h)`, as useGlow gives it; null = the app's blue. */
export function coloursOf(cover: string | null, dark: boolean): number[] {
  const m = cover?.match(/oklch\(\S+ ([\d.]+) ([\d.]+)/)
  if (!m) return BLUE[dark ? 'dark' : 'light'].map((v) => v / 255)
  const h = +m[2]
  const c = Math.min(+m[1] * 0.8, 0.1)
  if (dark) return [atMost(oklch(0.5, c, h - 10), 0.1), atMost(oklch(0.58, c, h - 24), 0.16), atMost(oklch(0.66, c * 0.8, h), 0.23)].flat()
  const p = Math.min(c, 0.05)
  return [oklch(0.935, p * 0.75, h - 8), oklch(0.905, p, h - 24), oklch(0.89, p, h)].flat()
}
