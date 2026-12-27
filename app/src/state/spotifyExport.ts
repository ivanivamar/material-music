/**
 * Export for Spotify (Dec 2026): one CSV for TuneMyMusic (tunemymusic.com/transfer/file-to-spotify,
 * also behind Spotify's own "Import your music"). TuneMyMusic matches each row to Spotify's catalogue
 * by ISRC, then title + artist + album, and lists what it couldn't find.
 *
 * Columns are TuneMyMusic's own export format: Track name, Artist name, Album, Playlist name, Type, ISRC.
 * - every album in the library as Type "Album" (→ Spotify saved albums), one row per album;
 * - every album artist as Type "Artist" (→ followed artists), one row per artist;
 * - Liked songs as Type "Favorite" (→ Spotify's Liked Songs), newest first like the app;
 * - every playlist as Type "Playlist" (smart playlists as their songs right now).
 * After uploading, TuneMyMusic lets you tick which of these to transfer.
 */
import type { Catalogue, Track } from './library'
import { playlistInfo } from './playlistViews'
import { isLikedList, type Playlist } from './playlists'

const HEADER = ['Track name', 'Artist name', 'Album', 'Playlist name', 'Type', 'ISRC']

const cell = (v: string | undefined | null) => {
  const s = (v ?? '').replace(/\r?\n/g, ' ')
  return /[",]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s
}

function row(c: Catalogue, t: Track, playlist: string, type: 'Playlist' | 'Favorite'): string {
  return [t.title, t.artist, c.albums[t.albumId]?.title, playlist, type, t.isrc].map(cell).join(',')
}

const line = (...cells: (string | undefined)[]) => cells.map(cell).join(',')
const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' })

export interface SpotifyExport {
  csv: string
  albums: number
  artists: number
  liked: number
  playlists: number
  rows: number
}

export function toSpotifyCsv(c: Catalogue, playlists: Playlist[]): SpotifyExport {
  const lines = [HEADER.join(',')]
  // only albums / artists that still have songs (the catalogue can keep empty ones)
  const live = new Set(Object.values(c.tracks).map((t) => t.albumId))
  const albums = Object.values(c.albums)
    .filter((a) => live.has(a.id))
    .sort((a, b) => byName(a.artist, b.artist) || (a.year ?? 0) - (b.year ?? 0) || byName(a.title, b.title))
  for (const a of albums) lines.push(line('', a.artist, a.title, '', 'Album', ''))
  const artistIds = new Set(albums.map((a) => a.artistId))
  const artists = Object.values(c.artists)
    .filter((a) => artistIds.has(a.id))
    .sort((a, b) => byName(a.name, b.name))
  for (const a of artists) lines.push(line('', a.name, '', '', 'Artist', ''))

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
  return { csv: lines.join('\r\n') + '\r\n', albums: albums.length, artists: artists.length, liked, playlists: lists, rows: lines.length - 1 }
}

export function downloadSpotifyCsv(c: Catalogue, playlists: Playlist[]): SpotifyExport {
  const out = toSpotifyCsv(c, playlists)
  const blob = new Blob([out.csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `material-music-for-spotify-${new Date().toISOString().slice(0, 10)}.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return out
}
