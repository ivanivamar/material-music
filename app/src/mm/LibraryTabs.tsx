/**
 * Library's tabs (31 Dec 2026): the open one is a white pill with a few pictures of what is in it, yours: covers, round
 * artists, playlists' mosaics, and for Songs covers cut into the bars of a sound. The others are quiet, with an icon.
 */
import { useMemo, type CSSProperties } from 'react'
import type { LibraryTab } from '../shell/routes'
import { useHistory } from '../state/history'
import type { Catalogue } from '../state/library'
import { LIKED_ID, sidebarOrder, usePlaylists } from '../state/playlists'
import { useIsPhone } from '../state/viewport'
import { allAlbums, sortAlbums } from '../state/views'
import { Picture, Sym, cx, type Pic } from './kit'
import { artPic, coverPic, playlistPic } from './pics'

const TABS: [LibraryTab, string, string][] = [
  ['all', 'All', 'grid_view'],
  ['albums', 'Albums', 'album'],
  ['artists', 'Artists', 'artist'],
  ['playlists', 'Playlists', 'queue_music'],
  ['songs', 'Songs', 'music_note'],
]
/** how tall each bar of Songs is */
const BARS = [0.7, 1, 0.82]

/** The newest albums, the artists played most, the first playlists and the songs heard last. */
function usePictures(c: Catalogue): Record<LibraryTab, Pic[]> {
  const { plays } = useHistory()
  const { list } = usePlaylists()
  return useMemo(() => {
    const cover = (id: string | undefined) => (id ? c.albums[id]?.cover : null)
    const added = sortAlbums(allAlbums(c), 'added').filter((a) => a.cover)
    const albums = added.slice(0, 3).map((a) => coverPic(a.cover))

    const heard = new Map<string, number>()
    const songs = new Set<string>()
    const latest = [...plays].sort((a, b) => b.at - a.at)
    for (const p of latest) {
      const t = c.tracks[p.trackId]
      if (!t) continue
      const artist = c.albums[t.albumId]?.artistId ?? t.artistId
      heard.set(artist, (heard.get(artist) ?? 0) + 1)
      const own = cover(t.albumId)
      if (own && songs.size < BARS.length) songs.add(own)
    }
    // nothing played yet: the oldest albums, so that Songs doesn't look like Albums
    for (const a of [...added].reverse()) if (songs.size < BARS.length) songs.add(a.cover!)
    const artists = Object.values(c.artists)
      .sort((a, b) => (heard.get(b.id) ?? 0) - (heard.get(a.id) ?? 0))
      .slice(0, 12)
      .map((a) => artPic(c, a))
      .filter((p) => p.fileId)
      .slice(0, 3)
    const ordered = sidebarOrder(list)
    const lists = [...ordered.filter((p) => p.id !== LIKED_ID), ...ordered.filter((p) => p.id === LIKED_ID)]
      .map((p) => playlistPic(c, p))
      .filter((p) => p.node || p.fileId || p.mosaic?.length)
      .slice(0, 3)
    return { all: [albums[0], artists[0], lists[0]].filter(Boolean), albums, artists, playlists: lists, songs: [...songs].map(coverPic) }
  }, [c, plays, list])
}

export function LibraryTabs({ c, tab, counts, onTab }: { c: Catalogue; tab: LibraryTab; counts: Record<LibraryTab, string>; onTab: (t: LibraryTab) => void }) {
  const phone = useIsPhone()
  const pictures = usePictures(c)
  return (
    <div className="ltp" role="tablist" aria-label="What to show">
      {TABS.map(([k, name, icon]) => {
        const label = <b>{name}</b>
        return (
          <button key={k} type="button" className={cx('ltb ib', k === tab && 'on')} role="tab" aria-selected={k === tab} aria-label={counts[k] ? `${name}, ${counts[k]}` : name} title={phone ? undefined : name} onClick={() => onTab(k)}>
            <span className="ltx lti">
              <span>
                <Sym name={icon} />
              </span>
            </span>
            <span className="ltx">
              <span className="ltv" aria-hidden="true">
                {pictures[k].map((pic, i) => (
                  <i key={i} className={k === 'songs' ? 'b' : pic.round ? 'r' : undefined} style={{ '--i': i, '--h': BARS[i] } as CSSProperties}>
                    <Picture pic={pic} r="0" />
                  </i>
                ))}
              </span>
            </span>
            {phone ? (
              <span className="ltx">
                <span>{label}</span>
              </span>
            ) : (
              <>
                {label}
                <span className="ltx">
                  <span>{counts[k] && <span className="ltn">{counts[k]}</span>}</span>
                </span>
              </>
            )}
          </button>
        )
      })}
    </div>
  )
}
