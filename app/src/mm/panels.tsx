/**
 * The popups over the player: Up next, Lyrics, Play on and the DJ. Desktop: over the bar's right end;
 * phone: the same sections as sheets (mm/PhoneShell.tsx puts a scrim before them and makes them draggable).
 */
import { px } from '../design/scale'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from 'react'
import { createPlaylist, setLike } from '../actions/ops'
import { formatTime, useToast } from '../components/ui'
import { lineAt, parseLyrics } from '../lib/lrc'
import { lyricsScript, useRomaji } from '../lib/romaji'
import { genreFit, genreFamily, typeCounts, type DjType } from '../dj/engine'
import { contextLine } from '../nowplaying/player'
import { href } from '../shell/routes'
import { djIntroInfo, djLearned, djLibrary, djStore, useDj } from '../state/dj'
import { useDjView } from '../state/djUi'
import { useGenres } from '../state/genres'
import { useLibrary } from '../state/library'
import { useIsLiked } from '../state/likes'
import { nowPlayingStore, useNowPlayingUi } from '../state/nowPlaying'
import { isIntroId, playerStore, usePlayer, usePlayerPosition, type RemoteDevice } from '../state/player'
import { albumOf, isPreviewId, trackOf } from '../state/previews'
import { settingsStore, useSettings } from '../state/settings'
import { useIsPhone } from '../state/viewport'
import { syncStore, useSync } from '../sync/playerSync'
import { actions } from '../actions/actions'
import { still } from './fx'
import { useOutside } from './outside'
import { MIXED, toggleType } from './djPick'
import { PillField } from './Field'
import { Chip, Eq3, Ib, SwitchRow, Sym, Thumb, cx, sx, Range } from './kit'
import { usePlayPause } from '../nowplaying/parts'

const close = () => nowPlayingStore.closePanel()

function Panel({ label, origin, head, title = label, children, className }: { label: string; origin: string; head?: ReactNode; title?: ReactNode; children: ReactNode; className?: string }) {
  const box = useRef<HTMLElement>(null)
  const phone = useIsPhone()
  // the player's own buttons and progress line work with it open
  useOutside(!phone, (el) => !!box.current?.contains(el) || !!el.closest('.dock :is(button, a, [role="slider"])'), close)
  return (
    <section ref={box} className={cx('pill sheet', className)} role="dialog" aria-label={label} style={{ transformOrigin: `${origin} 100%` }}>
      <header style={sx('display: flex; align-items: center; padding: 14px 14px 0 26px; flex: none')}>
        {typeof title === 'string' ? <h2 style={H2}>{title}</h2> : title}
        {head}
        <Ib label="Close" icon="close" onClick={close} />
      </header>
      {children}
    </section>
  )
}
const H2 = sx('flex: 1; margin: 0; font-size: 22px; font-weight: 400')

export function PlayerPanels() {
  const { panel } = useNowPlayingUi()
  if (panel === 'queue') return <UpNext />
  if (panel === 'lyrics') return <LyricsPanel />
  if (panel === 'devices') return <Devices />
  if (panel === 'dj') return <DjPanel />
  return null
}

/* ── Up next ────────────────────────────────────────── */

/** rows drawn around the current song (a whole library can be queued) */
const BEFORE = 30
const AFTER = 200
/** a row with the gap under it, and the current song's (styles/mm-app.css, .qr) */
const ROW = 64
const ROW_NOW = 80

