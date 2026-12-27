import type { CSSProperties, ReactNode } from 'react'
import { Icon } from '../../design/icons'
import type { QualityKind } from '../../design/tokens'
import { useMotion } from '../../state/motion'

/* ── Quality / release badges ───────────────────────── */

/** Pick the badge colour from file info. 24-bit or >48k → flac24 colour. */
export function qualityKind(codec: 'flac' | 'opus', bitDepth?: number, sampleRate?: number): QualityKind {
  if (codec === 'opus') return 'opus'
  return (bitDepth ?? 16) > 16 || (sampleRate ?? 44100) > 48000 ? 'flac24' : 'flac16'
}

export function qualityLabel(codec: 'flac' | 'opus', opts: { bitDepth?: number; sampleRate?: number; bitrate?: number } = {}): string {
  if (codec === 'opus') return `OPUS ${Math.round((opts.bitrate ?? 160000) / 1000)}`
  const sr = (opts.sampleRate ?? 44100) / 1000
  return `FLAC ${opts.bitDepth ?? 16}/${Number.isInteger(sr) ? sr : sr.toFixed(1)}`
}

/* ── Equaliser (playing indicator) ──────────────────── */

export function Eq({ playing = true }: { playing?: boolean }) {
  const motion = useMotion()
  const still = !motion || !playing
  return (
    <span className={`sn-eq ${still ? 'is-still' : ''}`} aria-label="Playing" role="img">
      <i />
      <i />
      <i />
    </span>
  )
}

/** Shimmering placeholder block. No `width` = fills the row. */
export function Skeleton({ width, height, radius = 6, style, className }: { width?: number | string; height: number | string; radius?: number | string; style?: CSSProperties; className?: string }) {
  return <span className={`sn-skel ${className ?? ''}`} style={{ width, height, borderRadius: radius, ...style }} aria-hidden />
}

interface EmptyStateProps {
  icon: Parameters<typeof Icon>[0]['name']
  title: ReactNode
  body?: ReactNode
  actions?: ReactNode
  hue?: number
}

/** The DS empty state (same as Empty). */
export function EmptyState({ icon, title, body, actions }: EmptyStateProps) {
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
