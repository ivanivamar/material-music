/**
 * Full players (DS FullPlayer, FullPlayerPhone).
 *
 * Desktop: slides up inside the content card above the player bar (the bar stays, so the controls never
 * move): the blurred cover as ambience, a header (close, more), the cover on the left and Up next / Lyrics /
 * Related on the right.
 *
 * Phone: over the whole screen: header (close, where it plays from, devices, more), cover, title with the
 * quality badge, artist • album, Ask Sonnar and like, the seek bar, transport, and Up next / Lyrics / Related
 * tabs that pull up a sheet over the player. Swipe the cover to change tracks, or down to close.
 */
import { useEffect, useLayoutEffect, useRef, type PointerEvent } from 'react'
import { Art, IconButton, QualityBadge, SeekBar, Sheet, qualityKind, qualityLabel } from '../components/ui'
import { Icon } from '../design/icons'
import { LikeButton } from '../components/LikeButton'
import { useCover } from '../lib/covers'
import { actions } from '../actions/actions'
import { nowPlayingStore, useNowPlayingUi, type NpTab } from '../state/nowPlaying'
import { playerStore, usePlayerPosition, isIntroId, type PlayerView } from '../state/player'
import { useLibrary } from '../state/library'
import { albumOf, trackOf } from '../state/previews'
import { useDjView } from '../state/djUi'
import { askStore } from '../ask/askStore'
import { DevicePicker } from '../sync/DevicePicker'
import { PlayerPanel } from './PlayerPanel'
import { useFixedOrder, usePlayPause } from './parts'
import { contextLine, useCurrent, useDuration } from './player'
import { useSwipeDown } from './swipe'
import { NowSubLinks } from '../shell/PlayerBar'
import { drag, grab, release, Velocity } from '../lib/drag'
import { gsap } from '../lib/gsap'
import { coverSwipeAxis, coverSwipeDirection, coverSwipeIndex } from './coverGesture'

/** the blurred, saturated copy of the cover behind the player */
function Ambience({ cover }: { cover: string | null }) {
  return <div className="sn-ambience sn-ambience--full">{cover ? <img src={cover} alt="" /> : <div className="art art-accent" />}</div>
}

export function FullPlayer() {
  const ui = useNowPlayingUi()
  const { p, track, album } = useCurrent()
  const cover = useCover(album?.cover)
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (ui.open) closeRef.current?.focus({ preventScroll: true })
  }, [ui.open])
  // nothing left to show (queue cleared): close
  useEffect(() => {
    if (ui.open && p.index < 0) nowPlayingStore.reset()
  }, [ui.open, p.index])
  return (
    <div className={`sn-full-sheet ${ui.open ? 'is-open' : ''}`} aria-hidden={!ui.open} inert={!ui.open}>
      <div className="sn-full">
        <Ambience cover={cover} />
        <header className="sn-full-head">
          <IconButton ref={closeRef} icon="keyboard_arrow_down" label="Close full player" onClick={() => nowPlayingStore.close()} />
          <span />
          <div className="end">{track && <IconButton icon="more_vert" label="More options" more onClick={(e) => actions.menu({ kind: 'player', trackId: track.id }, e.currentTarget)} />}</div>
        </header>
        <div className="sn-full-body">
          <div className="sn-full-stage">
            <Art fileId={album?.cover} placeholder="album" />
            {p.remote && (
              <span className="sn-full-on">
                <Icon name="speaker" />
                Playing on {p.remote.name}
              </span>
            )}
          </div>
          <PlayerPanel />
        </div>
      </div>
    </div>
  )
}

function PhoneSeek() {
  const duration = useDuration()
  const pos = usePlayerPosition()
  return <SeekBar position={pos} duration={duration} onSeek={(s) => playerStore.seek(s)} />
}