function UpNext() {
  const p = usePlayer()
  const { data } = useLibrary()
  const toast = useToast()
  const list = useRef<HTMLDivElement>(null)
  const held = useRef<number | null>(null)
  const [drag, setDrag] = useState<{ i: number; dy: number; to: number } | null>(null)
  const [settle, setSettle] = useState(false)
  const from = Math.max(0, p.index - BEFORE)
  const phone = useIsPhone()
  // on the phone the sheet comes up with the rows you can see; the rest follow a few at a time, once it has stood a while
  const [after, setAfter] = useState(phone ? 14 : AFTER)
  useEffect(() => {
    if (after >= AFTER) return
    let idle = 0
    const next = () => setAfter((n) => Math.min(AFTER, n + 12))
    const t = window.setTimeout(() => (window.requestIdleCallback ? (idle = window.requestIdleCallback(next, { timeout: 400 })) : next()), after === 14 ? 700 : 30)
    return () => {
      window.clearTimeout(t)
      if (idle) window.cancelIdleCallback(idle)
    }
  }, [after])
  const rows = p.queue.slice(from, p.index + 1 + after).map((id, i) => ({ id, abs: from + i }))
  const more = p.queue.length - Math.min(p.queue.length, p.index + 1 + AFTER)
  const label = contextLine(p.context).label

  // the current song near the top: at once when it opens, gliding when the song changes
  const first = useRef(true)
  useLayoutEffect(() => {
    const b = list.current
    const e = b?.querySelector<HTMLElement>('.qr.cur')
    if (b && e) b.scrollTo({ top: Math.max(0, e.offsetTop - 64), behavior: first.current || still() ? 'auto' : 'smooth' })
    first.current = false
  }, [p.index, p.queue.length])

  const height = (abs: number) => (abs === p.index ? ROW_NOW : ROW)
  const shift = (a: number, b: number) => {
    if (a !== b && b >= 0 && b < p.queue.length) playerStore.move(a, b)
    setDrag(null)
    setSettle(true)
    window.setTimeout(() => setSettle(false), 60)
  }
  /** Out of the queue, with a way back while it's still the same queue. */
  const remove = (abs: number) => {
    const id = p.queue[abs]
    const from = p.context
    playerStore.remove(abs)
    toast.show({
      text: `Removed ${trackOf(data, id)?.title ?? 'the song'} from the queue.`,
      action: {
        label: 'Undo',
        onClick: () => {
          if (playerStore.get().context === from) playerStore.insert(abs, id)
        },
      },
    })
  }
  const move = (e: ReactPointerEvent) => {
    if (!drag || held.current === null) return
    const dy = px(e.clientY - held.current)
    const d = dy < 0 ? -1 : 1
    let left = Math.abs(dy)
    let to = drag.i
    while (to + d >= from && to + d < from + rows.length) {
      const h = height(to + d)
      if (left < h / 2) break
      left -= h
      to += d
    }
    setDrag({ ...drag, dy, to })
  }
  const drop = () => {
    held.current = null
    if (drag) shift(drag.i, drag.to)
  }

  return (
    <Panel
      label="Up next"
      origin="71%"
      head={
        p.queue.length > 0 && (
          <Ib
            label="Save as playlist"
            icon="playlist_add"
            onClick={() =>
              createPlaylist(
                toast,
                `${label} queue`,
                p.queue.filter((id) => !!data?.tracks[id]),
                false,
              )
            }
          />
        )
      }
    >
      <p style={sx('margin: 0 26px 16px; color: var(--q); font-size: 15px')}>{p.queue.length ? `From ${label}, ${p.queue.length.toLocaleString('en-US')} ${p.queue.length === 1 ? 'song' : 'songs'}` : 'Play something and what comes next shows up here.'}</p>
      <div className={cx('qs', settle && 'drop', drag && 'busy2')} ref={list}>
        {rows.map(({ id, abs }) => {
          let tf = 'none'
          if (drag) {
            if (abs === drag.i) tf = `translateY(${drag.dy}px)`
            else if (drag.i < drag.to && abs > drag.i && abs <= drag.to) tf = `translateY(${-ROW}px)`
            else if (drag.to < drag.i && abs >= drag.to && abs < drag.i) tf = `translateY(${ROW}px)`
          }
          return (
            <QueueRow
              key={`${abs}:${id}`}
              id={id}
              abs={abs}
              state={abs === p.index ? 'cur' : abs < p.index ? 'old' : ''}
              held={drag?.i === abs}
              tf={tf}
              phone={phone}
              grab={(e) => {
                e.preventDefault()
                e.currentTarget.setPointerCapture(e.pointerId)
                held.current = e.clientY
                setDrag({ i: abs, dy: 0, to: abs })
              }}
              move={move}
              drop={drop}
              remove={() => remove(abs)}
              onKey={(e) => {
                if (abs === p.index) return
                if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                  e.preventDefault()
                  shift(abs, abs + (e.key === 'ArrowUp' ? -1 : 1))
                }
                if (e.key === 'Delete') remove(abs)
              }}
            />
          )
        })}
        {p.queue.length > 0 && <p style={sx('margin: 12px 16px 16px; color: var(--q); font-size: 15px')}>{more > 0 ? `And ${more.toLocaleString('en-US')} more songs` : 'Nothing after this one.'}</p>}
      </div>
    </Panel>
  )
}

