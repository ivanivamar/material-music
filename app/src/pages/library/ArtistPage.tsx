/**
 * Artist (DS Artist board).
 *   StickyTitle (slides in once the name has scrolled away): photo, name, Shuffle, Follow, More
 *   ArtistHero: the photo fading into the page under the transparent top bar; name; genres and what's in
 *     your library; a "Playing near you" pill; Shuffle, Radio, Follow (new-release alerts), More
 *   two columns: Most played here (your top songs, Show all) | Latest release (FeatureCards: the newest
 *     with Play, the next with a reminder) and On tour (EventRows with date blocks and Tickets)
 *   discography: Albums, EPs and singles, Live
 *   Not in your library (Quick picks rows, 30 s previews) and Fans also like (round ArtistCards, Follow)
 * The phone stacks the same pieces in that order.
 */
import { useEffect, useMemo, useState } from 'react'
import { Art, Button, Skeleton, EventRow, FeatureCard, IconButton, MediaCard, QuickRow, SectionTitle, Shelf, StickyTitle, Empty, artistArt, formatTime, useToast } from '../../components/ui'
import { Icon } from '../../design/icons'
import { LikeButton } from '../../components/LikeButton'
import { actions, trackDrag } from '../../actions/actions'
import { useCover, useNearViewport } from '../../lib/covers'
import { artistGenresOf, useGenres } from '../../state/genres'
import { useLibrary, type Artist, type Catalogue } from '../../state/library'
import { playerStore } from '../../state/player'
import { releasesStore, useReleases } from '../../state/releases'
import { RELEASE_LABEL, albumInfos, artistInfos, fmtLength, type ReleaseKind } from '../../state/views'
import { isOwned, type FeedItem } from '../../state/releaseViews'
import { albumHref, go, href, releaseHref } from '../../shell/routes'
import { playList, useContextState } from './playback'
import { useIsPhone } from '../../state/viewport'
import { useArtistShows } from '../concerts/OnTour'
import { TicketmasterNote } from '../concerts/parts'
import { dateParts, kmLabel } from '../../state/concertViews'
import { RowCover, SongRow } from '../../components/list/SongList'
import { playsLabel, usePlayCounts } from '../../components/list/listUtils'
import { useLikedIndex } from '../../state/likes'
import { radioStore } from '../../state/radio'
import { stopPreview, togglePreview, usePreview } from '../../state/preview'
import { useArtistReleases, useFollowToggle } from './ArtistExtras'
import { dzReleaseClip, dzReleases, dzTop, useArtistGaps, useLoad, useRelatedCands, type RelatedCand } from '../../state/artistExtras'
import type { DzReleases } from '../../lib/deezer'
import { PreviewRing } from '../../components/list/PreviewRing'
import { useOnline } from '../../state/downloads'
import { coverUrl } from '../../lib/musicbrainz'
import { playRelease, useReleaseActions } from '../releases/parts'
import { typeWord } from '../releases/relText'

const ORDER: [string, ReleaseKind[]][] = [
  ['Albums', ['album']],
  ['EPs and singles', ['ep', 'single']],
  ['Live', ['live']],
]
const TOP = 7

