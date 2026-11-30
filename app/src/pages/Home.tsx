/**
 * Home (DS Main board), top to bottom, over the ambience of what you played last:
 *   Jump back in       Quick picks rows: the DJ and the last things played from (synced PC ↔ phone)
 *   New releases       Out now from your artists, last 30 days; what's coming has a date pill
 *   Your recap         (Dec 18 – Jan 31 only)
 *   Made for you       Day mix and Discovery first, then Daily Mixes, Deep cuts, Rediscover
 *   Radio for you      stations from what you play
 *   Concerts near you  shows near the home city, a date pill on each (once a city is set)
 *   Recently added
 *   Your artists       round artist cards, most played (90 days)
 *   Smart playlists    and New smart playlist
 *   Rediscover         albums not heard in a while
 */
import { useEffect, useMemo } from 'react'
import { useRelatedVersion } from '../lib/deezer'
import { mixDay } from '../lib/mixing'
import { libraryStats, useLibrary } from '../state/library'
import { historyStore, useHistory } from '../state/history'
import { homeShelves, monthYear, yourArtists } from '../state/homeViews'
import { prefetchRelated, radioSet, useMixSet } from '../state/mixes'
import { useMadeForYou } from '../state/madeForYou'
import { usePlaylists } from '../state/playlists'
import { recentStore, useRecent } from '../state/recent'
import { useSession } from '../state/session'
import { useGenres } from '../state/genres'
import { useDj } from '../state/dj'
import { fmtN, plural } from '../state/views'
import { href, libraryHref } from '../shell/routes'
import { coverUrl } from '../lib/musicbrainz'
import { MediaCard, Shelf, artistArt } from '../components/ui'
import { RecapShelf } from './stats/RecapShelf'
import { AlbumCardHome, ArtistCard, MixCard, NewSmartCard, RadioCardView, SkelCard, SmartCard, SmartInvite, useHomeSize } from './home/cards'
import { JumpBackIn, jumpTiles } from './home/JumpBackIn'
import { useConcertShelf } from './concerts/cards'
import { useHomeReleases } from './home/ReleasesShelf'
import { canPreview, playRelease } from './releases/parts'
import { ownedAlbumHref, typeWord } from './releases/relText'
import { isOwned, type FeedItem } from '../state/releaseViews'
import { dateParts } from '../state/concertViews'
import { go } from '../shell/routes'
import { useCover } from '../lib/covers'
import { useAmbience } from '../state/ambience'

