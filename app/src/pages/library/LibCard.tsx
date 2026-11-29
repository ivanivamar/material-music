/**
 * A library item as a DS card: an album (MediaCard), an artist (round ArtistCard) or a playlist / smart
 * playlist (MediaCard with its cover). Play, menu, drag onto a sidebar playlist. Library, Search and More by use it.
 */
import type { ReactNode } from 'react'
import { ArtistCard, MediaCard, artistArt } from '../../components/ui'
import { actions, trackDrag } from '../../actions/actions'
import { playPlaylist } from '../../actions/ops'
import { albumHref, artistHref, playlistHref } from '../../shell/routes'
import type { Catalogue } from '../../state/library'
import { playerStore } from '../../state/player'
import { playlistInfo } from '../../state/playlistViews'
import { LIKED_ID } from '../../state/playlists'
import { RELEASE_LABEL, albumInfos } from '../../state/views'
import { usePlayingContext } from '../home/cards'
import { coverOfPlaylist } from '../playlists/PlaylistCover'
import { albumTrackIds, artistTrackIds, playList } from './playback'
import type { LibItem } from './libgrid'

export function LibCard({ c, item, title, sub, withKind = true }: { c: Catalogue; item: LibItem; title?: ReactNode; sub?: ReactNode; withKind?: boolean }) {
  const kind = item.type === 'album' ? 'album' : item.type === 'artist' ? 'artist' : 'playlist'
  const st = usePlayingContext(kind, item.id)
  if (item.type === 'album' && item.album) {
    const a = item.album
    const info = albumInfos(c).get(a.id)
    const ids = () => albumTrackIds(c, a.id)
    return (
      <MediaCard
        title={title ?? a.title}
        subtitle={sub ?? item.sub ?? [withKind ? (info ? RELEASE_LABEL[info.kind].one : 'Album') : null, a.artist, withKind ? null : a.year].filter(Boolean).join(' · ')}
        art={{ fileId: a.cover, placeholder: 'album' }}
        href={albumHref(a.id)}
        current={st.active}
        playing={st.playing}
        onPlay={() => (st.active ? playerStore.toggle() : playList(ids(), { kind: 'album', id: a.id, label: a.title }))}
        onMore={(e) => actions.menu({ kind: 'album', albumId: a.id }, e)}
        cardProps={trackDrag(ids, a.title) as React.HTMLAttributes<HTMLDivElement>}
      />
    )
  }
  if (item.type === 'artist' && item.info) {
    const ar = item.info.artist
    const n = item.info.albums.length
    return (
      <ArtistCard
        name={title ?? ar.name}
        subtitle={sub ?? item.sub ?? `${withKind ? 'Artist · ' : ''}${n} ${n === 1 ? 'album' : 'albums'}${withKind ? '' : ` · ${item.info.tracks} songs`}`}
        art={artistArt(ar)}
        href={artistHref(ar.id)}
        onMore={(e) => actions.menu({ kind: 'artist', artistId: ar.id }, e)}
      />
    )
  }
  const p = item.playlist!
  const n = playlistInfo(c, p).ids.length
  void artistTrackIds
  return (
    <MediaCard
      title={title ?? p.name}
      subtitle={sub ?? `${p.id === LIKED_ID ? 'Auto playlist' : p.smart ? 'Smart playlist' : 'Playlist'} · ${n.toLocaleString('en-GB')} ${n === 1 ? 'song' : 'songs'}`}
      art={coverOfPlaylist(c, p)}
      href={playlistHref(p.id)}
      current={st.active}
      playing={st.playing}
      onPlay={() => (st.active ? playerStore.toggle() : playPlaylist(p.id))}
      onMore={(e) => actions.menu({ kind: 'playlist', playlistId: p.id }, e)}
    />
  )
}