function Latest({ c, artistId }: { c: Catalogue; artistId: string }) {
  const { latest, next } = useArtistReleases(c, artistId)
  const act = useReleaseActions()
  if (!latest && !next) return null
  const open = (it: FeedItem) => go(isOwned(it.status) && it.match?.albumId ? albumHref(it.match.albumId) : releaseHref(it.rel.id))
  const when = (it: FeedItem) => new Date(it.day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  return (
    <section className="sn-side-sec">
      <div className="sn-side-head">
        <h2>{latest ? 'Latest release' : 'Coming soon'}</h2>
      </div>
      <div className="sn-side-list">
        {latest && (
          <FeatureCard
            art={{ src: coverUrl(latest.rel.id, 250), placeholder: 'album' }}
            kicker={`${latest.status === 'new' ? 'New' : 'Out'} · ${when(latest)}`}
            title={latest.rel.t}
            subtitle={`${typeWord(latest)}${latest.detail?.tracks.length ? ` · ${latest.detail.tracks.length} songs` : ''}`}
            onOpen={() => open(latest)}
            action={isOwned(latest.status) ? <IconButton icon="play_arrow" label={`Play ${latest.rel.t}`} variant="play" onClick={() => playRelease(latest)} /> : undefined}
          />
        )}
        {next && (
          <FeatureCard
            art={{ src: coverUrl(next.rel.id, 250), placeholder: 'album' }}
            kicker={`Coming · ${new Date(next.day).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}`}
            title={next.rel.t}
            subtitle={`${typeWord(next)} · out ${next.daysTo <= 1 ? 'tomorrow' : `in ${next.daysTo} days`}`}
            onOpen={() => open(next)}
            action={<IconButton icon={next.reminded ? 'notifications_active' : 'notifications'} label={next.reminded ? 'Reminder on' : 'Remind me'} variant="filled" pressed={next.reminded} onClick={() => act.remind(next)} />}
          />
        )}
      </div>
    </section>
  )
}

function OnTourSide({ artistId }: { artistId: string }) {
  const s = useArtistShows(artistId)
  if (!s || !s.all.length) return null
  const shows = [...s.near, ...s.far].slice(0, 4)
  return (
    <section className="sn-side-sec" id="on-tour">
      <div className="sn-side-head">
        <h2>On tour</h2>
        <a href={href('concerts')}>All concerts</a>
      </div>
      <div className="sn-side-list">
        {shows.map((x) => {
          const d = dateParts(x)
          return (
            <EventRow
              key={x.key}
              month={d.mon}
              day={d.day}
              title={x.city}
              subtitle={x.venue}
              badge={x.km != null ? kmLabel(x.km) : undefined}
              action={
                x.url ? (
                  <Button variant="outlined" size="sm" onClick={() => window.open(x.url, '_blank', 'noopener')}>
                    Tickets
                  </Button>
                ) : undefined
              }
            />
          )
        })}
      </div>
      <TicketmasterNote short />
    </section>
  )
}

/** Popular songs you don't have, 30 s previews (Deezer): the ring plays the clip and shows its progress. */
function Gaps({ c, artist }: { c: Catalogue; artist: Artist }) {
  const [ref, near] = useNearViewport<HTMLDivElement>()
  const online = useOnline()
  const gaps = useArtistGaps(c, artist, near && online)
  const pv = usePreview()
  if (gaps.state !== 'ok' || !gaps.value.length) return <div ref={ref} aria-hidden />
  return (
    <div ref={ref}>
      <Shelf title="Not in your library" strap="Popular songs · 30 s previews" layout="quick" rows={2} arrows={false}>
        {gaps.value.slice(0, 8).map((t) => {
          const key = `dz:${t.id}`
          const on = pv.key === key
          return (
            <QuickRow
              key={t.id}
              title={t.t}
              subtitle={`Song · ${t.al.t}`}
              art={{ src: t.al.c, placeholder: 'music_note' }}
              current={on}
              playing={on}
              onPlay={() => (t.p ? togglePreview(key, t.p) : undefined)}
              action={<PreviewRing id={key} load={() => Promise.resolve(t.p ? { key, url: t.p } : null)} label={`Preview ${t.t}`} size={36} />}
            />
          )
        })}
      </Shelf>
    </div>
  )
}

const DZ_TYPE: Record<string, string> = { album: 'Album', ep: 'EP', single: 'Single', compile: 'Compilation' }
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const shortMonth = (date: string) => {
  const m = Number(date.split('-')[1])
  return m ? MON[m - 1] : date.slice(0, 4)
}

/** Related artists outside the library: follow / not interested, and their recent releases (else top songs) to preview. */
function Fans({ c, artist }: { c: Catalogue; artist: Artist }) {
  const [ref, near] = useNearViewport<HTMLDivElement>()
  const online = useOnline()
  const { doc } = useReleases()
  const cands = useRelatedCands(c, artist.id, doc, near && online)
  if (!online || !cands || !cands.length) return <div ref={ref} aria-hidden />
  return (
    <div ref={ref}>
      <Shelf title="Fans also like" strap="Not in your library · 30 s previews">
        {cands.map((x) => (
          <FanCard key={x.id} cand={x} like={artist.name} />
        ))}
      </Shelf>
    </div>
  )
}

function FanCard({ cand, like }: { cand: RelatedCand; like: string }) {
  const rel = useLoad<DzReleases>(`rel:${cand.id}`, () => dzReleases(cand.id))
  const r = rel.state === 'ok' ? rel.value : null
  const recent = r?.releases.slice(0, 3) ?? []
  const top = useLoad(rel.state === 'none' || (r && !recent.length) ? `top3:${cand.id}` : null, () => dzTop(cand.id, 3))
  const fol = useFollowToggle()
  return (
    <div className="sn-fan">
      <div className="sn-fan-head">
        <Art src={r?.picture} round placeholder="person" />
        <div className="sn-fan-who">
          <b>{cand.name}</b>
          <span>Like {like}</span>
        </div>
        <IconButton icon={cand.followed ? 'check' : 'person_add'} label={cand.followed ? `Following ${cand.name}` : `Follow ${cand.name}`} pressed={cand.followed} size="sm" onClick={() => fol.follow(cand, r?.titles ?? [], !cand.followed)} />
        <IconButton icon="close" label={`Not interested in ${cand.name}`} size="sm" bare onClick={() => fol.mute(cand)} />
      </div>
      {rel.state === 'loading' ? (
        <div className="sn-fan-rels" aria-hidden>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} width="100%" height={88} radius={8} />
          ))}
        </div>
      ) : recent.length ? (
        <>
          <span className="sn-t-label sn-t-faint">Recent releases</span>
          <div className="sn-fan-rels">
            {recent.map((x) => (
              <div key={x.id} className="sn-fan-rel">
                <Art src={x.cover} placeholder="album">
                  <PreviewRing id={`dzrel:${x.id}`} load={() => dzReleaseClip({ id: cand.id, name: cand.name }, x)} label={`Preview ${x.t}`} size={32} solid className="sn-fan-pv" />
                </Art>
                <span className="t">{x.t}</span>
                <span className="s">
                  {DZ_TYPE[x.type] ?? 'Album'} · {shortMonth(x.date)}
                </span>
              </div>
            ))}
          </div>
        </>
      ) : top.state === 'ok' && top.value.tracks.length ? (
        <>
          <span className="sn-t-label sn-t-faint">Top songs</span>
          <div className="sn-fan-songs">
            {top.value.tracks.slice(0, 3).map((t) => (
              <div key={t.id} className="sn-fan-song">
                <PreviewRing id={`dz:${t.id}`} load={() => Promise.resolve(t.p ? { key: `dz:${t.id}`, url: t.p } : null)} label={`Preview ${t.t}`} size={32} />
                <span>{t.t}</span>
              </div>
            ))}
          </div>
        </>
      ) : null}
    </div>
  )
}