const DAY = 86_400_000
const relDate = (it: FeedItem) => new Date(it.day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const soonPill = (it: FeedItem, now: number) => {
  const d = Math.max(1, Math.round((it.day - now) / DAY))
  return d === 1 ? 'Tomorrow' : `In ${d} days`
}
const openRelease = (it: FeedItem) => go(ownedAlbumHref(it) ?? `${href('new')}?rel=${encodeURIComponent(it.rel.id)}`)

function ReleaseCard({ it, now }: { it: FeedItem; now: number }) {
  const owned = isOwned(it.status)
  return (
    <MediaCard
      title={it.rel.t}
      subtitle={`${typeWord(it)} · ${it.owners[0]?.name ?? it.rel.a} · ${it.upcoming ? new Date(it.day).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : relDate(it)}`}
      art={{ src: coverUrl(it.rel.id, 250), placeholder: 'album' }}
      overlay={it.upcoming ? soonPill(it, now) : it.status === 'new' ? 'New' : undefined}
      onOpen={() => openRelease(it)}
      onPlay={owned || canPreview(it) ? () => (owned ? playRelease(it) : openRelease(it)) : undefined}
    />
  )
}

export function Home() {
  const now = Date.now()
  const { account } = useSession()
  const { data } = useLibrary()
  const history = useHistory()
  const recent = useRecent()
  const lists = usePlaylists()
  const genres = useGenres()
  const dj = useDj()
  const size = useHomeSize()
  const phone = size !== 'desk'
  const relVersion = useRelatedVersion()
  const day = mixDay(now).key
  const today = useMixSet([data, history.plays, genres.doc, dj.doc.songPenalties, day])
  const made = useMadeForYou(today, now)
  const mixes = made.set
  const radios = today ? radioSet(relVersion, now) : null
  const concerts = useConcertShelf()
  const rels = useHomeReleases(data)
  // the page sits on the ambience of the last album you played
  const lastAlbum = useMemo(() => {
    const last = history.plays.at(-1)
    return last && data ? data.tracks[last.trackId]?.albumId : undefined
  }, [history.plays, data])
  useAmbience(useCover(lastAlbum ? data?.albums[lastAlbum]?.cover : null))

  useEffect(() => {
    void historyStore.sync({ minAge: 60_000 })
    void recentStore.sync({ minAge: 60_000 })
  }, [])
  useEffect(() => {
    if (radios) prefetchRelated(radios)
  }, [radios])

  if (!data) return null

  const stats = libraryStats(data)
  const shelves = homeShelves(data, history.plays, now)
  const artists = yourArtists(data, history.plays, now)
  const first = account?.name?.split(/\s+/)[0]
  const tiles = jumpTiles(data, recent.items, lists.byId, mixes, history.plays, phone ? 5 : 7)
  const smart = lists.list.filter((p) => p.smart)
  const level = mixes?.level ?? null
  const mixSub = !mixes ? `Mixing from ${fmtN(stats.tracks)} songs` : mixes.level !== 'full' ? `${plural(mixes.dailyCount, 'daily mix', 'daily mixes')} for now · more as you listen` : 'Updated today'
  const more = (to: string, label = 'More') => (
    <a className="sn-btn sn-btn--outlined" href={to}>
      {label}
    </a>
  )

  return (
    <>
      {tiles.length > 0 && (
      <Shelf title="Jump back in" strap={first} avatar={account?.photo ? { src: account.photo } : undefined} layout="quick" rows={phone ? undefined : 2} arrows={false}>
        <JumpBackIn tiles={tiles} />
      </Shelf>
      )}

      {(rels.items.length > 0 || rels.upcoming.length > 0) && (
        <Shelf title="New releases" strap={rels.fresh ? `From your artists · ${rels.fresh} new` : 'From your artists'} action={more(href('new'))}>
          {rels.items.map((it) => (
            <ReleaseCard key={it.rel.id} it={it} now={now} />
          ))}
          {rels.upcoming.slice(0, 4).map((it) => (
            <ReleaseCard key={it.rel.id} it={it} now={now} />
          ))}
        </Shelf>
      )}

      <RecapShelf c={data} plays={history.plays} now={new Date(now)} />

      {(!mixes || mixes.items.length > 0) && (
        <Shelf title="Made for you" strap={mixSub}>
          {mixes
            ? mixes.items.flatMap((m, i) => {
                const card = <MixCard key={m.id} mix={m} />
                return i === 0 && made.discoveryBuilding ? [card, <SkelCard key="disc-skel" />] : [card]
              })
            : [0, 1, 2, 3, 4, 5].map((i) => <SkelCard key={i} />)}
        </Shelf>
      )}

      {(!radios || radios.items.length > 0) && (
        <Shelf title="Radio for you" strap={!radios ? 'Tuning in' : radios.byPlays ? 'From what you play' : 'From the artists with the most albums'}>
          {radios ? radios.items.map((r) => <RadioCardView key={r.id} radio={r} />) : [0, 1, 2, 3, 4, 5].map((i) => <SkelCard key={i} />)}
        </Shelf>
      )}

      {concerts && (
        <Shelf title="Concerts near you" strap={`${concerts.city} · ${concerts.radius} km · ticket info from Ticketmaster`} action={more(href('concerts'))}>
          {concerts.shows.map((s) => {
            const a = data.artists[s.artistId]
            const d = dateParts(s)
            return (
              <MediaCard
                key={s.key}
                title={a?.name ?? s.festival ?? 'Concert'}
                subtitle={`${s.venue} · ${s.city}`}
                art={{ ...artistArt(a), round: false }}
                overlay={`${d.dow} ${d.day} ${d.mon}`}
                onOpen={() => go(href('concerts'))}
              />
            )
          })}
        </Shelf>
      )}

      <Shelf title="Recently added" strap={shelves.addedThisWeek ? `${fmtN(shelves.addedThisWeek)} this week` : undefined} action={more(libraryHref('albums'))}>
        {shelves.added.map((album) => (
          <AlbumCardHome key={album.id} c={data} album={album} subtitle={album.year ? `${album.artist} · ${album.year}` : album.artist} />
        ))}
      </Shelf>

      {artists.items.length > 0 && (
        <Shelf title="Your artists" strap={artists.byPlays ? 'Most played · last 90 days' : 'Most albums in your library'}>
          {artists.items.map(({ artistId, n }) => (
            <ArtistCard key={artistId} c={data} artist={data.artists[artistId]} sub={artists.byPlays ? plural(n, 'play', 'plays') : plural(n, 'album', 'albums')} />
          ))}
        </Shelf>
      )}

      <Shelf title="Smart playlists" action={smart.length ? more(libraryHref('playlists')) : undefined} arrows={smart.length > 0} layout={smart.length ? 'row' : 'none'}>
        {smart.length ? (
          <>
            {smart.map((p) => (
              <SmartCard key={p.id} c={data} playlist={p} />
            ))}
            <NewSmartCard />
          </>
        ) : (
          <SmartInvite />
        )}
      </Shelf>

      {level === 'full' && shelves.rediscover.length > 0 && (
        <Shelf title="Rediscover" strap={shelves.rediscover.some((r) => r.last) ? 'Not heard in a while' : 'Not played yet'}>
          {shelves.rediscover.map(({ album, last }) => (
            <AlbumCardHome key={album.id} c={data} album={album} subtitle={last ? `Last played ${monthYear(last)}` : `${album.artist} · not played yet`} />
          ))}
        </Shelf>
      )}
    </>
  )
}
