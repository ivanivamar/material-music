/**
 * Desktop player bar (DS MiniPlayer), pinned to the bottom of the content card. Left: the track (cover,
 * title with the quality badge, artist • album) and like. Centre: shuffle, previous, play, next, repeat
 * (play exactly centred). Right: the time (or the device it plays on), the device picker, Up next, lyrics,
 * Ask Sonnar (a dot while the DJ is on), more and the chevron. The seek bar runs along its top edge.
 */
import { useEffect, useRef, useState } from 'react'
import { Art, IconButton, QualityBadge, Slider, formatTime, qualityKind, qualityLabel } from '../components/ui'
import { Icon } from '../design/icons'
import { useLibrary, type Track } from '../state/library'
import { nowPlayingStore, useNowPlayingUi } from '../state/nowPlaying'
import { playerStore, usePlayer, usePlayerPosition, isIntroId } from '../state/player'
import { LikeButton } from '../components/LikeButton'
import { trackOf, albumOf } from '../state/previews'
import { useFixedOrder, usePlayPause } from '../nowplaying/parts'
import { useDjView } from '../state/djUi'
import { djIntroInfo } from '../state/dj'
import { useIntroAudio } from '../dj/voice'
import { useSettings } from '../state/settings'
import { actions } from '../actions/actions'
import { DevicePicker } from '../sync/DevicePicker'
import { useSync } from '../sync/playerSync'

/** The seek line along the bar's top edge; the only part that follows the position. */
export function BarSeek({ duration, idle }: { duration: number; idle: boolean }) {
  const pos = usePlayerPosition()
  const [drag, setDrag] = useState<number | null>(null)
  if (idle) return <div className="sn-player-seek" />
  return (
    <div className="sn-player-seek">
      <Slider
        label="Seek"
        value={drag ?? (duration > 0 ? pos / duration : 0)}
        onChange={setDrag}
        onCommit={(v) => {
          setDrag(null)
          playerStore.seek(v * duration)
        }}
        valueText={(v) => `${formatTime(v * duration)} of ${formatTime(duration)}`}
        step={duration > 0 ? 5 / duration : 0.02}
      />
    </div>
  )
}

function BarTime({ duration }: { duration: number }) {
  const pos = usePlayerPosition()
  return (
    <span className="sn-player-time">
      {formatTime(pos)} / {formatTime(duration)}
    </span>
  )
}

/** The speaker button and its popover (closes on Escape or a click outside). */
export function DevicesAnchor() {
  const ui = useNowPlayingUi()
  const p = usePlayer()
  const sync = useSync()
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!ui.devices || ui.open) return
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) nowPlayingStore.setDevices(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [ui.devices, ui.open])
  if (sync.status === 'off') return null
  const remote = p.remote?.name
  return (
    <span className="sn-dev-anchor" ref={ref}>
      <IconButton
        icon={remote ? 'speaker' : 'speaker_group'}
        label={remote ? `Playing on ${remote}` : 'Play on another device'}
        className="sn-player-dev"
        pressed={ui.devices || !!remote}
        bare={!ui.devices && !remote}
        onClick={() => nowPlayingStore.setDevices(!ui.devices)}
      />
      {ui.devices && !ui.open && (
        <div className="sn-dev-pop">
          <DevicePicker />
        </div>
      )}
    </span>
  )
}