function QueueRow({ id, abs, state, held, tf, phone, grab, move, drop, remove, onKey }: { id: string; abs: number; state: 'cur' | 'old' | ''; held: boolean; tf: string; phone: boolean; grab: (e: ReactPointerEvent<HTMLButtonElement>) => void; move: (e: ReactPointerEvent) => void; drop: () => void; remove: () => void; onKey: (e: KeyboardEvent) => void }) {
  const { data } = useLibrary()
  const p = usePlayer()
  const liked = useIsLiked(id)
  const toast = useToast()
  const t = trackOf(data, id)
  if (!t) return null
  const cur = state === 'cur'
  return (
    <div className={cx('qr', state, held && 'held')} data-i={abs} onKeyDown={onKey} style={{ transform: tf }} onContextMenu={(e) => (phone ? e.preventDefault() : actions.menu({ kind: 'track', trackId: id }, e))}>
      <button type="button" className="qm" onClick={() => (cur ? playerStore.toggle() : playerStore.jump(abs))} aria-label={`Play ${t.title}`} aria-current={cur || undefined}>
        <span className="qc">
          <Thumb now pic={{ fileId: albumOf(data, t.albumId)?.cover }} />
          {!cur && (
            <i>
              <Sym name="play_arrow-fill" size={24} />
            </i>
          )}
        </span>
        <span className="qx">
          <span className="el">{t.title}</span>
          <span className="el q2">
            {cur && p.playing && <Eq3 style={{ marginRight: 8 }} />}
            {t.artist}
          </span>
        </span>
      </button>
      <span className="qt">{t.duration ? formatTime(t.duration) : ''}</span>
      <span className="qa">
        {!isPreviewId(id) && <Ib label={`Like ${t.title}`} icon={liked ? 'favorite-fill' : 'favorite'} size={22} fx="heart" on={liked} onClick={() => setLike(toast, id, !liked, { quiet: true })} />}
        {!cur && <Ib label={`Remove ${t.title}`} icon="close" size={22} onClick={remove} />}
      </span>
      {!cur && (
        <button type="button" className="grip" onPointerDown={grab} onPointerMove={move} onPointerUp={drop} onPointerCancel={drop} aria-label={`Move ${t.title}, use Alt and the arrow keys`}>
          <Sym name="drag_indicator" size={22} />
        </button>
      )}
    </div>
  )
}

/* ── Lyrics ─────────────────────────────────────────── */

function LyricsPanel() {
  const p = usePlayer()
  const { data } = useLibrary()
  const phone = useIsPhone()
  const t = p.index >= 0 ? trackOf(data, p.queue[p.index]) : undefined
  const lyrics = useMemo(() => parseLyrics(t?.lyrics), [t?.lyrics])
  return (
    <Panel label="Lyrics" origin="61%" head={phone && t ? <PlayIb /> : null}>
      {t && (
        <p style={sx('margin: 0 26px 8px; color: var(--q); font-size: 15px')}>
          {t.title}, {t.artist}
        </p>
      )}
      {t && lyrics ? (
        <Lines key={t.id} lines={lyrics.lines} synced={lyrics.synced} />
      ) : (
        <div style={sx('padding: 28px 26px 36px')}>
          <p style={sx('margin: 0; font-size: 26px; line-height: 1.25; font-weight: 500')}>{t ? 'No lyrics for this song' : 'Nothing is playing'}</p>
          <p style={sx('margin: 10px 0 24px; color: var(--q); font-size: 16px')}>{t ? 'Library health can look them up on LRCLIB.' : 'Lyrics show up here while a song plays.'}</p>
          {t && (
            <Chip
              onClick={() => {
                nowPlayingStore.closeAndGo(href('health'))
              }}
            >
              Open Library health
            </Chip>
          )}
        </div>
      )}
    </Panel>
  )
}

