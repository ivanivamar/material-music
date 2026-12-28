/**
 * Home: the mix for this moment as one big picture beside what you played last, then what you added, your mixes,
 * your artists (each with a radio) and what is new from them. The phone scrolls each shelf sideways.
 */
import { useEffect, type ReactNode } from 'react'
import { actions, trackDrag } from '../actions/actions'
import { useRelatedVersion } from '../lib/deezer'
import { mixDay, parseRadioId } from '../lib/mixing'
import { jumpTiles } from '../pages/home/JumpBackIn'
import { useHomeReleases } from '../pages/home/ReleasesShelf'
import { albumTrackIds, artistTrackIds, playList } from '../pages/library/playback'
import { canPreview, coverSrc, loadPreviews, playRelease } from '../pages/releases/parts'
import { togglePreview, usePreview } from '../state/preview'
import { useToast } from '../components/ui'
import { ownedAlbumHref } from '../pages/releases/relText'
import { albumHref, artistHref, go, href, libraryHref } from '../shell/routes'
import { useDj } from '../state/dj'
import { useGenres } from '../state/genres'
import { historyStore, useHistory } from '../state/history'
import { homeShelves, yourArtists } from '../state/homeViews'
import { useLibrary } from '../state/library'
import { useMadeForYou } from '../state/madeForYou'
import { prefetchRelated, radioSet, useMixSet } from '../state/mixes'
import { playerStore, usePlayer } from '../state/player'
import { usePlaylists } from '../state/playlists'
import { recentStore, useRecent } from '../state/recent'
import { isOwned, type FeedItem } from '../state/releaseViews'
import { useIsPhone } from '../state/viewport'
import { Carousel } from './Carousel'
import { ArtistRadio, BigMix, JumpRow, WideMix } from './homeParts'
import { Card, cx, sx, type CardProps, type Pic, TextButton } from './kit'
import { mixText } from './mixCards'
import { artPic, coverPic, mixPic, playlistPic } from './pics'
import { useWho } from './Sidebar'

