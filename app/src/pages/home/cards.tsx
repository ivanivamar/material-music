/**
 * Home cards, drawn with the DS MediaCard / ArtistCard: album, mix, radio and smart playlist squares, artist
 * circles, the New smart playlist card and loading placeholders. Each keeps its own play action and menu.
 * Also used by Library, Mix and the recap shelf.
 */
import { useSyncExternalStore, type MouseEvent, type ReactNode } from 'react'
import { ArtistCard as DsArtistCard, Button, MediaCard, NewCard, Skeleton, artistArt, type ArtProps } from '../../components/ui'
import { Icon } from '../../design/icons'
import { actions, trackDrag } from '../../actions/actions'
import { playPlaylist } from '../../actions/ops'
import { albumHref, artistHref, go, mixHref, playlistHref } from '../../shell/routes'
import type { Album, Artist, Catalogue } from '../../state/library'
import { playMix, type MixPlan, type RadioCard as Radio } from '../../state/mixes'
import { playerStore, usePlayer } from '../../state/player'
import { playlistInfo } from '../../state/playlistViews'
import type { Playlist } from '../../state/playlists'
import { radioStore } from '../../state/radio'
import { PHONE_QUERY } from '../../state/viewport'
import { plural } from '../../state/views'
import { albumTrackIds, artistTrackIds, playList } from '../library/playback'
import { hueOf } from '../playlists/PlaylistCover'
import type { IconName } from '../../design/icons'

/* ── Sizes ──────────────────────────────────────────── */

const subPhone = (cb: () => void) => {
  const mq = window.matchMedia(PHONE_QUERY)
  mq.addEventListener('change', cb)
  return () => mq.removeEventListener('change', cb)
}
/** 'desk' | 'phone' */
export function useHomeSize(): 'desk' | 'phone' | 'narrow' {
  const phone = useSyncExternalStore(subPhone, () => window.matchMedia(PHONE_QUERY).matches, () => false)
  return phone ? 'phone' : 'desk'
}
/** card width: the DS 180px on desktop, 148px on the phone */
export const cardSize = (s: ReturnType<typeof useHomeSize>) => (s === 'desk' ? 180 : 148)
export const avatarSize = cardSize

/** Is the player on this context (and is it playing)? */
export function usePlayingContext(kind: string, id: string): { active: boolean; playing: boolean } {
  const p = usePlayer()
  const active = p.index >= 0 && p.context?.kind === kind && p.context.id === id
  return { active, playing: active && p.playing }
}

/* ── Generated covers ───────────────────────────────── */

const MIX_LOOK: Record<MixPlan['kind'], { icon?: IconName; label?: string }> = {
  day: { icon: 'wb_twilight', label: 'Day mix' },
  disc: { icon: 'explore', label: 'Discovery' },
  daily: {},
  deep: { icon: 'album', label: 'Deep cuts' },
  redis: { icon: 'history', label: 'Rediscover' },
}

/** A mix's generated cover (DS MixCover): its hue, a label and an icon. */
export function mixArt(m: Pick<MixPlan, 'kind' | 'hue' | 'title' | 'n'>): ArtProps {
  const look = MIX_LOOK[m.kind]
  return { mix: { hue: m.hue, icon: look.icon, label: look.label ?? (m.kind === 'daily' ? `Daily Mix ${m.n ?? ''}`.trim() : m.title) } }
}

export function radioArtSeed(c: Catalogue, r: Pick<Radio, 'seed' | 'artistId' | 'albumId' | 'name'>) {
  return {
    type: r.seed.type,
    artist: r.seed.type === 'artist' ? (c.artists[r.artistId] ?? null) : null,
    cover: r.albumId ? c.albums[r.albumId]?.cover : null,
    name: r.seed.type === 'artist' ? (c.artists[r.artistId]?.name ?? r.name) : r.name,
  }
}

/** A radio's generated cover: the seed's hue, its name, the sensors icon. */
export function radioArt(r: Pick<Radio, 'name' | 'id'>): ArtProps {
  return { mix: { hue: hueOf(r.id), icon: 'sensors', label: r.name } }
}

/** Older card frame (Library grid): a MediaCard with the given art node. */
export function CardFrame({
  art,
  title,
  subtitle,
  size,
  active,
  playing,
  onOpen,
  onPlay,
  extra,
  round,
  titleNode,
}: {
  art: ReactNode | ArtProps
  title: string
  titleNode?: ReactNode
  round?: boolean
  letter?: string
  subtitle: ReactNode
  size: number
  active: boolean
  playing: boolean
  onOpen: () => void
  onPlay: () => void
  onShuffle?: () => void
  className?: string
  extra?: Record<string, unknown>
  dim?: boolean
}) {
  const artProps: ArtProps = art && typeof art === 'object' && !('$$typeof' in (art as object)) ? (art as ArtProps) : {}
  return (
    <MediaCard
      title={titleNode ?? title}
      subtitle={subtitle}
      art={{ ...artProps, round }}
      width={size}
      current={active}
      playing={playing}
      onOpen={onOpen}
      onPlay={() => (active ? playerStore.toggle() : onPlay())}
      onMore={extra?.onContextMenu as ((e: MouseEvent) => void) | undefined}
      cardProps={extra as React.HTMLAttributes<HTMLDivElement>}
    />
  )
}

