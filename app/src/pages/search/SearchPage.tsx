/**
 * Search (DS Search boards): looks through your library. The query is the top bar's field (desktop) or the
 * phone top bar's field. Kind chips with counts (All, Songs, Albums, Artists, Playlists) and "18 results for
 * ‘tide’"; All has the Top result beside four Songs, then Albums, Artists and Playlists rows, each with See
 * all. A chip or See all shows only that kind, in full. Matching text is marked in every title. No match:
 * "Nothing in your library matches ‘…’" with a did-you-mean and Clear search. An empty field shows the
 * recent searches (phone) or a hint.
 */
import { useEffect, type ReactNode } from 'react'
import { Art, Button, Chip, Empty, QualityBadge, artistArt, formatTime, qualityKind, qualityLabel } from '../../components/ui'
import { Icon } from '../../design/icons'
import { LikeButton } from '../../components/LikeButton'
import { RowCover, SongRow } from '../../components/list/SongList'
import { actions, trackDrag } from '../../actions/actions'
import { useLibrary } from '../../state/library'
import { highlight, onSearch, queryFromHash, searchStore, showResults, useSearch, type SearchFilter, type SearchResults } from '../../state/search'
import { albumInfos, artistInfos, RELEASE_LABEL } from '../../state/views'
import { useIsPhone } from '../../state/viewport'
import { albumHref, artistHref, go, playlistHref } from '../../shell/routes'
import { useLikedIndex } from '../../state/likes'
import { useContextState, playList, albumTrackIds, artistTrackIds } from '../library/playback'
import { playPlaylist } from '../../actions/ops'
import { LibCard } from '../library/LibCard'
import { albumItem, artistItem, playlistItem } from '../library/items'
import { playTracks, useSearchResults } from './results'

const KINDS: { value: SearchFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'songs', label: 'Songs' },
  { value: 'albums', label: 'Albums' },
  { value: 'artists', label: 'Artists' },
  { value: 'playlists', label: 'Playlists' },
]

