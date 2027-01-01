/**
 * The desktop sidebar: the five places, your playlists (Liked songs first, making a new one beside the title) and you.
 * It folds to a rail. A playlist takes songs dropped on it, can be dragged to a new place, and opens its
 * menu on right-click.
 */
import { useState, type DragEvent } from 'react'
import { useToast } from '../components/ui'
import { actions, DRAG_MIME, draggedTracks } from '../actions/actions'
import { addToPlaylist } from '../actions/ops'
import { go, href, playlistHref, type RouteKey } from '../shell/routes'
import { useLibrary } from '../state/library'
import { nowPlayingStore, useNowPlayingUi } from '../state/nowPlaying'
import { playlistInfo } from '../state/playlistViews'
import { LIKED_ID, playlistsStore, sidebarOrder, usePlaylists, type Playlist } from '../state/playlists'
import { settingsStore, useSettings } from '../state/settings'
import { useSession } from '../state/session'
import { Ib, Mark, MenuRow, Picture, Sym, cx, sx, Chip } from './kit'
import { playlistPic } from './pics'
import { flipTheme, useTheme } from './theme'
import { useOutside } from './outside'

const SMALL = { width: 40, height: 40, borderRadius: 20 }
const REORDER_MIME = 'application/x-material-music-playlist-order'
export const PLACES: { key: RouteKey; label: string; icon: string }[] = [
  { key: 'home', label: 'Home', icon: 'home' },
  { key: 'library', label: 'Library', icon: 'library_music' },
  { key: 'discovery', label: 'Discovery', icon: 'explore' },
  { key: 'new', label: 'Releases', icon: 'album' },
  { key: 'concerts', label: 'Concerts', icon: 'confirmation_number' },
]

