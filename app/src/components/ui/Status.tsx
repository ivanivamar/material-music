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

/** Sonnar quality badge: Hi-Res / Lossless / Opus in the quality colours; the exact format (FLAC 24/96) is its tooltip. */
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
      <circle cx="12" cy="12" r="8.5" fill="none" stroke="var(--track, rgba(255,255,255,0.2))" strokeWidth="2.5" />
      <circle
        cx="12" cy="12" r="8.5" fill="none" stroke="var(--brand, #fff)" strokeWidth="2.5" strokeLinecap="round"
        strokeDasharray={`${Math.max(on, 2)} ${c}`} transform="rotate(-90 12 12)"
        style={{ transition: 'stroke-dasharray .4s var(--ease)' }}
      />
    </svg>
  )
}

export type DownloadState = { kind: 'none' } | { kind: 'downloading'; progress: number } | { kind: 'done' }

/** Icon-only status for track rows (28px column). */
export function DownloadIcon({ state }: { state: DownloadState }) {
  if (state.kind === 'done') return <span className="dl-done" title="Stored offline"><Icon name="checkCircle" filled /></span>
  if (state.kind === 'downloading') return <span className="dlm-busy" title={`Downloading ${Math.round(state.progress * 100)}%`}><ProgressRing progress={state.progress} size={22} /></span>
  return <span className="dl-cloud" title="Stream only"><Icon name="cloud" /></span>
}

/** Labelled status: OFFLINE / DOWNLOADING 62% / STREAM ONLY. */
export function DownloadStatus({ state }: { state: DownloadState }) {
  if (state.kind === 'done')
    return <span className="dl"><span className="dl-ic"><Icon name="check" /></span>Offline</span>
  if (state.kind === 'downloading')
    return <span className="dl"><ProgressRing progress={state.progress} />Downloading {Math.round(state.progress * 100)}%</span>
  return <span className="dl dl-stream"><span className="dl-ic"><Icon name="cloud" /></span>Stream only</span>
}

/* ── Skeleton ───────────────────────────────────────── */

/** Shimmering placeholder block. No `width` = fills the row. */
export function Skeleton({ width, height, radius = 6, style, className }: { width?: number | string; height: number | string; radius?: number | string; style?: CSSProperties; className?: string }) {
  return <span className={`skel pg-anim ${className ?? ''}`} style={{ width, height, borderRadius: radius, ...style }} aria-hidden />
}

/* ── Linear progress ─────────────────────────────── */

/**
 * 4px M3 linear progress. `value` 0..1; leave it out for the indeterminate sweep.
 * Pages position / tint it through `className` (vars `--lp-h`, `--lp-track`, `--lp-fill`).
 */
export function LinearProgress({ value, className, label }: { value?: number; className?: string; label?: string }) {
  const indet = value == null
  const pct = indet ? 0 : Math.round(Math.max(0, Math.min(1, value)) * 1000) / 10
  return (
    <div
      className={`mm-lprog ${indet ? 'is-indet' : ''} ${className ?? ''}`}
      role={label ? 'progressbar' : undefined}
      aria-label={label}
      aria-valuenow={label && !indet ? pct : undefined}
      aria-hidden={label ? undefined : true}
    >
      <span className="mm-lprog-bar" style={indet ? undefined : { width: `${pct}%` }} />
    </div>
  )
}

/** Device storage split: this app · other apps · free (Downloads, Settings). Bytes in. */
export function StorageBar({ used, free, total, className }: { used: number; free: number; total: number; className?: string }) {
  const pct = (b: number) => (total > 0 ? `${Math.max(0, Math.min(100, (b / total) * 100))}%` : '0%')
  const other = Math.max(0, total - free - used)
  return (
    <div className={`mm-store-bar ${className ?? ''}`} aria-hidden>
      <span className="mm-store-me" style={{ width: pct(used), minWidth: used ? 6 : 0 }} />
      <span className="mm-store-other" style={{ width: pct(other) }} />
      <span className="mm-store-free" />
    </div>
  )
}

/* ── Divider ("SIDE A ──── 06 TRACKS") ──────────────── */

export function Rule({ left, right }: { left?: ReactNode; right?: ReactNode }) {
  return (
    <div className="rule">
      {left != null && <span className="rule-label">{left}</span>}
      <span className="rule-line" />
      {right != null && <span className="rule-label">{right}</span>}
    </div>
  )
}

/* ── Sonar ping (refresh / loading) ─────────────────── */

export function Sonar({ size = 120, children }: { size?: number; children?: ReactNode }) {
  const motion = useMotion()
  return (
    <div className="sonar" style={{ width: size, height: size }} role="status">
      {motion ? (
        <>
          <span className="sonar-ring pg-anim" />
          <span className="sonar-ring pg-anim" />
        </>
      ) : (
        <span className="sonar-static" />
      )}
      {children ?? <span className="sonar-core" />}
    </div>
  )
}

/* ── Offline banner ─────────────────────────────────── */

export function OfflineBanner({ meta }: { meta?: ReactNode }) {
  return (
    <div className="offline-banner" role="status">
      <span className="ob-ic"><Icon name="offline" /></span>
      <span className="ob-text">
        <span className="ob-t">You’re offline</span>
        <span className="ob-b">Downloaded music still plays. Everything else comes back when you’re connected.</span>
      </span>
      {meta != null && <span className="ob-meta t-mono">{meta}</span>}
    </div>
  )
}

/* ── Empty state (redesign: a softly lit panel, two rings with an orbiting light, a glowing icon tile,
   title, one line, one action). `hue` tints the panel, tile and light; defaults to the now-playing hue. ── */

interface EmptyStateProps {
  icon: Parameters<typeof Icon>[0]['name']
  title: ReactNode
  body?: ReactNode
  actions?: ReactNode
  hue?: number
}

export function EmptyState({ icon, title, body, actions, hue }: EmptyStateProps) {
  return (
    <div className="empty" style={hue == null ? undefined : ({ '--eh': hue } as CSSProperties)}>
      <div className="empty-rings" aria-hidden>
        <span />
        <span />
        <span className="empty-orbit">
          <span className="empty-sat" />
        </span>
        <span className="empty-tile">
          <Icon name={icon} />
        </span>
      </div>
      <div className="empty-copy">
        <div className="empty-title">{title}</div>
        {body && <div className="empty-body">{body}</div>}
      </div>
      {actions && <div className="empty-actions">{actions}</div>}
    </div>
  )
}
