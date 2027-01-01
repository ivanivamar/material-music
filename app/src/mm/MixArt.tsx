/**
 * The pictures of the Day mix, the month, the year, Rediscover and Hidden gems (1 Jan 2027, chosen by Ivan): almost black
 * (near white in light), a soft glow in the mix's colour only around a flat symbol in two tones. No shading, no edges and
 * no light over the whole card. Styles: .mxa in mm-app.css; dark or light comes from there too.
 */
import type { CSSProperties } from 'react'
import { partOfHour } from '../lib/daymix'
import type { MixPlan } from '../state/mixes'
import { MIX_ART, type MixArtId } from './mixSymbols'

/** Which picture a mix has; the daily mixes show covers. */
export function mixArt(m: MixPlan): MixArtId | null {
  if (m.kind === 'day') return partOfHour(new Date().getHours())
  if (m.top) return m.top.month === null ? 'year' : `m${m.top.month}`
  return m.kind === 'redis' || m.kind === 'deep' ? m.kind : null
}

/** Its colours, for the element that holds the symbol or paints the glow. */
export function mixArtVars(id: MixArtId): CSSProperties {
  const a = MIX_ART[id]
  return { '--a1': a.glow[0], '--a2': a.glow[1], '--b1': a.glowLight[0], '--b2': a.glowLight[1], '--pale': a.pale, '--tint': a.tint, '--deep': a.deep } as CSSProperties
}

export const mixArtHue = (id: MixArtId) => MIX_ART[id].hue

/** The symbol alone, for places that paint the ground themselves (Home). */
export function MixSymbol({ id }: { id: MixArtId }) {
  const a = MIX_ART[id]
  return (
    <svg className="mxs" viewBox="0 0 1000 1000" fillRule="evenodd" aria-hidden="true">
      <path className="soft" d={a.soft} />
      <path d={a.main} />
    </svg>
  )
}

/** The whole square picture, a cover like any other. */
export function MixPicture({ id }: { id: MixArtId }) {
  return (
    <span className="mm-drawn mxa" style={mixArtVars(id)}>
      <MixSymbol id={id} />
    </span>
  )
}