export function useWho() {
  const { account } = useSession()
  const { data } = useLibrary()
  const name = (account?.name || account?.email || 'You').trim().split(/\s+/)[0]
  return { name, initial: name[0]!.toUpperCase(), songs: data ? Object.keys(data.tracks).length : 0 }
}
export const songCount = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'song' : 'songs'}`

export function Sidebar({ active, activePlaylist, badges }: MenuProps) {
  const { rail } = useSettings()
  return (
    <aside aria-label="Navigation" className={cx('side', rail && 'rail')} style={sx('flex: none; padding: 16px 14px 12px; background: var(--side); display: flex; flex-direction: column')}>
      <div className="shead" style={sx('height: 48px; padding: 0 4px 0 16px; margin-bottom: 20px; display: flex; align-items: center')}>
        <span className="x" style={sx('flex: 1; min-width: 0; font-size: 22px; font-weight: 500; white-space: nowrap; display: flex; align-items: center; gap: 14px; margin-left: -2px')}>
          <Mark size={28} />
          Material Music
        </span>
        <Ib label={rail ? 'Show menu' : 'Hide menu'} icon={rail ? 'left_panel_open' : 'left_panel_close'} onClick={() => settingsStore.set('rail', !rail)} />
      </div>
      <Places active={active} activePlaylist={activePlaylist} badges={badges} tips={rail} />
      <Playlists active={activePlaylist} />
      <Who />
    </aside>
  )
}

export interface MenuProps {
  active: RouteKey
  activePlaylist: string | null
  badges: Partial<Record<RouteKey, number>>
}

/** The five places, in the sidebar and in the top bar (TopMenu.tsx). `tips`: their names may not show. */
export function Places({ active, activePlaylist, badges, tips }: MenuProps & { tips?: boolean }) {
  const at = activePlaylist ? -1 : PLACES.findIndex((p) => p.key === active)
  return (
    <nav aria-label="Main">
      {PLACES.map((p, i) => (
        <button
          key={p.key}
          type="button"
          className="nv"
          data-fx="pop"
          title={tips ? p.label : undefined}
          aria-label={badges[p.key] ? `${p.label}, ${badges[p.key]} new` : p.label}
          aria-current={i === at ? 'page' : undefined}
          onClick={() => (window.location.hash === href(p.key) ? document.getElementById('main')?.scrollTo({ top: 0, behavior: 'smooth' }) : go(href(p.key)))}
        >
          <Sym name={i === at ? `${p.icon}-fill` : p.icon} />
          <span className="nvl">{p.label}</span>
          {badges[p.key] ? <b className="nvn">{badges[p.key]}</b> : null}
        </button>
      ))}
    </nav>
  )
}

/** Your playlists under their title. `onPick`: one was opened, or a new one started (the top bar closes its popup). */
export function Playlists({ active, onPick }: { active: string | null; onPick?: () => void }) {
  const { list } = usePlaylists()
  const ordered = sidebarOrder(list)
  const [drag, setDrag] = useState<string | null>(null)
  const [drop, setDrop] = useState<number | null>(null)
  const end = () => {
    setDrag(null)
    setDrop(null)
  }
  return (
    <>
      <div className="nvh">
        <h2>Playlists</h2>
        <Ib label="New playlist" icon="add" size={22} fx="turn" style={SMALL} onClick={() => (onPick?.(), actions.newPlaylist([], '', true))} />
        <Ib label="New smart playlist" icon="wand_stars" size={22} style={SMALL} onClick={() => (onPick?.(), actions.smartPlaylist())} />
      </div>
      <div className="list" style={sx('flex: 1; min-height: 0; overflow-y: auto')}>
      {ordered.map((p, i) => (
        <PlaylistRow
          key={p.id}
          p={p}
          on={p.id === active}
          held={drag === p.id}
          onPick={onPick}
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
    </>
  )
}

/** Songs dragged onto a playlist: what its button needs to take them. */
function useSongDrop(p: Playlist) {
  const toast = useToast()
  const [over, setOver] = useState(false)
  const accepts = (e: DragEvent) => !p.smart && e.dataTransfer.types.includes(DRAG_MIME)
  return {
    over,
    enter: (e: DragEvent) => accepts(e) && setOver(true),
    hold: (e: DragEvent) => {
      if (!accepts(e)) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
      if (!over) setOver(true)
    },
    leave: (e: DragEvent) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false),
    take: (e: DragEvent) => {
      setOver(false)
      const ids = draggedTracks(e)
      if (!ids) return
      e.preventDefault()
      document.documentElement.removeAttribute('data-dragging-tracks')
      addToPlaylist(toast, p.id, ids)
    },
  }
}

function PlaylistRow({ p, on, held, mark, onStart, onOver, onDrop, onEnd, onPick }: { p: Playlist; on: boolean; held: boolean; onPick?: () => void; mark: 'before' | 'after' | null; onStart: () => void; onOver: (before: boolean) => void; onDrop: () => void; onEnd: () => void }) {
  const { data } = useLibrary()
  const d = useSongDrop(p)
  const liked = p.id === LIKED_ID
  const count = data ? playlistInfo(data, p).ids.length : 0
  return (
    <button
      type="button"
      className={cx('nv', liked && 'nv-liked', !p.smart && 'mm-take', d.over && 'mm-drop', mark && `mm-mark-${mark}`)}
      aria-label={`${p.name}, ${p.smart ? 'smart playlist' : 'playlist'}`}
      aria-current={on ? 'page' : undefined}
      onClick={() => (onPick?.(), go(playlistHref(p.id)))}
      onContextMenu={(e) => actions.menu({ kind: 'playlist', playlistId: p.id }, e)}
      draggable={!liked}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData(REORDER_MIME, p.id)
        e.dataTransfer.setData('text/plain', p.name)
        onStart()
      }}
      onDragEnd={onEnd}
      onDragEnter={d.enter}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(REORDER_MIME)) return d.hold(e)
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        const r = e.currentTarget.getBoundingClientRect()
        // side by side in the top bar's popup, one under the other in the sidebar
        const across = getComputedStyle(e.currentTarget.parentElement!).gridTemplateColumns.includes(' ')
        onOver(across ? e.clientX < r.left + r.width / 2 : e.clientY < r.top + r.height / 2)
      }}
      onDragLeave={d.leave}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes(REORDER_MIME)) return d.take(e)
        e.preventDefault()
        onDrop()
      }}
      style={sx('width: 100%; height: 48px; padding: 0 16px 0 12px; border-radius: 24px; font-size: 16px; line-height: 1.25; text-align: left; display: flex; align-items: center; gap: 12px', held ? { opacity: 0.4 } : undefined)}
    >
      <span className="npc">
        {liked || !data ? <Sym name={liked ? 'favorite-fill' : 'queue_music'} /> : <Picture pic={{ ...playlistPic(data, p), icon: 'queue_music' }} r="11px" />}
        {p.smart && (
          <i>
            <Sym name="wand_stars-fill" size={13} />
          </i>
        )}
      </span>
      {!p.smart && <Sym name="playlist_add" className="mm-add" />}
      <span style={sx('flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis')}>{p.name}</span>
      <span className="x nvc">{count.toLocaleString('en-US')}</span>
    </button>
  )
}

/** You: opens the account popup. */
export function AccountButton() {
  const { initial } = useWho()
  const { account } = useNowPlayingUi()
  return (
    <Chip
      data-account
      onClick={() => nowPlayingStore.setAccount(!account)}
      aria-expanded={account}
      aria-label="Account"
      style={sx('min-height: 0; padding: 0; justify-content: center; flex: none; width: 40px; height: 40px; border-radius: 20px; background: var(--circle); color: var(--on); font-size: 17px')}
    >
      {initial}
    </Chip>
  )
}

export function ThemeButton() {
  const theme = useTheme()
  return <Ib label="Switch light and dark" icon="contrast" data-fx="half" onClick={() => flipTheme(theme)} />
}

function Who() {
  const { name, songs } = useWho()
  return (
    <div style={sx('margin-top: 8px; padding: 0 4px 0 8px; height: 56px; display: flex; align-items: center; gap: 14px')}>
      <AccountButton />
      <span className="x" style={sx('flex: 1; line-height: 1.25; white-space: nowrap')}>
        {name}
        <br />
        <span style={sx('color: var(--q); font-size: 14px')}>{songCount(songs)}</span>
      </span>
      <span className="x">
        <ThemeButton />
      </span>
    </div>
  )
}

/** The account popup: over the sidebar's foot, or under the button in the top bar. */
export function AccountPop() {
  const { account } = useNowPlayingUi()
  useOutside(account, (el) => !!el.closest('[data-account]'), () => nowPlayingStore.setAccount(false))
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