const plays = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'play' : 'plays'}`

/** Is the player on this, and does it play? */
function useOn() {
  const p = usePlayer()
  return (kind: string, id: string) => {
    const current = p.index >= 0 && p.context?.kind === kind && p.context.id === id
    return { current, playing: current && p.playing }
  }
}

function Section({ title, sub, link, to, cols = 7, gap = 24, w = 148, children }: { title: string; sub?: string; link?: [string, string]; to?: string; cols?: number; gap?: number; w?: number; children: ReactNode[] }) {
  const phone = useIsPhone()
  if (!children.length) return null
  if (phone) {
    const row = (
      <Carousel>
        {children.map((c, i) => (
          <div key={i} style={{ width: w }}>
            {c}
          </div>
        ))}
      </Carousel>
    )
    return (
      <section className="psec">
        <div className="psh">
          <h2>{title}</h2>
          {link && (
            <button type="button" className="plk" onClick={() => go(to!)}>
              {link[1]}
            </button>
          )}
        </div>
        {row}
      </section>
    )
  }
  return (
    <section className="s">
      <Head title={title} sub={sub} link={link} to={to} />
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap, alignItems: 'start' }}>{children}</div>
    </section>
  )
}

const Head = ({ title, sub, link, to }: { title: string; sub?: string; link?: [string, string]; to?: string }) => (
  <div style={sx('display: flex; align-items: baseline; gap: 14px; margin-bottom: 24px')}>
    <h2 style={sx('margin: 0; font-size: 28px; line-height: 1.2; font-weight: 450')}>{title}</h2>
    <span style={sx('flex: 1; color: var(--q); font-size: 16px')}>{sub}</span>
    {link && (
      <TextButton onClick={() => go(to!)} style={{ margin: '-8px -14px -8px 0' }}>
        {link[0]}
      </TextButton>
    )}
  </div>
)

/** A mix that is still being made. */
const WideGhost = () => (
  <span className="mwide mm-ghost" aria-hidden>
    <i />
  </span>
)

const radioName = (t: string) => t.replace(/ Radio$/, ' radio')

export function Home() {
  const now = Date.now()
  const phone = useIsPhone()
  const { name } = useWho()
  const { data } = useLibrary()
  const history = useHistory()
  const recent = useRecent()
  const lists = usePlaylists()
  const genres = useGenres()
  const dj = useDj()
  const on = useOn()
  const pv = usePreview()
  const toast = useToast()
  const relVersion = useRelatedVersion()
  const today = useMixSet([data, history.plays, genres.doc, dj.doc.songPenalties, mixDay(now).key])
  const made = useMadeForYou(today, now)
  const mixes = made.set
  const radios = today ? radioSet(relVersion, now) : null
  const rels = useHomeReleases(data)

  useEffect(() => {
    void historyStore.sync({ minAge: 60_000 })
    void recentStore.sync({ minAge: 60_000 })
  }, [])
  useEffect(() => {
    if (radios) prefetchRelated(radios)
  }, [radios])

  if (!data) return null
  const max = phone ? 12 : 7
  const shelves = homeShelves(data, history.plays, now)
  const artists = yourArtists(data, history.plays, now)

  // Jump back in: whatever was played from last
  const jump = jumpTiles(data, recent.items, lists.byId, mixes, history.plays, 9).map((t) => {
    const st = on(t.ctxKind, t.ctxId)
    const seed = t.ctxKind === 'radio' ? parseRadioId(t.ctxId) : null
    const pic: Pic =
      t.ctxKind === 'album'
        ? coverPic(data.albums[t.ctxId]?.cover)
        : t.ctxKind === 'artist'
          ? artPic(data, data.artists[t.ctxId])
          : t.ctxKind === 'playlist'
            ? playlistPic(data, lists.byId.get(t.ctxId)!)
            : t.ctxKind === 'mix'
              ? (() => {
                  const m = mixes?.items.find((x) => x.id === t.ctxId)
                  return m ? mixPic(data, m) : { icon: 'wand_stars' }
                })()
              : seed?.type === 'artist'
                ? artPic(data, data.artists[seed.id])
                : { ...coverPic(seed?.type === 'album' ? data.albums[seed.id]?.cover : data.albums[data.tracks[seed?.id ?? '']?.albumId ?? '']?.cover), round: true }
    const mix = t.ctxKind === 'mix' ? mixes?.items.find((x) => x.id === t.ctxId) : null
    const sub = { album: 'Album', artist: 'Artist', playlist: 'Playlist', radio: 'Radio' }[t.ctxKind] ?? (mix ? mixText(mix)[1] : 'Mix')
    const el = (
      <JumpRow key={t.key} title={mix ? mixText(mix)[0] : radioName(t.name)} sub={sub} pic={pic} {...st} onOpen={() => (t.open ? t.open() : t.play())} onPlay={() => (st.current ? playerStore.toggle() : t.play())} onMenu={t.menu ? (e) => actions.menu(t.menu!, e) : undefined} />
    )
    return { key: t.ctxId, el }
  })

  const release = (it: FeedItem) => {
    const owned = isOwned(it.status)
    const id = ownedAlbumHref(it)
    const album = owned && it.match?.albumId ? data.albums[it.match.albumId] : undefined
    const hearing = !!pv.key?.startsWith(`${it.rel.id}#`)
    const st = album ? on('album', album.id) : { current: hearing, playing: hearing }
    const preview = () => {
      if (hearing) return togglePreview(pv.key!, '')
      loadPreviews(it).then(
        (dz) => {
          const j = dz ? dz.tracks.findIndex((t) => t.p) : -1
          if (dz && j >= 0) togglePreview(`${it.rel.id}#${j}`, dz.tracks[j].p!)
          else toast.show({ text: `No preview for ${it.rel.t}` })
        },
        () => toast.show({ text: 'Couldn’t reach Deezer for a preview' }),
      )
    }
    const open = () => go(id ?? `${href('new')}?rel=${encodeURIComponent(it.rel.id)}`)
    return (
      <Card
        key={it.rel.id}
        title={it.rel.t}
        sub={it.owners[0]?.name ?? it.rel.a}
        pic={album?.cover ? coverPic(album.cover) : { src: coverSrc(it, 500), icon: 'album' }}
        {...st}
        onOpen={open}
        onPlay={owned ? () => (st.current ? playerStore.toggle() : playRelease(it)) : canPreview(it) ? preview : undefined}
      />
    )
  }

  const album = (id: string, extra: Partial<CardProps> & { sub: string }) => {
    const a = data.albums[id]
    const st = on('album', id)
    const ids = () => albumTrackIds(data, id)
    return (
      <Card
        key={id}
        title={a.title}
        pic={coverPic(a.cover)}
        {...st}
        onOpen={() => go(albumHref(id))}
        onPlay={() => (st.current ? playerStore.toggle() : playList(ids(), { kind: 'album', id, label: a.title }))}
        onMenu={(e) => actions.menu({ kind: 'album', albumId: id }, e)}
        drag={trackDrag(ids, a.title) as React.HTMLAttributes<HTMLElement>}
        {...extra}
      />
    )
  }

  const items = mixes?.items ?? []
  const hero = items.find((m) => m.kind === 'day') ?? items[0]
  const wide = items.filter((m) => m !== hero).slice(0, phone ? 9 : 6)
  // Discovery is still being put together: its place is kept, first
  const madeRow = !mixes ? Array.from({ length: 6 }, (_, i) => <WideGhost key={i} />) : [...(made.discoveryBuilding ? [<WideGhost key="disc" />] : []), ...wide.map((m) => <WideMix key={m.id} c={data} m={m} />)].slice(0, phone ? 9 : 6)
  // eight rows; with fewer things played, what was added last fills up
  const rows = jump.filter((t) => t.key !== hero?.id).slice(0, 8).map((t) => t.el)
  for (const a of rows.length ? shelves.added : []) {
    if (rows.length >= 8) break
    if (jump.some((t) => t.key === a.id)) continue
    const st = on('album', a.id)
    rows.push(<JumpRow key={a.id} title={a.title} sub="Album" pic={coverPic(a.cover)} {...st} onOpen={() => go(albumHref(a.id))} onPlay={() => (st.current ? playerStore.toggle() : playList(albumTrackIds(data, a.id), { kind: 'album', id: a.id, label: a.title }))} onMenu={(e) => actions.menu({ kind: 'album', albumId: a.id }, e)} />)
  }
  const added = shelves.addedThisWeek ? `${shelves.addedThisWeek.toLocaleString('en-US')} this week` : ''

  return (
    <div className={phone ? 'ppg hnew' : 'hnew'}>
      {phone ? <header className="phi">What are we playing, {name}?</header> : <h1>What are we playing, {name}?</h1>}
      <div className={cx('hfirst', mixes && !hero && 'nomix')}>
        {hero ? <BigMix c={data} m={hero} /> : !mixes && <span className="hday mm-ghost" aria-hidden><i /></span>}
        {rows.length > 1 && (
          <section className="hjump" aria-label="Jump back in">
            {rows.slice(0, rows.length - (rows.length % 2))}
          </section>
        )}
      </div>
      <Section title="Recently added" sub={added} link={['Library', 'Library']} to={libraryHref('albums')}>
        {shelves.added.slice(0, max).map((a) => album(a.id, { sub: a.artist }))}
      </Section>
      {madeRow.length > 0 && (
        <section className={phone ? 'psec' : 's'}>
          {phone ? (
            <div className="psh">
              <h2>Made for you</h2>
            </div>
          ) : (
            <Head title="Made for you" sub={mixes ? 'Updated today' : 'Mixing'} />
          )}
          {phone ? <Carousel className="phs hmade">{madeRow}</Carousel> : <div className="hmade">{madeRow}</div>}
        </section>
      )}
      <Section title="Your artists" sub={artists.byPlays ? 'Most played in 90 days' : 'Most albums in your library'} gap={36} w={124}>
        {artists.items.slice(0, max).map(({ artistId, n }) => {
          const a = data.artists[artistId]
          const st = on('artist', artistId)
          const ids = () => artistTrackIds(data, artistId)
          return (
            <div key={artistId} className="arad">
              <Card
                center
                title={a.name}
                sub={artists.byPlays ? plays(n) : `${n} ${n === 1 ? 'album' : 'albums'}`}
                pic={artPic(data, a)}
                {...st}
                onOpen={() => go(artistHref(artistId))}
                onPlay={() => (st.current ? playerStore.toggle() : playList(ids(), { kind: 'artist', id: artistId, label: a.name }, { shuffle: true }))}
                onMenu={(e) => actions.menu({ kind: 'artist', artistId }, e)}
                drag={trackDrag(ids, a.name) as React.HTMLAttributes<HTMLElement>}
              />
              <ArtistRadio id={artistId} name={a.name} />
            </div>
          )
        })}
      </Section>
      <Section title="New from your artists" sub={rels.fresh ? `${rels.fresh} new` : ''} link={['All releases', 'All']} to={href('new')}>
        {rels.items.slice(0, max).map(release)}
      </Section>
    </div>
  )
}
