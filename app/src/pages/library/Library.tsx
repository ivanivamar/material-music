/**
 * Library (DS Library boards): a grid, on plain canvas.
 *   PageHeader: Library, the counts, Shuffle library
 *   sticky: large tabs with counts (All, Albums, Artists, Playlists, Songs) — Shuffle slides in once stuck —
 *           then the filter chips on the left and the sort on the right
 *   the grid (Songs is a song list)
 * Chips use only what the library knows: release type (Albums, EPs, Singles, Live), Hi-Res (FLAC above
 * 16-bit / 44.1 kHz), Downloaded (phone), Liked (songs), genre (artists), Yours / Smart (playlists).
 * The tab is in the URL (#/library/albums); tab, sorts are remembered (state/libraryPrefs.ts).
 */
import { useMemo, useState } from 'react'
import { Button, Chip, Dropdown, IconButton, NewCard, PageHeader, Tabs, useToast } from '../../components/ui'
import { offlineIndex, useDownloads } from '../../state/downloads'
import { actions } from '../../actions/actions'
import { libraryStats, useLibrary, type Track } from '../../state/library'
import { libraryPrefs, useLibraryPrefs, type ArtistSort, type MixedSort } from '../../state/libraryPrefs'
import { usePlaylists, LIKED_ID } from '../../state/playlists'
import { go, libraryHref, type LibraryTab } from '../../shell/routes'
import { ALBUM_SORTS, albumInfos, allAlbums, allTracks, artistInfos, artistsByName, byName, fmtN, sortAlbums, sortTracks, type AlbumSort, type SongSort } from '../../state/views'
import { playList } from './playback'
import { useIsPhone } from '../../state/viewport'
import { useLikedIndex } from '../../state/likes'
import { albumItem, artistItem, playlistItem, sortItems, type LibItem } from './libgrid'
import { LibCard } from './LibCard'
import { LibrarySongs } from './SongsList'

const TABS: { value: LibraryTab; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'albums', label: 'Albums' },
  { value: 'artists', label: 'Artists' },
  { value: 'playlists', label: 'Playlists' },
  { value: 'songs', label: 'Songs' },
]

const short = (n: number) => (n >= 10_000 ? `${Math.round(n / 1000)}K` : n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n))
const hires = (bitDepth?: number, sampleRate?: number) => (bitDepth ?? 16) > 16 || (sampleRate ?? 44100) > 48000

/** Chips: before the divider any may match; every chip after it narrows further. */
function useChips() {
  const [on, setOn] = useState<Set<string>>(new Set())
  const toggle = (k: string) => setOn((s) => {
    const n = new Set(s)
    if (n.has(k)) n.delete(k)
    else n.add(k)
    return n
  })
  return { on, toggle, clear: () => setOn(new Set()) }
}

