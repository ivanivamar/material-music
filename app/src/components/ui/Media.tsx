/** Older track row / album card props, drawn as the DS TrackRow and MediaCard. */
import type { HTMLAttributes, MouseEvent, ReactNode } from 'react'
import { SongRow } from '../list/SongRow'
import { MediaCard } from './Sonnar'
import type { DownloadState } from './Status'

interface TrackRowProps {
  n: number | string
  title: string
  subtitle?: string
  duration: string
  label?: ReactNode
  playing?: boolean
  download?: DownloadState
  onPlay?: () => void
  onMore?: (e: MouseEvent) => void
  className?: string
  rowProps?: HTMLAttributes<HTMLDivElement>
  like?: ReactNode
}

export function TrackRow({ n, title, subtitle, duration, label, playing, download, onPlay, onMore, className, rowProps, like }: TrackRowProps) {
  return <SongRow n={String(n)} title={title} sub={subtitle} colB={label} time={duration} current={playing} playing={playing} download={download} onPlay={onPlay} onMore={onMore} className={className} rowProps={rowProps as never} like={like} />
}

interface AlbumCardProps {
  title: string
  subtitle: ReactNode
  cover?: string
  playing?: boolean
  unavailable?: boolean
  offline?: boolean
  onOpen?: () => void
  onPlay?: () => void
  cardRef?: (el: HTMLDivElement | null) => void
  cardProps?: HTMLAttributes<HTMLDivElement>
}

export function AlbumCard({ title, subtitle, cover, playing, onOpen, onPlay, cardProps }: AlbumCardProps) {
  return <MediaCard title={title} subtitle={subtitle} art={{ src: cover ?? null }} current={playing} playing={playing} onOpen={onOpen} onPlay={onPlay} cardProps={cardProps} />
}
