/**
 * The popups over the player: Up next, Lyrics, Play on and the DJ. Desktop: over the bar's right end;
 * phone: the same sections as sheets (mm/PhoneShell.tsx puts a scrim before them and makes them draggable).
 */
import { px } from '../design/scale'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { createPlaylist, setLike } from '../actions/ops'
import { formatTime, useToast } from '../components/ui'
import { lineAt, parseLyrics } from '../lib/lrc'
import { lyricsScript, useRomaji } from '../lib/romaji'
import { contextLine } from '../nowplaying/player'
import { href } from '../shell/routes'
import { useLibrary } from '../state/library'
import { isLiked, useIsLiked } from '../state/likes'
import { nowPlayingStore, useNowPlayingUi } from '../state/nowPlaying'
import { playerStore, usePlayer, usePlayerPosition, type RemoteDevice } from '../state/player'
import { albumOf, dzOf, isPreviewId, trackOf } from '../state/previews'
import { settingsStore, useSettings } from '../state/settings'
import { isTouch, useIsPhone } from '../state/viewport'
import { syncStore, useSync } from '../sync/playerSync'
import { actions, useActions, type ActionTarget } from '../actions/actions'
import { still } from './fx'
import { learned } from './hints'
import { DjPanel } from './DjPopup'
import { Chip, Eq3, Ib, Sym, Thumb, cx, sx } from './kit'
import { Panel, useResize } from './Panel'
import { installQueueSwipe } from './queueSwipe'
import { usePlayPause } from '../nowplaying/parts'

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
/** how far the mouse goes before a pressed row lifts: less is a click */
const LIFT = 6

const queued = (id: string, queueAt: number): ActionTarget => (isPreviewId(id) ? { kind: 'preview', dz: dzOf(id), queueAt } : { kind: 'track', trackId: id, queueAt })