export function Library({ tab: routeTab }: { tab: LibraryTab | null }) {
  const { data } = useLibrary()
  const prefs = useLibraryPrefs()
  const tab = routeTab ?? prefs.tab
  const phone = useIsPhone()
  const toast = useToast()
  const { list: lists } = usePlaylists()
  const dl = useDownloads()
  const liked = useLikedIndex()
  const chips = useChips()
  const [chipTab, setChipTab] = useState(tab)
  if (chipTab !== tab) {
    setChipTab(tab)
    chips.clear()
  }

  const setTab = (t: LibraryTab) => {
    libraryPrefs.set({ tab: t })
    go(libraryHref(t))
  }

  const off = useMemo(() => (dl.available && data ? offlineIndex(dl, data) : null), [dl, data])

  if (!data) return null
  const stats = libraryStats(data)
  const infos = albumInfos(data)
  const artistMap = artistInfos(data)
  const plCount = lists.length
  const counts: Record<LibraryTab, number> = { all: stats.albums + stats.artists + plCount, albums: stats.albums, artists: stats.artists, playlists: plCount, songs: stats.tracks }
  const meta = `${fmtN(stats.albums)} albums · ${fmtN(stats.artists)} artists · ${fmtN(plCount)} playlists · ${fmtN(stats.tracks)} songs`

  const shuffleAll = () => {
    const ids = Object.keys(data.tracks)
    playList(ids, { kind: 'library', id: 'songs', label: 'Library · Songs' }, { shuffle: true })
    toast.show({ icon: 'shuffle', text: `Shuffling your library · ${fmtN(ids.length)} songs` })
  }

  // ── what each tab offers ──
  const dlChip = dl.available ? ['Downloaded'] : []
  const topGenres = (() => {
    const n = new Map<string, number>()
    for (const i of artistMap.values()) for (const g of i.genres.slice(0, 2)) n.set(g, (n.get(g) ?? 0) + 1)
    return [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([g]) => g).sort(byName)
  })()
  const chipSets: Record<LibraryTab, { any: string[]; all: string[] }> = {
    all: { any: [], all: ['Hi-Res', ...dlChip] },
    albums: { any: ['Albums', 'EPs', 'Singles', 'Live'], all: ['Hi-Res', ...dlChip] },
    artists: { any: topGenres, all: dlChip },
    playlists: { any: ['Yours', 'Smart'], all: dlChip },
    songs: { any: [], all: ['Liked', 'Hi-Res', ...dlChip] },
  }
  const set = chipSets[tab]
  const anyOn = set.any.filter((k) => chips.on.has(k))
  const allOn = set.all.filter((k) => chips.on.has(k))

  const tagsOf = (it: LibItem): string[] => {
    const t: string[] = []
    if (it.type === 'album' && it.album) {
      const i = infos.get(it.album.id)
      if (i) {
        t.push({ album: 'Albums', ep: 'EPs', single: 'Singles', live: 'Live' }[i.kind])
        if (hires(i.bitDepth, i.sampleRate)) t.push('Hi-Res')
      }
      if (off?.albums.has(it.album.id)) t.push('Downloaded')
    } else if (it.type === 'artist' && it.info) {
      t.push(...it.info.genres)
      if (it.info.albums.some((a) => { const i = infos.get(a.id); return i && hires(i.bitDepth, i.sampleRate) })) t.push('Hi-Res')
      if (off?.artists.has(it.info.artist.id)) t.push('Downloaded')
    } else if (it.playlist) {
      t.push(it.playlist.smart ? 'Smart' : 'Yours')
      if (it.playlist.id !== LIKED_ID && dl.prefs.pins.some((p) => p.kind === 'playlist' && p.id === it.playlist!.id)) t.push('Downloaded')
    }
    return t
  }
  const keep = (tags: string[]) => (!anyOn.length || anyOn.some((k) => tags.includes(k))) && allOn.every((k) => tags.includes(k))

  // ── sorts ──
  const sortOptions: Record<Exclude<LibraryTab, 'songs'>, { value: string; label: string }[]> = {
    all: [
      { value: 'added', label: 'Recently added' },
      { value: 'name', label: 'A–Z' },
    ],
    albums: ALBUM_SORTS.map((s) => ({ value: s.value, label: s.value === 'added' ? 'Recently added' : s.value === 'year' ? 'Release year' : s.label })),
    artists: [
      { value: 'added', label: 'Recently added' },
      { value: 'name', label: 'A–Z' },
      { value: 'albums', label: 'Most albums' },
    ],
    playlists: [
      { value: 'added', label: 'Recently added' },
      { value: 'name', label: 'A–Z' },
    ],
  }
  const songSorts: { value: SongSort; label: string }[] = [
    { value: 'added', label: 'Recently added' },
    { value: 'title', label: 'A–Z' },
    { value: 'artist', label: 'Artist' },
    { value: 'album', label: 'Album' },
    { value: 'duration', label: 'Duration' },
  ]

  let items: LibItem[] = []
  if (tab === 'albums') items = sortAlbums(allAlbums(data), prefs.albumSort).map((a) => albumItem(a))
  else if (tab === 'artists') {
    const list = artistsByName(data).map((i) => artistItem(i))
    items = prefs.artistSort === 'albums' ? list.sort((a, b) => (b.info!.albums.length - a.info!.albums.length) || byName(a.title, b.title)) : prefs.artistSort === 'added' ? sortItems(list, 'added') : list
  } else if (tab === 'playlists') items = sortItems(lists.map(playlistItem), prefs.playlistSort)
  else if (tab === 'all') items = sortItems([...allAlbums(data).map((a) => albumItem(a)), ...artistsByName(data).map((i) => artistItem(i)), ...lists.map(playlistItem)], prefs.allSort)
  const shown = items.filter((it) => keep(tagsOf(it)))

  // songs
  const songs: Track[] =
    tab === 'songs'
      ? sortTracks(data, allTracks(data), prefs.songSort, prefs.songDesc).filter((t) => {
          const tags: string[] = []
          if (liked.ids.has(t.id)) tags.push('Liked')
          if (hires(t.flac?.bitDepth, t.flac?.sampleRate)) tags.push('Hi-Res')
          if (off?.tracks.has(t.id)) tags.push('Downloaded')
          return keep(tags)
        })
      : []

  const sortValue = tab === 'albums' ? prefs.albumSort : tab === 'artists' ? prefs.artistSort : tab === 'playlists' ? prefs.playlistSort : prefs.allSort
  const setSort = (v: string) => {
    if (tab === 'albums') libraryPrefs.set({ albumSort: v as AlbumSort })
    else if (tab === 'artists') libraryPrefs.set({ artistSort: v as ArtistSort })
    else if (tab === 'playlists') libraryPrefs.set({ playlistSort: v as MixedSort })
    else libraryPrefs.set({ allSort: v as MixedSort })
  }
  const ctx = { kind: 'library' as const, id: 'songs', label: 'Library · Songs' }

  return (
    <div className={phone ? 'sn-phone-lib' : undefined}>
      <PageHeader
        title="Library"
        sub={meta}
        actions={
          !phone && (
            <Button variant="primary" icon="shuffle" onClick={shuffleAll}>
              Shuffle library
            </Button>
          )
        }
      />
      <div className="sn-lib-sticky">
        <div className="sn-lib-tabsrow">
          <div>
            <Tabs label="Library" size="lg" value={tab} onChange={setTab} items={TABS.map((t) => ({ ...t, count: short(counts[t.value]) }))} />
          </div>
          <span className="sn-lib-pinact">
            <IconButton icon="shuffle" label="Shuffle library" variant="play" onClick={shuffleAll} />
          </span>
        </div>
        {tab === 'songs' && (
          <div className="sn-songs-bar">
            <Button variant="primary" icon="play_arrow" disabled={!songs.length} onClick={() => playList(songs.map((t) => t.id), ctx)}>
              Play
            </Button>
            <Button variant="outlined" icon="shuffle" disabled={!songs.length} onClick={() => playList(songs.map((t) => t.id), ctx, { shuffle: true })}>
              Shuffle
            </Button>
            <span className="meta">{fmtN(songs.length)} songs</span>
          </div>
        )}
        <div className="sn-lib-bar">
          <div className="sn-chips">
            {set.any.map((k) => (
              <Chip key={k} selected={chips.on.has(k)} check onClick={() => chips.toggle(k)}>
                {k}
              </Chip>
            ))}
            {set.any.length > 0 && set.all.length > 0 && <span className="sn-chips-sep" aria-hidden />}
            {set.all.map((k) => (
              <Chip key={k} selected={chips.on.has(k)} check onClick={() => chips.toggle(k)}>
                {k}
              </Chip>
            ))}
          </div>
          <span className="grow" />
          {tab === 'songs' ? (
            <>
              <Dropdown compact icon="sort" title="Sort by" label="Sort" value={prefs.songSort} options={songSorts} onChange={(v) => libraryPrefs.set({ songSort: v })} />
              <IconButton icon={prefs.songDesc ? 'arrow_downward' : 'arrow_upward'} label={prefs.songDesc ? 'Descending' : 'Ascending'} size="sm" onClick={() => libraryPrefs.set({ songDesc: !prefs.songDesc })} />
            </>
          ) : (
            <Dropdown compact icon="sort" title="Sort by" label="Sort" value={sortValue} options={sortOptions[tab]} onChange={setSort} />
          )}
        </div>
      </div>

      {tab === 'songs' ? (
        <LibrarySongs c={data} tracks={songs} phone={phone} />
      ) : (
        <div className="sn-grid">
          {tab === 'playlists' && (
            <>
              <NewCard label="New playlist" subtitle="Start empty, add songs later" onClick={() => actions.newPlaylist([], '', true)} />
              <NewCard label="New smart playlist" subtitle="Fills itself from rules" icon="auto_awesome" onClick={() => actions.smartPlaylist()} />
            </>
          )}
          {shown.map((it) => (
            <LibCard key={it.key} c={data} item={it} withKind={tab === 'all'} />
          ))}
        </div>
      )}
      {tab !== 'songs' && shown.length === 0 && items.length > 0 && <p className="sn-t-body sn-t-muted">Nothing here matches those filters.</p>}
    </div>
  )
}