/* ── Cards ──────────────────────────────────────────── */

export function AlbumCardHome({ c, album, subtitle, size, overlay }: { c: Catalogue; album: Album; subtitle: ReactNode; size?: number; overlay?: ReactNode }) {
  const st = usePlayingContext('album', album.id)
  const ids = () => albumTrackIds(c, album.id)
  return (
    <MediaCard
      title={album.title}
      subtitle={subtitle}
      art={{ fileId: album.cover, placeholder: 'album' }}
      width={size}
      overlay={overlay}
      current={st.active}
      playing={st.playing}
      href={albumHref(album.id)}
      onPlay={() => (st.active ? playerStore.toggle() : playList(ids(), { kind: 'album', id: album.id, label: album.title }))}
      onMore={(e) => actions.menu({ kind: 'album', albumId: album.id }, e)}
      cardProps={trackDrag(ids, album.title) as React.HTMLAttributes<HTMLDivElement>}
    />
  )
}

export function MixCard({ mix, size }: { c?: Catalogue; mix: MixPlan; size?: number }) {
  const st = usePlayingContext('mix', mix.id)
  return (
    <MediaCard
      title={mix.title}
      subtitle={mix.sub}
      art={mixArt(mix)}
      width={size}
      current={st.active}
      playing={st.playing}
      onOpen={() => go(mixHref(mix.id))}
      onPlay={() => (st.active ? playerStore.toggle() : playMix(mix))}
      onMore={mix.kind === 'disc' ? undefined : (e) => actions.menu({ kind: 'mix', mixId: mix.id }, e)}
      cardProps={mix.kind === 'disc' ? undefined : (trackDrag(() => mix.trackIds, mix.title) as React.HTMLAttributes<HTMLDivElement>)}
    />
  )
}

export function RadioCardView({ radio, size }: { c?: Catalogue; radio: Radio; size?: number }) {
  const st = usePlayingContext('radio', radio.id)
  const start = () => (st.active ? playerStore.toggle() : radioStore.start(radio.seed))
  return <MediaCard title={radio.title} subtitle={radio.sub} art={radioArt(radio)} width={size} current={st.active} playing={st.playing} onOpen={start} onPlay={start} />
}

/** Artist circle; `bar`: share of the top artist's plays (0–1), drawn as a thin bar. */
export function ArtistCard({ c, artist, size, sub, bar }: { c: Catalogue; artist: Artist; size?: number; sub: string; bar?: number; plays?: number }) {
  return (
    <div className="sn-artist-wrap" {...trackDrag(() => artistTrackIds(c, artist.id), artist.name)}>
      <DsArtistCard
        name={artist.name}
        subtitle={
          bar != null ? (
            <>
              <span className="sn-artist-bar" title={sub}>
                <i style={{ width: `${Math.round(bar * 100)}%` }} />
              </span>
              {sub}
            </>
          ) : (
            sub
          )
        }
        art={artistArt(artist)}
        href={artistHref(artist.id)}
        width={size}
        onMore={(e) => actions.menu({ kind: 'artist', artistId: artist.id }, e)}
      />
    </div>
  )
}

export function SmartCard({ c, playlist, size }: { c: Catalogue; playlist: Playlist; size?: number }) {
  const st = usePlayingContext('playlist', playlist.id)
  const n = playlistInfo(c, playlist).ids.length
  return (
    <MediaCard
      title={playlist.name}
      subtitle={`${plural(n, 'song', 'songs')} · updates itself`}
      art={{ mix: { hue: hueOf(playlist.id), icon: 'auto_awesome', label: playlist.name } }}
      width={size}
      current={st.active}
      playing={st.playing}
      href={playlistHref(playlist.id)}
      onPlay={() => (st.active ? playerStore.toggle() : playPlaylist(playlist.id))}
      onMore={(e) => actions.menu({ kind: 'playlist', playlistId: playlist.id }, e)}
    />
  )
}

/** New smart playlist (DS NewSmartCard). */
export function NewSmartCard({ size }: { size?: number }) {
  return <NewCard label="New smart playlist" subtitle="Rules that update themselves" icon="auto_awesome" width={size} onClick={() => actions.smartPlaylist()} />
}

export function SmartInvite() {
  return (
    <div className="card card-lg sn-invite">
      <span className="sn-empty-ic">
        <Icon name="auto_awesome" filled />
      </span>
      <span className="sn-invite-text">
        <span className="sn-t-card">Playlists that fill themselves</span>
        <span className="sn-t-body sn-t-muted">Pick a few rules, like never played, added this month or longer than 6 minutes. The playlist keeps itself up to date.</span>
      </span>
      <Button variant="primary" icon="add" onClick={() => actions.smartPlaylist()}>
        New smart playlist
      </Button>
    </div>
  )
}

export function SkelCard({ size }: { size?: number; kind?: 'mix' | 'radio' }) {
  return (
    <div className="sn-card" style={size ? { width: size } : undefined} aria-hidden>
      <Skeleton height={size ?? 180} width="100%" radius={8} />
      <span className="sn-card-text">
        <Skeleton width="72%" height={14} />
        <Skeleton width="50%" height={12} />
      </span>
    </div>
  )
}