const PlayIb = () => {
  const p = usePlayer()
  const press = usePlayPause()
  const on = p.playing || p.buffering
  return <Ib label={on ? 'Pause' : 'Play'} icon={on ? 'pause-fill' : 'play_arrow-fill'} size={26} onClick={press} />
}

/** How far the wheel or a finger pushes the sung line away before it comes back (ms). */
const FREE = 4000

/** Runs `then` each time the box changes height. */
function useResize(box: RefObject<HTMLDivElement | null>, then: (b: HTMLDivElement) => void) {
  const f = useRef(then)
  useEffect(() => {
    f.current = then
  })
  useEffect(() => {
    const b = box.current
    if (!b) return
    const o = new ResizeObserver(() => f.current(b))
    o.observe(b)
    return () => o.disconnect()
  }, [box])
}

function Lines({ lines, synced }: { lines: { time: number; text: string }[]; synced: boolean }) {
  const pos = usePlayerPosition()
  const p = usePlayer()
  const { romaji } = useSettings()
  const texts = useMemo(() => lines.map((l) => l.text), [lines])
  const script = useMemo(() => lyricsScript(texts), [texts])
  const roma = useRomaji(texts, romaji)
  const box = useRef<HTMLDivElement>(null)
  const free = useRef(0)
  const anchor = useRef({ pos, at: performance.now() })
  if (anchor.current.pos !== pos) anchor.current = { pos, at: performance.now() }
  const [now, setNow] = useState(() => (synced ? lineAt(lines, pos) : -1))

  // the engine reports ~4 times a second: between reports the clock carries the line on
  useEffect(() => {
    if (!synced) return
    if (!p.playing) return setNow(lineAt(lines, pos))
    let raf = 0
    const tick = () => {
      const a = anchor.current
      setNow(lineAt(lines, a.pos + Math.min(1, (performance.now() - a.at) / 1000) + 0.05))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [lines, synced, p.playing, p.playing ? 0 : pos])

  const see = (hard: boolean) => {
    const b = box.current
    if (!b || !synced) return
    const e = b.querySelector<HTMLElement>('.now')
    b.scrollTo({ top: e ? e.offsetTop - b.clientHeight * 0.34 : 0, behavior: hard || still() ? 'auto' : 'smooth' })
  }
  const opened = useRef(false)
  useLayoutEffect(() => {
    if (opened.current && Date.now() < free.current) return
    see(!opened.current)
    opened.current = true
  }, [now, roma.status])
  useEffect(() => {
    const t = window.setInterval(() => {
      if (!free.current || Date.now() < free.current) return
      free.current = 0
      see(false)
    }, 500)
    return () => window.clearInterval(t)
  })
  const browse = () => {
    free.current = Date.now() + FREE
  }
  // the phone's sheet has two heights: the line keeps its place in both
  useResize(box, () => Date.now() >= free.current && see(true))
  return (
    <>
      <div className={cx('ly', synced ? 'sync' : 'plain')} ref={box} onWheel={browse} onPointerDown={browse}>
        {lines.map((l, i) =>
          l.text ? (
            <button
              key={i}
              type="button"
              className={!synced ? '' : i === now ? 'now' : i < now ? 'past' : ''}
              aria-current={i === now || undefined}
              tabIndex={synced ? undefined : -1}
              onClick={() => {
                if (!synced) return
                free.current = 0
                playerStore.seek(l.time + 0.01)
                if (!playerStore.get().playing) playerStore.toggle()
              }}
            >
              <span className="el2">{l.text}</span>
              {roma.status === 'ready' && roma.lines[i] && (
                <span className="ro" lang="und-Latn">
                  {roma.lines[i]}
                </span>
              )}
            </button>
          ) : (
            <div key={i} aria-hidden style={{ height: 14 }} className={i === now ? 'now' : undefined} />
          ),
        )}
      </div>
      <footer style={sx('display: flex; align-items: center; min-height: 64px; padding: 0 14px 6px 26px')}>
        <span style={sx('flex: 1; color: var(--q); font-size: 15px')}>{synced ? 'Synced lyrics' : 'Lyrics from your library file'}</span>
        {script && (
          <Chip className="fc" aria-pressed={romaji} onClick={() => settingsStore.set('romaji', !romaji)} title={roma.status === 'unavailable' ? 'Needs the internet the first time for this song' : undefined}>
            {script === 'ko' ? 'Romanized' : 'Romaji'}
          </Chip>
        )}
      </footer>
    </>
  )
}

/* ── Play on ────────────────────────────────────────── */

export const deviceIcon = (d: Pick<RemoteDevice, 'platform'>) => (d.platform === 'android' ? 'mobile' : 'desktop_windows')

function Devices() {
  const sync = useSync()
  const p = usePlayer()
  const { data } = useLibrary()
  const phone = useIsPhone()
  const toast = useToast()
  const [conn, setConn] = useState<string | null>(null)
  useEffect(() => {
    if (!conn) return
    if (p.remote?.id === conn || (conn === 'me' && !p.remote)) return setConn(null)
    const t = window.setTimeout(() => setConn(null), 6000)
    return () => window.clearTimeout(t)
  }, [conn, p.remote])
  const title = trackOf(data, p.queue[p.index])?.title ?? ''
  const playing = title ? (p.playing ? title : `Paused, ${title}`) : ''
  const rows = [
    { id: 'me', name: phone ? 'This phone' : 'This computer', icon: phone ? 'mobile' : 'desktop_windows', on: !p.remote, off: false, idle: playing && !p.remote ? playing : 'Open', go: () => syncStore.playHere() },
    ...sync.devices.map((d) => ({
      id: d.id,
      name: d.name,
      icon: deviceIcon(d),
      on: p.remote?.id === d.id,
      off: !d.online,
      idle: !d.online ? 'Offline' : p.remote?.id === d.id ? playing : 'Open',
      go: () => syncStore.playOn(d.id),
    })),
  ]
  return (
    <Panel label="Play on" origin="81%">
      <div className="dv" role="radiogroup" aria-label="Devices">
        {rows.map((d) => {
          const wait = conn === d.id
          const on = d.on && !conn
          return (
            <button
              key={d.id}
              type="button"
              className={d.off ? 'off' : wait ? 'on wait' : on ? 'on' : ''}
              role="radio"
              aria-checked={on}
              aria-disabled={d.off}
              onClick={() => {
                if (d.off) return void toast.show({ text: `${d.name} is offline` })
                if (d.on || conn) return
                if (d.id !== 'me' && !p.remote && p.index < 0) return void toast.show({ text: 'Play something first' })
                setConn(d.id)
                d.go()
              }}
            >
              <span className="di">
                <Sym name={d.icon} size={26} />
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span className="el dn">{d.name}</span>
                <span className="el ds">
                  {on && p.playing && <Eq3 style={{ marginRight: 8 }} />}
                  <span className="el">{wait ? 'Connecting…' : conn && d.on ? 'Handing over' : d.idle}</span>
                </span>
              </span>
            </button>
          )
        })}
      </div>
      <p style={sx('margin: 12px 26px 24px; color: var(--q); font-size: 15px; line-height: 1.4')}>
        {sync.status === 'error' ? 'Couldn’t reach your other devices. Music keeps playing here.' : sync.devices.length ? 'One device plays at a time. Starting music on one pauses the others.' : 'Open Material Music on another computer or phone signed in to this account and it shows up here.'}
      </p>
    </Panel>
  )
}

/* ── Your DJ ────────────────────────────────────────── */

type DjPick = 'any' | Exclude<DjType, 'genre'>
type DjView = 'main' | 'set' | 'genres'
const listed = (a: string[]) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a[0])
const PICKS: [DjPick, string, string][] = [
  ['any', 'Anything', 'all_inclusive'],
  ['never', 'Never played', 'explore'],
  ['forgotten', 'Forgotten', 'history'],
  ['new', 'New this month', 'library_add'],
]
export async function startDj(pick: DjPick, toast: ReturnType<typeof useToast>) {
  const ok = await djStore.start(pick === 'any' ? {} : { type: pick })
  if (!ok) toast.show({ text: pick === 'any' ? 'The DJ needs some music in your library first' : 'Not enough songs for that yet' })
  return ok
}

/** The DJ's popup opens on its genres (from the search popup). */
let atGenres = false
export function openDjGenres() {
  nowPlayingStore.closePanel()
  atGenres = true
  // the search popup closes first, or its press would close this one
  window.setTimeout(() => nowPlayingStore.togglePanel('dj'), 0)
}

function DjPanel() {
  const { run, doc } = useDj()
  const view = useDjView()
  const p = usePlayer()
  const { data } = useLibrary()
  const toast = useToast()
  const [at, setAt] = useState<DjView>(() => (atGenres ? 'genres' : 'main'))
  const [, tick] = useState(0)
  useEffect(() => {
    atGenres = false
    const t = window.setInterval(() => tick((n) => n + 1), 30_000)
    return () => window.clearInterval(t)
  }, [])
  const counts = useMemo(() => {
    const lib = djLibrary()
    return lib ? typeCounts(lib) : null
  }, [data])
  const live = view.on && !!run
  const picked = run && !run.mode.endless && run.mode.types.join() === 'genre' ? run.mode.genres : []
  const mode: DjPick | 'genres' = !run ? 'any' : picked.length ? 'genres' : run.mode.endless || run.mode.types.length !== 1 || run.mode.types[0] === 'genre' ? 'any' : run.mode.types[0]
  const n = (x: number | undefined) => (x == null ? '' : `${x.toLocaleString('en-US')} ${x === 1 ? 'song' : 'songs'}`)
  const subs: Record<DjPick, string> = { any: 'Close to what you play', never: n(counts?.never), forgotten: 'Not heard in six months', new: n(counts?.new) }

  const log = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const b = log.current
    if (b) b.scrollTop = b.scrollHeight
  }, [p.index, live, at])
  useResize(log, (b) => (b.scrollTop = b.scrollHeight))

  if (at === 'set') return <DjSettings back={() => setAt('main')} />
  if (at === 'genres') return <DjGenres live={live} now={picked} back={() => setAt('main')} />
  const tune = <Ib label="DJ settings" icon="tune" onClick={() => setAt('set')} />
  if (!live)
    return (
      <Panel label="Your DJ" origin="82%" className="djp" head={tune}>
        <p className="djt">It plays from your library, says a few words now and then, and never stops.</p>
        <div className="djg">
          {PICKS.map(([k, label, icon]) => (
            <button key={k} type="button" onClick={() => void startDj(k, toast)}>
              <Sym name={icon} size={26} />
              <span>{label}</span>
              <small>{subs[k]}</small>
            </button>
          ))}
          <button type="button" className="djw" onClick={() => setAt('genres')}>
            <Sym name="genres" size={26} />
            <span>Genres</span>
            <small>You choose which</small>
          </button>
        </div>
      </Panel>
    )
  const min = Math.floor((Date.now() - run.startedAt) / 60_000)
  const said = p.queue.slice(Math.max(0, p.index - 60), p.index + 1).map((id, i, a) => ({ id, last: i === a.length - 1 }))
  return (
    <Panel
      label="Your DJ"
      origin="82%"
      className="djp"
      head={tune}
      title={
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={sx('margin: 0; font-size: 22px; font-weight: 400')}>Your DJ</h2>
          <p style={sx('margin: 2px 0 0; color: var(--q); font-size: 15px')}>{[view.session?.title, min ? `on for ${min} min` : 'just started'].filter(Boolean).join(', ')}</p>
        </div>
      }
    >
      <div className="djlog" role="log" ref={log}>
        {said.map(({ id, last }, i) => {
          if (isIntroId(id)) {
            const line = djIntroInfo(id)?.line
            return line ? (
              <div className="dsay" key={i + id}>
                <Sym name="graphic_eq" size={22} />
                <p>{line}</p>
              </div>
            ) : null
          }
          const t = trackOf(data, id)
          return t ? (
            <div className={cx('dsong', last && 'cur')} key={i + id}>
              <Thumb pic={{ fileId: albumOf(data, t.albumId)?.cover }} />
              <span style={{ minWidth: 0 }}>
                <span className="el">{t.title}</span>
                <span className="el ss">{t.artist}</span>
              </span>
            </div>
          ) : null
        })}
        <div className="dsong dnx">
          <span className="orb">
            <Sym name="graphic_eq" size={20} />
          </span>
          <span>
            <span className="el">Next song</span>
            <span className="el ss">A surprise</span>
          </span>
        </div>
      </div>
      <div className="djg2" role="group" aria-label="Play">
        {PICKS.map(([k, label, icon]) => (
          <button
            key={k}
            type="button"
            aria-pressed={mode === k}
            onClick={() => {
              if (k !== mode) djStore.setMode(k === 'any' ? { types: [...doc.prefs.types], genres: [], endless: true } : { types: [k], genres: [], endless: false })
              djStore.skip()
            }}
          >
            <Sym name={icon} size={22} />
            <span>{label}</span>
          </button>
        ))}
        <button type="button" className="djw" aria-pressed={mode === 'genres'} onClick={() => setAt('genres')}>
          <Sym name="genres" size={22} />
          <span className="el">{picked.length ? namesOf(picked) : 'Genres'}</span>
        </button>
      </div>
      <footer className="djf">
        <Chip onClick={() => (close(), djStore.stop())}>Stop</Chip>
      </footer>
    </Panel>
  )
}

