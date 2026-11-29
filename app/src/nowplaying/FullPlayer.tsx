/**
 * Full players (DS FullPlayer, FullPlayerPhone).
 *
 * Desktop: slides up inside the content card above the player bar (the bar stays, so the controls never
 * move): the blurred cover as ambience, a header (close, more), the cover on the left and Up next / Lyrics /
 * Related on the right.
 *
 * Phone: over the whole screen: header (close, where it plays from, devices, more), cover, title with the
 * quality badge, artist • album, Ask Sonnar and like, the seek bar, transport, and Up next / Lyrics / Related
 * tabs that pull up a sheet over the player. Swipe down to close.
 */
import { useEffect, useRef } from 'react'
import { Art, IconButton, QualityBadge, SeekBar, qualityKind, qualityLabel } from '../components/ui'
import { Icon } from '../design/icons'
import { LikeButton } from '../components/LikeButton'
import { useCover } from '../lib/covers'
import { actions } from '../actions/actions'
import { nowPlayingStore, useNowPlayingUi, type NpTab } from '../state/nowPlaying'
import { playerStore, usePlayerPosition, isIntroId } from '../state/player'
import { useDjView } from '../state/djUi'
import { registerBack } from '../native/backButton'
import { askStore } from '../ask/askStore'
import { DevicePicker } from '../sync/DevicePicker'
import { PlayerPanel } from './PlayerPanel'
import { useFixedOrder, usePlayPause } from './parts'
import { contextLine, useCurrent, useDuration } from './player'
import { useSwipeDown } from './swipe'
import { NowSubLinks } from '../shell/PlayerBar'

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
  // Android Back: the tab sheet first, then the player
  useEffect(() => {
    if (!ui.open || !ui.sheet) return
    return registerBack(() => {
      nowPlayingStore.setSheet(false)
      return true
    })
  }, [ui.open, ui.sheet])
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
          <Art fileId={album?.cover} placeholder="album" />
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
            <IconButton icon={p.playing || p.buffering ? 'pause' : 'play_arrow'} label={p.playing ? 'Pause' : 'Play'} variant="play-lg" onClick={onPlay} />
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
        <div className={`sn-fpp-sheet ${ui.sheet ? 'is-open' : ''}`} aria-hidden={!ui.sheet}>
          <button type="button" className="sn-fpp-grab" aria-label="Close" onClick={() => nowPlayingStore.setSheet(false)}>
            <span />
          </button>
          <div className="sn-fpp-now">
            <Art fileId={album?.cover} />
            <div className="txt">
              <span className="t">{title}</span>
              <span className="s">{track?.artist}</span>
            </div>
            <IconButton icon={p.playing ? 'pause' : 'play_arrow'} label={p.playing ? 'Pause' : 'Play'} variant="filled" onClick={onPlay} />
            <IconButton icon="keyboard_arrow_down" label="Back to the player" onClick={() => nowPlayingStore.setSheet(false)} />
          </div>
          <PlayerPanel />
        </div>
      </div>
      {ui.devices && ui.open && (
        <div className="sn-dlg-scrim sn-dlg-layer is-phone" onMouseDown={(e) => e.target === e.currentTarget && nowPlayingStore.setDevices(false)}>
          <div className="sn-acct-sheet sn-dev-sheet">
            <span className="sn-dlg-grab" aria-hidden />
            <DevicePicker phone />
          </div>
        </div>
      )}
    </div>
  )
}
