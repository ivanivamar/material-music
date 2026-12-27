/**
 * Material Music content parts (the DS bundle's Art, MixCover, MediaCard, ArtistCard, QuickRow, Shelf, PageHeader,
 * SectionTitle, StickyTitle, Glow), typed and wired to real covers. Every page uses these; none keeps its own
 * copy. Styles: material-music/material-music.css (.sn-art, .sn-card, .sn-quick, .sn-shelf, …).
 */
import { useRef, type CSSProperties, type HTMLAttributes, type MouseEvent, type ReactNode } from 'react'
import { Icon, type IconName } from '../../design/icons'
import { useLazyCover } from '../../lib/covers'
import { IconButton } from './Button'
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

/** Glow: the artwork blurred and enlarged behind a card, so the card takes the music's colour (Recap, Concerts). */
export function Glow({ fileId, src, v, className }: { fileId?: string | null; src?: string | null; v?: number; className?: string }) {
  return (
    <div className={cx('sn-glow', className)} aria-hidden>
      <Art fileId={fileId} src={src} v={v} />
    </div>
  )
}

/* ── Cards ───────────────────────────────────────────── */

export interface MediaCardProps {
  title: ReactNode
  subtitle?: ReactNode
  art: ArtProps
  /** this card's music is current / playing */
  current?: boolean
  playing?: boolean
  onOpen?: () => void
  href?: string
  onPlay?: () => void
  onMore?: (e: MouseEvent) => void
  /** a small pill over the art (concert dates, "In 4 days") */
  overlay?: ReactNode
  width?: number | string
  className?: string
  cardProps?: HTMLAttributes<HTMLDivElement>
}

export function MediaCard({ title, subtitle, art, current, playing, onOpen, href, onPlay, onMore, overlay, width, className, cardProps }: MediaCardProps) {
  return (
    <div
      {...cardProps}
      className={cx('sn-card', current && 'is-playing', className)}
      role="link"
      tabIndex={0}
      style={width != null ? { width } : undefined}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button')) return
        if (onOpen) onOpen()
        else if (href) location.hash = href.replace(/^#/, '')
      }}
      onKeyDown={(e) => e.key === 'Enter' && (onOpen ? onOpen() : href && (location.hash = href.replace(/^#/, '')))}
      onContextMenu={
        onMore
          ? (e) => {
              e.preventDefault()
              onMore(e)
            }
          : cardProps?.onContextMenu
      }
    >
      <div className="sn-card-art">
        <Art variant="card" {...art} />
        {overlay != null && <span className="sn-card-pill">{overlay}</span>}
        {onPlay && (
          <div className="sn-card-play">
            <IconButton
              icon={current && playing ? 'pause' : 'play_arrow'}
              label={current && playing ? 'Pause' : 'Play'}
              variant="overlay"
              onClick={(e) => {
                e.stopPropagation()
                onPlay()
              }}
            />
          </div>
        )}
        {onMore && (
          <div className="sn-card-more">
            <IconButton icon="more_vert" label="More options" size="sm" variant="overlay" more onClick={(e) => (e.stopPropagation(), onMore(e))} />
          </div>
        )}
      </div>
      <div className="sn-card-text">
        {href ? (
          <a className="sn-card-title" href={href}>
            {title}
          </a>
        ) : (
          <span className="sn-card-title">{title}</span>
        )}
        {subtitle != null && <span className="sn-card-meta">{subtitle}</span>}
      </div>
    </div>
  )
}

export function ArtistCard({
  name,
  subtitle,
  art,
  href,
  onMore,
  action,
  width,
}: {
  name: ReactNode
  subtitle?: ReactNode
  art: ArtProps
  href?: string
  onMore?: (e: MouseEvent) => void
  /** Follow, etc. */
  action?: ReactNode
  width?: number | string
}) {
  return (
    <div
      className="sn-card sn-card--artist"
      role="link"
      tabIndex={0}
      style={width != null ? { width } : undefined}
      onClick={(e) => {
        if (!(e.target as HTMLElement).closest('button, a') && href) location.hash = href.replace(/^#/, '')
      }}
      onContextMenu={
        onMore
          ? (e) => {
              e.preventDefault()
              onMore(e)
            }
          : undefined
      }
    >
      <div className="sn-card-art">
        <Art variant="card" placeholder="person" {...art} />
      </div>
      <div className="sn-card-text">
        <span className="sn-card-title">{name}</span>
        {subtitle != null && <span className="sn-card-meta">{subtitle}</span>}
        {action}
      </div>
    </div>
  )
}

/** Jump back in tile: list-shaped, in a 2–4 row grid. Click plays. */
export function QuickRow({
  title,
  subtitle,
  art,
  current,
  playing,
  onPlay,
  onOpen,
  onMore,
  action,
}: {
  title: ReactNode
  subtitle?: ReactNode
  art: ArtProps
  current?: boolean
  playing?: boolean
  onPlay: () => void
  onOpen?: () => void
  onMore?: (e: MouseEvent) => void
  /** a button at the end (a 30 s preview ring) */
  action?: ReactNode
}) {
  return (
    <div
      className={cx('sn-quick', current && 'is-current')}
      role="button"
      tabIndex={0}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button, a')) return
        onPlay()
      }}
      onDoubleClick={onOpen}
      onKeyDown={(e) => e.key === 'Enter' && onPlay()}
      onContextMenu={
        onMore
          ? (e) => {
              e.preventDefault()
              onMore(e)
            }
          : undefined
      }
    >
      <Art {...art} hover={current ? (playing ? 'eq' : 'play') : 'play'} playing={playing} />
      <div className="sn-track-text">
        <span className="sn-track-title">
          {onOpen ? (
            <a
              className="sn-link"
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                onOpen()
              }}
              href="#"
            >
              {title}
            </a>
          ) : (
            title
          )}
        </span>
        {subtitle != null && <span className="sn-track-sub">{subtitle}</span>}
      </div>
      {action}
      {onMore && <IconButton icon="more_vert" label="More options" size="sm" more onClick={(e) => (e.stopPropagation(), onMore(e))} />}
    </div>
  )
}

