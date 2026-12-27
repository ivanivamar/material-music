/**
 * The desktop sidebar: the four places, your playlists (Liked songs first) and you.
 * It folds to a rail. A playlist takes songs dropped on it, can be dragged to a new place, and opens its
 * menu on right-click.
 */
import { useEffect, useRef, useState, type DragEvent, type FormEvent, type ReactNode } from 'react'
import { useToast } from '../components/ui'
import { actions, DRAG_MIME, draggedTracks } from '../actions/actions'
import { addToPlaylist, createPlaylist } from '../actions/ops'
import { go, href, playlistHref, type RouteKey } from '../shell/routes'
import { useLibrary } from '../state/library'
import { nowPlayingStore, useNowPlayingUi } from '../state/nowPlaying'
import { playlistInfo } from '../state/playlistViews'
import { LIKED_ID, playlistsStore, sidebarOrder, usePlaylists, type Playlist } from '../state/playlists'
import { settingsStore, useSettings } from '../state/settings'
import { useSession } from '../state/session'
import { Ib, Mark, MenuRow, Sym, cx, sx } from './kit'
import { flipTheme, useTheme } from './theme'

const REORDER_MIME = 'application/x-material-music-playlist-order'
const ROW = 'width: 100%; height: 48px; padding: 0 16px; border-radius: 24px; font-size: 16px; text-align: left; display: flex; align-items: center; gap: 16px'

export const PLACES: { key: RouteKey; label: string; icon: string }[] = [
  { key: 'home', label: 'Home', icon: 'home' },
  { key: 'library', label: 'Library', icon: 'library_music' },
  { key: 'new', label: 'Releases', icon: 'album' },
  { key: 'concerts', label: 'Concerts', icon: 'confirmation_number' },
]

const Row = ({ icon, children, end, onClick, title, current }: { icon: string; children: ReactNode; end?: ReactNode; onClick: () => void; title?: string; current?: boolean }) => (
  <button type="button" className="nv" onClick={onClick} title={title} aria-current={current ? 'page' : undefined} style={sx(ROW)}>
    <Sym name={icon} />
    <span style={sx('flex: 1; white-space: nowrap')}>{children}</span>
    {end}
  </button>
)

