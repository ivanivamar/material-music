/**
 * Three ways back into your music on Home (30 Dec 2026), each with its own shape: albums you never played, in the dark
 * until you point at them or play them; what you left halfway, with how far you got; and the newest one, whole.
 */
import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { actions } from '../actions/actions'
import { jumpTiles, type Tile } from '../pages/home/JumpBackIn'
import { albumTrackIds, artistTrackIds, playList } from '../pages/library/playback'
import { useHistory, type Play } from '../state/history'
import { addedOn, neverPlayed } from '../state/homePicks'
import { albumPlays } from '../state/homeViews'
import type { Album, Catalogue } from '../state/library'
import { mixContext, type MixSet } from '../state/mixes'
import { playerStore, usePlayer, type PlayContext } from '../state/player'
import { playlistInfo } from '../state/playlistViews'
import { libraryHref } from '../shell/routes'
import { usePlaylists, type Playlist } from '../state/playlists'
import { libraryPrefs } from '../state/libraryPrefs'
import { useRecent, type RecentItem } from '../state/recent'
import { useIsPhone } from '../state/viewport'
import { still } from './fx'
import { PlayIcon, playLabel, useOn } from './homeParts'
import { Picture, Sym, cx, type Pic } from './kit'
import { mixText } from './mixCards'
import { artPic, coverPic, mixPic, playlistPic } from './pics'

const playAlbum = (c: Catalogue, a: Album) => playList(albumTrackIds(c, a.id), { kind: 'album', id: a.id, label: a.title })
const albumMenu = (id: string) => (e: MouseEvent) => (e.preventDefault(), actions.menu({ kind: 'album', albumId: id }, e))

/* ── Never played ───────────────────────────────────── */

const SHOWN = 5
/** how long the button takes to pick */
const PICKING = 1600

function NeverPanel({ c, ids, left }: { c: Catalogue; ids: string[]; left: number }) {
  const on = useOn()
  const [over, setOver] = useState('')
  const [picking, setPicking] = useState(false)
  // the ones on show, and the ones that have had their turn since Home opened
  const [from, setFrom] = useState(0)
  const heard = useRef(new Set<string>())
  const wait = useRef(0)
  useEffect(() => () => window.clearTimeout(wait.current), [])

  const live = (id: string) => on('album', id).live
  const shown = Array.from({ length: Math.min(SHOWN, ids.length) }, (_, i) => c.albums[ids[(from + i) % ids.length]]).filter(Boolean)
  const named = c.albums[over] ?? shown.find((a) => live(a.id))

  const start = (a: Album) => {
    heard.current.add(a.id)
    setOver('')
    playAlbum(c, a)
  }
  const toggle = (a: Album) => (on('album', a.id).current ? playerStore.toggle() : start(a))
  const pick = () => {
    if (picking) return
    let pool = shown.filter((a) => !heard.current.has(a.id) && !on('album', a.id).current)
    if (!pool.length) {
      // all of these have been heard: five others
      const next = (from + SHOWN) % ids.length
      setFrom(next)
      pool = Array.from({ length: Math.min(SHOWN, ids.length) }, (_, i) => c.albums[ids[(next + i) % ids.length]]).filter((a) => a && !on('album', a.id).current)
    }
    const a = pool[Math.floor(Math.random() * pool.length)]
    if (!a) return
    if (still()) return start(a)
    setPicking(true)
    wait.current = window.setTimeout(() => {
      setPicking(false)
      start(a)
    }, PICKING)
  }

  return (
    <div className="qp qpn" onMouseLeave={() => setOver('')}>
      <header>
        <h2>Never played</h2>
        <span className="mm-1">{named ? `${named.title}, ${named.artist}` : `${left.toLocaleString('en-US')} ${left === 1 ? 'album' : 'albums'}`}</span>
      </header>
      <div>
        {shown.map((a) => (
          <button key={a.id} type="button" className={cx(live(a.id) && 'live')} aria-label={`${playLabel(live(a.id), a.title)} by ${a.artist}`} onClick={() => toggle(a)} onContextMenu={albumMenu(a.id)} onPointerEnter={(e) => e.pointerType === 'mouse' && setOver(a.id)} onFocus={() => setOver(a.id)} onBlur={() => setOver('')}>
            <Picture pic={coverPic(a.cover)} r="0" className="qni" />
            <i>
              <PlayIcon live={live(a.id)} size={24} />
            </i>
            <span className="mm-1 qpm">{a.title}</span>
          </button>
        ))}
        <button type="button" className={cx('qpk', picking && 'run')} aria-label="Pick one for me" aria-busy={picking} onClick={pick}>
          <span className="qpo">
            <Sym name="shuffle" size={38} />
            <span className="qpb5" aria-hidden="true">
              <s />
              <s />
              <s />
              <s />
              <s />
            </span>
          </span>
          <span className="qpt2">
            <b>Pick one</b>
            <b aria-hidden="true">Picking</b>
          </span>
        </button>
      </div>
    </div>
  )
}

/* ── Pick up where you left off ─────────────────────── */

