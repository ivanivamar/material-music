/** Library: everything, or albums, artists, playlists and songs, each with its sort. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { actions, trackDrag } from '../actions/actions'
import { playPlaylist } from '../actions/ops'
import { ListWindow } from '../components/list/SongList'
import { useToast } from '../components/ui'
import { albumItem, artistItem, playlistItem, sortItems, type LibItem } from '../pages/library/items'
import { albumTrackIds, artistTrackIds, playList } from '../pages/library/playback'
import { albumHref, artistHref, go, libraryHref, playlistHref, type LibraryTab } from '../shell/routes'
import { libraryStats, useLibrary, type Catalogue, type Track } from '../state/library'
import { libraryPrefs, useLibraryPrefs, type ArtistSort, type MixedSort } from '../state/libraryPrefs'
import { playerStore, usePlayer } from '../state/player'
import { playlistInfo } from '../state/playlistViews'
import { LIKED_ID, usePlaylists } from '../state/playlists'
import { useIsPhone } from '../state/viewport'
import { RELEASE_LABEL, albumInfos, allAlbums, allTracks, artistsByName, byName, sortAlbums, sortTracks, type AlbumSort, type SongSort } from '../state/views'
import { Card, Sym, sx } from './kit'
import { artPic, coverPic, playlistPic } from './pics'
import { RowHead, SongRow, SortChip, albumsN, qualityWord, shortAgo, songsN } from './rows'

const TABS: [LibraryTab, string][] = [
  ['all', 'All'],
  ['albums', 'Albums'],
  ['artists', 'Artists'],
  ['playlists', 'Playlists'],
  ['songs', 'Songs'],
]
const ADDED = { value: 'added', label: 'Recently added' }
const NAME = { value: 'name', label: 'A–Z' }
const SORTS: Record<LibraryTab, { value: string; label: string }[]> = {
  all: [ADDED, NAME],
  albums: [ADDED, { value: 'title', label: 'A–Z' }, { value: 'artist', label: 'Artist' }, { value: 'year', label: 'Release year' }],
  artists: [ADDED, NAME, { value: 'albums', label: 'Most albums' }],
  playlists: [ADDED, NAME],
  songs: [ADDED, { value: 'title', label: 'A–Z' }, { value: 'artist', label: 'Artist' }, { value: 'album', label: 'Album' }, { value: 'duration', label: 'Duration' }],
}
const CTX = { kind: 'library' as const, id: 'songs', label: 'Songs in your library' }

/** cards drawn so far, per tab: a big library grows as you scroll, and Back finds the same place */
const drawn = new Map<string, number>()
const STEP = 140

