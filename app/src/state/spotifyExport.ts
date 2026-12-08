/**
 * Export for Spotify (Dec 2026): one CSV for TuneMyMusic (tunemymusic.com/transfer/file-to-spotify,
 * also behind Spotify's own "Import your music"). TuneMyMusic matches each row to Spotify's catalogue
 * by ISRC, then title + artist + album, and lists what it couldn't find.
 *
 * Columns are TuneMyMusic's own export format: Track name, Artist name, Album, Playlist name, Type, ISRC.
 * - the whole library as one playlist ("Pelagic library"), album by album;
 * - Liked songs as Type "Favorite" (→ Spotify's Liked Songs), newest first like the app;
 * - every playlist as Type "Playlist" (smart playlists as their songs right now).
 * After uploading, TuneMyMusic lets you tick which of these to transfer.
 */
import type { Catalogue, Track } from './library'
import { playlistInfo } from './playlistViews'
import { isLikedList, type Playlist } from './playlists'

export const LIBRARY_PLAYLIST = 'Pelagic library'

const HEADER = ['Track name', 'Artist name', 'Album', 'Playlist name', 'Type', 'ISRC']

const cell = (v: string | undefined | null) => {
  const s = (v ?? '').replace(/\r?\n/g, ' ')
  return /[",]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s
}

function row(c: Catalogue, t: Track, playlist: string, type: 'Playlist' | 'Favorite'): string {
  return [t.title, t.artist, c.albums[t.albumId]?.title, playlist, type, t.isrc].map(cell).join(',')
}

/** Library order: album artist, album, disc, track. */
function libraryTracks(c: Catalogue): Track[] {
  const artistName = (t: Track) => c.artists[t.artistId]?.name ?? t.artist
  return Object.values(c.tracks).sort(
    (a, b) =>
      artistName(a).localeCompare(artistName(b), undefined, { sensitivity: 'base' }) ||
      (c.albums[a.albumId]?.title ?? '').localeCompare(c.albums[b.albumId]?.title ?? '', undefined, { sensitivity: 'base' }) ||
      a.disc - b.disc ||
      (a.track ?? 0) - (b.track ?? 0) ||
      a.title.localeCompare(b.title),
  )
}

export interface SpotifyExport {
  csv: string
  tracks: number
  liked: number
  playlists: number
  rows: number
}

export function toSpotifyCsv(c: Catalogue, playlists: Playlist[]): SpotifyExport {
  const lines = [HEADER.join(',')]
  const lib = libraryTracks(c)
  for (const t of lib) lines.push(row(c, t, LIBRARY_PLAYLIST, 'Playlist'))

  let liked = 0
  let lists = 0
  for (const p of playlists) {
    if (p.deleted) continue
    const tracks = playlistInfo(c, p).rows.map((r) => r.track).filter((t): t is Track => !!t)
    if (!tracks.length) continue
    if (isLikedList(p)) {
      liked = tracks.length
      for (const t of tracks) lines.push(row(c, t, 'Liked Songs', 'Favorite'))
    } else {
      lists++
      for (const t of tracks) lines.push(row(c, t, p.name, 'Playlist'))
    }
  }
  return { csv: lines.join('\r\n') + '\r\n', tracks: lib.length, liked, playlists: lists, rows: lines.length - 1 }
}

export function downloadSpotifyCsv(c: Catalogue, playlists: Playlist[]): SpotifyExport {
  const out = toSpotifyCsv(c, playlists)
  const blob = new Blob([out.csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `pelagic-for-spotify-${new Date().toISOString().slice(0, 10)}.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return out
}
