/** Pictures for the design's cards: covers, artist photos, playlist mosaics and the drawn mix covers. */
import { playlistInfo } from '../state/playlistViews'
import { LIKED_ID, type Playlist } from '../state/playlists'
import type { Artist, Catalogue } from '../state/library'
import type { MixPlan } from '../state/mixes'
import { DiscoveryCover } from './DiscoveryCover'
import { Sym, type Pic } from './kit'
import { mixArt, MixPicture } from './MixArt'

export const coverPic = (cover: string | null | undefined): Pic => ({ fileId: cover, icon: 'album' })

/** An artist's photo; without one, the cover of an album of theirs. */
export function artPic(c: Catalogue, a: Artist | undefined): Pic {
  if (a?.image) return { fileId: a.image.id, v: a.image.v, round: true, icon: 'artist' }
  const own = a && Object.values(c.albums).find((x) => x.artistId === a.id && x.cover)
  return { fileId: own?.cover, round: true, icon: 'artist' }
}

export const LikedPic = () => (
  <span className="orb mm-liked">
    <Sym name="favorite-fill" size={24} />
  </span>
)

/** Your cover, else the first four albums in it. */
export function playlistPic(c: Catalogue, p: Playlist): Pic {
  if (p.id === LIKED_ID) return { node: <LikedPic /> }
  if (p.cover) return { fileId: p.cover, icon: 'queue_music' }
  const covers = playlistInfo(c, p).covers
  return { mosaic: covers, icon: p.smart ? 'wand_stars' : 'queue_music' }
}

export function mixPic(c: Catalogue, m: MixPlan): Pic {
  const art = mixArt(m)
  if (art) return { node: <MixPicture id={art} /> }
  if (m.kind === 'disc') return { node: <span className="mm-drawn"><DiscoveryCover /></span> }
  const covers = m.coverAlbums.map((id) => c.albums[id]?.cover).filter((x): x is string => !!x)
  return { mosaic: covers, icon: 'wand_stars' }
}

/** The order of the mixes on Home: the Day mix, the month and the year, what brings your own music back, and the mixes by their genre. */
const ORDER = ['day', 'month', 'year', 'redis', 'deep', 'daily']
export const homeOrder = (mixes: MixPlan[]) => mixes.filter((m) => m.kind !== 'disc').sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))

/** The one whole cover each daily mix has on Home, never the same one twice. By mix id. */
export function homeCovers(c: Catalogue, mixes: MixPlan[]): Map<string, string | undefined> {
  const out = new Map<string, string | undefined>()
  const used = new Set<string>()
  for (const m of homeOrder(mixes)) {
    if (mixArt(m)) continue
    const covers = m.coverAlbums.map((id) => c.albums[id]?.cover).filter((x): x is string => !!x)
    const cover = covers.find((x) => !used.has(x)) ?? covers[0]
    if (cover) used.add(cover)
    out.set(m.id, cover)
  }
  return out
}
