/**
 * Discovery (30 Dec 2026): this week's songs you don't have, one in the middle and the rest at its sides, played as 30 s
 * previews in the normal player. If Discovery is what plays, moving to a song plays it, and the player's own next and
 * previous move the page; its repeat mode decides what comes after a preview. While something else plays, moving only
 * looks, and pressing the cover in the middle starts it. The wishlist is in Releases (Wishlist.tsx).
 */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useToast } from '../components/ui'
import { libraryArtistOf } from '../lib/deezer'
import { artistHref, go } from '../shell/routes'
import { DISC_ID, discoveryMix, ensureDiscovery, isAlbumWished, isFollowed, isNotForMe, isWished, playDiscovery, setWished, useDiscovery } from '../state/discovery'
import { guest } from '../state/guest'
import { libraryStore, useLibrary } from '../state/library'
import { playerStore, usePlayer } from '../state/player'
import { previewId, usePreviewsVersion, type PreviewInfo } from '../state/previews'
import { useReleases } from '../state/releases'
import { useSession } from '../state/session'
import { useIsPhone } from '../state/viewport'
import { installRow, type Row } from './discoveryRow'
import { still } from './fx'
import { Chip, Sym, cx } from './kit'
import { isWanted, notForMe, toggleFollow, toggleWish } from './previewFeedback'
import { atText } from './rows'
import { useTheme } from './theme'

type Filter = 'all' | 'gap' | 'new'

const why = (t: PreviewInfo) => (t.kind === 'gap' ? 'One of your artists' : t.because.length ? `Like ${t.because.join(' and ')}` : 'New to you')
const nextText = (ms: number) => `new songs ${ms - Date.now() < 86_400_000 ? atText(ms) : `on ${new Date(ms).toLocaleDateString('en-GB', { weekday: 'long' })}`}`
/** The artist's page if they are in the library, else their popup. */
function openArtist(t: PreviewInfo) {
  const c = libraryStore.get().data
  const own = c && (t.libArtistId && c.artists[t.libArtistId] ? t.libArtistId : libraryArtistOf(c, { id: t.artistDz, name: t.artist }))
  if (own) go(artistHref(own))
  else guest.open({ id: t.artistDz, name: t.artist })
}
/** The song that was in the middle, to find it there again on coming back. */
let last = ''

function useOnline() {
  return useSyncExternalStore(
    (l) => {
      window.addEventListener('online', l)
      window.addEventListener('offline', l)
      return () => {
        window.removeEventListener('online', l)
        window.removeEventListener('offline', l)
      }
    },
    () => navigator.onLine,
  )
}

export function DiscoveryPage() {
  const { data } = useLibrary()
  const session = useSession()
  const online = useOnline()
  const d = useDiscovery()
  usePreviewsVersion()
  useReleases() // who is followed, who isn't for you
  const mix = discoveryMix()
  const ready = !!data && !!mix
  useEffect(() => {
    if (!ready && online) void ensureDiscovery()
  }, [ready, online, session.status, data])

  if (mix && online) return <Songs all={mix.tracks.filter((t) => !isNotForMe(t.artistDz))} play={(only, startId) => playDiscovery(mix, { only, startId })} next={nextText(mix.week.next)} />
  const failed = online && !!d.error && !d.building
  const [title, text] = !online
    ? ['Discovery needs the internet', 'The previews play from the web. The rest of your mixes work offline.']
    : failed
      ? ['Couldn’t put Discovery together', 'Something went wrong while looking for songs. Try again in a while.']
      : ['Finding this week’s music', 'This takes a few seconds.']
  return (
    <section className="dsp" aria-label="Discovery">
      <div className="dsn" role="status">
        <p>{title}</p>
        <p>{text}</p>
        {failed && <Chip onClick={() => void ensureDiscovery()}>Try again</Chip>}
      </div>
    </section>
  )
}

/** A larger picture than the one in the lists, and the known one if there is none. */
const large = (cover: string) => cover.replace(/\/\d+x\d+-/, '/1000x1000-')
function Cover({ src }: { src: string }) {
  const [url, setUrl] = useState(() => large(src))
  return <img src={url} alt="" draggable={false} decoding="async" onError={() => url !== src && setUrl(src)} />
}