const namesOf = (keys: string[]) => {
  const lib = djLibrary()
  return listed(keys.map((k) => lib?.genreByKey.get(k)?.name ?? k))
}

/** the genres chosen last on this device */
const LAST = 'material-music.dj-genres'
const lastGenres = (): string[] => {
  try {
    const a: unknown = JSON.parse(localStorage.getItem(LAST) ?? '[]')
    return Array.isArray(a) ? a.filter((k) => typeof k === 'string') : []
  } catch {
    return []
  }
}

/** Choose the genres of a DJ session: it keeps to them until it stops or plays something else. */
function DjGenres({ live, now, back }: { live: boolean; now: string[]; back: () => void }) {
  const toast = useToast()
  const { data } = useLibrary()
  const { doc } = useGenres()
  // the library as the DJ sees it: on a phone without internet, only what is downloaded
  const lib = useMemo(() => djLibrary(), [data, doc])
  const [sel, setSel] = useState<string[]>(() => (now.length ? now : lastGenres()).filter((k) => lib?.genreByKey.has(k)))
  const [q, setQ] = useState('')
  const all = lib?.genres ?? []
  const f = q.trim().toLowerCase()
  const shown = f ? all.filter((g) => g.name.toLowerCase().includes(f)) : all
  const songs = useMemo(() => {
    if (!lib || !sel.length) return 0
    const fam = new Set(genreFamily(lib, sel))
    return lib.tracks.filter((t) => genreFit(t, fam) > 0).length
  }, [lib, sel])
  const same = live && now.length === sel.length && now.every((k) => sel.includes(k))
  const play = async () => {
    if (live) {
      if (!same) djStore.setGenres(sel)
      djStore.skip()
    } else if (!(await djStore.start({ type: 'genre', genres: sel }))) return toast.show({ text: 'Not enough songs for that yet' })
    try {
      localStorage.setItem(LAST, JSON.stringify(sel))
    } catch {
      // only a convenience
    }
    back()
  }
  return (
    <Panel
      label="Your DJ"
      origin="82%"
      className="djp"
      title={
        <>
          <Ib label="Back" icon="chevron_left" onClick={back} style={{ margin: '0 6px 0 -14px' }} />
          <h2 style={H2}>Genres</h2>
        </>
      }
    >
      {all.length > 12 && (
        <div className="djq">
          <PillField label="Find a genre" placeholder="Find a genre" type="search" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      )}
      <div className="djc" role="group" aria-label="Genres">
        {shown.map((g) => (
          <Chip key={g.key} aria-pressed={sel.includes(g.key)} onClick={() => setSel(sel.includes(g.key) ? sel.filter((k) => k !== g.key) : [...sel, g.key])}>
            {g.name}
            <small>{g.count.toLocaleString('en-US')}</small>
          </Chip>
        ))}
        {!shown.length && <p className="djk">{all.length ? 'No genre with that name.' : 'None of your songs has a genre yet. The app looks them up by itself, so try again later.'}</p>}
      </div>
      <footer className="djf djgo">
        <p>
          {sel.length ? (
            <>
              <span>{namesOf(sel)}</span>
              <small>{`${songs.toLocaleString('en-US')} ${songs === 1 ? 'song' : 'songs'}`}</small>
            </>
          ) : (
            <small>Choose one or more</small>
          )}
        </p>
        {sel.length > 0 && <Chip onClick={() => setSel([])}>Clear</Chip>}
        <Chip lead disabled={!songs} onClick={() => void play()}>
          {live ? 'Play these' : 'Start'}
        </Chip>
      </footer>
    </Panel>
  )
}

