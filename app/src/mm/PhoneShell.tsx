/** The phone around a page: top bar, mini player, the four tabs, the full player and the sheets. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { loadCover } from '../lib/covers'
import { albumOf, isPreviewId, trackOf } from '../state/previews'
import { actions } from '../actions/actions'
import { registerBack } from '../native/backButton'
import { back, go, href, type RouteKey } from '../shell/routes'
import { useDownloads } from '../state/downloads'
import { useLibrary } from '../state/library'
import { nowPlayingStore, useNowPlayingUi } from '../state/nowPlaying'
import { playerStore } from '../state/player'
import { useFixedOrder } from '../nowplaying/parts'
import { useProgress } from '../nowplaying/player'
import { useSync } from '../sync/playerSync'
import { PhoneSearch } from './Search'
import { RecapShape } from './DjPopup'
import { DjButton } from './Dock'
import { MenuRow, Mark, Pb, Sym, cx, usePicUrl, useGlow, Chip } from './kit'
import { PSheet } from './PSheet'
import { PlayerPanels, deviceIcon } from './panels'
import { DjBars, DjWords, Heart, NowLinks, PlayBig, REPEAT, Seek, type Now } from './playing'
import { PLACES, songCount, useWho } from './Sidebar'
import { still } from './fx'
import { dropFull, settleFull } from './fullMove'
import { headPlay, useHead } from './pageHead'
import { flipTheme, useTheme } from './theme'

export function PhoneTop({ main, title, solid, onSearch }: { main: boolean; title?: string; solid: boolean; onSearch: () => void }) {
  const head = useHead()
  const { initial } = useWho()
  const { account } = useNowPlayingUi()
  return (
    <header className={cx('ptop', solid && !main && 'solid')}>
      {main ? (
        <>
          <Mark size={30} />
          <span style={{ flex: 1 }} />
        </>
      ) : (
        <>
          <Pb label="Back" icon="arrow_back" onClick={() => back(href('home'))} />
          <span className="el pti">{title ?? (solid ? head?.title : '')}</span>
        </>
      )}
      <Pb label="Search" icon="search" onClick={onSearch} />
      {main && (
        <button type="button" className="pav" aria-label="Account" aria-expanded={account} onClick={() => nowPlayingStore.setAccount(!account)}>
          {initial}
        </button>
      )}
      {!main && solid && head?.onPlay && (
        <button type="button" className="play" onClick={headPlay} aria-label={`${head.playing ? 'Pause' : 'Play'} ${head.title}`} style={{ width: 44, height: 44, padding: 0, borderRadius: 22, background: 'var(--circle)', color: 'var(--on)', display: 'grid', placeItems: 'center', flex: 'none' }}>
          <Sym name={head.icon ?? (head.playing ? 'pause-fill' : 'play_arrow-fill')} />
        </button>
      )}
    </header>
  )
}

/** Concerts is in the account sheet on the phone, so four fit. */
const TABS = PLACES.filter((p) => p.key !== 'concerts')

export function PhoneNav({ active, badges }: { active: RouteKey; badges: Partial<Record<RouteKey, number>> }) {
  return (
    <nav className="pnav" aria-label="Main">
      {TABS.map((t) => {
        const on = t.key === active
        const n = badges[t.key] ?? 0
        return (
          <button
            key={t.key}
            type="button"
            className={cx('ib', on && 'on')}
            data-fx="pop"
            aria-label={n > 0 ? `${t.label}, ${n} new` : t.label}
            aria-current={on ? 'page' : undefined}
            onClick={() => (window.location.hash === href(t.key) || (t.key === 'home' && !window.location.hash) ? document.getElementById('main')?.scrollTo({ top: 0, behavior: 'smooth' }) : go(href(t.key)))}
          >
            <span className="pni">
              <Sym name={on ? `${t.icon}-fill` : t.icon} />
              {n > 0 && !on && <b>{n > 99 ? '99+' : n}</b>}
            </span>
            <span className="pnl">
              <span>{t.label}</span>
            </span>
          </button>
        )
      })}
    </nav>
  )
}

const MiniLine = () => {
  const v = useProgress()
  return (
    <span className="pln" aria-hidden="true">
      <i style={{ width: `${v * 100}%` }} />
    </span>
  )
}

export function PhoneMini({ now }: { now: Now }) {
  const { track, intro, id } = now
  if (!track && !intro) return null
  return (
    <footer aria-label="Player" className="pill dock pmini">
      <span className="gls" aria-hidden="true" />
      <MiniLine />
      <button type="button" className="pmt" onClick={() => nowPlayingStore.open()} aria-label={`Open the player, ${now.title}`} />
      {intro && id ? (
        <>
          <DjBars />
          <DjWords id={id} />
        </>
      ) : (
        <>
          {now.url ? (
            <img className="np-c" src={now.url} alt="" />
          ) : (
            <span className="np-c mm-noimg" ref={now.coverRef}>
              <Sym name="music_note" />
            </span>
          )}
          <div className="np-t">
            <span className="el" style={{ fontSize: 16 }}>
              {track!.title}
            </span>
            <span className="el ss">{track!.artist}</span>
          </div>
        </>
      )}
      <PlayBig size={48} icon={28} radius={['30px', '20px']} />
      <Pb label="Next" icon="skip_next-fill" size={26} onClick={() => playerStore.next()} />
    </footer>
  )
}

