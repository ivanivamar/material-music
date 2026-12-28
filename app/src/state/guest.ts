/**
 * An artist who isn't in the library, in a popup (28 Dec 2026): opened from Fans also like, the search, the player,
 * song rows and concerts. A pile of pages: the artist, an album, another artist… The popup is mm/GuestPopup.tsx.
 */
import { useSyncExternalStore } from 'react'
import { fetchDzAlbum, fetchDzDiscography, fetchDzSimilar, searchDzArtists, type DzTopTrack } from '../lib/deezer'
import { nameKey } from '../lib/songArtists'
import { cached, dzTop } from './artistExtras'
import { playPreview, stopPreview } from './preview'

export interface GuestArtist {
  /** Deezer artist id; missing = found by the name */
  id?: number
  name: string
  picture?: string | null
}
export interface GuestPage {
  artist: GuestArtist
  album?: { id: number; t: string; cover: string | null }
  /** the song it was opened with, shown first */
  song?: DzTopTrack
}

let pages: GuestPage[] = []
const subs = new Set<() => void>()
const set = (p: GuestPage[]) => {
  pages = p
  subs.forEach((f) => f())
}

export const songKey = (t: DzTopTrack) => `dz:${t.id}`

export const guest = {
  open(artist: GuestArtist) {
    set([...pages, { artist }])
  },
  /** `alone`: no artist page to go back to (its artist is in the library) */
  openAlbum(artist: GuestArtist, album: NonNullable<GuestPage['album']>, alone?: boolean) {
    set([...(pages.length || alone ? pages : [{ artist }]), { artist, album }])
  },
  /** its artist, with its preview on */
  openSong(t: DzTopTrack) {
    set([...pages, { artist: { id: t.ar.id, name: t.ar.n }, song: t }])
    if (t.p) playPreview(songKey(t), t.p)
  },
  back() {
    if (pages.length > 1) set(pages.slice(0, -1))
    else guest.close()
  },
  close() {
    if (!pages.length) return
    set([])
    stopPreview()
  },
}
export const useGuest = () =>
  useSyncExternalStore(
    (l) => (subs.add(l), () => void subs.delete(l)),
    () => pages,
    () => pages,
  )

const HOUR = 3_600_000
export const discography = (id: number) => cached(`disco:${id}`, 6 * HOUR, () => fetchDzDiscography(id))
export const albumOf = (id: number) => cached(`dzalbum:${id}`, HOUR / 6, () => fetchDzAlbum(id))
export const similar = (id: number) => cached(`similar:${id}`, 6 * HOUR, () => fetchDzSimilar(id))
export const popular = (id: number) => dzTop(id, 20).then((r) => r?.tracks.filter((t) => t.p) ?? null)

/** The Deezer artist with this name. One written in another script ("Yorushika" for ヨルシカ) is Deezer's first answer. */
export const byName = (name: string) =>
  cached(`dzname:${nameKey(name)}`, HOUR, async () => {
    const hits = await searchDzArtists(name)
    return hits.find((a) => nameKey(a.name) === nameKey(name)) ?? (/[^\P{L}\p{Script=Latin}]/u.test(name) ? (hits[0] ?? null) : null)
  })
