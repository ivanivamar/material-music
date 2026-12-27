/**
 * Home: what you were playing, new music from your artists, mixes, radios, what you added, your artists and
 * your smart playlists. Desktop shows seven to a row; the phone scrolls each shelf sideways.
 */
import { useEffect, type ReactNode } from 'react'
import { actions, trackDrag } from '../actions/actions'
import { playPlaylist } from '../actions/ops'
import { useRelatedVersion } from '../lib/deezer'
import { PARTS, partOfHour } from '../lib/daymix'
import { mixDay, parseRadioId } from '../lib/mixing'
import { jumpTiles } from '../pages/home/JumpBackIn'
import { useHomeReleases } from '../pages/home/ReleasesShelf'
import { albumTrackIds, artistTrackIds, playList } from '../pages/library/playback'
import { canPreview, coverSrc, loadPreviews, playRelease } from '../pages/releases/parts'
import { togglePreview, usePreview } from '../state/preview'
import { useToast } from '../components/ui'
import { ownedAlbumHref } from '../pages/releases/relText'
import { albumHref, artistHref, go, href, libraryHref, mixHref, playlistHref } from '../shell/routes'
import { useDj } from '../state/dj'
import { useGenres } from '../state/genres'
import { historyStore, useHistory } from '../state/history'
import { homeShelves, yourArtists } from '../state/homeViews'
import { useLibrary, type Catalogue } from '../state/library'
import { useMadeForYou } from '../state/madeForYou'
import { playMix, prefetchRelated, radioSet, useMixSet, type MixPlan, type RadioCard } from '../state/mixes'
import { playerStore, usePlayer } from '../state/player'
import { playlistInfo } from '../state/playlistViews'
import { usePlaylists } from '../state/playlists'
import { radioStore } from '../state/radio'
import { recentStore, useRecent } from '../state/recent'
import { isOwned, type FeedItem } from '../state/releaseViews'
import { useIsPhone } from '../state/viewport'
import { Card, Mark, Picture, Sym, cx, sx, type CardProps, type Pic } from './kit'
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

function Section({ title, sub, link, to, cols = 7, gap = 24, w = 148, children, first }: { title?: string; sub?: string; link?: [string, string]; to?: string; cols?: number; gap?: number; w?: number; children: ReactNode[]; first?: boolean }) {
  const phone = useIsPhone()
  if (!children.length) return null
  if (phone) {
    const row = (
      <div className="phs">
        {children.map((c, i) => (
          <div key={i} style={{ width: w }}>
            {c}
          </div>
        ))}
      </div>
    )
    if (first) return row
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
    <section className={first ? undefined : 's'} aria-label={first ? title : undefined} style={{ marginTop: first ? 64 : 88 }}>
      {!first && <Head title={title!} sub={sub} link={link} to={to} />}
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap, alignItems: 'start' }}>{children}</div>
    </section>
  )
}

const Head = ({ title, sub, link, to }: { title: string; sub?: string; link?: [string, string]; to?: string }) => (
  <div style={sx('display: flex; align-items: baseline; gap: 14px; margin-bottom: 24px')}>
    <h2 style={sx('margin: 0; font-size: 28px; line-height: 1.2; font-weight: 450')}>{title}</h2>
    <span style={sx('flex: 1; color: var(--q); font-size: 16px')}>{sub}</span>
    {link && (
      <button type="button" className="ib" onClick={() => go(to!)} style={sx('height: 40px; margin: -8px -14px -8px 0; padding: 0 14px; border-radius: 20px; background: none; color: var(--blue); font-size: 16px')}>
        {link[0]}
      </button>
    )}
  </div>
)

function Radio({ c, r, on }: { c: Catalogue; r: RadioCard; on: { current: boolean; playing: boolean } }) {
  const start = () => (on.current ? playerStore.toggle() : radioStore.start(r.seed))
  const album = r.albumId ? c.albums[r.albumId] : undefined
  const pic: Pic = r.seed.type === 'artist' || !album?.cover ? artPic(c, c.artists[r.artistId]) : coverPic(album.cover)
  return (
    <span className="ringw">
      <button type="button" className="pill nv" onClick={start} aria-label={`${on.playing ? 'Pause' : 'Play'} ${radioName(r.title)}`} style={sx('min-width: 0; width: 100%; padding: 8px; border-radius: 44px; text-align: left; display: flex; align-items: center; gap: 16px')}>
        <Picture pic={pic} r="36px" style={{ flex: 'none', width: 72, height: 72 }} />
        <span className="mm-2" style={sx('flex: 1; min-width: 0; font-size: 17px; line-height: 1.3')}>
          <span>{radioName(r.title)}</span>
          <span style={sx('color: var(--q); font-size: 15px')}>{r.sub.replace(/[…,\s]+$/, '')}</span>
        </span>
        <span className={cx('wv', on.playing && 'run')} style={sx('color: var(--blue); display: flex; margin-right: 14px')}>
          <Sym name="graphic_eq" />
        </span>
      </button>
    </span>
  )
}

/** The rest of a shelf's row while it loads. */
const Ghost = () => (
  <span className="mm-ghost" aria-hidden>
    <i />
  </span>
)