function PhoneCover({ cover, enabled, p }: { cover?: string | null; enabled: boolean; p: PlayerView }) {
  const strip = useRef<HTMLDivElement>(null)
  const busy = useRef(false)
  const velocity = useRef(new Velocity())
  const gesture = useRef<{ id: number; x: number; y: number; dx: number; axis: 'horizontal' | 'vertical' | null; queue: string[]; index: number; repeat: PlayerView['repeat'] } | null>(null)
  const { data } = useLibrary()
  const backIndex = coverSwipeIndex(p.queue.length, p.index, p.repeat, 'back')
  const nextIndex = coverSwipeIndex(p.queue.length, p.index, p.repeat, 'next')
  const coverAt = (index: number | null) => {
    const track = index === null ? undefined : trackOf(data, p.queue[index])
    return track ? albumOf(data, track.albumId)?.cover : null
  }
  const backCover = enabled ? coverAt(backIndex) : null
  const nextCover = enabled ? coverAt(nextIndex) : null
  const backSrc = useCover(backCover)
  const nextSrc = useCover(nextCover)
  useLayoutEffect(() => {
    const el = strip.current
    if (!el) return
    const reset = () => {
      gesture.current = null
      busy.current = false
      gsap.killTweensOf(el)
      gsap.set(el, { clearProps: 'transform' })
      el.style.transition = ''
    }
    reset()
    return reset
  }, [enabled, p.queue, p.index, p.repeat])

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (!enabled || busy.current || !e.isPrimary || e.pointerType === 'mouse') return
    const { queue, index, repeat } = playerStore.get()
    gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, axis: null, queue, index, repeat }
    velocity.current.reset(e.clientX, e.timeStamp)
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current
    const el = strip.current
    if (!g || !el || g.id !== e.pointerId) return
    const dx = e.clientX - g.x
    if (!g.axis) {
      g.axis = coverSwipeAxis(dx, e.clientY - g.y)
      if (g.axis === 'horizontal') {
        e.currentTarget.setPointerCapture(e.pointerId)
        grab(el, 'x')
      }
    }
    if (g.axis !== 'horizontal') return
    g.dx = dx
    velocity.current.add(e.clientX, e.timeStamp)
    const distance = el.offsetWidth
    const hasTarget = coverSwipeIndex(g.queue.length, g.index, g.repeat, dx < 0 ? 'next' : 'back') !== null
    drag(el, Math.max(-distance, Math.min(distance, hasTarget ? dx : dx * 0.2)), 'x')
  }
  const end = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current
    const el = strip.current
    if (!g || !el || g.id !== e.pointerId) return
    gesture.current = null
    if (g.axis !== 'horizontal') return
    const current = playerStore.get()
    const unchanged = current.queue === g.queue && current.index === g.index && current.repeat === g.repeat
    const direction = e.type === 'pointerup' && unchanged ? coverSwipeDirection(g.dx) : null
    const target = direction && coverSwipeIndex(g.queue.length, g.index, g.repeat, direction) !== null ? direction : null
    busy.current = true
    release(el, target ? (target === 'next' ? -el.offsetWidth : el.offsetWidth) : 0, {
      axis: 'x',
      velocity: velocity.current.value(e.timeStamp),
      clear: true,
      onComplete: () => {
        busy.current = false
        const now = playerStore.get()
        if (!target || now.queue !== g.queue || now.index !== g.index || now.repeat !== g.repeat) return
        if (target === 'next') playerStore.next()
        else playerStore.back()
      },
    })
  }
  return (
    <div className="sn-cover-swipe" onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      <div ref={strip} className="sn-cover-strip">
        {backIndex !== null && <div className="sn-cover-neighbor sn-cover-neighbor--back" aria-hidden="true"><Art fileId={backCover} src={backSrc} placeholder="album" /></div>}
        <Art fileId={cover} placeholder="album" />
        {nextIndex !== null && <div className="sn-cover-neighbor sn-cover-neighbor--next" aria-hidden="true"><Art fileId={nextCover} src={nextSrc} placeholder="album" /></div>}
      </div>
    </div>
  )
}

