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

const Q_LABEL: Record<QualityKind, string> = { flac24: 'Hi-Res', flac16: 'Lossless', opus: 'Opus' }

/** Material Music quality badge: Hi-Res / Lossless / Opus in the quality colours; the exact format (FLAC 24/96) is its tooltip. */
export function QualityBadge({ kind, children }: { kind: QualityKind; children?: ReactNode }) {
  return (
    <span className={`sn-badge sn-badge--${kind}`} title={typeof children === 'string' ? children : undefined}>
      {Q_LABEL[kind]}
    </span>
  )
}

export type ReleaseType = 'ALBUM' | 'EP' | 'SINGLE' | 'LIVE' | 'REISSUE'
export function ReleaseBadge({ type }: { type: ReleaseType }) {
  return <span className="sn-badge sn-badge--neutral">{type}</span>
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

/* ── Download state ─────────────────────────────────── */

export function ProgressRing({ progress, size = 17 }: { progress: number; size?: number }) {
  const c = 2 * Math.PI * 8.5
  const on = Math.max(0, Math.min(1, progress)) * c
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden style={{ display: 'block', flex: 'none' }}>
      <circle cx="12" cy="12" r="8.5" fill="none" stroke="var(--track-rail)" strokeWidth="2.5" />
      <circle
        cx="12" cy="12" r="8.5" fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round"
        strokeDasharray={`${Math.max(on, 2)} ${c}`} transform="rotate(-90 12 12)"
        style={{ transition: 'stroke-dasharray var(--dur-slow) var(--ease-std)' }}
      />
    </svg>
  )
}

export type DownloadState = { kind: 'none' } | { kind: 'downloading'; progress: number } | { kind: 'done' }

/** Icon-only download status for rows. */
export function DownloadIcon({ state }: { state: DownloadState }) {
  if (state.kind === 'done')
    return (
      <span className="sn-dl-ic is-done" title="On this phone">
        <Icon name="download_done" />
      </span>
    )
  if (state.kind === 'downloading')
    return (
      <span className="sn-dl-ic" title={`Downloading ${Math.round(state.progress * 100)}%`}>
        <ProgressRing progress={state.progress} size={20} />
      </span>
    )
  return null
}

/** Labelled status: On this phone / Downloading 62% / Not downloaded. */
export function DownloadStatus({ state }: { state: DownloadState }) {
  if (state.kind === 'done')
    return (
      <span className="sn-dl-status">
        <Icon name="download_done" />
        On this phone
      </span>
    )
  if (state.kind === 'downloading')
    return (
      <span className="sn-dl-status">
        <ProgressRing progress={state.progress} />
        Downloading {Math.round(state.progress * 100)}%
      </span>
    )
  return <span className="sn-dl-status is-off">Not downloaded</span>
}

/** Shimmering placeholder block. No `width` = fills the row. */
export function Skeleton({ width, height, radius = 6, style, className }: { width?: number | string; height: number | string; radius?: number | string; style?: CSSProperties; className?: string }) {
  return <span className={`sn-skel ${className ?? ''}`} style={{ width, height, borderRadius: radius, ...style }} aria-hidden />
}

/** A thin progress line. `value` 0..1; leave it out for the indeterminate sweep. */
export function LinearProgress({ value, className, label }: { value?: number; className?: string; label?: string }) {
  const indet = value == null
  const pct = indet ? 0 : Math.round(Math.max(0, Math.min(1, value)) * 1000) / 10
  return (
    <div
      className={`sn-progress ${indet ? 'is-indet' : ''} ${className ?? ''}`}
      role={label ? 'progressbar' : undefined}
      aria-label={label}
      aria-valuenow={label && !indet ? pct : undefined}
      aria-hidden={label ? undefined : true}
    >
      <span style={indet ? undefined : { width: `${pct}%` }} />
    </div>
  )
}

/** Device storage: Material Music · other apps · free (Downloads, Settings). Bytes in. */
export function StorageBar({ used, free, total, className }: { used: number; free: number; total: number; className?: string }) {
  const pct = (b: number) => (total > 0 ? `${Math.max(0, Math.min(100, (b / total) * 100))}%` : '0%')
  const other = Math.max(0, total - free - used)
  return (
    <div className={`sn-storebar ${className ?? ''}`} aria-hidden>
      <span className="me" style={{ width: pct(used), minWidth: used ? 6 : 0 }} />
      <span className="other" style={{ width: pct(other) }} />
    </div>
  )
}

/** A group title with a count: "Side A · 6 songs". */
export function Rule({ left, right }: { left?: ReactNode; right?: ReactNode }) {
  return (
    <div className="sn-list-sec">
      {left != null && <span className="sn-list-sec-l">{left}</span>}
      {right != null && <span className="sn-list-sec-r">{right}</span>}
    </div>
  )
}

/** Busy indicator (refresh / loading). */
export function Sonar({ size = 48, children }: { size?: number; children?: ReactNode }) {
  return (
    <div className="sn-busy" style={{ width: size, height: size }} role="status">
      {children ?? <Icon name="progress_activity" className="sn-spin" />}
    </div>
  )
}

export function OfflineBanner({ meta }: { meta?: ReactNode }) {
  return (
    <div className="sn-banner" role="status">
      <Icon name="cloud_off" />
      <span className="sn-banner-text">
        <b>You’re offline</b>
        <span>Downloaded music still plays. Everything else comes back when you’re connected.</span>
      </span>
      {meta != null && <span className="sn-banner-meta">{meta}</span>}
    </div>
  )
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