/** How a mix is named here: the Day mix by its phrase, the Daily Mixes by number with their genre under it. */
function mixText(m: MixPlan): [string, string] {
  if (m.kind === 'day') return [m.sub, `Day mix, until ${until()}`]
  if (m.kind === 'disc') return ['Discovery', `${m.trackIds.length} previews, new on Monday`]
  if (m.kind === 'daily') return [`Daily Mix ${m.n ?? 1}`, m.title]
  if (m.kind === 'deep') return ['Deep cuts', `${m.trackIds.length} songs you never played`]
  return [m.title, m.sub]
}
function until(): string {
  const part = PARTS.find((p) => p.id === partOfHour(new Date().getHours()))!
  return `${String(part.to % 24).padStart(2, '0')}:00`
}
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
  const smart = lists.list.filter((p) => p.smart)

  // Jump back in: whatever was played from last
  const jump = jumpTiles(data, recent.items, lists.byId, mixes, history.plays, 7).map((t) => {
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
    return <Card key={t.key} title={mix ? mixText(mix)[0] : radioName(t.name)} sub={sub} pic={phone ? { ...pic, round: false } : pic} {...st} onOpen={() => (t.open ? t.open() : t.play())} onPlay={() => (st.current ? playerStore.toggle() : t.play())} onMenu={t.menu ? (e) => actions.menu(t.menu!, e) : undefined} />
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

  const body = (
    <>
      <Section first title="Jump back in">
        {jump}
      </Section>
      <Section title="New from your artists" sub={rels.fresh ? `${rels.fresh} new` : ''} link={['All releases', 'All']} to={href('new')}>
        {rels.items.slice(0, max).map(release)}
      </Section>
      <Section title="Made for you" sub={mixes ? 'Updated today' : 'Mixing'}>
        {mixes
          ? mixes.items.slice(0, max).flatMap((m, i) => {
              const st = on('mix', m.id)
              const [title, sub] = mixText(m)
              const card = (
                <Card
                  key={m.id}
                  title={title}
                  sub={sub}
                  pic={mixPic(data, m)}
                  {...st}
                  onOpen={() => go(mixHref(m.id))}
                  onPlay={() => (st.current ? playerStore.toggle() : playMix(m))}
                  onMenu={m.kind === 'disc' ? undefined : (e) => actions.menu({ kind: 'mix', mixId: m.id }, e)}
                />
              )
              return i === 0 && made.discoveryBuilding ? [card, <Ghost key="disc" />] : [card]
            }).slice(0, max)
          : Array.from({ length: 7 }, (_, i) => <Ghost key={i} />)}
      </Section>
      <Section title="Radio for you" sub="Never ends, only your music" cols={4} w={296}>
        {(radios?.items ?? []).slice(0, phone ? 8 : 4).map((r) => (
          <Radio key={r.id} c={data} r={r} on={on('radio', r.id)} />
        ))}
      </Section>
      <Section title="Recently added" sub={shelves.addedThisWeek ? `${shelves.addedThisWeek.toLocaleString('en-US')} this week` : ''} link={['Library', 'Library']} to={libraryHref('albums')}>
        {shelves.added.slice(0, max).map((a) => album(a.id, { sub: a.artist }))}
      </Section>
      <Section title="Your artists" sub={artists.byPlays ? 'Most played in 90 days' : 'Most albums in your library'} gap={36} w={124}>
        {artists.items.slice(0, max).map(({ artistId, n }) => {
          const a = data.artists[artistId]
          const st = on('artist', artistId)
          const ids = () => artistTrackIds(data, artistId)
          return (
            <Card
              key={artistId}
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
          )
        })}
      </Section>
      <section className={phone ? 'psec' : 's'} style={phone ? undefined : { marginTop: 88 }}>
        {phone ? (
          <div className="psh">
            <h2>Smart playlists</h2>
          </div>
        ) : (
          <Head title="Smart playlists" />
        )}
        <div className={phone ? 'psm' : undefined}>
          <div style={sx('display: flex; flex-wrap: wrap; gap: 12px')}>
            {smart.map((p) => (
              <button key={p.id} type="button" className="chip big" onClick={() => go(playlistHref(p.id))} onDoubleClick={() => playPlaylist(p.id)} onContextMenu={(e) => actions.menu({ kind: 'playlist', playlistId: p.id }, e)}>
                <Sym name="wand_stars" />
                {p.name}
                <span style={{ color: 'var(--q)' }}>{playlistInfo(data, p).ids.length.toLocaleString('en-US')}</span>
              </button>
            ))}
            <button type="button" className="chip big" onClick={() => actions.smartPlaylist()}>
              <Sym name="add" />
              New smart playlist
            </button>
          </div>
        </div>
      </section>
    </>
  )

  if (phone)
    return (
      <div className="ppg">
        <header className="phi">What are we playing, {name}?</header>
        {body}
      </div>
    )
  return (
    <>
      <div style={sx('padding: 44px 0 0; text-align: center')}>
        <div style={sx('display: grid; place-items: center')}>
          <Mark size={46} />
        </div>
        <h1 style={sx('margin: 16px 0 34px; font-size: 48px; line-height: 1.15; font-weight: 400; letter-spacing: -.02em')}>What are we playing, {name}?</h1>
      </div>
      {body}
    </>
  )
}