/* ── Full player ────────────────────────────────────── */

function Slide({ id, i, cur }: { id: string; i: number; cur: boolean }) {
  const { data } = useLibrary()
  const t = trackOf(data, id)
  const [ref, url] = usePicUrl({ fileId: t ? albumOf(data, t.albumId)?.cover : null })
  const col = useGlow(url)
  if (!t) return null
  return (
    <div className={cx('fps', cur && 'cur')} style={{ ['--i' as string]: i, color: col }}>
      {url ? (
        <img src={url} alt="" decoding="sync" draggable={false} />
      ) : (
        <span className="mm-noimg mm-fill" ref={ref}>
          <Sym name="music_note" size={64} />
        </span>
      )}
    </div>
  )
}

export function PhoneFull({ now }: { now: Now }) {
  const { open, panel } = useNowPlayingUi()
  const { p, id, track, intro } = now
  const { data } = useLibrary()
  const fixed = useFixedOrder()
  const sync = useSync()
  const ref = useRef<HTMLElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  const was = useRef({ index: p.index, queue: p.queue })

  const wasOpen = useRef(open)
  useLayoutEffect(() => {
    if (wasOpen.current !== open && ref.current) settleFull(ref.current, open, wasOpen.current)
    wasOpen.current = open
  }, [open])
  useEffect(() => dropFull, [])
  // the covers slide one along when the song does; a jump or another queue just changes
  useLayoutEffect(() => {
    const r = strip.current
    const w = was.current
    if (r && (w.index !== p.index || w.queue !== p.queue)) {
      r.style.transition = !still() && w.queue === p.queue && Math.abs(w.index - p.index) === 1 ? 'transform .3s cubic-bezier(.2,.85,.25,1)' : 'none'
      r.style.setProperty('--x', '0px')
    }
    was.current = { index: p.index, queue: p.queue }
  }, [p.index, p.queue])

  // Up next opens with its covers in place
  useEffect(() => {
    if (!open || !data) return
    const t = window.setTimeout(() => {
      for (const x of p.queue.slice(Math.max(0, p.index - 2), p.index + 16)) {
        const cover = albumOf(data, trackOf(data, x)?.albumId)?.cover
        if (cover) void loadCover(cover)
      }
    }, 600)
    return () => window.clearTimeout(t)
  }, [open, data, p.queue, p.index])

  if (!track && !intro) return null
  const live = now.dj.on
  // the recap of the year says why a song is in it
  const said = now.recap && track ? now.dj.session?.why?.[track.id] : undefined
  const why = said && said.charAt(0).toUpperCase() + said.slice(1)
  const rep = REPEAT[p.repeat]
  const remote = p.remote ? sync.devices.find((d) => d.id === p.remote!.id) : null
  const slides: number[] = []
  if (!intro) for (let i = Math.max(0, p.index - 2); i <= Math.min(p.queue.length - 1, p.index + (live ? 0 : 2)); i++) slides.push(i)
  return (
    <section className={cx('fp', open && 'on')} role="dialog" aria-label="Player" ref={ref} inert={!open}>
      <div className="fpz">
        <div className="fpy">
          <div className="fpi">
            <div className="fpbg">
              <div className="aura" style={{ color: now.col }} />
              <div className="glow" />
              <Voice on={intro} />
            </div>
            <header className="fpv">
              <Pb label="Close the player" icon="keyboard_arrow_down" size={28} onClick={() => nowPlayingStore.close()} />
              <div className="fpf">
                <span className="ss">{p.remote ? 'Playing on' : why ? now.dj.session!.title : 'Playing from'}</span>
                <span className="el">{p.remote ? p.remote.name : (why ?? now.from)}</span>
              </div>
              {sync.status !== 'off' && (
                <Pb label={p.remote ? `Playing on ${p.remote.name}, change device` : 'Play on another device'} icon={remote ? deviceIcon(remote) : 'devices'} fx={undefined} onClick={() => nowPlayingStore.setPanel('devices')} style={{ color: p.remote || panel === 'devices' ? 'var(--blue)' : 'var(--ink)' }} />
              )}
              {track && !isPreviewId(track.id) && <Pb label="Song menu" icon="more_vert" onClick={(e) => actions.menu({ kind: 'player', trackId: track.id }, e.currentTarget)} />}
            </header>
            <div className="fpw">
              <div className="fpt" ref={strip} style={{ ['--k' as string]: Math.max(0, p.index) }}>
                {slides.map((i) => (
                  <Slide key={`${i}:${p.queue[i]}`} id={p.queue[i]} i={i} cur={i === p.index} />
                ))}
              </div>
              {intro && (
                <div className="fpo orb" aria-hidden="true">
                  {now.recap && <RecapShape />}
                  <span className="djm">
                    <b />
                    <b />
                    <b />
                    <b />
                    <b />
                  </span>
                </div>
              )}
            </div>
            <div className="fpv fpm">
              {intro && id ? (
                <DjWords id={id} name={now.dj.session?.title ?? ''} recap={now.recap} />
              ) : (
                <>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <h2>{track!.title}</h2>
                    <div className="fpa">
                      <NowLinks now={now} />
                    </div>
                  </div>
                  <DjButton now={now} phone />
                  <Heart id={track!.id} phone />
                </>
              )}
            </div>
            <div className={cx('fpv fpk', intro && 'mute')}>
              <Seek kind="fseek" />
            </div>
            <div className="fpv fpc">
              <span className={fixed ? 'mute' : ''}>
                <Pb label="Shuffle" icon="shuffle" size={26} fx="shuf" on={p.shuffle} onClick={() => playerStore.toggleShuffle()} style={{ color: p.shuffle ? 'var(--blue)' : 'var(--q)' }} />
              </span>
              <Pb label="Previous" icon="skip_previous-fill" size={36} fx="prev" className="big" onClick={() => playerStore.prev()} />
              <PlayBig icon={42} radius={['28px', '42px']} />
              <Pb label="Next" icon="skip_next-fill" size={36} fx="next" className="big" onClick={() => playerStore.next()} />
              <span className={fixed ? 'mute' : ''}>
                <Pb label={rep[2]} icon={rep[0]} size={26} fx={rep[1]} on={p.repeat !== 'off'} onClick={() => playerStore.cycleRepeat()} style={{ color: p.repeat !== 'off' ? 'var(--blue)' : 'var(--q)' }} />
              </span>
            </div>
            <div className="fpv fpr">
              <Chip className="fpb" data-fx="up" onClick={() => nowPlayingStore.setPanel('lyrics')}>
                <Sym name="lyrics" size={22} />
                <span>Lyrics</span>
              </Chip>
              <Chip className="fpb" data-fx="up" onClick={() => nowPlayingStore.setPanel(live ? 'dj' : 'queue')}>
                <Sym name="queue_music" size={22} />
                <span>{live ? 'Session' : 'Up next'}</span>
              </Chip>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

export const Voice = ({ on }: { on: boolean }) => (
  <div className={cx('voice', on && 'on')} aria-hidden="true">
    <i />
    <i />
    <i />
  </div>
)

/* ── Sheets ─────────────────────────────────────────── */

export function PhoneSheets({ search, closeSearch, concerts }: { search: boolean; closeSearch: () => void; /** new shows */ concerts: number }) {
  const { panel, account } = useNowPlayingUi()
  const [shown, setShown] = useState(search)
  useEffect(() => setShown(search), [search])
  useEffect(() => (search ? registerBack(() => (closeSearch(), true), 'top') : undefined), [search, closeSearch])
  useEffect(() => (panel ? registerBack(() => (nowPlayingStore.closePanel(), true), 'top') : undefined), [panel])
  return (
    <>
      {shown && <PhoneSearch close={closeSearch} />}
      {panel && (
        <>
          <div className="dscrim" onClick={() => nowPlayingStore.closePanel()} />
          <PlayerPanels />
        </>
      )}
      {account && <AccountSheet concerts={concerts} />}
    </>
  )
}

function AccountSheet({ concerts }: { concerts: number }) {
  const { name, initial, songs } = useWho()
  const theme = useTheme()
  const dl = useDownloads()
  const to = (key: RouteKey) => () => {
    nowPlayingStore.setAccount(false)
    go(href(key))
  }
  return (
    <PSheet label="Account" role="menu" onClose={() => nowPlayingStore.setAccount(false)}>
      <div className="pwho">
        <span className="pav">{initial}</span>
        <span>
          {name}
          <br />
          <span className="ss">{songCount(songs)}</span>
        </span>
      </div>
      <MenuRow icon="confirmation_number" onClick={to('concerts')}>
        Concerts
        {concerts > 0 && (
          <b className="agn" aria-label={`${concerts} new`}>
            {concerts > 99 ? '99+' : concerts}
          </b>
        )}
      </MenuRow>
      {dl.available && (
        <MenuRow icon="download" onClick={to('downloads')}>
          Downloads
        </MenuRow>
      )}
      <MenuRow icon="healing" onClick={to('health')}>
        Library health
      </MenuRow>
      <MenuRow icon="settings" onClick={to('settings')}>
        Settings
      </MenuRow>
      <MenuRow icon="contrast" onClick={() => flipTheme(theme)}>
        {theme === 'light' ? 'Dark theme' : 'Light theme'}
      </MenuRow>
    </PSheet>
  )
}