export function useWho() {
  const { account } = useSession()
  const { data } = useLibrary()
  const name = (account?.name || account?.email || 'You').trim().split(/\s+/)[0]
  return { name, initial: name[0]!.toUpperCase(), songs: data ? Object.keys(data.tracks).length : 0 }
}
export const songCount = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'song' : 'songs'}`

export function Sidebar({ active, activePlaylist, badges }: { active: RouteKey; activePlaylist: string | null; badges: Partial<Record<RouteKey, number>> }) {
  const { rail } = useSettings()
  const at = activePlaylist ? -1 : PLACES.findIndex((p) => p.key === active)
  const last = useRef(0)
  if (at >= 0) last.current = at
  return (
    <aside aria-label="Navigation" className={cx('side', rail && 'rail')} style={sx('flex: none; padding: 16px 12px 12px; background: var(--side); display: flex; flex-direction: column')}>
      <div className="shead" style={sx('height: 48px; padding: 0 4px 0 16px; margin-bottom: 12px; display: flex; align-items: center')}>
        <span className="x" style={sx('flex: 1; min-width: 0; font-size: 22px; white-space: nowrap; display: flex; align-items: center; gap: 14px; margin-left: -2px')}>
          <Mark size={28} />
          Material Music
        </span>
        <Ib label={rail ? 'Show menu' : 'Hide menu'} icon={rail ? 'left_panel_open' : 'left_panel_close'} onClick={() => settingsStore.set('rail', !rail)} />
      </div>
      <nav aria-label="Main" style={{ position: 'relative' }}>
        <span className="ind" style={{ transform: `translateY(${last.current * 52}px)`, opacity: at >= 0 ? 1 : 0 }} />
        {PLACES.map((p) => (
          <Row
            key={p.key}
            icon={p.key === active && p.key === 'home' ? 'home-fill' : p.icon}
            title={rail ? p.label : undefined}
            current={p.key === active}
            onClick={() => (window.location.hash === href(p.key) ? document.getElementById('main')?.scrollTo({ top: 0, behavior: 'smooth' }) : go(href(p.key)))}
            end={
              badges[p.key] ? (
                <span className="x" style={{ color: 'var(--blue)' }}>
                  {badges[p.key]}
                </span>
              ) : null
            }
          >
            {p.label}
          </Row>
        ))}
      </nav>
      <div className="xl">
        <h2 style={sx('margin: 0; font-size: 15px; font-weight: 400; color: var(--q); padding: 24px 16px 8px')}>Playlists</h2>
      </div>
      <Playlists active={activePlaylist} />
      <Who />
    </aside>
  )
}

function Playlists({ active }: { active: string | null }) {
  const { list } = usePlaylists()
  const toast = useToast()
  const ordered = sidebarOrder(list)
  const [naming, setNaming] = useState(false)
  const [drag, setDrag] = useState<string | null>(null)
  const [drop, setDrop] = useState<number | null>(null)
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const name = new FormData(e.currentTarget).get('name')?.toString().trim()
    setNaming(false)
    if (name) createPlaylist(toast, name, [], true)
  }
  const end = () => {
    setDrag(null)
    setDrop(null)
  }
  return (
    <div className="list" style={sx('flex: 1; min-height: 0; overflow-y: auto')}>
      <Row icon="add" onClick={() => setNaming((v) => !v)}>
        New playlist
      </Row>
      {naming && (
        <form className="pill in" onSubmit={save} style={sx('height: 48px; padding: 0 16px; border-radius: 24px; display: flex; align-items: center')}>
          <label className="vh" htmlFor="pln">
            Playlist name
          </label>
          <input
            id="pln"
            name="name"
            className="nameit"
            autoFocus
            autoComplete="off"
            placeholder="Name it, then press Enter"
            onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setNaming(false))}
            style={sx('width: 100%; border: 0; outline: 0; background: none; color: inherit; font: inherit; font-size: 16px')}
          />
        </form>
      )}
      <Row icon="wand_stars" onClick={() => actions.smartPlaylist()}>
        New smart playlist
      </Row>
      {ordered.map((p, i) => (
        <PlaylistRow
          key={p.id}
          p={p}
          on={p.id === active}
          held={drag === p.id}
          mark={drag && drop === i ? 'before' : drag && drop === i + 1 && i === ordered.length - 1 ? 'after' : null}
          onStart={() => setDrag(p.id)}
          onOver={(before) => {
            const index = p.id === LIKED_ID ? 1 : before ? i : i + 1
            if (drop !== index) setDrop(index)
          }}
          onDrop={() => {
            if (!drag || drop === null) return
            const from = ordered.findIndex((x) => x.id === drag)
            playlistsStore.moveInSidebar(drag, drop > from ? drop - 1 : drop)
            end()
          }}
          onEnd={end}
        />
      ))}
    </div>
  )
}

function PlaylistRow({ p, on, held, mark, onStart, onOver, onDrop, onEnd }: { p: Playlist; on: boolean; held: boolean; mark: 'before' | 'after' | null; onStart: () => void; onOver: (before: boolean) => void; onDrop: () => void; onEnd: () => void }) {
  const { data } = useLibrary()
  const toast = useToast()
  const [over, setOver] = useState(false)
  const liked = p.id === LIKED_ID
  const count = data ? playlistInfo(data, p).ids.length : 0
  const accepts = (e: DragEvent) => !p.smart && e.dataTransfer.types.includes(DRAG_MIME)
  return (
    <button
      type="button"
      className={cx('nv', on && 'sel', over && 'mm-drop', mark && `mm-mark-${mark}`)}
      aria-label={`${p.name}, playlist`}
      aria-current={on ? 'page' : undefined}
      onClick={() => go(playlistHref(p.id))}
      onContextMenu={(e) => actions.menu({ kind: 'playlist', playlistId: p.id }, e)}
      draggable={!liked}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData(REORDER_MIME, p.id)
        e.dataTransfer.setData('text/plain', p.name)
        onStart()
      }}
      onDragEnd={onEnd}
      onDragEnter={(e) => accepts(e) && setOver(true)}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(REORDER_MIME)) {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'move'
          const r = e.currentTarget.getBoundingClientRect()
          onOver(e.clientY < r.top + r.height / 2)
        } else if (accepts(e)) {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'copy'
          if (!over) setOver(true)
        }
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
      onDrop={(e) => {
        setOver(false)
        if (e.dataTransfer.types.includes(REORDER_MIME)) {
          e.preventDefault()
          return onDrop()
        }
        const ids = draggedTracks(e)
        if (!ids) return
        e.preventDefault()
        document.documentElement.removeAttribute('data-dragging-tracks')
        addToPlaylist(toast, p.id, ids)
      }}
      style={sx('width: 100%; min-height: 48px; padding: 5px 16px; border-radius: 24px; font-size: 16px; line-height: 1.25; text-align: left; display: flex; align-items: center; gap: 16px', held ? { opacity: 0.4 } : undefined)}
    >
      <Sym name={liked ? 'favorite' : p.smart ? 'wand_stars' : 'queue_music'} />
      <span style={sx('flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis')}>{p.name}</span>
      <span className="x" style={sx('color: var(--q); font-size: 14px')}>
        {count.toLocaleString('en-US')}
      </span>
    </button>
  )
}

function Who() {
  const { name, initial, songs } = useWho()
  const theme = useTheme()
  const { account } = useNowPlayingUi()
  return (
    <div style={sx('margin-top: 8px; padding: 0 4px 0 12px; height: 56px; display: flex; align-items: center; gap: 14px')}>
      <button
        type="button"
        className="chip"
        data-account
        onClick={() => nowPlayingStore.setAccount(!account)}
        aria-expanded={account}
        aria-label="Account"
        style={sx('min-height: 0; padding: 0; justify-content: center; flex: none; width: 40px; height: 40px; border-radius: 20px; background: var(--circle); color: var(--on); font-size: 17px')}
      >
        {initial}
      </button>
      <span className="x" style={sx('flex: 1; line-height: 1.25; white-space: nowrap')}>
        {name}
        <br />
        <span style={sx('color: var(--q); font-size: 14px')}>{songCount(songs)}</span>
      </span>
      <span className="x">
        <Ib label="Switch light and dark" icon="contrast" data-fx="half" onClick={() => flipTheme(theme)} />
      </span>
    </div>
  )
}

/** The account popup over the sidebar's foot. */
export function AccountPop() {
  const { account } = useNowPlayingUi()
  useEffect(() => {
    if (!account) return
    const away = (e: MouseEvent) => !(e.target as Element).closest('[data-account]') && nowPlayingStore.setAccount(false)
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [account])
  if (!account) return null
  const to = (key: RouteKey) => () => {
    nowPlayingStore.setAccount(false)
    go(href(key))
  }
  return (
    <div data-account className="pill pop" role="menu" aria-label="Account" style={sx('position: absolute; z-index: 6; left: 12px; bottom: 80px; width: 300px; padding: 8px; border-radius: 32px; transform-origin: 28px 100%')}>
      <MenuRow icon="healing" onClick={to('health')}>
        Library health
      </MenuRow>
      <MenuRow icon="settings" onClick={to('settings')}>
        Settings
      </MenuRow>
    </div>
  )
}

/** The initial in a circle (first-run screens). */
export function Avatar({ size }: { size: number }) {
  const { initial } = useWho()
  return <span style={{ width: size, height: size, borderRadius: '50%', background: 'var(--circle)', color: 'var(--on)', display: 'grid', placeItems: 'center', fontSize: size * 0.44, flex: 'none' }}>{initial}</span>
}