function DjSettings({ back }: { back: () => void }) {
  const { doc } = useDj()
  const toast = useToast()
  const { voice, types } = doc.prefs
  const vol = Math.round(Math.max(0.1, Math.min(1, doc.prefs.voiceVolume)) * 100)
  const learned = djLearned()
  const some = learned.more.length + learned.less.length > 0
  return (
    <Panel
      label="Your DJ"
      origin="82%"
      className="djp"
      title={
        <>
          <Ib label="Back" icon="chevron_left" onClick={back} style={{ margin: '0 6px 0 -14px' }} />
          <h2 style={H2}>DJ settings</h2>
        </>
      }
    >
      <div className="djs">
        <SwitchRow on={voice} onClick={() => djStore.setPref('voice', !voice)}>
          Talks between songs
        </SwitchRow>
        {voice && (
          <label className="djv">
            Voice volume
            <Range label="Voice volume" min={10} value={vol} onChange={(v) => djStore.setPref('voiceVolume', v / 100)} />
          </label>
        )}
        <hr />
        <h3>Anything can include</h3>
        {MIXED.map(([k, label]) => {
          const on = types.includes(k)
          return (
            <SwitchRow key={k} on={on} onClick={() => toggleType(k)}>
              {label}
            </SwitchRow>
          )
        })}
        <hr />
        <h3>What it has learned</h3>
        {some ? (
          <>
            <p className="djk">
              {learned.more.length > 0 && <>Plays more {listed(learned.more)}.</>}
              {learned.more.length > 0 && learned.less.length > 0 && <br />}
              {learned.less.length > 0 && <>Plays less {listed(learned.less)}.</>}
            </p>
            <Chip
              onClick={() => {
                djStore.resetLearned()
                toast.show({ text: 'The DJ starts from zero' })
              }}
            >
              Forget it
            </Chip>
          </>
        ) : (
          <p className="djk">Nothing yet. It learns from the sessions you finish and the ones you skip.</p>
        )}
      </div>
    </Panel>
  )
}
