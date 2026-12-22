/**
 * The DS TrackRow (.sn-track) for every list of songs: album tracklists, the artist's songs, playlists,
 * Liked songs, mixes, Library → Songs, search. Lead (number or cover, play on hover), title / byline,
 * optional columns, like on hover, duration (the more button takes its place on hover). The grid follows
 * the cells a list draws, so a list passes the same props to every row.
 */
import type { CSSProperties, HTMLAttributes, MouseEvent, ReactNode } from 'react'
import { DownloadIcon, Eq, type DownloadState } from '../ui'
import { Icon } from '../../design/icons'
import { useLazyCover } from '../../lib/covers'
import { playerStore } from '../../state/player'
import { isTouch } from '../../state/viewport'
import { actions, type ActionTarget } from '../../actions/actions'
import { setLike } from '../../actions/ops'
import { useToast } from '../ui'
import { isLiked, useIsLiked } from '../../state/likes'
import { useTrackGesture } from './useTrackGesture'

/** An album cover in a row (lazy: loads when the row comes near the screen). */
export function RowCover({ fileId, size }: { fileId: string | null | undefined; size?: number }) {
  const [ref, url] = useLazyCover<HTMLSpanElement>(fileId)
  return (
    <span ref={ref} className="sn-art sn-art--row" style={size ? ({ '--art-size': `${size}px` } as CSSProperties) : undefined} aria-hidden>
      {url ? <img src={url} alt="" decoding="async" draggable={false} /> : <Icon name="music_note" className="sn-art-ph" />}
    </span>
  )
}

export interface SongRowProps {
  /** with `art`: show `n` in its own column before the cover (playlists) */
  numbered?: boolean
  /** row number, or null for none */
  n?: string | null
  /** cover thumbnail (RowCover) */
  art?: ReactNode
  title: ReactNode
  /** second line under the title (artist, album) */
  sub?: ReactNode
  /** desktop: a text column (album, "Liked 13 Nov", why it's in a mix) */
  colA?: ReactNode
  /** desktop: a quiet column (plays, added) */
  colB?: ReactNode
  /** "New" tag after the title */
  isNew?: boolean
  /** desktop: the heart (LikeButton) */
  like?: ReactNode
  /** a small heart before the second line (phone), the heart stays visible (desktop) */
  liked?: boolean
  /** desktop: offline state of the song (Android app) */
  download?: DownloadState | null
  time?: ReactNode
  /** phone: right-hand text */
  meta?: ReactNode
  current?: boolean
  playing?: boolean
  /** before the playing song in an ordered list: quieter title */
  played?: boolean
  dim?: boolean
  phone?: boolean
  onPlay?: () => void
  onMore?: (e: MouseEvent) => void
  /** Phone gestures for a library track; playlist context keeps its actions in the sheet. */
  phoneTarget?: Extract<ActionTarget, { kind: 'track' }>
  onSwipeRemove?: () => void
  /** drag handle: desktop at the start, phone at the end (in place of more) */
  grip?: ReactNode
  /** replaces the more button (e.g. remove a missing song) */
  end?: ReactNode
  /** buttons that are always shown: in their own column before the duration (desktop), at the end (phone) */
  acts?: ReactNode
  className?: string
  style?: CSSProperties
  rowProps?: HTMLAttributes<HTMLDivElement> & { [k: `data-${string}`]: string | number | undefined }
}

