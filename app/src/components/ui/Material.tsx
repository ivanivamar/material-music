/**
 * Older playback primitives, now drawn with the DS parts:
 * - CookieButton: the white play disc (sn-icon-btn--play).
 * - LoadingShape: a turning progress glyph.
 * - AlbumEq: the now-playing bars (sn-eq).
 */
import type { MouseEvent, ReactNode } from 'react'
import { Icon, type IconName } from '../../design/icons'
import { Eq } from './Status'

export function CookieButton({
  size,
  playing,
  icon,
  onClick,
  label,
  className,
  disabled,
  children,
  loading,
}: {
  size: number
  playing: boolean
  icon?: IconName
  iconSize?: number
  onClick?: (e: MouseEvent<HTMLButtonElement>) => void
  label: string
  color?: string
  ink?: string
  className?: string
  disabled?: boolean
  children?: ReactNode
  loading?: boolean
}) {
  return (
    <button
      type="button"
      className={['sn-icon-btn sn-icon-btn--play', size >= 64 && 'sn-icon-btn--play-lg', loading && 'is-buffering', className].filter(Boolean).join(' ')}
      aria-busy={loading || undefined}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
    >
      {children ?? <Icon name={icon ?? (playing ? 'pause' : 'play_arrow')} filled />}
      {loading && <span className="sn-busy-ring" aria-hidden />}
    </button>
  )
}

/** Loading indicator: a turning progress glyph. Colour = currentColor. */
export function LoadingShape({ size, className }: { size: number; className?: string; color?: string }) {
  return (
    <span className={'sn-busy' + (className ? ' ' + className : '')} style={{ width: size, height: size }} role="progressbar" aria-label="Loading">
      <Icon name="progress_activity" className="sn-spin" size={size} />
    </span>
  )
}

export function AlbumEq({ on = true }: { color?: string; height?: number; on?: boolean }) {
  return <Eq playing={on} />
}
