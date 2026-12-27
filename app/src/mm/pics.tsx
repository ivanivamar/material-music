/** Pictures for the design's cards: covers, artist photos, playlist mosaics and the drawn mix covers. */
import { partOfHour } from '../lib/daymix'
import { LeakCover } from '../pages/home/mixArt'
import { playlistInfo } from '../state/playlistViews'
import { LIKED_ID, type Playlist } from '../state/playlists'
import type { Artist, Catalogue } from '../state/library'
import type { MixPlan } from '../state/mixes'
import { DaySky } from './DaySky'
import { Sym, type Pic } from './kit'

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

/** `titled`: the mix's name is written over it (Home). */
export function mixPic(c: Catalogue, m: MixPlan, titled?: boolean): Pic {
  if (m.kind === 'day') return { node: <DaySky part={partOfHour(new Date().getHours())} titled={titled} /> }
  if (m.kind === 'disc') return { node: <span className="mm-drawn">{<LeakCover week={weekKey()} size={400} radius={0} />}</span> }
  const covers = m.coverAlbums.map((id) => c.albums[id]?.cover).filter((x): x is string => !!x)
  return { mosaic: covers, icon: 'wand_stars' }
}

/** The Monday this week started on. */
export function weekKey(now = new Date()): string {
  const d = new Date(now.getTime() - 6 * 3_600_000)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