export function PlayerBar() {
  const p = usePlayer()
  const { data } = useLibrary()
  const ui = useNowPlayingUi()
  const id = p.index >= 0 ? p.queue[p.index] : null
  const track: Track | null = (id && trackOf(data, id)) || null
  const album = track ? albumOf(data, track.albumId) : undefined
  const dj = useDjView()
  const intro = dj.on && isIntroId(id) && !!dj.session
  const introAudio = useIntroAudio(intro && id ? djIntroInfo(id)?.sessionId : null)
  const duration = intro ? (introAudio?.duration ?? 0) : (track?.duration ?? 0)
  const empty = !track && !intro
  const fixed = useFixedOrder()
  const onPlay = usePlayPause()
  const streamQuality = useSettings().streamQuality
  const opus = p.source === 'drive' && streamQuality === 'opus' && !!track?.mobile?.id
  const open = ui.open
  const showing = (k: 'queue' | 'lyrics') => (open ? ui.tab === k : ui.panel === k)
  const title = intro ? (dj.session?.title ?? 'DJ') : track?.title

  return (
    <footer className={`sn-player ${empty ? 'is-empty' : ''} ${open ? 'is-open' : ''}`} aria-label="Player">
      <BarSeek duration={duration} idle={empty} />
      <div className="sn-player-left">
        {empty ? (
          <div className="sn-player-track">
            <div className="sn-art">
              <Icon name="music_note" />
            </div>
            <div className="sn-player-text">
              <span className="sn-player-title">Nothing playing</span>
              <span className="sn-player-sub">Pick something from your library</span>
            </div>
          </div>
        ) : (
          <div className="sn-player-track">
            <button type="button" className="sn-player-open" onClick={() => nowPlayingStore.toggleOpen()} aria-label={open ? 'Close full player' : 'Open full player'}>
              <Art fileId={album?.cover} mix={intro ? { hue: 290, icon: 'auto_awesome' } : null} />
              <span className="sn-player-text">
                <span className="sn-player-title">
                  <span className="sn-player-title-t">{title}</span>
                  {track && !intro &&
                    (opus ? (
                      <QualityBadge kind="opus">{qualityLabel('opus')}</QualityBadge>
                    ) : (
                      <QualityBadge kind={qualityKind('flac', track.flac?.bitDepth, track.flac?.sampleRate)}>{qualityLabel('flac', { bitDepth: track.flac?.bitDepth, sampleRate: track.flac?.sampleRate })}</QualityBadge>
                    ))}
                </span>
                <span className="sn-player-sub">{intro ? 'Your DJ' : [track?.artist, album?.title].filter(Boolean).join(' • ')}</span>
              </span>
            </button>
          </div>
        )}
        {track && !intro && <LikeButton trackId={track.id} size="md" />}
      </div>

      <div className="sn-player-transport">
        <div className="sn-player-side sn-player-side--start">
          <IconButton
            icon="shuffle"
            label={fixed ?? (p.shuffle ? 'Shuffle on' : 'Shuffle off')}
            pressed={!fixed && p.shuffle}
            bare={!p.shuffle}
            disabled={!!fixed || empty}
            onClick={() => playerStore.toggleShuffle()}
          />
          <IconButton icon="skip_previous" label="Previous" filled disabled={empty} onClick={() => playerStore.prev()} />
        </div>
        <IconButton icon={p.playing || p.buffering ? 'pause' : 'play_arrow'} label={p.playing ? 'Pause' : 'Play'} variant="transport" disabled={empty} onClick={onPlay} />
        <div className="sn-player-side">
          <IconButton icon="skip_next" label="Next" filled disabled={empty} onClick={() => playerStore.next()} />
          <IconButton
            icon={p.repeat === 'one' ? 'repeat_one' : 'repeat'}
            label={fixed ?? `Repeat ${p.repeat}`}
            pressed={!fixed && p.repeat !== 'off'}
            bare={p.repeat === 'off'}
            disabled={!!fixed || empty}
            onClick={() => playerStore.cycleRepeat()}
          />
        </div>
      </div>

      <div className="sn-player-right">
        {p.remote ? (
          <span className="sn-player-on">
            <Icon name="speaker" />
            {p.remote.name}
          </span>
        ) : (
          <BarTime duration={duration} />
        )}
        {!empty && <DevicesAnchor />}
        <IconButton
          icon="queue_music"
          label={dj.on ? 'Up next · picked by the DJ' : 'Queue'}
          className="sn-player-panel-btn"
          pressed={showing('queue')}
          bare={!showing('queue')}
          onClick={() => nowPlayingStore.togglePanel('queue')}
        />
        <IconButton icon="lyrics" label="Lyrics" className="sn-player-panel-btn" pressed={showing('lyrics')} bare={!showing('lyrics')} onClick={() => nowPlayingStore.togglePanel('lyrics')} />
        <IconButton
          icon="auto_awesome"
          label={`Ask Sonnar${dj.on ? ' · DJ on' : ''}`}
          className={`sn-player-panel-btn sn-player-ask ${dj.on ? 'has-dj' : ''}`}
          pressed={ui.panel === 'ask'}
          bare={ui.panel !== 'ask'}
          onClick={() => nowPlayingStore.togglePanel('ask')}
        />
        {track && !intro && <IconButton icon="more_vert" label="More options" bare more onClick={(e) => actions.menu({ kind: 'player', trackId: track.id }, e.currentTarget)} />}
        <IconButton icon="keyboard_arrow_up" label={open ? 'Close full player' : 'Open full player'} className="sn-player-chev" disabled={empty} onClick={() => nowPlayingStore.toggleOpen()} />
      </div>
      <span className="sn-sr" aria-live="polite">
        {intro ? `DJ intro: ${dj.session?.title ?? ''}` : track ? `${p.playing ? 'Playing' : 'Paused'}${p.remote ? ` on ${p.remote.name}` : ''}: ${track.title} by ${track.artist}` : ''}
      </span>
    </footer>
  )
}
