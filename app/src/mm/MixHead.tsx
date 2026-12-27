import type { ReactNode } from 'react'
import type { Catalogue } from '../state/library'
import type { MixPlan } from '../state/mixes'
import { useIsPhone } from '../state/viewport'
import { sx } from './kit'
import { mixTint } from './mixCards'
import { usePageHead } from './pageHead'
import { BigCover, useCoverGlow } from './pageParts'
import { mixPic } from './pics'

/** The top of a mix page: cover, name, why, facts and buttons. */
export function MixHead({ m, c, title, why, facts, buttons, end, children }: { m: MixPlan; c: Catalogue; title: string; why: string; facts: string; buttons: ReactNode; /** what stands at the far end on the phone */ end?: ReactNode; children: ReactNode }) {
  const phone = useIsPhone()
  const pic = mixPic(c, m)
  const [ref, col] = useCoverGlow(pic, mixTint(m))
  if (phone)
    return (
      <div className="ppg pin">
        <BigCover pic={pic} col={col} innerRef={ref} />
        <h1 className="ph1">{title}</h1>
        {why && (
          <p className="pfx" style={{ color: 'var(--ink)' }}>
            {why}
          </p>
        )}
        {facts && <p className="pfx">{facts}</p>}
        <div className="pac">
          {buttons}
          <span style={{ flex: 1 }} />
          {end}
        </div>
        {children}
      </div>
    )
  return (
    <div className="stream" style={{ paddingTop: 24 }}>
      <div style={sx('position: relative; z-index: 3; display: flex; align-items: flex-end; gap: 48px')}>
        <BigCover pic={pic} col={col} innerRef={ref} />
        <div style={sx('flex: 1; min-width: 0; padding-bottom: 4px')}>
          <h1 style={{ margin: '0 0 0 -3px', fontSize: title.length > 22 ? 56 : 72, lineHeight: 1.08, fontWeight: 400, letterSpacing: '-.03em', textWrap: 'balance' }}>{title}</h1>
          {why && <p style={sx('margin: 14px 0 0; max-width: 640px; font-size: 18px; line-height: 1.45')}>{why}</p>}
          {facts && <p style={sx('margin: 8px 0 0; color: var(--q); font-size: 17px')}>{facts}</p>}
          <div style={sx('display: flex; align-items: center; gap: 12px; margin-top: 28px')}>
            {buttons}
            {end}
          </div>
        </div>
      </div>
      {children}
    </div>
  )
}
/** The colour for the top bar once the page is scrolled. */
export function useMixHead(c: Catalogue, m: MixPlan, title: string, playing: boolean, onPlay?: () => void) {
  const [, col] = useCoverGlow(mixPic(c, m), mixTint(m))
  usePageHead({ title, col, playing, onPlay })
}