interface Halfway {
  key: string
  ctx: PlayContext
  name: string
  sub: string
  pic: Pic
  /** its songs, and the one it was at */
  ids: string[]
  index: number
  /** as it is said: song `at` of `of` */
  at: number
  of: number
  shuffled: boolean
  menu?: Tile['menu']
}

/** A started album, playlist, mix or artist, if there is still something of it to hear. */
function halfway(c: Catalogue, r: RecentItem, plays: readonly Play[], lists: Map<string, Playlist>, mixes: MixSet | null): Halfway | null {
  if (r.kind === 'radio' || (r.kind === 'mix' && !mixes)) return null
  const tile = jumpTiles(c, [r], lists, mixes, plays, 1)[0]
  if (!tile) return null
  const mix = r.kind === 'mix' ? mixes?.items.find((m) => m.id === r.id) : undefined
  if (mix?.kind === 'disc') return null
  const list = lists.get(r.id)
  const ids = mix ? mix.trackIds : r.kind === 'album' ? albumTrackIds(c, r.id) : r.kind === 'artist' ? artistTrackIds(c, r.id) : list ? playlistInfo(c, list).ids : []
  // where it was; for what was played before the app kept it, the last song of it in the history (an album or a list, in order)
  let song = r.on?.t
  if (!song && r.kind !== 'artist') {
    const has = new Set(ids)
    for (let i = plays.length - 1; i >= 0 && plays[i].at >= r.at - 60; i--)
      if (has.has(plays[i].trackId)) {
        song = plays[i].trackId
        break
      }
  }
  const index = song ? ids.indexOf(song) : -1
  if (index < 0 || ids.length < 2) return null
  const shuffled = !!r.on?.sh
  const at = shuffled ? r.on!.i + 1 : index + 1
  const of = shuffled ? r.on!.n : ids.length
  if (at >= of) return null
  const album = r.kind === 'album' ? c.albums[r.id] : undefined
  return {
    key: tile.key,
    ctx: mix ? mixContext(mix) : { kind: tile.ctxKind as PlayContext['kind'], id: tile.ctxId, label: tile.name },
    name: mix ? mixText(mix)[0].replace(' · ', ', ') : tile.name,
    sub: album ? album.artist : mix ? (mix.kind === 'daily' ? mix.title.replace(' · ', ', ') : 'Mix') : r.kind === 'artist' ? 'Artist' : 'Playlist',
    pic: album ? coverPic(album.cover) : mix ? mixPic(c, mix) : r.kind === 'artist' ? artPic(c, c.artists[r.id]) : playlistPic(c, list!),
    ids,
    index,
    at,
    of,
    shuffled,
    menu: tile.menu,
  }
}

/** The last four things left halfway. They keep their order while Home is open; what the player holds as it opens is left out, the player is already there for it. */
function useHalfway(c: Catalogue, mixes: MixSet | null): Halfway[] {
  const recent = useRecent()
  const history = useHistory()
  const lists = usePlaylists()
  const [held] = useState(() => {
    const p = playerStore.get()
    return p.index >= 0 && p.context ? `${p.context.kind}|${p.context.id}` : ''
  })
  const [keys, setKeys] = useState<string[] | null>(null)
  const ready = recent.loaded && history.loaded && lists.loaded && !!mixes
  const all: Halfway[] = []
  if (ready) {
    const add = (r: RecentItem) => {
      const h = halfway(c, r, history.plays, lists.byId, mixes)
      if (h && h.key !== held && !all.some((x) => x.key === h.key)) all.push(h)
    }
    for (const r of recent.items) if (keys || all.length < 4) add(r)
    // little to go by yet: the last albums in the history
    if (all.length < 4)
      for (const s of [...albumPlays(c, history.plays).values()].sort((a, b) => b.last - a.last).slice(0, 24)) if (all.length < 4) add({ kind: 'album', id: s.album.id, at: s.last, dev: '' })
  }
  const first = all.slice(0, 4).map((h) => h.key)
  useEffect(() => {
    if (ready && !keys) setKeys(first)
  })
  if (!keys) return all.slice(0, 4)
  // one that has just been finished gives its place to the next
  const kept = keys.map((k) => all.find((h) => h.key === k)).filter((h): h is Halfway => !!h)
  return [...kept, ...all.filter((h) => !keys.includes(h.key))].slice(0, 4)
}

