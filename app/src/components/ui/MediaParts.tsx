/**
 * Material Music content parts for the pages with the old layout: Art, MixCover, StickyTitle, Facts
 * and Empty. New pages use mm/kit.tsx. Styles: material-music/material-music.css.
 */
import { type CSSProperties, type ReactNode } from 'react'
import { Icon, type IconName } from '../../design/icons'
import { useLazyCover } from '../../lib/covers'
import { Eq } from './Status'

const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ')

/* ── Art ─────────────────────────────────────────────── */

export interface ArtProps {
  /** Drive cover file id (loaded lazily, cached) */
  fileId?: string | null
  /** a ready URL (artist photos, previews) */
  src?: string | null
  /** cover version (artist photos replaced in place) */
  v?: number
  /** px; omit to let the variant size it */
  size?: number
  variant?: 'row' | 'card' | 'header' | 'round'
  round?: boolean
  /** generated cover for mixes, radios and smart playlists */
  mix?: { hue: number; label?: string; icon?: IconName } | null
  /** shown over the art on hover / while current */
  hover?: 'play' | 'eq' | 'pause' | null
  /** the eq bars move (playing) or rest (paused) */
  playing?: boolean
  /** shown when there's no image (music_note by default) */
  placeholder?: IconName
  className?: string
  style?: CSSProperties
  children?: ReactNode
}

export function Art({ fileId, src, v, size, variant, round, mix, hover, playing = true, placeholder = 'music_note', className, style, children }: ArtProps) {
  const [ref, url] = useLazyCover<HTMLDivElement>(src ? null : fileId, v)
  const img = src ?? url
  const st = size ? ({ '--art-size': `${size}px`, ...style } as CSSProperties) : style
  return (
    <div ref={ref} className={cx('sn-art', variant && `sn-art--${variant}`, round && 'sn-art--round', className)} style={st}>
      {mix ? <MixCover {...mix} /> : img ? <img src={img} alt="" decoding="async" draggable={false} /> : <Icon name={placeholder} className="sn-art-ph" />}
      {hover && (
        <div className="sn-art-hover">
          {hover === 'eq' ? <Eq playing={playing} /> : <Icon name={hover === 'pause' ? 'pause' : 'play_arrow'} filled />}
        </div>
      )}
      {children}
    </div>
  )
}

/** Generated cover: hue + label (+ icon). Same seed, same cover on every device. */
export function MixCover({ hue, label, icon }: { hue: number; label?: string; icon?: IconName }) {
  return (
    <div className="art sn-mix" style={{ '--mix-hue': hue } as CSSProperties}>
      {icon && <Icon name={icon} filled className="sn-mix-icon" />}
      <span className="sn-mix-mark" aria-hidden />
      {label && <span className="sn-mix-label">{label}</span>}
    </div>
  )
}

/** An artist's photo as Art props (round, a person glyph while there's none). */
export function artistArt(a: { image?: { id: string; v?: number } } | null | undefined): ArtProps {
  return { fileId: a?.image?.id, v: a?.image?.v, round: true, placeholder: 'person' }
}

/**
 * StickyTitle: a slim bar that slides in under the top bar once the page's own title (the first h1 after it)
 * has scrolled away. Put it first in the page.
 */
export function StickyTitle({ title, sub, art, children }: { title: ReactNode; sub?: ReactNode; art?: ArtProps; children?: ReactNode }) {
  return (
    <div className="sn-stitle">
      <div className="sn-stitle-in">
        {art && <Art {...art} />}
        <div className="sn-stitle-text">
          <b>{title}</b>
          {sub != null && <span>{sub}</span>}
        </div>
        {children && <div className="sn-stitle-actions">{children}</div>}
      </div>
    </div>
  )
}

/** Facts: label / value pairs (album details, release info). */
export function Facts({ items, layout = 'stack' }: { items: [string, ReactNode][]; layout?: 'stack' | 'rows' | 'line' }) {
  if (layout === 'rows')
    return (
      <dl className="sn-facts-rows">
        {items.map(([k, v], i) => (
          <div key={i}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    )
  if (layout === 'line')
    return (
      <p className="sn-facts-line">
        {items.map(([k, v], i) => (
          <span key={i}>
            {k ? `${k} ` : ''}
            {v}
          </span>
        ))}
      </p>
    )
  return (
    <div className="sn-facts-stack">
      {items.map(([k, v], i) => (
        <div key={i}>
          {k && <span>{k} </span>}
          {v}
        </div>
      ))}
    </div>
  )
}

/** An empty state: icon, title, a line, actions. */
export function Empty({ icon, title, body, actions }: { icon: IconName; title: ReactNode; body?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="sn-empty">
      <span className="sn-empty-ic">
        <Icon name={icon} />
      </span>
      <h2 className="sn-t-title">{title}</h2>
      {body != null && <p className="sn-t-body sn-t-muted">{body}</p>}
      {actions && <div className="sn-empty-actions">{actions}</div>}
    </div>
  )
}
