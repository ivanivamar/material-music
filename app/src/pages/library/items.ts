/** The Library's mixed item model (albums · artists · playlists) and its sort. */
import type { Album } from '../../state/library'
import type { Playlist } from '../../state/playlists'
import { byName, type ArtistInfo } from '../../state/views'


export type ItemType = 'album' | 'artist' | 'playlist' | 'smart'

export interface LibItem {
  type: ItemType
  id: string
  key: string
  title: string
  /** sort / group by artist */
  artist: string
  /** ms, when it came into the library */
  added: number
  year: number | null
  album?: Album
  info?: ArtistInfo
  playlist?: Playlist
  /** subtitle override (offline counts…) */
  sub?: string
}

const ms = (iso: string | null | undefined) => (iso ? Date.parse(iso) || 0 : 0)

export const albumItem = (a: Album, sub?: string): LibItem => ({ type: 'album', id: a.id, key: 'al:' + a.id, title: a.title, artist: a.artist, added: ms(a.addedAt), year: a.year ?? null, album: a, sub })
export const artistItem = (i: ArtistInfo, sub?: string): LibItem => ({
  type: 'artist',
  id: i.artist.id,
  key: 'ar:' + i.artist.id,
  title: i.artist.name,
  artist: i.artist.name,
  added: i.albums.reduce((m, a) => Math.max(m, ms(a.addedAt)), 0),
  year: null,
  info: i,
  sub,
})
export const playlistItem = (p: Playlist): LibItem => ({ type: p.smart ? 'smart' : 'playlist', id: p.id, key: 'pl:' + p.id, title: p.name, artist: '', added: ms(p.createdAt), year: null, playlist: p })

export function sortItems(items: LibItem[], sort: 'added' | 'name'): LibItem[] {
  const out = items.slice()
  return sort === 'added' ? out.sort((a, b) => b.added - a.added || byName(a.title, b.title)) : out.sort((a, b) => byName(a.title, b.title))
}