/** Matching text marked in a title. */
function Hl({ text, tokens }: { text: string; tokens: string[] }) {
  return (
    <span className="sn-hl-wrap">
      {highlight(text, tokens).map((s, i) =>
        s.hit ? (
          <mark key={i} className="sn-hl">
            {s.text}
          </mark>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </span>
  )
}

function Section({ kind, title, scoped, children }: { kind: SearchFilter; title: string; scoped: boolean; children: ReactNode }) {
  return (
    <section className={`sn-search-section sn-search-section--${kind}`} data-kind={kind}>
      <div className="sn-search-section-head">
        <h2 className="sn-section-title">{title}</h2>
        {!scoped && (
          <button type="button" className="sn-btn sn-btn--outlined sn-btn--sm" onClick={() => searchStore.setFilter(kind)}>
            See all
          </button>
        )}
      </div>
      <div className={kind === 'songs' ? 'sn-tracklist' : 'sn-search-cards'}>{children}</div>
    </section>
  )
}

function TopResult({ r }: { r: SearchResults }) {
  const { data } = useLibrary()
  const top = r.top
  if (!top || !data) return null
  let art, kind: string, title: string, meta: ReactNode, play: () => void, shuffle: () => void, open: () => void
  if (top.kind === 'album') {
    const i = albumInfos(data).get(top.item.id)
    art = <Art fileId={top.item.cover} placeholder="album" />
    kind = i ? RELEASE_LABEL[i.kind].one : 'Album'
    title = top.item.title
    meta = (
      <>
        {[top.item.artist, top.item.year, i ? `${i.tracks.length} songs` : null].filter(Boolean).join(' • ')}{' '}
        {i && <QualityBadge kind={qualityKind('flac', i.bitDepth, i.sampleRate)}>{qualityLabel('flac', { bitDepth: i.bitDepth, sampleRate: i.sampleRate })}</QualityBadge>}
      </>
    )
    const ids = () => albumTrackIds(data, top.item.id)
    const ctx = { kind: 'album' as const, id: top.item.id, label: top.item.title }
    play = () => playList(ids(), ctx)
    shuffle = () => playList(ids(), ctx, { shuffle: true })
    open = () => go(albumHref(top.item.id))
  } else if (top.kind === 'artist') {
    const i = artistInfos(data).get(top.item.id)
    art = <Art {...artistArt(top.item)} />
    kind = 'Artist'
    title = top.item.name
    meta = i ? `${i.albums.length} albums • ${i.tracks} songs` : ''
    const ctx = { kind: 'artist' as const, id: top.item.id, label: top.item.name }
    play = () => playList(artistTrackIds(data, top.item.id), ctx)
    shuffle = () => playList(artistTrackIds(data, top.item.id), ctx, { shuffle: true })
    open = () => go(artistHref(top.item.id))
  } else if (top.kind === 'playlist') {
    art = <Art placeholder="queue_music" />
    kind = top.item.smart ? 'Smart playlist' : 'Playlist'
    title = top.item.name
    meta = ''
    play = () => playPlaylist(top.item.id)
    shuffle = () => playPlaylist(top.item.id, { shuffle: true })
    open = () => go(playlistHref(top.item.id))
  } else {
    art = <Art fileId={data.albums[top.item.albumId]?.cover} placeholder="music_note" />
    kind = 'Song'
    title = top.item.title
    meta = `${top.item.artist} • ${data.albums[top.item.albumId]?.title ?? ''}`
    play = () => playTracks(r.tracks.map((h) => h.item.id), 0, r.query)
    shuffle = play
    open = () => go(albumHref(top.item.albumId))
  }
  return (
    <div className="sn-top-result" role="link" tabIndex={0} onClick={(e) => !(e.target as HTMLElement).closest('button') && (searchStore.remember(r.query), open())}>
      {art}
      <div className="sn-top-result-text">
        <span className="sn-top-result-kind">{kind}</span>
        <h3>
          <Hl text={title} tokens={r.tokens} />
        </h3>
        <div className="sn-header-meta">{meta}</div>
        <div className="sn-top-result-actions">
          <Button variant="primary" icon="play_arrow" onClick={play}>
            Play
          </Button>
          <Button variant="outlined" icon="shuffle" onClick={shuffle}>
            Shuffle
          </Button>
        </div>
      </div>
    </div>
  )
}

export function SearchPage() {
  const { data } = useLibrary()
  const { query, filter, recent, runTick } = useSearch()
  const phone = useIsPhone()
  const liked = useLikedIndex()
  const ctx = useContextState('search', query)
  const { results: r, suggestion } = useSearchResults(data, query, runTick)
  // the address carries the query (#/search?q=…): a reload, a shared link or Back shows that search
  useEffect(() => {
    const sync = () => {
      if (!onSearch()) return
      // #/search with no ?q= is a fresh search: the field starts empty
      const q = queryFromHash() ?? ''
      if (q !== searchStore.get().query) searchStore.setQuery(q)
    }
    sync()
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  // a new run (Enter / See all) starts at the top
  useEffect(() => {
    if (runTick) document.getElementById('main')?.scrollTo({ top: 0 })
  }, [runTick])

  if (!data) return null
  if (!query.trim())
    return phone && recent.length ? (
      <section className="sn-search-recent">
        <div className="sn-search-dd-head">
          <span>Recent</span>
          <button type="button" className="sn-link-btn" onClick={() => searchStore.clearRecent()}>
            Clear all
          </button>
        </div>
        {recent.map((q) => (
          <div key={q} className="sn-search-dd-row" role="button" tabIndex={0} onClick={() => showResults(q)}>
            <Icon name="history" />
            <span className="t">{q}</span>
          </div>
        ))}
      </section>
    ) : (
      <Empty icon="search" title="Search your library" body="Songs, albums, artists and playlists. Matches titles, artists and albums." />
    )
  if (!r) return null
  if (r.total === 0)
    return (
      <div className="sn-search-empty">
        <span className="sn-search-empty-ic">
          <Icon name="search_off" />
        </span>
        <h2>Nothing in your library matches ‘{query.trim()}’</h2>
        <p>Search looks through song titles, artists and albums you have.</p>
        <div className="sn-search-empty-actions">
          {suggestion && (
            <Button variant="primary" icon="search" onClick={() => showResults(suggestion)}>
              Search for ‘{suggestion}’
            </Button>
          )}
          <Button variant="outlined" onClick={() => showResults('')}>
            Clear search
          </Button>
        </div>
      </div>
    )

  const counts: Record<SearchFilter, number> = { all: r.total, songs: r.tracks.length, albums: r.albums.length, artists: r.artists.length, playlists: r.playlists.length }
  const scoped = filter !== 'all'
  const n = counts[filter]
  const songIds = r.tracks.map((h) => h.item.id)
  const songs = (scoped ? r.tracks : r.tracks.slice(0, 4)).map((h, i) => {
    const t = h.item
    return (
      <SongRow
        key={t.id}
        phone={phone}
        art={<RowCover fileId={data.albums[t.albumId]?.cover} />}
        title={<Hl text={t.title} tokens={r.tokens} />}
        sub={<Hl text={t.artist} tokens={r.tokens} />}
        colA={scoped && !phone ? <Hl text={data.albums[t.albumId]?.title ?? ''} tokens={r.tokens} /> : undefined}
        liked={liked.ids.has(t.id)}
        like={<LikeButton trackId={t.id} size="sm" />}
        time={t.duration ? formatTime(t.duration) : '—'}
        meta={phone && t.duration ? formatTime(t.duration) : undefined}
        current={ctx.active && ctx.currentId === t.id}
        playing={ctx.playing}
        onPlay={() => playTracks(songIds, i, query)}
        onMore={(e) => actions.menu({ kind: 'track', trackId: t.id }, e)}
        phoneTarget={{ kind: 'track', trackId: t.id }}
        rowProps={phone ? undefined : trackDrag(() => [t.id], t.title)}
      />
    )
  })
  const rowMax = scoped ? Infinity : phone ? 6 : 6
  return (
    <div className="sn-search-scope" data-scope={filter}>
      <div className="sn-search-bar">
        <div className="sn-chips">
          {KINDS.filter((k) => k.value === 'all' || counts[k.value] > 0).map((k) => (
            <Chip key={k.value} selected={filter === k.value} onClick={() => searchStore.setFilter(k.value)} count={counts[k.value]}>
              {k.label}
            </Chip>
          ))}
        </div>
        <span className="sn-search-count">
          {n} {n === 1 ? 'result' : 'results'} for ‘{query.trim()}’
        </span>
      </div>
      {(!scoped || filter === 'songs') && (
        <div className="sn-search-top">
          {!scoped && (
            <section className="sn-search-top-hit">
              <h2 className="sn-section-title sn-search-top-title">Top result</h2>
              <TopResult r={r} />
            </section>
          )}
          {r.tracks.length > 0 && (
            <Section kind="songs" title="Songs" scoped={scoped}>
              {songs}
            </Section>
          )}
        </div>
      )}
      {(!scoped || filter === 'albums') && r.albums.length > 0 && (
        <Section kind="albums" title="Albums" scoped={scoped}>
          {r.albums.slice(0, rowMax).map((h) => (
            <LibCard key={h.item.id} c={data} item={albumItem(h.item)} title={<Hl text={h.item.title} tokens={r.tokens} />} />
          ))}
        </Section>
      )}
      {(!scoped || filter === 'artists') && r.artists.length > 0 && (
        <Section kind="artists" title="Artists" scoped={scoped}>
          {r.artists.slice(0, rowMax).map((h) => {
            const i = artistInfos(data).get(h.item.id)
            return i ? <LibCard key={h.item.id} c={data} item={artistItem(i)} title={<Hl text={h.item.name} tokens={r.tokens} />} /> : null
          })}
        </Section>
      )}
      {(!scoped || filter === 'playlists') && r.playlists.length > 0 && (
        <Section kind="playlists" title="Playlists" scoped={scoped}>
          {r.playlists.slice(0, rowMax).map((h) => (
            <LibCard key={h.item.id} c={data} item={playlistItem(h.item)} title={<Hl text={h.item.name} tokens={r.tokens} />} />
          ))}
        </Section>
      )}
    </div>
  )
}
