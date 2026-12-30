/**
 * Home (30 Dec 2026): press once and there is music, or find something of yours again. First the mixes, as a carousel;
 * then albums you haven't heard in a while, with the reason; then three panels: never played, left halfway, just added.
 */
import { useEffect, useState } from 'react'
import { actions, trackDrag } from '../actions/actions'
import { mixDay } from '../lib/mixing'
import { albumTrackIds, playList } from '../pages/library/playback'
import { useDj } from '../state/dj'
import { useGenres } from '../state/genres'
import { historyStore, useHistory } from '../state/history'
import { comeBack, neverPlayed, type ComeBack } from '../state/homePicks'
import { homeShelves } from '../state/homeViews'
import { useLibrary, type Album, type Catalogue } from '../state/library'
import { likedIndex } from '../state/likes'
import { useMadeForYou } from '../state/madeForYou'
import { useMixSet } from '../state/mixes'
import { playerStore } from '../state/player'
import { recentStore } from '../state/recent'
import { useIsPhone } from '../state/viewport'
import { Carousel } from './Carousel'
import { anim } from './fx'
import { HomePanels } from './HomePanels'
import { PlayIcon, playLabel, useOn } from './homeParts'
import { Chip, Picture, Sym, cx, useGlow, usePicUrl } from './kit'
import { MixCarousel, MixGhost } from './MixCarousel'
import { coverPic } from './pics'

const PAGE = 6

/** An album with why it is here: on the phone its name first and the reason in a few words. A press plays it. */
function WhyCard({ c, a, back }: { c: Catalogue; a: Album; back: ComeBack }) {
  const on = useOn()
  const phone = useIsPhone()
  const { why, short } = back
  const { current, live } = on('album', a.id)
  const pic = coverPic(a.cover)
  const [ref, url] = usePicUrl(pic)
  const col = useGlow(url)
  const ids = () => albumTrackIds(c, a.id)
  return (
    <button
      type="button"
      ref={ref}
      {...(trackDrag(ids, a.title) as object)}
      className="card qhc"
      aria-label={`${playLabel(live, a.title)} by ${a.artist}. ${why}`}
      onClick={() => (current ? playerStore.toggle() : playList(ids(), { kind: 'album', id: a.id, label: a.title }))}
      onContextMenu={(e) => (e.preventDefault(), actions.menu({ kind: 'album', albumId: a.id }, e))}
    >
      <span className={cx('cov', current && 'live')} style={{ color: col, borderRadius: 26 }}>
        <Picture pic={pic} r="26px" className="art" />
        <span className="go">
          <PlayIcon live={live} size={26} />
        </span>
      </span>
      {phone ? (
        <>
          <span className="mm-1">{a.title}</span>
          <span className="qhq">{short}</span>
        </>
      ) : (
        <>
          <span className="qhq">{why}</span>
          <span className="mm-1">
            {a.title}, {a.artist}
          </span>
        </>
      )}
    </button>
  )
}

function BeenAWhile({ c, list }: { c: Catalogue; list: ComeBack[] }) {
  const phone = useIsPhone()
  const [from, setFrom] = useState(0)
  const shown = Array.from({ length: Math.min(PAGE, list.length) }, (_, i) => list[(from + i) % list.length])
  const others = () => {
    setFrom((f) => (f + PAGE) % list.length)
    requestAnimationFrame(() => document.querySelectorAll('.qhr .qhc').forEach((el, i) => anim(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 420, delay: i * 50, fill: 'backwards' })))
  }
  const cards = shown.map((x) => c.albums[x.albumId] && <WhyCard key={x.albumId} c={c} a={c.albums[x.albumId]} back={x} />)
  return (
    <section className="qhr">
      <header>
        <h2>It’s been a while</h2>
        {list.length > PAGE && (
          <Chip onClick={others} aria-label="Show me others">
            <Sym name="refresh" size={22} />
            Others
          </Chip>
        )}
      </header>
      {phone ? <Carousel key={from}>{cards}</Carousel> : <div className="qhg6">{cards}</div>}
    </section>
  )
}

/** Today's picks. They are made once a day and hold while Home is open, so an album doesn't leave as soon as it is played. */
function usePicks(c: Catalogue | null, now: number) {
  const history = useHistory()
  const key = c && history.loaded ? `${mixDay(now).key}|${new Date(now).getDate()}|${Object.keys(c.albums).length}|${history.syncedAt ? 1 : 0}` : ''
  const [picks, setPicks] = useState<{ key: string; back: ComeBack[]; never: string[]; added: Album[] } | null>(null)
  if (c && key && picks?.key !== key) {
    const added = homeShelves(c, history.plays, now).added.slice(0, 12)
    const next = { key, added, back: comeBack(c, history.plays, likedIndex().ids, now), never: neverPlayed(c, history.plays, now, new Set(added.map((a) => a.id))) }
    setPicks(next)
    return next
  }
  return picks
}

export function Home() {
  const now = Date.now()
  const phone = useIsPhone()
  const { data } = useLibrary()
  const history = useHistory()
  const genres = useGenres()
  const dj = useDj()
  const today = useMixSet([data, history.plays, genres.doc, dj.doc.songPenalties, mixDay(now).key])
  // Discovery is a page of its own
  const made = useMadeForYou(today, now).set
  const mixes = made && { ...made, items: made.items.filter((m) => m.kind !== 'disc') }
  const picks = usePicks(data, now)

  useEffect(() => {
    void historyStore.sync({ minAge: 60_000 })
    void recentStore.sync({ minAge: 60_000 })
  }, [])

  if (!data) return null
  const never = picks?.never.filter((id) => data.albums[id]) ?? []
  const back = picks?.back.filter((x) => data.albums[x.albumId]) ?? []
  return (
    <div className={cx('hbx', phone && 'ppg')}>
      <div className="hn">
        <h1 className="vh">Home</h1>
        {!mixes ? <MixGhost /> : mixes.items.length > 0 && <MixCarousel c={data} mixes={mixes.items} />}
        {back.length > 0 && <BeenAWhile c={data} list={back} />}
        {picks && <HomePanels c={data} never={never} added={picks.added.map((a) => data.albums[a.id]).filter(Boolean)} mixes={mixes} />}
      </div>
    </div>
  )
}
