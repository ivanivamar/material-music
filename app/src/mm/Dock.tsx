/** The desktop player: a floating bar over the page, with its popups. */
import { actions } from '../actions/actions'
import { formatTime, useToast } from '../components/ui'
import { useFixedOrder } from '../nowplaying/parts'
import { useDuration } from '../nowplaying/player'
import { djDefault, djStore } from '../state/dj'
import { nowPlayingStore, useNowPlayingUi } from '../state/nowPlaying'
import { playerStore, usePlayerPosition } from '../state/player'
import { isPreviewId } from '../state/previews'
import { Ib, Sym, cx, sx } from './kit'
import { startDj } from './DjPopup'
import { DjRing } from './DjRing'
import { useTheme } from './theme'
import { PlayerPanels, deviceIcon } from './panels'
import { hint, learned } from './hints'
import { DjBars, DjWords, Heart, NowLinks, PlayBig, REPEAT, Seek, useHold, type Now } from './playing'
import { useSync } from '../sync/playerSync'

const Time = () => {
  const pos = usePlayerPosition()
  const dur = useDuration()
  return (
    <span className="dtm" style={sx('margin-right: 14px; color: var(--q); font-size: 15px; white-space: nowrap; font-variant-numeric: tabular-nums')}>
      <span style={{ color: 'var(--ink)' }}>{formatTime(pos)}</span> / {formatTime(dur)}
    </span>
  )
}

/** The DJ button: starts it at once (the recap of the year in its season), skips to the next session while it plays; right-click or hold for its options. */
export function DjButton({ now, phone }: { now: Now; phone?: boolean }) {
  const { open } = useNowPlayingUi()
  const theme = useTheme()
  const toast = useToast()
  const live = now.dj.on
  const hold = useHold(() => {
    learned('dj-hold', 'dj-right')
    nowPlayingStore.togglePanel('dj')
  })
  const label = live ? 'Your DJ, skip this session' : 'Your DJ'
  const press = () => (live ? djStore.skip() : void startDj(djDefault().type === 'recap' ? 'recap' : 'any', toast).then((ok) => ok && hint(toast, phone ? 'dj-hold' : 'dj-right')))
  return (
    <span className={cx('dja', live && 'live')}>
      <DjRing live={live} run={live && now.on && (!phone || open)} recap={now.recap} theme={theme} />
      {phone ? (
        <button type="button" className="ib pb djb" data-fx="pop" aria-label={`${label}, hold for options`} aria-pressed={live} onClick={press} {...hold}>
          <Sym name="graphic_eq" size={26} />
        </button>
      ) : (
        <Ib className="djb" label={label} icon="graphic_eq" data-fx={undefined} title={`${live ? 'Skip this session' : djDefault().type === 'recap' ? 'Play your year' : 'Start your DJ'}. Right-click for options`} on={live} aria-haspopup="dialog" onClick={press} {...hold} style={{ color: 'var(--ink)' }} />
      )}
    </span>
  )
}