function Songs({ all, play, next }: { all: PreviewInfo[]; play: (only: string[], startId: string) => Promise<boolean>; next: string }) {
  const phone = useIsPhone()
  const toast = useToast()
  const theme = useTheme()
  const p = usePlayer()
  const [filter, setFilter] = useState<Filter>('all')
  const [middle, setMiddle] = useState(0)
  const [starting, setStarting] = useState('')
  const gaps = all.filter((t) => t.kind === 'gap').length
  const shown = filter === 'all' ? all : all.filter((t) => t.kind === filter)
  const ids = shown.map((t) => previewId(t.dz))
  const list = ids.join()

  const current = p.index >= 0 && p.context?.kind === 'mix' && p.context.id === DISC_ID
  const playing = current && (p.playing || p.buffering)
  const nowId = current ? p.queue[p.index] : ''
  const at = Math.min(middle, shown.length - 1)
  const t: PreviewInfo | undefined = shown[at]

  const start = async (id: string) => {
    setStarting(id)
    const ok = await play(ids, id)
    setStarting('')
    if (!ok) toast.show({ text: 'There’s nothing to play here right now' })
  }
  /** Moved to a song: the player goes along if Discovery is what it plays. */
  const moved = (i: number) => {
    const id = ids[i]
    if (!id || !playing || id === nowId) return
    const { queue } = playerStore.get()
    const to = queue.indexOf(id)
    // another filter: what plays is what is shown
    if (to >= 0 && queue.every((x) => ids.includes(x))) playerStore.jump(to)
    else void start(id)
  }
  const press = (id: string) => (id === nowId ? playerStore.toggle() : void start(id))

  const root = useRef<HTMLElement>(null)
  const row = useRef<Row | null>(null)
  const live = useRef({ covers: [] as (string | null)[], playing, light: theme === 'light', moved, ids })
  live.current = { covers: shown.map((x) => x.cover), playing, light: theme === 'light', moved, ids }
  const some = shown.length > 0
  useLayoutEffect(() => {
    if (!some || !root.current) return
    const r = installRow(root.current, {
      covers: () => live.current.covers,
      playing: () => live.current.playing,
      light: () => live.current.light,
      onMid: (i) => {
        last = live.current.ids[i] ?? last
        setMiddle(i)
      },
      onGo: (i) => live.current.moved(i),
    })
    row.current = r
    return () => {
      row.current = null
      r.destroy()
    }
  }, [some])
  // other songs (a filter, one that isn't for him): the one in the middle stays there
  const opened = useRef(false)
  useLayoutEffect(() => {
    if (!row.current) return void (opened.current = false)
    const want = [opened.current ? last : nowId, last, nowId].map((x) => (x ? ids.indexOf(x) : -1)).find((i) => i >= 0)
    opened.current = true
    row.current.put(want ?? Math.min(Math.max(0, middle), ids.length - 1))
  }, [list, some]) // eslint-disable-line react-hooks/exhaustive-deps
  // the player went on to another one
  useEffect(() => {
    const i = nowId ? live.current.ids.indexOf(nowId) : -1
    if (i >= 0) row.current?.follow(i)
  }, [nowId])
  useEffect(() => row.current?.wake(), [playing, theme, some])
  // the arrow keys, wherever the focus is, unless something else uses them
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
      if (!by || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || (e.target as Element).closest?.('input, textarea, select, [role=slider], [role=menu], [role=dialog]') || document.querySelector('.fp.on, .dscrim')) return
      e.preventDefault()
      row.current?.step(by)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])

  const want = () => {
    if (!t) return
    // the button says it, so no message, except when it is there with its album
    if (isAlbumWished(t.albumDz)) toggleWish(toast, t)
    else setWished(t, !isWished(t.dz))
  }
  /** It slides away first, and then its artist is gone. */
  const no = () => {
    if (!t) return
    const n = shown.length
    const by = Array.from({ length: n }, (_, i) => i).find((i) => i && shown[(at + i) % n].artistDz !== t.artistDz)
    if (!by) return notForMe(toast, t)
    row.current?.step(by)
    window.setTimeout(() => notForMe(toast, t), still() ? 0 : 470 + 60 * Math.min(4, by))
  }

  const count = `${t ? `${at + 1} of ${shown.length}, ` : ''}${t ? next : next.charAt(0).toUpperCase() + next.slice(1)}`
  const wanted = !!t && isWanted(t)
  const following = !!t && isFollowed(t.artistDz)
  const filters: [Filter, string, number][] = [
    ['all', 'All', all.length],
    ['gap', phone ? 'Your artists' : 'From your artists', gaps],
    ['new', 'New artists', all.length - gaps],
  ]
  return (
    <section className="dsp" ref={root} aria-label="Discovery">
      <canvas className="dsg" width={72} height={48} aria-hidden="true" />
      <header className="dsh">
        <h1>Discovery</h1>
        <p>{count}</p>
        <div className="flt" role="group" aria-label="Filters">
          {filters.map(([id, label, n]) => (
            <Chip key={id} onClick={() => setFilter(id)} aria-pressed={filter === id}>
              {label}
              <span className="dsm">{n}</span>
            </Chip>
          ))}
        </div>
      </header>
      {t ? (
        <>
          <div className="dss">
            {shown.map((x, i) => {
              const id = ids[i]
              const mid = i === at
              const on = playing && id === nowId
              const far = Math.min(Math.abs(i - at), shown.length - Math.abs(i - at))
              return (
                <button
                  key={x.dz}
                  type="button"
                  className={cx('dsc', mid && 'mid', id === nowId && !playing && 'pz', id === starting && 'bz')}
                  tabIndex={far < 3 ? 0 : -1}
                  aria-label={mid ? `${on ? 'Pause' : 'Play'} ${x.title} by ${x.artist}` : `Show ${x.title} by ${x.artist}`}
                  onClick={() => {
                    const r = row.current
                    if (!r || r.dragged()) return
                    const by = r.from(i)
                    if (by) r.step(by)
                    else press(id)
                  }}
                >
                  {x.cover && far < 6 ? <Cover src={x.cover} /> : !x.cover && <Sym name="music_note" size={96} className="dso" />}
                  <i>
                    <Sym name={on ? 'pause-fill' : 'play_arrow-fill'} size={phone ? 64 : 88} />
                  </i>
                  <span className="dst2">
                    <span className="dsl">
                      <b>{x.title}</b>
                      <span>
                        {/* a link inside the cover: pressing it doesn't play */}
                        <span
                          className="dsr"
                          role="link"
                          tabIndex={mid ? 0 : -1}
                          aria-label={`Open the artist ${x.artist}`}
                          onClick={(e) => {
                            e.stopPropagation()
                            if (!row.current?.dragged()) openArtist(x)
                          }}
                          onKeyDown={(e) => {
                            if (e.key !== 'Enter' && e.key !== ' ') return
                            e.preventDefault()
                            e.stopPropagation()
                            openArtist(x)
                          }}
                        >
                          {x.artist}
                        </span>
                      </span>
                    </span>
                    <em>{why(x)}</em>
                  </span>
                </button>
              )
            })}
          </div>
          <div className="dsa">
            {t.kind === 'new' && (
              <Chip className="ico" onClick={no} aria-label={`Not for me, ${t.artist}`} title="Not for me">
                <Sym name="close" />
                <span>Not for me</span>
              </Chip>
            )}
            <Chip className="dsb" onClick={want} aria-pressed={wanted} aria-label={`${wanted ? 'Remove from your wishlist' : 'Want it'}, ${t.title}`}>
              <Sym name={wanted ? 'check' : 'bookmark'} />
              {wanted ? 'On your wishlist' : 'Want it'}
            </Chip>
            {t.kind === 'new' && (
              <Chip className="ico" onClick={() => toggleFollow(toast, t)} aria-pressed={following} aria-label={`${following ? 'Unfollow' : 'Follow'} ${t.artist}`} title={following ? 'Following' : 'Follow'}>
                <Sym name={following ? 'person_check' : 'person_add'} />
                <span>{following ? 'Following' : 'Follow'}</span>
              </Chip>
            )}
          </div>
          {phone && <p className="dsk">{count}</p>}
        </>
      ) : (
        <div className="dsn">
          <p>No songs like that this week</p>
        </div>
      )}
    </section>
  )
}