export function SongRow(p: SongRowProps) {
  const { n, art, title, sub, colA, colB, isNew, like, liked, download, time, meta, current, playing, played, dim, phone, onPlay, onMore, phoneTarget, onSwipeRemove, grip, end: endProp, acts, className, style, rowProps, numbered: withNum } = p
  const end = endProp ?? (phone ? acts : undefined)
  const rowActs = phone ? undefined : acts
  const toast = useToast()
  const phoneLiked = useIsLiked(phoneTarget?.trackId)
  const { dx, swiping, down, move, end: endGesture, clickCapture } = useTrackGesture({
    enabled: !!phone && (!!phoneTarget || !!onSwipeRemove),
    exclude: 'button, .sn-track-grip',
    onHold: phoneTarget ? () => actions.menu(phoneTarget) : undefined,
    onRemove: onSwipeRemove,
    onLike: phoneTarget ? () => setLike(toast, phoneTarget.trackId, !isLiked(phoneTarget.trackId)) : undefined,
  })
  const numbered = n !== undefined && art === undefined
  const cls = ['sn-track', numbered && 'sn-track--album', phone && 'is-phone', rowActs != null && 'has-acts', current && 'is-current', played && 'is-played', dim && 'is-unavailable', className, rowProps?.className]
    .filter(Boolean)
    .join(' ')
  const toggleOrPlay = () => {
    if (!onPlay) return
    if (current) playerStore.toggle()
    else onPlay()
  }
  const play = (e: MouseEvent) => {
    e.stopPropagation()
    toggleOrPlay()
  }
  const more =
    end ??
    (onMore && (
      <button type="button" className="sn-icon-btn sn-icon-btn--sm sn-track-more" aria-label="More options" aria-haspopup="menu" data-more="true" onClick={(e) => (e.stopPropagation(), onMore(e))}>
        <Icon name="more_vert" />
      </button>
    ))
  const lead = numbered ? (
    <span className="sn-track-lead">
      {current ? <Eq playing={playing} /> : <span className="num">{n}</span>}
      {onPlay && !phone && !current && (
        <button type="button" className="sn-icon-btn sn-icon-btn--sm" tabIndex={-1} aria-label="Play" onClick={play}>
          <Icon name="play_arrow" filled />
        </button>
      )}
    </span>
  ) : art !== undefined ? (
    <span className="sn-track-cover" onClick={phone ? undefined : play}>
      {art}
      <span className="sn-art-hover" aria-hidden>
        {current ? <Eq playing={playing} /> : <Icon name="play_arrow" filled />}
      </span>
    </span>
  ) : (
    <span />
  )
  // playlists (DS PlaylistRow): the position number before the cover, the play button over it on hover
  const numCol = !phone && !!withNum && art !== undefined && n !== undefined
  const cols: string[] = []
  if (!phone && grip !== undefined) cols.push('24px')
  if (numCol) cols.push('28px')
  cols.push('40px', 'minmax(0, 2fr)')
  if (phone) {
    if (meta != null) cols.push('auto')
    cols.push('auto')
  } else {
    if (colA !== undefined) cols.push('minmax(0, 1.2fr)')
    if (colB !== undefined) cols.push('minmax(64px, auto)')
    if (like !== undefined || download !== undefined) cols.push('auto')
    if (rowActs != null) cols.push('auto')
    cols.push('56px')
  }
  // no duration to show: the end button takes that cell instead of wrapping onto a new line
  const endInDur = end != null && (time == null || time === '')
  const row = (
    <div
      {...rowProps}
      className={`${cls}${swiping ? ' is-swiping' : ''}`}
      style={{ gridTemplateColumns: cols.join(' '), ...style, ...(dx ? { transform: `translate3d(${dx}px, 0, 0)` } : {}) }}
      role="listitem"
      tabIndex={0}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={endGesture}
      onPointerCancel={endGesture}
      onClickCapture={clickCapture}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('a, button')) return
        if (phone || isTouch()) toggleOrPlay()
      }}
      onDoubleClick={(e) => {
        if (phone || isTouch() || (e.target as HTMLElement).closest('a, button')) return
        toggleOrPlay()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target === e.currentTarget) toggleOrPlay()
      }}
      onContextMenu={(e) => {
        if (!onMore) return
        e.preventDefault()
        if (!phoneTarget || !phone) onMore(e)
      }}
    >
      {!phone && grip !== undefined && <span className="sn-track-grip">{grip}</span>}
      {numCol && (
        <span className="sn-track-lead">
          {current ? <Eq playing={playing} /> : <span className="num">{n}</span>}
          {onPlay && !current && (
            <button type="button" className="sn-icon-btn sn-icon-btn--sm" tabIndex={-1} aria-label="Play" onClick={play}>
              <Icon name="play_arrow" filled />
            </button>
          )}
        </span>
      )}
      {lead}
      <span className="sn-track-text">
        <span className="sn-track-title">
          <span className="sn-track-tt">{title}</span>
          {isNew && <span className="sn-badge sn-badge--neutral">New</span>}
        </span>
        {sub != null && (
          <span className="sn-track-sub sn-byline">
            {phone && liked && <Icon name="favorite" filled className="sn-track-liked" />}
            {sub}
          </span>
        )}
      </span>
      {phone ? (
        <>
          {meta != null && <span className="sn-track-dur">{meta}</span>}
          {end != null ? <span className="sn-track-end">{end}</span> : grip !== undefined ? <span className="sn-track-grip">{grip}</span> : <span className="sn-track-end">{more}</span>}
        </>
      ) : (
        <>
          {colA !== undefined && <span className="sn-track-album">{colA}</span>}
          {colB !== undefined && <span className="sn-track-plays">{colB}</span>}
          {(like !== undefined || download !== undefined) && (
            <span className={`sn-track-actions ${liked ? 'is-liked' : ''}`}>
              {like}
              {download && <DownloadIcon state={download} />}
            </span>
          )}
          {rowActs != null && <span className="sn-track-end">{rowActs}</span>}
          {endInDur ? (
            <span className="sn-track-end is-dur">{end}</span>
          ) : (
            <>
              <span className="sn-track-dur">{time}</span>
              {more}
            </>
          )}
        </>
      )}
    </div>
  )
  if (!phone || (!phoneTarget && !onSwipeRemove)) return row
  return (
    <div className="sn-track-swipe">
      <div className={`sn-queue-swipe-under ${dx < 0 ? 'is-remove' : 'is-like'}`} aria-hidden style={{ opacity: dx === 0 ? 0 : 1 }}>
        {dx > 0 && <span><Icon name="heart" filled={phoneLiked} /> {phoneLiked ? 'Unlike' : 'Like'}</span>}
        {dx < 0 && <span>Remove <Icon name="close" /></span>}
      </div>
      {row}
    </div>
  )
}