export function Dock({ now }: { now: Now }) {
  const { p, track, album, intro, id } = now
  const { panel } = useNowPlayingUi()
  const fixed = useFixedOrder()
  const sync = useSync()
  const tone = (on: boolean) => ({ color: on ? 'var(--blue)' : 'var(--ink)' })
  const rep = REPEAT[p.repeat]
  const toggle = (k: 'queue' | 'lyrics' | 'devices') => () => nowPlayingStore.togglePanel(k)
  const empty = !track && !intro
  const remote = p.remote ? sync.devices.find((d) => d.id === p.remote!.id) : null
  return (
    <footer aria-label="Player" className="pill dock" style={sx('position: absolute; z-index: 3; left: 0; right: 0; bottom: 24px; width: 90%; margin: 0 auto; min-height: 88px; padding: 12px 18px 12px 12px; border-radius: 44px; display: flex; align-items: center; gap: 20px')}>
      <span className="gls" aria-hidden="true" />
      <PlayerPanels />
      {!empty && <Seek kind="seek" />}
      <div style={sx('flex: 1 1 0; min-width: 0; display: flex; align-items: center; gap: 16px')}>
        {intro && id ? (
          <>
            <DjBars />
            <DjWords id={id} name={now.dj.session?.title ?? ''} recap={now.recap} />
          </>
        ) : track ? (
          <>
            {now.url ? (
              <img className="np-c" src={now.url} alt={`Cover of ${album?.title ?? track.title}`} style={sx('width: 64px; height: 64px; border-radius: 32px; object-fit: cover; flex: none')} />
            ) : (
              <span className="np-c mm-noimg" ref={now.coverRef} style={sx('width: 64px; height: 64px; border-radius: 32px; flex: none')}>
                <Sym name="music_note" />
              </span>
            )}
            <div className="np-t" style={sx('min-width: 0; line-height: 1.3')}>
              <div className="mm-1" style={{ fontSize: 17 }} title={track.title}>
                {track.title}
              </div>
              <div style={sx('color: var(--q); font-size: 15px; display: flex; white-space: nowrap')}>
                <NowLinks now={now} away={p.remote?.name} />
              </div>
            </div>
            <Heart id={track.id} />
          </>
        ) : (
          <>
            <span className="mm-noimg" style={sx('width: 64px; height: 64px; border-radius: 32px; flex: none')}>
              <Sym name="music_note" />
            </span>
            <div style={sx('min-width: 0; line-height: 1.3')}>
              <div style={{ fontSize: 17 }}>Nothing playing</div>
              <div style={sx('color: var(--q); font-size: 15px')}>Pick something from your library</div>
            </div>
          </>
        )}
      </div>
      <div style={sx('flex: none; display: flex; align-items: center; gap: 4px')}>
        {!fixed && <Ib label="Shuffle" icon="shuffle" fx="shuf" on={p.shuffle} disabled={empty} onClick={() => playerStore.toggleShuffle()} style={{ color: p.shuffle ? 'var(--blue)' : 'var(--q)' }} />}
        <Ib label="Previous" icon="skip_previous-fill" fx="prev" disabled={empty} onClick={() => playerStore.prev()} />
        <PlayBig size={60} icon={32} radius={['30px', '20px']} style={{ margin: '0 4px' }} />
        <Ib label="Next" icon="skip_next-fill" fx="next" disabled={empty} onClick={() => playerStore.next()} />
        {!fixed && <Ib label={rep[2]} icon={rep[0]} fx={rep[1]} on={p.repeat !== 'off'} disabled={empty} onClick={() => playerStore.cycleRepeat()} style={{ color: p.repeat !== 'off' ? 'var(--blue)' : 'var(--q)' }} />}
      </div>
      {/* the DJ's ring fills its button, so with it on the buttons need air between them */}
      <div style={sx('flex: 1 1 0; min-width: 0; display: flex; justify-content: flex-end; align-items: center', now.dj.on ? { gap: 10 } : undefined)}>
        {track && !intro && <Time />}
        <DjButton now={now} />
        <Ib label="Lyrics" icon="lyrics" on={panel === 'lyrics'} onClick={toggle('lyrics')} style={tone(panel === 'lyrics')} />
        {!now.dj.on && <Ib label="Up next" icon="queue_music" on={panel === 'queue'} onClick={toggle('queue')} style={tone(panel === 'queue')} />}
        {sync.status !== 'off' && (
          <Ib label={p.remote ? `Playing on ${p.remote.name}, change device` : 'Play on another device'} icon={remote ? deviceIcon(remote) : 'devices'} on={panel === 'devices'} onClick={toggle('devices')} style={tone(!!p.remote || panel === 'devices')} />
        )}
        {track && !intro && !isPreviewId(track.id) && <Ib label="Song menu" icon="more_horiz" onClick={(e) => (nowPlayingStore.closePanel(), actions.menu({ kind: 'player', trackId: track.id }, e.currentTarget))} />}
      </div>
      <span className="vh" aria-live="polite">
        {track && !intro ? `${p.playing ? 'Playing' : 'Paused'}${p.remote ? ` on ${p.remote.name}` : ''}: ${track.title} by ${track.artist}` : ''}
      </span>
    </footer>
  )
}