/* ── Shelf, headers, titles ──────────────────────────── */

export type ShelfLayout = 'row' | 'quick' | 'grid' | 'list' | 'none'

/** A titled band of content. row: cards scroll sideways, the arrows page them. quick: Jump back in grid. */
export function Shelf({
  title,
  strap,
  avatar,
  action,
  layout = 'row',
  rows,
  arrows,
  className,
  children,
}: {
  title: ReactNode
  /** who or why, above the title */
  strap?: ReactNode
  avatar?: ArtProps
  /** a button / link on the right (See all, More) */
  action?: ReactNode
  layout?: ShelfLayout
  rows?: number
  arrows?: boolean
  className?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const showArrows = arrows ?? (layout === 'row' || layout === 'quick')
  const page = (dir: number) => {
    const el = ref.current
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: 'smooth' })
  }
  const body = layout === 'quick' ? 'sn-quickgrid' : layout === 'list' ? 'sn-tracklist' : layout === 'grid' ? 'sn-grid' : layout === 'none' ? 'sn-shelf-body' : 'sn-shelf-row'
  return (
    <section className={cx('sn-shelf', className)}>
      <div className="sn-shelf-head">
        <div className="sn-shelf-who">
          {avatar && <Art {...avatar} round />}
          <div className="sn-shelf-titles">
            {strap != null && <p className="sn-shelf-strap">{strap}</p>}
            <h2 className="sn-shelf-title">{title}</h2>
          </div>
        </div>
        {action}
        {showArrows && (
          <span className="sn-shelf-arrows">
            <IconButton icon="chevron_left" label="Previous" variant="outlined" onClick={() => page(-1)} />
            <IconButton icon="chevron_right" label="Next" variant="outlined" onClick={() => page(1)} />
          </span>
        )}
      </div>
      <div className={body} ref={ref} style={rows ? { gridTemplateRows: `repeat(${rows}, auto)` } : undefined}>
        {children}
      </div>
    </section>
  )
}

/** Page title block for working pages (Library, Releases, Settings…): title, a line under it, actions. */
export function PageHeader({ title, sub, actions, kicker }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; kicker?: ReactNode }) {
  return (
    <header className="sn-pagehead">
      <div className="sn-pagehead-text">
        {kicker != null && <span className="sn-t-label sn-t-faint">{kicker}</span>}
        <h1 className="sn-pagehead-title">{title}</h1>
        {sub != null && <p className="sn-pagehead-meta">{sub}</p>}
      </div>
      {actions && <div className="sn-pagehead-actions">{actions}</div>}
    </header>
  )
}

