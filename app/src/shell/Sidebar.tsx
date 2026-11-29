/**
 * Desktop sidebar (DS Sidebar): the Sonnar mark and name, the four places (Home, Library, Releases,
 * Concerts), New playlist with New smart playlist beside it, then your playlists (Liked songs first).
 * Nothing is pinned. Each playlist row is a drop target for songs dragged from a list, can be dragged to
 * reorder, and opens its menu on right-click.
 */
import { useState, type DragEvent } from 'react'
import { Eq, useToast } from '../components/ui'
import { Icon } from '../design/icons'
import { SonnarMark } from '../components/Logo'
import { actions, DRAG_MIME, draggedTracks } from '../actions/actions'
import { addToPlaylist } from '../actions/ops'
import { useLibrary } from '../state/library'
import { playlistInfo } from '../state/playlistViews'
import { LIKED_ID, playlistsStore, sidebarOrder, usePlaylists, type Playlist } from '../state/playlists'
import { usePlayer } from '../state/player'
import { NAV, href, playlistHref, type RouteKey } from './routes'

const REORDER_MIME = 'application/x-pelagic-playlist-order'

export function Sidebar({ active, activePlaylist, badges }: { active: RouteKey; activePlaylist?: string | null; badges?: Partial<Record<RouteKey, string>> }) {
  return (
    <aside className="sn-sidebar">
      <div className="sn-sidebar-brand">
        <a href={href('home')} className="sn-sidebar-home" aria-label="Sonnar home">
          <SonnarMark size={28} />
          <span className="name">Sonnar</span>
        </a>
      </div>
      <nav className="sn-nav" aria-label="Main navigation">
        {NAV.map((n) => {
          const on = n.key === active
          return (
            <a key={n.key} href={href(n.key)} className={`sn-nav-item ${on ? 'is-active' : ''}`} aria-current={on ? 'page' : undefined}>
              <Icon name={n.icon} filled={on} />
              <span>{n.label}</span>
              {badges?.[n.key] && <span className="sn-nav-badge">{badges[n.key]}</span>}
            </a>
          )
        })}
      </nav>
      <div className="sn-sidebar-sep" />
      <div className="sn-side-new">
        <button type="button" className="sn-btn sn-btn--new" onClick={() => actions.newPlaylist([], '', true)}>
          <Icon name="add" />
          New playlist
        </button>
        <button type="button" className="sn-btn sn-btn--new sn-btn--newsmart" title="New smart playlist" aria-label="New smart playlist" onClick={() => actions.smartPlaylist()}>
          <Icon name="auto_awesome" filled />
        </button>
      </div>
      <SidebarPlaylists active={activePlaylist ?? null} />
    </aside>
  )
}

function SidebarPlaylists({ active }: { active: string | null }) {
  const { list } = usePlaylists()
  const ordered = sidebarOrder(list)
  const [drag, setDrag] = useState<string | null>(null)
  const [drop, setDrop] = useState<number | null>(null)
  const end = () => {
    setDrag(null)
    setDrop(null)
  }
  return (
    <div className="sn-sidebar-list sn-side-scroll" aria-label="Playlists">
      {ordered.map((p, i) => (
        <SidebarPlaylist
          key={p.id}
          p={p}
          on={p.id === active}
          dragging={drag === p.id}
          mark={drag && drop === i ? 'before' : drag && drop === i + 1 && i === ordered.length - 1 ? 'after' : null}
          onReorderStart={() => setDrag(p.id)}
          onReorderOver={(before) => {
            const index = p.id === LIKED_ID ? 1 : before ? i : i + 1
            if (drop !== index) setDrop(index)
          }}
          onReorderDrop={() => {
            if (!drag || drop === null) return
            const from = ordered.findIndex((x) => x.id === drag)
            playlistsStore.moveInSidebar(drag, drop > from ? drop - 1 : drop)
            end()
          }}
          onReorderEnd={end}
        />
      ))}
    </div>
  )
}

function SidebarPlaylist({
  p,
  on,
  dragging,
  mark,
  onReorderStart,
  onReorderOver,
  onReorderDrop,
  onReorderEnd,
}: {
  p: Playlist
  on: boolean
  dragging: boolean
  mark: 'before' | 'after' | null
  onReorderStart: () => void
  onReorderOver: (before: boolean) => void
  onReorderDrop: () => void
  onReorderEnd: () => void
}) {
  const { data } = useLibrary()
  const toast = useToast()
  const player = usePlayer()
  const [over, setOver] = useState(false)
  const count = data ? playlistInfo(data, p).ids.length : 0
  const current = player.context?.kind === 'playlist' && player.context.id === p.id
  const liked = p.id === LIKED_ID
  const kind = liked ? 'Auto playlist' : p.smart ? 'Smart playlist' : 'Playlist'
  const accepts = (e: DragEvent) => !p.smart && e.dataTransfer.types.includes(DRAG_MIME)
  return (
    <a
      href={playlistHref(p.id)}
      className={['sn-pin', current && 'is-playing', on && 'is-active', over && 'is-drop', dragging && 'is-dragging', mark && `is-mark-${mark}`].filter(Boolean).join(' ')}
      aria-current={on ? 'page' : undefined}
      draggable={!liked}
      onDragStart={(e) => {
        if (liked) return e.preventDefault()
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData(REORDER_MIME, p.id)
        e.dataTransfer.setData('text/plain', p.name)
        onReorderStart()
      }}
      onDragEnd={onReorderEnd}
      onContextMenu={(e) => actions.menu({ kind: 'playlist', playlistId: p.id }, e)}
      onDragEnter={(e) => accepts(e) && setOver(true)}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(REORDER_MIME)) {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'move'
          const r = e.currentTarget.getBoundingClientRect()
          onReorderOver(e.clientY < r.top + r.height / 2)
          return
        }
        if (!accepts(e)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
        if (!over) setOver(true)
      }}
      onDragLeave={(e) => {
        if (!(e.currentTarget as Node).contains(e.relatedTarget as Node)) setOver(false)
      }}
      onDrop={(e) => {
        setOver(false)
        if (e.dataTransfer.types.includes(REORDER_MIME)) {
          e.preventDefault()
          onReorderDrop()
          return
        }
        const ids = draggedTracks(e)
        if (!ids) return
        e.preventDefault()
        document.documentElement.removeAttribute('data-dragging-tracks')
        addToPlaylist(toast, p.id, ids)
      }}
    >
      <div className="t">
        <span>{p.name}</span>
        {current && player.playing && <Eq />}
      </div>
      <div className="s">
        {liked && <Icon name="favorite" filled />}
        {kind} • {count.toLocaleString('en-GB')} {count === 1 ? 'song' : 'songs'}
      </div>
    </a>
  )
}