function UpNext() {
  const p = usePlayer()
  const { data } = useLibrary()
  const toast = useToast()
  const list = useRef<HTMLDivElement>(null)
  const held = useRef<number | null>(null)
  /** the mouse is down on a row, which hasn't lifted yet */
  const press = useRef<{ i: number; x: number; y: number } | null>(null)
  /** when a row was dropped: the click that follows doesn't play it */
  const dropped = useRef(0)
  const { menu } = useActions()
  const menuAt = menu && 'queueAt' in menu.target ? menu.target.queueAt : undefined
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
  // a row keeps its key when others leave or move, so it isn't drawn again (a song can be queued twice)
  const seen = new Map<string, number>()
  const rows = p.queue.slice(from, p.index + 1 + after).map((id, i) => {
    const n = (seen.get(id) ?? 0) + 1
    seen.set(id, n)
    return { id, abs: from + i, key: `${id}:${n}` }
  })
  const more = p.queue.length - Math.min(p.queue.length, p.index + 1 + AFTER)
  const label = contextLine(p.context).label

  // the current song near the top: at once when it opens, gliding when the song changes (not when another one leaves the queue)
  const first = useRef(true)
  useLayoutEffect(() => {
    const b = list.current
    const e = b?.querySelector<HTMLElement>('.qr.cur')
    if (b && e) b.scrollTo({ top: Math.max(0, e.offsetTop - 64), behavior: first.current || still() ? 'auto' : 'smooth' })
    first.current = false
  }, [p.queue[p.index], p.context])

  // the phone: swipe left to remove, right to like, hold for the menu
  const swipe = useRef({ remove: (abs: number) => playerStore.remove(abs), like: (abs: number) => {
    const id = playerStore.get().queue[abs]
    learned('swipe')
    // the heart in the row says it
    setLike(toast, id, !isLiked(id), { quiet: true })
  }, menu: (abs: number) => actions.menu(queued(playerStore.get().queue[abs], abs)) })
  useEffect(() => (phone && list.current ? installQueueSwipe(list.current, () => swipe.current) : undefined), [phone])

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
  const move = (e: ReactPointerEvent<HTMLElement>) => {
    const at = press.current
    if (at) {
      if (!e.buttons) return void (press.current = null)
      if (px(Math.hypot(e.clientX - at.x, e.clientY - at.y)) < LIFT) return
      press.current = null
      e.currentTarget.setPointerCapture(e.pointerId)
      held.current = e.clientY
      actions.closeMenu()
      return setDrag({ i: at.i, dy: 0, to: at.i })
    }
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
    press.current = null
    if (!drag) return
    dropped.current = performance.now()
    shift(drag.i, drag.to)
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
        {rows.map(({ id, abs, key }) => {
          let tf = 'none'
          if (drag) {
            if (abs === drag.i) tf = `translateY(${drag.dy}px)`
            else if (drag.i < drag.to && abs > drag.i && abs <= drag.to) tf = `translateY(${-ROW}px)`
            else if (drag.to < drag.i && abs >= drag.to && abs < drag.i) tf = `translateY(${ROW}px)`
          }
          return (
            <QueueRow
              key={key}
              id={id}
              abs={abs}
              state={abs === p.index ? 'cur' : abs < p.index ? 'old' : ''}
              held={drag?.i === abs}
              tf={tf}
              phone={phone}
              menu={menuAt === abs}
              press={(e) => {
                press.current = null
                if (phone || abs === p.index || e.button || e.pointerType === 'touch' || (e.target as Element).closest('.qa, .grip')) return
                press.current = { i: abs, x: e.clientX, y: e.clientY }
              }}
              play={() => {
                if (performance.now() - dropped.current < 80) return
                if (abs === p.index) playerStore.toggle()
                else playerStore.jump(abs)
              }}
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

function QueueRow({ id, abs, state, held, tf, phone, menu, press, play, grab, move, drop, remove, onKey }: { id: string; abs: number; state: 'cur' | 'old' | ''; held: boolean; tf: string; phone: boolean; /** its menu is open */ menu: boolean; press: (e: ReactPointerEvent) => void; play: () => void; grab: (e: ReactPointerEvent<HTMLButtonElement>) => void; move: (e: ReactPointerEvent<HTMLElement>) => void; drop: () => void; remove: () => void; onKey: (e: KeyboardEvent) => void }) {
  const { data } = useLibrary()
  const p = usePlayer()
  const liked = useIsLiked(id)
  const t = trackOf(data, id)
  if (!t) return null
  const cur = state === 'cur'
  // with a mouse the whole row drags; a finger needs the grip, because it scrolls the list
  const grip = !cur && (phone || isTouch())
  return (
    <div
      className={cx('qr', state, held && 'held', menu && 'menu')}
      data-i={abs}
      data-nolike={isPreviewId(id) ? '' : undefined}
      onKeyDown={onKey}
      style={{ transform: tf }}
      onContextMenu={(e) => (phone ? e.preventDefault() : actions.menu(queued(id, abs), e))}
      onDragStart={(e) => e.preventDefault()}
      onPointerDown={press}
      onPointerMove={phone ? undefined : move}
      onPointerUp={phone ? undefined : drop}
      onPointerCancel={phone ? undefined : drop}
    >
      <div className="qcd">
        <button type="button" className="qm" onClick={play} aria-label={`Play ${t.title}`} aria-current={cur || undefined} aria-keyshortcuts={cur ? undefined : 'Alt+ArrowUp Alt+ArrowDown Delete'}>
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
        {phone && liked && (
          <span className="qlk">
            <Sym name="favorite-fill" size={18} />
          </span>
        )}
        <span className="qt">{t.duration ? formatTime(t.duration) : ''}</span>
        {!phone && (
          <span className="qa">
            {!cur && <Ib label={`Remove ${t.title}`} icon="close" size={22} onClick={remove} />}
            <Ib label={`More for ${t.title}`} icon="more_vert" size={22} className="qmb" aria-haspopup="menu" aria-expanded={menu} onClick={(e) => actions.menu(queued(id, abs), e)} />
          </span>
        )}
        {grip && (
          <button type="button" className="grip" onPointerDown={grab} {...(phone ? { onPointerMove: move, onPointerUp: drop, onPointerCancel: drop } : null)} aria-label={`Move ${t.title}, use Alt and the arrow keys`}>
            <Sym name="drag_indicator" size={22} />
          </button>
        )}
      </div>
      {phone && (
        <span className="qhl" aria-hidden="true">
          <Sym name={liked ? 'favorite-fill' : 'favorite'} size={26} />
          <Sym name={liked ? 'favorite' : 'favorite-fill'} size={26} />
        </span>
      )}
      {phone && !cur && (
        <span className="qdl" aria-hidden="true">
          <Sym name="close" size={26} />
        </span>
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
