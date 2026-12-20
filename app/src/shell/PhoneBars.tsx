/**
 * Phone shell parts (DS NavBar, PhoneTopBar, PhoneMiniPlayer):
 * - NavBar: Home, Releases, Library; the current place in a pill with a filled icon.
 * - PhoneTopBar: the Sonnar mark, Ask Sonnar, search and the account avatar (its menu opens as a sheet).
 *   Pushed pages get a back arrow instead of the mark; on the search page it becomes back + the field.
 * - PhoneMiniPlayer: a rounded card above the NavBar: cover, title with the quality badge, artist (or
 *   "Playing on <device>"), like, play / pause, next, and a slim progress line. Tap opens the full player.
 */
import { Icon, type IconName } from '../design/icons'
import { Art, IconButton, QualityBadge, qualityKind, qualityLabel } from '../components/ui'
import { SonnarMark } from '../components/Logo'
import { AccountButton } from '../pages/AccountMenu'
import { back, href, type RouteKey } from './routes'
import { isIntroId, playerStore } from '../state/player'
import { useCurrent, useProgress } from '../nowplaying/player'
import { usePlayPause } from '../nowplaying/parts'
import { nowPlayingStore } from '../state/nowPlaying'
import { LikeButton } from '../components/LikeButton'
import { useDjView } from '../state/djUi'
import { focusLibrarySearch } from '../state/search'
import { askStore } from '../ask/askStore'
import { TopSearch } from './Topbar'

const TABS: { key: RouteKey; label: string; icon: IconName }[] = [
  { key: 'home', label: 'Home', icon: 'home' },
  { key: 'new', label: 'Releases', icon: 'explore' },
  { key: 'library', label: 'Library', icon: 'library_music' },
]

export function NavBar({ active, counts }: { active: RouteKey; counts?: Partial<Record<RouteKey, number>> }) {
  return (
    <nav className="sn-navbar" aria-label="Main navigation">
      <div className="sn-navbar-items">
        {TABS.map((t) => {
          const on = t.key === active
          const n = counts?.[t.key] ?? 0
          return (
            <a key={t.key} href={href(t.key)} className={`sn-navbar-item ${on ? 'is-active' : ''}`} aria-current={on ? 'page' : undefined}>
              <span className="sn-navbar-pill">
                <Icon name={t.icon} filled={on} />
                {n > 0 && <span className="sn-navbar-count">{n > 99 ? '99+' : n}</span>}
              </span>
              <span className="sn-navbar-label">{t.label}</span>
            </a>
          )
        })}
      </div>
    </nav>
  )
}

export function PhoneTopBar({ variant, scrolled }: { variant: 'home' | 'back' | 'search'; scrolled: boolean }) {
  if (variant === 'search')
    return (
      <div className="sn-phone-top sn-phone-top--search">
        <IconButton icon="arrow_back" label="Close search" onClick={() => back(href('home'))} />
        <TopSearch phone autoFocus />
      </div>
    )
  return (
    // DS PhoneTopBar: pages under Home have Back, Ask and Search (the account button stays on the top level)
    <div className={`sn-phone-top ${scrolled ? 'is-scrolled' : ''}`} style={variant === 'back' ? { paddingLeft: 'var(--space-2)' } : undefined}>
      {variant === 'back' ? (
        <>
          <IconButton icon="arrow_back" label="Back" onClick={() => back(href('home'))} />
          <span style={{ flex: 1 }} />
        </>
      ) : (
        <a className="brand" href={href('home')}>
          <SonnarMark size={24} />
          Sonnar
        </a>
      )}
      <IconButton icon="auto_awesome" label="Ask Sonnar" className="sn-phone-ask" onClick={() => askStore.open()} />
      <IconButton icon="search" label="Search" onClick={() => focusLibrarySearch()} />
      {variant !== 'back' && <AccountButton />}
    </div>
  )
}

function MiniProgress() {
  const v = useProgress()
  return (
    <span className="bar" aria-hidden>
      <i style={{ width: `${v * 100}%` }} />
    </span>
  )
}

export function PhoneMiniPlayer() {
  const { p, id, track, album } = useCurrent()
  const dj = useDjView()
  const onPlay = usePlayPause()
  const intro = dj.on && isIntroId(id) && !!dj.session
  if (!track && !intro) return null
  const title = intro ? (dj.session?.title ?? 'DJ') : track!.title
  return (
    <div
      className="sn-player-phone"
      role="button"
      tabIndex={0}
      aria-label="Open player"
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('.sn-icon-btn')) return
        nowPlayingStore.open()
      }}
      onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && nowPlayingStore.open()}
    >
      <Art fileId={album?.cover} mix={intro ? { hue: 290, icon: 'auto_awesome' } : null} />
      <div className="sn-player-text">
        <span className="sn-player-title">
          <span className="sn-player-title-t">{title}</span>
          {track && !intro && <QualityBadge kind={qualityKind('flac', track.flac?.bitDepth, track.flac?.sampleRate)}>{qualityLabel('flac', { bitDepth: track.flac?.bitDepth, sampleRate: track.flac?.sampleRate })}</QualityBadge>}
        </span>
        {p.remote ? (
          <span className="sn-player-sub sn-player-on">
            <Icon name="speaker" />
            Playing on {p.remote.name}
          </span>
        ) : (
          <span className="sn-player-sub">{intro ? 'Your DJ' : track!.artist}</span>
        )}
      </div>
      {track && !intro && <LikeButton trackId={track.id} size="md" />}
      <IconButton icon={p.playing || p.buffering ? 'pause' : 'play_arrow'} label={p.buffering ? 'Loading…' : p.playing ? 'Pause' : 'Play'} variant="filled" loading={p.buffering} className="sn-player-phone-play" onClick={onPlay} />
      <IconButton icon="skip_next" label="Next" filled className="sn-player-phone-next" onClick={() => playerStore.next()} />
      <MiniProgress />
    </div>
  )
}