/** Section title inside a page (Songs, Discography…), with an optional action on the right. */
export function SectionTitle({ children, action, count }: { children: ReactNode; action?: ReactNode; count?: ReactNode }) {
  return (
    <div className="sn-sec-head">
      <h2 className="sn-section-title">
        {children}
        {count != null && <span className="sn-sec-count">{count}</span>}
      </h2>
      {action}
    </div>
  )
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

/** A checkbox in the DS look. */
export function Checkbox({ checked, onChange, label, indeterminate }: { checked: boolean; onChange: (v: boolean) => void; label: string; indeterminate?: boolean }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={indeterminate ? 'mixed' : checked}
      aria-label={label}
      className={cx('sn-check', checked && 'is-on', indeterminate && 'is-mixed')}
      onClick={(e) => {
        e.stopPropagation()
        onChange(!checked)
      }}
    >
      {(checked || indeterminate) && <Icon name={indeterminate ? 'remove' : 'check'} />}
    </button>
  )
}

/**
 * The album / playlist header (DS AlbumHeader, side layout): the cover on top and everything centred under it
 * (title, who, meta with the quality badge, numbers, the live progress line, a few quiet facts, the actions).
 * layout="row": cover left, text right.
 */
export function SideHeader({
  art,
  kicker,
  title,
  who,
  meta,
  stats,
  progress,
  facts,
  actions,
  layout = 'side',
}: {
  art: ReactNode
  /** a small line over the title (Playlist · by you) */
  kicker?: ReactNode
  title: ReactNode
  who?: ReactNode
  meta?: ReactNode
  stats?: ReactNode
  progress?: ReactNode
  facts?: [string, ReactNode][]
  actions?: ReactNode
  layout?: 'side' | 'row'
}) {
  return (
    <div className={cx('sn-header', layout === 'side' && 'sn-header--side')}>
      {art}
      <div className="sn-header-text">
        <div className="sn-header-id">
          {kicker != null && <span className="sn-pl-kicker">{kicker}</span>}
          <h1 className="sn-header-title">{title}</h1>
          {who}
          {meta != null && <div className="sn-header-meta">{meta}</div>}
          {stats != null && <div className="sn-header-meta">{stats}</div>}
          {progress != null && (
            <div className="sn-header-progress">
              <Eq />
              {progress}
            </div>
          )}
        </div>
        {facts && facts.length > 0 && <Facts items={facts} />}
        {actions && <div className={cx('sn-header-actions', layout === 'side' && 'is-center')}>{actions}</div>}
      </div>
    </div>
  )
}

/** DS NewSmartCard: a dashed "new" tile in a grid or shelf (New playlist, New smart playlist). */
export function NewCard({ label, subtitle, icon = 'add', onClick, width }: { label: string; subtitle?: string; icon?: IconName; onClick: () => void; width?: number }) {
  return (
    <button type="button" className="sn-card sn-card--new" style={width ? { width } : undefined} onClick={onClick}>
      <span className="sn-card-new-art">
        <Icon name={icon} />
      </span>
      <span className="sn-card-text">
        <span className="sn-card-title">{label}</span>
        {subtitle && <span className="sn-card-meta">{subtitle}</span>}
      </span>
    </button>
  )
}

/** DS FeatureCard: one release told big, horizontally: cover, kicker, title, subtitle, an action. */
export function FeatureCard({ art, kicker, title, subtitle, onOpen, action }: { art: ArtProps; kicker?: ReactNode; title: ReactNode; subtitle?: ReactNode; onOpen?: () => void; action?: ReactNode }) {
  return (
    <div className="sn-feature" role={onOpen ? 'link' : undefined} tabIndex={onOpen ? 0 : undefined} onClick={(e) => !(e.target as HTMLElement).closest('button') && onOpen?.()}>
      <Art {...art} />
      <div className="sn-feature-text">
        {kicker != null && <span className="sn-feature-kicker">{kicker}</span>}
        <span className="sn-feature-title">{title}</span>
        {subtitle != null && <span className="sn-feature-sub">{subtitle}</span>}
      </div>
      {action}
    </div>
  )
}

/** DS EventRow: a concert as a row: date block, place and venue, a badge, an action. */
export function EventRow({ month, day, title, subtitle, badge, action, onClick }: { month: string; day: string; title: ReactNode; subtitle?: ReactNode; badge?: ReactNode; action?: ReactNode; onClick?: () => void }) {
  return (
    <div className="sn-event" role={onClick ? 'link' : undefined} tabIndex={onClick ? 0 : undefined} onClick={onClick}>
      <div className="sn-event-date">
        <span className="m">{month}</span>
        <span className="d">{day}</span>
      </div>
      <div className="sn-event-text">
        <span className="sn-track-title">{title}</span>
        {subtitle != null && <span className="sn-track-sub">{subtitle}</span>}
      </div>
      {badge != null && <span className="sn-event-badge">{badge}</span>}
      {action}
    </div>
  )
}
