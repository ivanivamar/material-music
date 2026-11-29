/**
 * Playlist cover (DS PlaylistCover): the custom image when there is one, else a 2×2 mosaic of the first four
 * different album covers (one album fills the tile; two or three repeat). Liked songs: the lavender heart.
 * Smart playlists: the generated cover (sparkle). Empty: the playlist glyph.
 */
import type { CSSProperties } from 'react'
import { Icon, type IconName } from '../../design/icons'
import { useCover, useLazyCover } from '../../lib/covers'
import { useLibrary, type Catalogue } from '../../state/library'
import { playlistInfo } from '../../state/playlistViews'
import { LIKED_ID, type Playlist } from '../../state/playlists'
import { MixCover, type ArtProps } from '../../components/ui'

/** a stable hue for a smart playlist's generated cover */
export function hueOf(id: string): number {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360
  return h
}

/** The cover as Art props (menus, rows): Liked / smart → generated, else the first album cover. */
export function coverOfPlaylist(c: Catalogue, p: Playlist): ArtProps {
  if (p.id === LIKED_ID) return { mix: { hue: 270, icon: 'favorite' } }
  if (p.smart) return { mix: { hue: hueOf(p.id), icon: 'auto_awesome' } }
  return { fileId: p.cover || playlistInfo(c, p).covers[0], placeholder: 'queue_music' }
}

function Tile({ id, lazy }: { id: string | undefined; lazy: boolean }) {
  const [ref, lazyUrl] = useLazyCover<HTMLDivElement>(lazy ? id : null)
  const eager = useCover(lazy ? null : id)
  const url = lazy ? lazyUrl : eager
  return <div ref={ref} className="art">{url && <img src={url} alt="" decoding="async" draggable={false} />}</div>
}

const sized = (size: number | undefined, style?: CSSProperties) => ({ ...(size ? { '--art-size': `${size}px` } : {}), ...style }) as CSSProperties

export function PlaylistCover({
  playlist,
  size,
  lazy = false,
  className,
  style,
}: {
  playlist: Playlist
  /** px, or undefined to fill the parent (aspect 1) */
  size?: number
  lazy?: boolean
  className?: string
  style?: CSSProperties
}) {
  const { data } = useLibrary()
  const custom = useCover(playlist.cover, playlist.stamps.cover)
  if (playlist.id === LIKED_ID) return <LikedCover size={size} className={className} style={style} />
  if (playlist.smart)
    return (
      <div className={['sn-art', className].filter(Boolean).join(' ')} style={sized(size, style)}>
        <MixCover hue={hueOf(playlist.id)} icon="auto_awesome" />
      </div>
    )
  const covers = data ? playlistInfo(data, playlist).covers : []
  if (playlist.cover && custom)
    return (
      <div className={['sn-art', className].filter(Boolean).join(' ')} style={sized(size, style)}>
        <img src={custom} alt="" draggable={false} />
      </div>
    )
  return <CoverMosaic covers={covers} lazy={lazy} className={className} style={sized(size, style)} />
}

/** Cover tile from a list of album covers: none → the glyph, one → it fills the tile, more → the 2×2 mosaic. */
export function CoverMosaic({ covers, lazy = false, icon = 'queue_music', className, style }: { covers: string[]; lazy?: boolean; icon?: IconName; className?: string; style?: CSSProperties }) {
  const cls = ['sn-art sn-plc', className].filter(Boolean).join(' ')
  if (covers.length === 0)
    return (
      <div className={`${cls} sn-plc--empty`} style={style}>
        <Icon name={icon} />
      </div>
    )
  const tiles = covers.length === 1 ? [covers[0]] : covers.length === 2 ? [covers[0], covers[1], covers[1], covers[0]] : covers.length === 3 ? [covers[0], covers[1], covers[2], covers[0]] : covers.slice(0, 4)
  return (
    <div className={`${cls} ${tiles.length === 1 ? 'sn-plc--one' : ''}`} style={style}>
      {tiles.map((id, i) => (
        <Tile key={i} id={id} lazy={lazy} />
      ))}
    </div>
  )
}

/** Liked songs: the lavender heart. */
export function LikedCover({ size, className, style }: { size?: number; className?: string; style?: CSSProperties }) {
  return (
    <div className={['sn-art sn-plc sn-plc--liked', className].filter(Boolean).join(' ')} style={sized(size, style)} role="img" aria-label="Liked songs">
      <Icon name="favorite" filled />
    </div>
  )
}