/** Column labels over a desktop list, on the same grid as its rows: give the labels of the cells the rows draw. */
export function ListHead({ grip, num, title = 'Title', colA, colB, actions = true }: { grip?: boolean; num?: boolean; title?: string; colA?: string; colB?: string; actions?: boolean }) {
  const cols: string[] = []
  if (grip) cols.push('24px')
  if (num) cols.push('28px')
  cols.push('40px', 'minmax(0, 2fr)')
  if (colA !== undefined) cols.push('minmax(0, 1.2fr)')
  if (colB !== undefined) cols.push('minmax(64px, auto)')
  if (actions) cols.push('auto')
  cols.push('56px')
  return (
    <div className="sn-track sn-listhead" role="presentation" style={{ gridTemplateColumns: cols.join(' ') }}>
      {grip && <span />}
      {num && <span className="sn-track-lead">#</span>}
      <span />
      <span>{title}</span>
      {colA !== undefined && <span className="sn-track-album">{colA}</span>}
      {colB !== undefined && <span className="sn-track-plays">{colB}</span>}
      {actions && <span className="sn-track-actions" />}
      <span className="sn-track-dur">
        <Icon name="schedule" />
      </span>
    </div>
  )
}

/** A group title over part of a list: "A · 214 songs", "Disc 2". */
export function ListSection({ label, right, letter, phone }: { label: ReactNode; right?: ReactNode; letter?: string; phone?: boolean }) {
  return (
    <div className={`sn-list-sec ${phone ? 'is-phone' : ''}`} data-letter={letter}>
      <span className="sn-list-sec-l">{label}</span>
      {right != null && <span className="sn-list-sec-r">{right}</span>}
    </div>
  )
}
