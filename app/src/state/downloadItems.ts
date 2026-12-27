/**
 * What the Downloads page lists: the albums, artists, playlists and songs as they were downloaded, made from the
 * pins and what the phone has stored (state/downloads.ts works with files and albums only). While the whole library
 * downloads it is one item, and each album joins the list as it arrives.
 */
import { downloadsStore, fileFor, qualityOf, type AlbumPlan, type DownloadsState } from './downloads'
import { tracksByAlbum, type Catalogue } from './library'
import { playlistInfo } from './playlistViews'
import { playlistsStore } from './playlists'
import { artistInfos } from './views'

export interface DownloadItem {
  key: string
  kind: 'album' | 'artist' | 'playlist' | 'track' | 'all'
  id: string
  title: string
  /** Playlist, Artist, or whose it is */
  by: string
  /** its songs, in order */
  tracks: string[]
  /** songs on the phone */
  done: number
  /** songs Drive refused */
  failed: number
  /** nothing left to try: what is missing was refused */
  broken: boolean
  complete: boolean
  /** Drive files it wants */
  files: string[]
  bytes: number
  bytesDone: number
  at: number
  /** the albums whose quality it decides (a playlist's songs from albums downloaded whole keep the album's) */
  own: string[]
  original: boolean
  canSwitch: boolean
}

const RANK = { album: 0, artist: 1, all: 2, playlist: 3, track: 3 }

export function downloadItems(s: DownloadsState, c: Catalogue): DownloadItem[] {
  const { pins } = s.prefs
  const failed = new Set(s.native?.failed.map((f) => f.id))
  const byTracks = tracksByAlbum(c)
  const whole = pins.some((p) => p.kind === 'all')
  const out: DownloadItem[] = []

  const make = (kind: DownloadItem['kind'], id: string, title: string, by: string, at: number, tracks: string[], own: string[], extra: string[] = []) => {
    const files = new Set(extra)
    const it: DownloadItem = { key: `${kind}:${id}`, kind, id, title, by, tracks: [], done: 0, failed: 0, broken: false, complete: false, files: [], bytes: 0, bytesDone: 0, at, own, original: false, canSwitch: false }
    for (const tid of new Set(tracks)) {
      const t = c.tracks[tid]
      const fid = t && s.plan.byAlbum.get(t.albumId)?.trackFiles.get(tid)
      if (!fid) continue
      it.tracks.push(tid)
      files.add(fid)
      it.bytes += fileFor(t, qualityOf(s.prefs, t.albumId))?.size ?? 0
      const have = s.stored.get(fid)
      if (have !== undefined) {
        it.done++
        it.bytesDone += have
      } else if (failed.has(fid)) it.failed++
    }
    it.files = [...files]
    const missing = it.files.filter((f) => !s.stored.has(f) && !(extra.includes(f) && failed.has(f)))
    it.complete = it.tracks.length > 0 && missing.length === 0
    it.broken = missing.length > 0 && missing.every((f) => failed.has(f))
    it.original = own.length > 0 && own.every((a) => qualityOf(s.prefs, a) === 'flac')
    it.canSwitch = own.some((a) => byTracks.get(a)?.some((t) => t.mobile?.id && t.flac?.id))
    if (it.tracks.length) out.push(it)
  }
  const covered = (ap: AlbumPlan | undefined) => !!ap && !ap.partial
  const album = (ap: AlbumPlan, at: number) => {
    const a = c.albums[ap.albumId]
    // in the album's own order, and its cover too
    if (a) make('album', a.id, a.title, a.artist, at, (byTracks.get(a.id) ?? []).map((t) => t.id), [a.id], a.cover ? [a.cover] : [])
  }

  if (whole) {
    const albums = s.plan.albums.filter(covered)
    for (const ap of albums) album(ap, ap.at)
    const all = out.splice(0)
    const at = pins.find((p) => p.kind === 'all')!.at
    make('all', '*', 'Your whole library', '', at, albums.flatMap((ap) => [...ap.trackFiles.keys()]), [], albums.flatMap((ap) => ap.files.map((f) => f.id)))
    const lib = out.pop()
    if (lib && !lib.complete) out.push(lib)
    out.push(...all.filter((x) => x.complete))
  }
  const artists = new Set(whole ? [] : pins.filter((p) => p.kind === 'artist').map((p) => p.id))
  for (const pin of pins) {
    if (pin.kind === 'playlist') {
      const p = playlistsStore.get().byId.get(pin.id)
      if (!p) continue
      const ids = playlistInfo(c, p).ids
      make('playlist', p.id, p.name, 'Playlist', pin.at, ids, [...new Set(ids.map((id) => c.tracks[id]?.albumId))].filter((a): a is string => !!a && !covered(s.plan.byAlbum.get(a))))
    } else if (whole) continue
    else if (pin.kind === 'artist') {
      const a = c.artists[pin.id]
      const albums = (artistInfos(c).get(pin.id)?.albums ?? []).filter((x) => covered(s.plan.byAlbum.get(x.id)))
      if (a) make('artist', a.id, a.name, 'Artist', pin.at, albums.flatMap((x) => (byTracks.get(x.id) ?? []).map((t) => t.id)), albums.map((x) => x.id), albums.flatMap((x) => (x.cover ? [x.cover] : [])))
    } else if (pin.kind === 'album') {
      const ap = s.plan.byAlbum.get(pin.id)
      if (ap && !artists.has(c.albums[pin.id]?.artistId ?? '')) album(ap, pin.at)
    } else if (pin.kind === 'track') {
      const t = c.tracks[pin.id]
      if (t && !covered(s.plan.byAlbum.get(t.albumId))) make('track', t.id, t.title, t.artist, pin.at, [t.id], [t.albumId])
    }
  }
  return out
}

/** The order the phone gets them in. */
export const inLine = (l: DownloadItem[]) => l.filter((x) => !x.complete).sort((a, b) => Number(a.broken) - Number(b.broken) || RANK[a.kind] - RANK[b.kind] || a.at - b.at)

/** Take it off the phone. Gives the bytes that go (songs something else wants stay). */
export function removeItem(it: DownloadItem): number {
  const { stored } = downloadsStore.get()
  if (it.kind === 'all') downloadsStore.stopLibrary()
  else if (it.kind === 'album') downloadsStore.removeAlbum(it.id)
  else if (it.kind === 'artist') downloadsStore.removeArtist(it.id)
  else if (it.kind === 'playlist') downloadsStore.removePlaylist(it.id)
  else downloadsStore.removeTrack(it.id)
  const left = new Set(downloadsStore.get().plan.items.map((f) => f.id))
  return it.files.reduce((n, f) => n + (left.has(f) ? 0 : (stored.get(f) ?? 0)), 0)
}