export function FullPlayerPhone() {
  const ui = useNowPlayingUi()
  const { p, id, track, album } = useCurrent()
  const cover = useCover(album?.cover)
  const dj = useDjView()
  const intro = dj.on && isIntroId(id)
  const onPlay = usePlayPause()
  const fixed = useFixedOrder()
  const ctx = contextLine(p.context)
  const root = useRef<HTMLDivElement>(null)
  useSwipeDown(root, ui.open && !ui.sheet, () => nowPlayingStore.close())
  useEffect(() => {
    if (ui.open && p.index < 0) nowPlayingStore.reset()
  }, [ui.open, p.index])
  const openTab = (t: NpTab) => nowPlayingStore.setSheet(true, t)
  const title = intro ? (dj.session?.title ?? 'DJ') : (track?.title ?? '')
  return (
    <div className={`sn-full-sheet sn-full-sheet--phone ${ui.open ? 'is-open' : ''}`} aria-hidden={!ui.open} inert={!ui.open}>
      <div className="sn-full sn-full--phone" ref={root}>
        <Ambience cover={cover} />
        <header className="sn-full-head sn-fpp-head">
          <IconButton icon="keyboard_arrow_down" label="Close" onClick={() => nowPlayingStore.close()} />
          <div className={`sn-fpp-from ${p.remote ? 'is-remote' : ''}`}>
            <span>{p.remote ? 'Playing on' : dj.on ? 'Playing from' : ctx.kicker}</span>
            <strong>{p.remote ? p.remote.name : dj.on ? 'Your DJ' : ctx.label}</strong>
          </div>
          <div className="end">
            <IconButton icon={p.remote ? 'speaker' : 'speaker_group'} label={p.remote ? `Playing on ${p.remote.name}` : 'Play on another device'} pressed={!!p.remote} onClick={() => nowPlayingStore.setDevices(true)} />
            {track && <IconButton icon="more_vert" label="More options" more onClick={(e) => actions.menu({ kind: 'player', trackId: track.id }, e.currentTarget)} />}
          </div>
        </header>
        <div className="sn-full-phone-body">
          <PhoneCover cover={album?.cover} p={p} enabled={ui.open && !ui.sheet && !ui.devices} />
          <div className="sn-full-meta">
            <div className="txt">
              <h2 className="sn-full-title">
                <span>{title}</span>
                {track && !intro && <QualityBadge kind={qualityKind('flac', track.flac?.bitDepth, track.flac?.sampleRate)}>{qualityLabel('flac', { bitDepth: track.flac?.bitDepth, sampleRate: track.flac?.sampleRate })}</QualityBadge>}
              </h2>
              <p className="sn-full-sub">{intro || !track ? 'Your DJ' : <NowSubLinks track={track} album={album} placement="bottom-start" />}</p>
            </div>
            <IconButton icon="auto_awesome" label={`Ask Sonnar${dj.on ? ' · DJ on' : ''}`} className={`sn-player-ask ${dj.on ? 'has-dj' : ''}`} onClick={() => askStore.open()} />
            {track && !intro && <LikeButton trackId={track.id} size="md" />}
          </div>
          <PhoneSeek />
          <div className="sn-transport">
            <IconButton icon="shuffle" label={fixed ?? 'Shuffle'} pressed={!fixed && p.shuffle} disabled={!!fixed} className="side" onClick={() => playerStore.toggleShuffle()} />
            <IconButton icon="skip_previous" label="Previous" variant="transport" onClick={() => playerStore.prev()} />
            <IconButton icon={p.playing || p.buffering ? 'pause' : 'play_arrow'} label={p.buffering ? 'Loading…' : p.playing ? 'Pause' : 'Play'} variant="play-lg" loading={p.buffering} onClick={onPlay} />
            <IconButton icon="skip_next" label="Next" variant="transport" onClick={() => playerStore.next()} />
            <IconButton icon={p.repeat === 'one' ? 'repeat_one' : 'repeat'} label={fixed ?? `Repeat ${p.repeat}`} pressed={!fixed && p.repeat !== 'off'} disabled={!!fixed} className="side" onClick={() => playerStore.cycleRepeat()} />
          </div>
        </div>
        <div className="sn-fpp-tabs">
          {(
            [
              ['queue', 'queue_music', 'Up next'],
              ['lyrics', 'lyrics', 'Lyrics'],
              ['related', 'library_music', 'Related'],
            ] as [NpTab, string, string][]
          ).map(([k, icon, label]) => (
            <button key={k} type="button" className="sn-fpp-tab" onClick={() => openTab(k)}>
              <Icon name={icon} />
              {label}
            </button>
          ))}
        </div>
      </div>
      {/* Up next / Lyrics / Related: the kit Sheet (drag the handle or the now-playing row down to close, Back / Esc
          close it); it rests just under the full player's header (as on the PhonePlayerQueue board) and drags up to full height */}
      <Sheet
        open={ui.open && ui.sheet}
        onClose={() => nowPlayingStore.setSheet(false)}
        label={ui.tab === 'lyrics' ? 'Lyrics' : ui.tab === 'related' ? 'Related' : 'Up next'}
        closeButton={false}
        expandable
        rest="56px"
        bodyClassName="sn-fpp-sheetbody"
        header={
          <div className="sn-fpp-now">
            <Art fileId={album?.cover} />
            <div className="txt">
              <span className="t">{title}</span>
              <span className="s">{track?.artist}</span>
            </div>
            <IconButton icon={p.playing ? 'pause' : 'play_arrow'} label={p.playing ? 'Pause' : 'Play'} variant="filled" onClick={onPlay} />
            <IconButton icon="keyboard_arrow_down" label="Back to the player" onClick={() => nowPlayingStore.setSheet(false)} />
          </div>
        }
      >
        <PlayerPanel />
      </Sheet>
      <Sheet open={ui.devices && ui.open} onClose={() => nowPlayingStore.setDevices(false)} label="Play on" closeButton={false} bodyClassName="sn-sheetbody-flush">
        <DevicePicker phone />
      </Sheet>
    </div>
  )
}