export function ArtistPage({ id }: { id: string }) {
  const { data } = useLibrary()
  const ctx = useContextState('artist', id)
  const [allSongs, setAllSongs] = useState(false)
  const toast = useToast()
  const liked = useLikedIndex()
  const counts = usePlayCounts()
  const releases = useReleases()
  const { doc: genreDoc } = useGenres()
  const phone = useIsPhone()
  const shows = useArtistShows(id)
  const info = data ? artistInfos(data).get(id) : undefined
  const artist = info?.artist
  const bgId = artist?.background?.id ?? (artist?.image && artist.image.source !== 'mosaic' ? artist.image.id : undefined)
  const photo = useCover(bgId, artist?.background ? artist.background.v : artist?.image?.v)
  // no photo (none yet, or it can't load while signed out and isn't cached): the newest album's cover, blurred
  const fallbackCover = info?.albums.slice().sort((x, y) => (y.year ?? 0) - (x.year ?? 0)).find((a) => a.cover)?.cover
  const heroCover = useCover(photo ? null : fallbackCover)
  useEffect(() => () => stopPreview(), [])

  const tracks = useMemo(() => {
    if (!data || !info) return []
    const list = info.albums.flatMap((a) => albumInfos(data).get(a.id)?.tracks ?? [])
    return list.slice().sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0))
  }, [data, info, counts])

  if (!data) return null
  if (!info || !artist) return <Empty icon="person" title="This artist isn’t in your library" body="They may have been renamed or removed in the last import." />

  const ids = tracks.map((t) => t.id)
  const context = { kind: 'artist' as const, id, label: artist.name }
  const following = !releases.doc.muted[id]?.[0]
  const follow = () => {
    releasesStore.setMuted(id, following)
    toast.show({ icon: following ? 'notifications_off' : 'notifications_active', text: following ? `You won’t hear about new releases from ${artist.name}.` : `Following ${artist.name}. New releases show up in Releases.` })
  }
  const shuffle = () => playList(ids, context, { shuffle: true })
  const genres = artistGenresOf(genreDoc, data, id).genres.slice(0, 2)
  const meta = [genres.join(' • ') || null, `${info.albums.length} ${info.albums.length === 1 ? 'album' : 'albums'} • ${info.tracks} songs • ${fmtLength(info.seconds)} in your library`].filter(Boolean).join(' · ')
  const near = shows?.near.find((x) => x.status !== 'cancelled')
  const shown = allSongs ? tracks : tracks.slice(0, TOP)
  const byKind = new Map<ReleaseKind, typeof info.albums>()
  for (const a of info.albums) {
    const k = albumInfos(data).get(a.id)?.kind ?? 'album'
    byKind.set(k, [...(byKind.get(k) ?? []), a])
  }

  const followBtn = (size?: 'sm' | 'lg') => (
    <Button variant="outlined" size={size} icon={following ? 'notifications_active' : 'notifications'} className={following ? 'is-on' : undefined} onClick={follow}>
      {following ? 'Following' : 'Follow'}
    </Button>
  )

  const top = (
    <section className="sn-shelf">
      <SectionTitle
        action={
          tracks.length > TOP ? (
            <button type="button" className="sn-btn sn-btn--outlined" onClick={() => setAllSongs((v) => !v)}>
              {allSongs ? 'Show fewer' : `Show all ${tracks.length}`}
            </button>
          ) : undefined
        }
      >
        {counts.size && tracks.some((t) => counts.get(t.id)) ? 'Most played here' : 'Songs'}
      </SectionTitle>
      <div className="sn-tracklist" role="list">
        {shown.map((t, i) => {
          const plays = counts.get(t.id) ?? 0
          return (
            <SongRow
              key={t.id}
              phone={phone}
              art={<RowCover fileId={data.albums[t.albumId]?.cover} />}
              title={t.title}
              sub={[data.albums[t.albumId]?.title, plays ? playsLabel(plays) : null].filter(Boolean).join(' • ')}
              liked={liked.ids.has(t.id)}
              like={<LikeButton trackId={t.id} size="sm" />}
              time={t.duration ? formatTime(t.duration) : '—'}
              meta={phone && t.duration ? formatTime(t.duration) : undefined}
              current={ctx.active && ctx.currentId === t.id}
              playing={ctx.playing}
              onPlay={() => (ctx.active && ctx.currentId === t.id ? playerStore.toggle() : playList(ids, context, { start: i }))}
              onMore={(e) => actions.menu({ kind: 'track', trackId: t.id }, e)}
              phoneTarget={{ kind: 'track', trackId: t.id }}
              rowProps={phone ? undefined : trackDrag(() => [t.id], `${t.title} · ${t.artist}`)}
            />
          )
        })}
      </div>
    </section>
  )

  return (
    <>
      <StickyTitle title={artist.name} sub={`${info.albums.length} albums • ${info.tracks} songs`} art={artistArt(artist)}>
        <Button variant="primary" size="sm" icon="shuffle" onClick={shuffle}>
          Shuffle
        </Button>
        {!phone && followBtn('sm')}
        <IconButton icon="more_vert" label="More" size="sm" more onClick={(e) => actions.menu({ kind: 'artist', artistId: id }, e.currentTarget)} />
      </StickyTitle>
      <div className="sn-artist-hero">
        {photo ? <img className="art" src={photo} alt="" style={{ objectFit: 'cover' }} /> : heroCover ? <img className="art sn-artist-hero-cover" src={heroCover} alt="" /> : null}
        <div>
          <h1>{artist.name}</h1>
          <div className="sn-header-meta">{meta}</div>
          {near && (
            <a className="sn-hero-pill" href="#on-tour" onClick={(e) => (e.preventDefault(), document.getElementById('on-tour')?.scrollIntoView({ behavior: 'smooth' }))}>
              <Icon name="confirmation_number" />
              Playing near you · {dateParts(near).dow} {dateParts(near).day} {dateParts(near).mon}, {near.city}
            </a>
          )}
          <div className="sn-header-actions">
            <Button variant="primary" size="lg" icon="shuffle" onClick={shuffle}>
              Shuffle
            </Button>
            <Button variant="outlined" size="lg" icon="sensors" onClick={() => radioStore.start({ type: 'artist', id })}>
              Radio
            </Button>
            {followBtn('lg')}
            <IconButton icon="more_vert" label="More" variant="filled" more onClick={(e) => actions.menu({ kind: 'artist', artistId: id }, e.currentTarget)} />
          </div>
        </div>
      </div>
      {phone ? (
        <>
          {top}
          <Latest c={data} artistId={id} />
          <OnTourSide artistId={id} />
        </>
      ) : (
        <div className="sn-artist-top">
          {top}
          <div className="sn-artist-side">
            <Latest c={data} artistId={id} />
            <OnTourSide artistId={id} />
          </div>
        </div>
      )}
      {ORDER.map(([label, kinds]) => {
        const list = kinds.flatMap((k) => byKind.get(k) ?? [])
        if (!list.length) return null
        return (
          <Shelf key={label} title={label} arrows={list.length > 5}>
            {list.map((a) => {
              const ai = albumInfos(data).get(a.id)
              return (
                <MediaCard
                  key={a.id}
                  title={a.title}
                  subtitle={[label === 'Albums' ? null : ai ? RELEASE_LABEL[ai.kind].one : null, a.year].filter(Boolean).join(' · ')}
                  art={{ fileId: a.cover, placeholder: 'album' }}
                  href={albumHref(a.id)}
                  current={ctx.active && false}
                  onPlay={() => playList((ai?.tracks ?? []).map((t) => t.id), { kind: 'album', id: a.id, label: a.title })}
                  onMore={(e) => actions.menu({ kind: 'album', albumId: a.id }, e)}
                />
              )
            })}
          </Shelf>
        )
      })}
      <Gaps c={data} artist={artist} />
      <Fans c={data} artist={artist} />
    </>
  )
}
