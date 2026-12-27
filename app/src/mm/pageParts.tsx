/** The top of an album, artist or playlist page: the big cover, the name and the buttons. */
import type { MouseEvent, ReactNode } from 'react'
import { useIsPhone } from '../state/viewport'
import { actions, type ActionTarget } from '../actions/actions'
import { Picture, Pb, Sym, cx, sx, useGlow, usePicUrl, type Pic } from './kit'

/** The cover's picture address and the colour it gives off. */
export function useCoverGlow(pic: Pic, fixed?: string): [(el: HTMLElement | null) => void, string] {
  const [ref, url] = usePicUrl(pic)
  const col = useGlow(url)
  return [ref, fixed ?? col]
}

export function BigCover({ pic, col, round, innerRef }: { pic: Pic; col: string; round?: boolean; innerRef: (el: HTMLElement | null) => void }) {
  const phone = useIsPhone()
  const c = (
    <span className="acov" ref={innerRef} style={{ color: col, ...(round ? { borderRadius: '50%' } : null) }}>
      <Picture pic={{ ...pic, round: false }} r="inherit" style={{ height: '100%' }} />
    </span>
  )
  return phone ? <div className="phero">{c}</div> : c
}

export const PlayRound = ({ on, title, onClick, icon, fx = 'pop' }: { on: boolean; title: string; onClick: () => void; icon?: string; fx?: string }) => {
  const phone = useIsPhone()
  return (
    <button
      type="button"
      className={cx('play', phone && 'pbig')}
      data-fx={fx}
      onClick={onClick}
      aria-label={`${icon ? 'Shuffle' : on ? 'Pause' : 'Play'} ${title}`}
      style={phone ? undefined : sx('width: 64px; height: 64px; padding: 0; border-radius: 32px; background: var(--circle); color: var(--on); display: grid; place-items: center; flex: none')}
    >
      <Sym name={icon ?? (on ? 'pause-fill' : 'play_arrow-fill')} size={icon ? 30 : 34} />
    </button>
  )
}

export const ShuffleChip = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className="chip" onClick={onClick} style={sx('white-space: nowrap; flex: none')}>
    <Sym name="shuffle" size={22} />
    Shuffle
  </button>
)

/** An icon button of the row under the title. */
export function HeadIb({ label, icon, onClick, on, fx = 'pop', color }: { label: string; icon: string; onClick: (e: MouseEvent<HTMLButtonElement>) => void; on?: boolean; fx?: 'pop' | 'heart'; color?: string }) {
  const phone = useIsPhone()
  if (phone) return <Pb label={label} icon={icon} size={icon.startsWith('fav') ? 26 : 24} fx={fx} on={on} onClick={onClick} style={color ? { color } : undefined} />
  return (
    <button type="button" className="ib" data-fx={fx} onClick={onClick} aria-label={label} title={label} aria-pressed={on} style={sx('width: 48px; height: 48px; padding: 0; border-radius: 24px; background: none; display: grid; place-items: center; flex: none', color ? { color } : undefined)}>
      <Sym name={icon} size={26} />
    </button>
  )
}
export const MoreButton = ({ what, target }: { what: string; target: ActionTarget }) => {
  const phone = useIsPhone()
  return <HeadIb label={`More for this ${what}`} icon={phone ? 'more_vert' : 'more_horiz'} onClick={(e) => actions.menu(target, e.currentTarget)} />
}

/** A centred message in place of a page or its list. */
export function Blank({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  const phone = useIsPhone()
  if (phone)
    return (
      <div className="gem_">
        <h2>{title}</h2>
        {text && <p>{text}</p>}
        {children && <div>{children}</div>}
      </div>
    )
  return (
    <div style={sx('padding: 120px 0; text-align: center')}>
      <p style={sx('margin: 0 auto; max-width: 640px; font-size: 34px; line-height: 1.25')}>{title}</p>
      {text && <p style={sx('margin: 12px 0 0; color: var(--q); font-size: 18px')}>{text}</p>}
      {children && <div style={{ marginTop: 28 }}>{children}</div>}
    </div>
  )
}