export function Library({ tab: routeTab }: { tab: LibraryTab | null }) {
  const { data } = useLibrary()
  const prefs = useLibraryPrefs()
  const phone = useIsPhone()
  const toast = useToast()
  const { list: lists } = usePlaylists()
  const tab = routeTab ?? prefs.tab

  const sort: string = tab === 'albums' ? prefs.albumSort : tab === 'artists' ? prefs.artistSort : tab === 'playlists' ? prefs.playlistSort : tab === 'songs' ? prefs.songSort : prefs.allSort
  const setSort = (v: string) => {
    if (tab === 'albums') libraryPrefs.set({ albumSort: v as AlbumSort })
    else if (tab === 'artists') libraryPrefs.set({ artistSort: v as ArtistSort })
    else if (tab === 'playlists') libraryPrefs.set({ playlistSort: v as MixedSort })
    else if (tab === 'songs') libraryPrefs.set({ songSort: v as SongSort })
    else libraryPrefs.set({ allSort: v as MixedSort })
  }
  const items = useMemo<LibItem[]>(() => {
    if (!data || tab === 'songs') return []
    if (tab === 'albums') return sortAlbums(allAlbums(data), sort as AlbumSort).map((a) => albumItem(a))
    if (tab === 'artists') {
      const list = artistsByName(data).map((i) => artistItem(i))
      return sort === 'albums' ? list.sort((a, b) => b.info!.albums.length - a.info!.albums.length || byName(a.title, b.title)) : sort === 'added' ? sortItems(list, 'added') : list
    }
    if (tab === 'playlists') return sortItems(lists.map(playlistItem), sort as MixedSort)
    return sortItems([...allAlbums(data).map((a) => albumItem(a)), ...artistsByName(data).map((i) => artistItem(i)), ...lists.map(playlistItem)], sort as MixedSort)
  }, [data, tab, sort, lists])
  const songs = useMemo(() => (data && tab === 'songs' ? sortTracks(data, allTracks(data), prefs.songSort, prefs.songDesc) : []), [data, tab, prefs.songSort, prefs.songDesc])

  if (!data) return null
  const s = libraryStats(data)
  const fmt = (n: number) => n.toLocaleString('en-US')
  const counts: Record<LibraryTab, string> = { all: '', albums: fmt(s.albums), artists: fmt(s.artists), playlists: fmt(lists.length), songs: fmt(s.tracks) }
  const summary = `${albumsN(s.albums)}, ${fmt(s.artists)} ${s.artists === 1 ? 'artist' : 'artists'}, ${fmt(lists.length)} ${lists.length === 1 ? 'playlist' : 'playlists'}, ${songsN(s.tracks)}`
  const shuffleAll = () => {
    playList(Object.keys(data.tracks), CTX, { shuffle: true })
    toast.show({ text: `Shuffling ${songsN(s.tracks)}` })
  }
  const ids = () => songs.map((t) => t.id)
  const setTab = (t: LibraryTab) => {
    libraryPrefs.set({ tab: t })
    go(libraryHref(t))
  }
  const tabs = (
    <div className={phone ? 'ltabs plt' : 'ltabs'} role="tablist" aria-label="What to show">
      {TABS.map(([k, l]) => (
        <button key={k} type="button" className={k === tab ? 'on' : ''} role="tab" aria-selected={k === tab} onClick={() => setTab(k)}>
          <span className="tl">{l}</span>
          {!phone && <span className="tn">{counts[k]}</span>}
        </button>
      ))}
    </div>
  )
  const sorter = (
    <SortChip
      label="Sort by"
      value={sort}
      options={SORTS[tab]}
      onChange={setSort}
      extra={tab === 'songs' ? { label: 'Reverse order', on: prefs.songDesc, toggle: () => libraryPrefs.set({ songDesc: !prefs.songDesc }) } : undefined}
      style={phone ? { minHeight: 44, padding: '0 16px 0 12px', borderRadius: 22 } : undefined}
    />
  )
  const body = tab === 'songs' ? <Songs c={data} tracks={songs} phone={phone} /> : <Grid key={tab} c={data} items={items} tab={tab} phone={phone} />

  if (phone)
    return (
      <div className="ppg">
        <header className="phd">
          <div style={{ flex: 1, minWidth: 0 }}>
            <h1>Library</h1>
            <p role="status">{summary}</p>
          </div>
          <button type="button" className="play pbig" onClick={shuffleAll} aria-label="Shuffle library" title="Shuffle library" style={{ width: 56, height: 56, borderRadius: 28 }}>
            <Sym name="shuffle" size={26} />
          </button>
        </header>
        {tabs}
        <div className="pbar">
          <span className="el ss" style={{ flex: 1 }}>
            {tab === 'songs' ? songsN(songs.length) : ''}
          </span>
          {sorter}
        </div>
        {body}
      </div>
    )
  return (
    <div className="stream" style={{ paddingTop: 28 }}>
      <div style={sx('display: flex; align-items: flex-end; gap: 12px')}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 style={sx('margin: 0; font-size: 48px; line-height: 1.15; font-weight: 400; letter-spacing: -.02em')}>Library</h1>
          <p style={sx('margin: 10px 0 0; color: var(--q); font-size: 18px')}>{summary}</p>
        </div>
        <button type="button" className="chip lead" onClick={shuffleAll} style={sx('white-space: nowrap; flex: none')}>
          <Sym name="shuffle" />
          Shuffle library
        </button>
      </div>
      <div style={sx('position: relative; z-index: 3; display: flex; align-items: center; margin-top: 40px')}>
        {tabs}
        <span style={{ flex: 1 }} />
        {tab === 'songs' && (
          <>
            <span style={sx('color: var(--q); font-size: 16px; margin-right: 18px')}>{songsN(songs.length)}</span>
            <span style={sx('display: flex; gap: 12px; margin-right: 12px')}>
              <button type="button" className="chip" onClick={() => playList(ids(), CTX)} style={sx('white-space: nowrap; flex: none')}>
                <Sym name="play_arrow-fill" size={22} />
                Play
              </button>
              <button type="button" className="chip" onClick={() => playList(ids(), CTX, { shuffle: true })} style={sx('white-space: nowrap; flex: none')}>
                <Sym name="shuffle" size={22} />
                Shuffle
              </button>
            </span>
          </>
        )}
        {sorter}
      </div>
      {body}
    </div>
  )
}

/* ── Songs ──────────────────────────────────────────── */

function Songs({ c, tracks, phone }: { c: Catalogue; tracks: Track[]; phone: boolean }) {
  const p = usePlayer()
  const now = p.index >= 0 ? p.queue[p.index] : null
  const play = (i: number) => (now === tracks[i].id ? playerStore.toggle() : playList(tracks.map((t) => t.id), CTX, { start: i }))
  const rows = (
    <ListWindow
      groups={[{ key: 'all', label: '', items: tracks }]}
      rowH={phone ? 70 : 68}
      headH={0}
      renderHead={() => null}
      renderRow={(t, i) => {
        const al = c.albums[t.albumId]
        return (
          <SongRow
            n={i + 1}
            track={t}
            title={t.title}
            sub={t.artist}
            pic={{ fileId: al?.cover }}
            cols={[al?.title ?? '', qualityWord(t.flac?.bitDepth, t.flac?.sampleRate), shortAgo(t.addedAt)]}
            current={now === t.id}
            playing={p.playing}
            onPlay={() => play(i)}
            target={{ kind: 'track', trackId: t.id }}
          />
        )
      }}
    />
  )
  if (phone) return rows
  return (
    <div style={{ marginTop: 28 }}>
      <RowHead cols={[['#'], [''], ['Title'], ['Album'], ['Quality'], ['Added'], [''], ['Length', true], ['']]} />
      {rows}
    </div>
  )
}