function HalfwayPanel({ items }: { items: Halfway[] }) {
  const on = useOn()
  const p = usePlayer()
  const [big, ...rest] = items
  const state = (h: Halfway) => {
    const { current, live } = on(h.ctx.kind, h.ctx.id!)
    // while it plays, where the player is
    const at = current ? p.index + 1 : h.at
    const of = current ? p.queue.length : h.of
    return {
      live,
      at,
      of,
      play: () => (current ? playerStore.toggle() : playerStore.playQueue(h.ids, h.index, h.ctx, { shuffle: h.shuffled })),
      menu: h.menu && ((e: MouseEvent) => (e.preventDefault(), actions.menu(h.menu!, e))),
      bar: { width: `${Math.max(2, (at / Math.max(1, of)) * 100)}%` },
    }
  }
  const b = state(big)
  return (
    <div className="qp qpl">
      <Picture pic={big.pic} r="0" className="qpb" />
      <h2>Pick up where you left off</h2>
      <button type="button" className="qpt" aria-label={`${playLabel(b.live, big.name)}, song ${b.at} of ${b.of}`} onClick={b.play} onContextMenu={b.menu}>
        <Picture pic={big.pic} r="var(--qr)" className="qti" />
        <span>
          <b className="mm-1">{big.name}</b>
          <span className="mm-1">{big.sub}</span>
          <span>
            Song {b.at} of {b.of}
          </span>
          <u>
            <s style={b.bar} />
          </u>
        </span>
        <i>
          <PlayIcon live={b.live} size={30} />
        </i>
      </button>
      {rest.length > 0 && (
        <div>
          {rest.map((h) => {
            const s = state(h)
            return (
              <button key={h.key} type="button" className={cx(s.live && 'live')} aria-label={`${playLabel(s.live, h.name)}, song ${s.at} of ${s.of}`} onClick={s.play} onContextMenu={s.menu}>
                <Picture pic={h.pic} r="var(--qr)" className="qti" />
                <span>
                  <span className="mm-1">{h.name}</span>
                  <u>
                    <s style={s.bar} />
                  </u>
                </span>
                <em>
                  {s.at} of {s.of}
                </em>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

/* ── Just added ─────────────────────────────────────── */

function AddedPanel({ c, albums }: { c: Catalogue; albums: Album[] }) {
  const on = useOn()
  const phone = useIsPhone()
  const row = useRef<HTMLDivElement>(null)
  const [front, setFront] = useState(0)
  const wait = useRef(0)
  useEffect(() => () => window.clearTimeout(wait.current), [])
  const a = albums[Math.min(front, albums.length - 1)]
  const live = on('album', a.id).live
  const toggle = (x: Album) => (on('album', x.id).current ? playerStore.toggle() : playAlbum(c, x))
  const show = (i: number, ms: number) => {
    window.clearTimeout(wait.current)
    wait.current = window.setTimeout(() => setFront(i), ms)
  }
  // a finger can't point at a cover to see it first: there a press shows the album, in the middle of the row, and only Play plays it
  const press = (i: number) => {
    show(i, 0)
    if (!phone) return toggle(albums[i])
    const el = row.current!
    const b = el.children[i] as HTMLElement
    el.scrollTo({ left: b.offsetLeft - (el.clientWidth - b.offsetWidth) / 2, behavior: still() ? 'auto' : 'smooth' })
  }
  return (
    <div className="qp qpa">
      {albums.map((x) => (
        <span key={x.id} className={cx('qpi', x === a && 'on')}>
          <Picture pic={coverPic(x.cover)} r="0" />
        </span>
      ))}
      <h2>Just added</h2>
      <div className="qpw">
        <b>{a.title}</b>
        <span>
          {a.artist}, {addedOn(a.addedAt, Date.now())}
        </span>
      </div>
      <button type="button" className="qpq" aria-label={playLabel(live, a.title)} onClick={() => toggle(a)} onContextMenu={albumMenu(a.id)}>
        <i className="qpg">
          <PlayIcon live={live} size={32} />
        </i>
      </button>
      {albums.length > 1 && (
        <div ref={row} className="qps">
          {albums.map((x, i) => {
            const plays = on('album', x.id).live
            return (
              <button
                key={x.id}
                type="button"
                className={cx(x === a && 'on', plays && 'live')}
                aria-label={phone ? `Show ${x.title}` : playLabel(plays, x.title)}
                onPointerEnter={(e) => e.pointerType === 'mouse' && show(i, 60)}
                onPointerLeave={() => window.clearTimeout(wait.current)}
                onFocus={(e) => e.currentTarget.matches(':focus-visible') && show(i, 60)}
                onClick={() => press(i)}
                onContextMenu={albumMenu(x.id)}
              >
                <Picture pic={coverPic(x.cover)} r="0" />
                <i>
                  <PlayIcon live={plays} size={30} />
                </i>
              </button>
            )
          })}
          <button
            type="button"
            className="qpz"
            aria-label="See all albums, the last added first"
            onClick={() => {
              libraryPrefs.set({ albumSort: 'added' })
              location.hash = libraryHref('albums')
            }}
          >
            <Sym name="arrow_forward" size={28} />
          </button>
        </div>
      )}
    </div>
  )
}

/** `never`: the day's never played albums (they stay while Home is open), `added`: the last ones added. */
export function HomePanels({ c, never, added, mixes }: { c: Catalogue; never: string[]; added: Album[]; mixes: MixSet | null }) {
  const history = useHistory()
  const left = useHalfway(c, mixes)
  const untouched = neverPlayed(c, history.plays, Date.now()).length
  const n = [never.length > 0, left.length > 0, added.length > 0].filter(Boolean).length
  if (!n) return null
  return (
    <section className={cx('qh3', `n${n}`)} aria-label="Ways back in">
      {never.length > 0 && <NeverPanel c={c} ids={never} left={untouched} />}
      {left.length > 0 && <HalfwayPanel items={left} />}
      {added.length > 0 && <AddedPanel c={c} albums={added} />}
    </section>
  )
}