/* ── Cards ──────────────────────────────────────────── */

function Grid({ c, items, tab, phone }: { c: Catalogue; items: LibItem[]; tab: LibraryTab; phone: boolean }) {
  const [n, setN] = useState(() => drawn.get(tab) ?? STEP)
  const end = useRef<HTMLDivElement>(null)
  const p = usePlayer()
  useEffect(() => {
    const el = end.current
    if (!el || n >= items.length) return
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        drawn.set(tab, n + STEP)
        setN(n + STEP)
      },
      { root: document.getElementById('main'), rootMargin: '1200px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [n, items.length, tab])
  const on = (kind: string, id: string) => {
    const current = p.index >= 0 && p.context?.kind === kind && p.context.id === id
    return { current, playing: current && p.playing }
  }
  const infos = albumInfos(c)
  const all = tab === 'all'

  const card = (it: LibItem) => {
    if (it.album) {
      const a = it.album
      const ids = () => albumTrackIds(c, a.id)
      const st = on('album', a.id)
      const kind = RELEASE_LABEL[infos.get(a.id)?.kind ?? 'album'].one
      return <Card key={it.key} title={a.title} sub={all ? `${kind}, ${a.artist}` : a.artist} pic={coverPic(a.cover)} {...st} onOpen={() => go(albumHref(a.id))} onPlay={() => (st.current ? playerStore.toggle() : playList(ids(), { kind: 'album', id: a.id, label: a.title }))} onMenu={(e) => actions.menu({ kind: 'album', albumId: a.id }, e)} drag={trackDrag(ids, a.title) as React.HTMLAttributes<HTMLElement>} />
    }
    if (it.info) {
      const a = it.info.artist
      const ids = () => artistTrackIds(c, a.id)
      const st = on('artist', a.id)
      const count = albumsN(it.info.albums.length)
      return <Card key={it.key} title={a.name} sub={all ? `Artist, ${count}` : count} pic={artPic(c, a)} {...st} onOpen={() => go(artistHref(a.id))} onPlay={() => (st.current ? playerStore.toggle() : playList(ids(), { kind: 'artist', id: a.id, label: a.name }, { shuffle: true }))} onMenu={(e) => actions.menu({ kind: 'artist', artistId: a.id }, e)} drag={trackDrag(ids, a.name) as React.HTMLAttributes<HTMLElement>} />
    }
    const l = it.playlist!
    const st = on('playlist', l.id)
    const count = songsN(playlistInfo(c, l).ids.length)
    return <Card key={it.key} title={l.name} sub={l.smart ? `Smart, ${count}` : all && l.id !== LIKED_ID ? `Playlist, ${count}` : count} pic={playlistPic(c, l)} {...st} onOpen={() => go(playlistHref(l.id))} onPlay={() => (st.current ? playerStore.toggle() : playPlaylist(l.id))} onMenu={(e) => actions.menu({ kind: 'playlist', playlistId: l.id }, e)} />
  }
  return (
    <>
      <div className={phone ? 'pgrid' : undefined} style={phone ? undefined : sx('display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 40px 24px; align-items: start; margin-top: 36px')}>
        {tab === 'playlists' && (
          <>
            <NewCard icon="add" label="New playlist" onClick={() => actions.newPlaylist([], '', true)} />
            <NewCard icon="wand_stars" label="New smart playlist" onClick={() => actions.smartPlaylist()} />
          </>
        )}
        {items.slice(0, n).map(card)}
      </div>
      <div ref={end} />
      {!items.length && tab !== 'playlists' && <p style={sx('margin: 72px 0; font-size: 24px; text-align: center')}>Nothing in your library yet.</p>}
    </>
  )
}

const NewCard = ({ icon, label, onClick }: { icon: string; label: string; onClick: () => void }) => (
  <button type="button" className="card newt" onClick={onClick} style={sx('min-width: 0; padding: 0; background: none; text-align: left')}>
    <span className="cov" style={{ color: 'var(--rest)', borderRadius: 24, ['--r' as string]: '24px' }}>
      <span className="art" style={sx('width: 100%; aspect-ratio: 1; border-radius: 24px; background: var(--pill); box-shadow: var(--sh); display: grid; place-items: center')}>
        <Sym name={icon} size={40} />
      </span>
    </span>
    <span style={sx('display: block; margin-top: 19px; font-size: 16px; line-height: 1.3')}>{label}</span>
  </button>
)
