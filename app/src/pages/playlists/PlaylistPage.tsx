/**
 * Playlist, smart playlist and Liked songs (Nov 2026 list redesign, canvas "Playlist page" /
 * "Smart playlist" / "Liked songs"):
 *
 *   ← Library › Playlists
 *   [220 cover]  PLAYLIST · BY YOU · EDITED 2 DAYS AGO
 *                Heavy water (double-click = edit) · description
 *                42 SONGS · 2 H 51 MIN · 38 OFFLINE · (smart) rules as chips
 *   [▶ Play] [⤮ Shuffle] [Edit] ⋮                                 Available offline (Android) · sorted by
 *   (Liked) Newest · Plays · A–Z                                                       [Search liked]
 *   # [cover] Title / artist · album · added · ♥ · 6:59 · ⋮
 *
 * Rows: double-click (tap on the phone) plays the playlist from there, right-click / ⋮ = track menu
 * with "Remove from …", drag to reorder (desktop: the whole row, which can also be dropped on a
 * sidebar playlist; phone: the grip). Songs that left the library stay as dimmed rows with ✕ until
 * removed. Liked songs is one flat list, newest first (LikedList).
 */
import { useEffect, useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { IconButton, Button, Chip, Dropdown, Empty, StickyTitle, useToast } from '../../components/ui'
import { useAmbience } from '../../state/ambience'
import { LikeButton } from '../../components/LikeButton'
import { Icon } from '../../design/icons'
import { useCover } from '../../lib/covers'
import { actions, DRAG_MIME } from '../../actions/actions'
import { playPlaylist, removeFromPlaylist } from '../../actions/ops'
import { albumHref } from '../../shell/routes'
import { downloadsStore, playlistOffline, useDownloads } from '../../state/downloads'
import { useLibrary, type Catalogue } from '../../state/library'
import { playerStore } from '../../state/player'
import { fmtAgo, playlistInfo, type PlaylistRow } from '../../state/playlistViews'
import { LIKED_ID, playlistsStore, usePlaylists, type Playlist } from '../../state/playlists'
import { useLikedIndex } from '../../state/likes'
import { focusLibrarySearch } from '../../state/search'
import { describeRule, describeSort } from '../../state/smart'
import { useIsPhone } from '../../state/viewport'
import { softDate } from '../../state/views'
import { ListHead, RowCover, SongRow } from '../../components/list/SongList'
import { fmtClock, playsLabel, usePlayCounts, type ListSong } from '../../components/list/listUtils'
import { LikedList, type LikedSort } from './LikedList'
import { PlaylistCover } from './PlaylistCover'
import { useContextState, useNowPlaying } from '../library/playback'
import { ArtistLinks } from '../../components/ArtistPicker'

const ENTRY_MIME = 'application/x-pelagic-entry'

export function PlaylistPage({ id }: { id: string }) {
  const { data } = useLibrary()
  const { byId, loaded } = usePlaylists()
  const p = byId.get(id)
  if (!data) return null
  if (!p)
    return (
      <div className="sn-pl-missing">{loaded && <Empty icon="queue_music" title="This playlist isn’t here" body="It may have been deleted on another device." />}</div>
    )
  return <PlaylistView c={data} p={p} />
}

const LIKED_SORTS: { k: LikedSort; label: string }[] = [
  { k: 'newest', label: 'Recent' },
  { k: 'plays', label: 'Plays' },
  { k: 'az', label: 'A–Z' },
]

function PlaylistView({ c, p }: { c: Catalogue; p: Playlist }) {
  const info = playlistInfo(c, p)
  const ctx = useContextState('playlist', p.id)
  const now = useNowPlaying()
  const dl = useDownloads()
  const phone = useIsPhone()
  const toast = useToast()
  const counts = usePlayCounts()
  const off = dl.available ? playlistOffline(dl, c, p) : null
  const [likedSort, setLikedSort] = useState<LikedSort>('newest')
  const [likedQuery, setLikedQuery] = useState('')

  // a song whose id changed after a tag edit was found again: remember its new id
  useEffect(() => {
    for (const r of info.rows) if (r.relinked && r.track) playlistsStore.relink(p.id, r.entry.entryId, r.track)
  }, [info, p.id])

  const context = { kind: 'playlist' as const, id: p.id, label: p.name }
  const onPlay = () => (ctx.active ? playerStore.toggle() : playPlaylist(p.id))
  const playRow = (row: PlaylistRow) => {
    if (!row.track) return
    if (ctx.active && ctx.currentId === row.track.id) return playerStore.toggle()
    // the queue follows what's on screen: the playlist's order, or the sort / filter being shown
    const ids = shownRows === info.rows ? info.ids : shownRows.flatMap((r) => (r.track ? [r.track.id] : []))
    playerStore.playQueue(ids, Math.max(0, ids.indexOf(row.track.id)), context)
  }

  const smart = p.smart ?? null
  const liked = p.id === LIKED_ID
  const n = info.ids.length
  const firstCover = info.rows.find((r) => r.track)?.track
  useAmbience(useCover(p.cover || p.id === LIKED_ID ? null : firstCover ? c.albums[firstCover.albumId]?.cover : null))

  const songs: ListSong[] = info.rows.filter((r) => r.track).map((r) => ({ id: r.track!.id, len: r.track!.duration || 0 }))
  const current = ctx.active && ctx.currentId ? songs.findIndex((x) => x.id === ctx.currentId) : -1
  const currentRow = ctx.active && ctx.currentId ? info.rows.findIndex((r) => r.track?.id === ctx.currentId) : -1
  const fmtHM = (sec: number) => {
    const m = Math.round(sec / 60)
    return m >= 60 ? `${Math.floor(m / 60)} hr ${m % 60} min` : `${m} minutes`
  }
  const kicker = liked ? 'Auto playlist · songs you like' : smart ? 'Smart playlist · updates itself' : `Playlist · by you · edited ${softDate(fmtAgo(p.updatedAt)).toLowerCase()}`
  const stats = [`${n} ${n === 1 ? 'song' : 'songs'}`, info.seconds ? fmtHM(info.seconds) : null, off && off.done ? `${off.done} offline` : null].filter(Boolean).join(' • ')
  const title = liked ? 'Liked songs' : p.name
  const onEdit = smart ? () => actions.smartPlaylist(p.id) : () => actions.editPlaylist(p.id)

  const [query, setQuery] = useState('')
  // DS PlaylistTracks: a playlist's own order, or sorted for viewing (dragging only works in its own order)
  const [order, setOrder] = useState<PlOrder>('custom')
  const q = query.trim().toLowerCase()
  const filtered = q ? info.rows.filter((r) => `${r.track?.title ?? r.entry.title} ${r.track?.artist ?? r.entry.artist} ${r.track ? (c.albums[r.track.albumId]?.title ?? '') : ''}`.toLowerCase().includes(q)) : info.rows
  const shownRows = order === 'custom' || smart || liked ? filtered : sortRows(c, filtered, order)

  const actionsRow = (
    <>
      {off && n > 0 && (
        <IconButton
          icon={off.wanted ? 'download_done' : 'download'}
          label={off.wanted ? 'Remove download' : 'Download'}
          variant="filled"
          pressed={off.wanted}
          onClick={() => (off.wanted ? downloadsStore.removePlaylist(p.id) : downloadsStore.pin('playlist', p.id))}
        />
      )}
      {!liked && <IconButton icon={smart ? 'tune' : 'edit'} label={smart ? 'Edit rules' : 'Edit details'} variant="filled" onClick={onEdit} />}
      <IconButton icon={ctx.playing ? 'pause' : 'play_arrow'} label={ctx.playing ? 'Pause' : 'Play'} variant="play-lg" disabled={!n} onClick={onPlay} />
      <IconButton icon="shuffle" label="Shuffle" variant="filled" disabled={!n} onClick={() => playPlaylist(p.id, { shuffle: true })} />
      <IconButton icon="more_vert" label="More" variant="filled" more onClick={(e) => actions.menu({ kind: 'playlist', playlistId: p.id }, e.currentTarget)} />
    </>
  )

  const header = (
    <div className="sn-header sn-header--side sn-pl-header">
      <PlaylistCover playlist={p} className="sn-art--header" />
      <div className="sn-header-text">
        <div className="sn-header-id">
          <span className="sn-pl-kicker">{kicker}</span>
          <h1 className="sn-header-title" onDoubleClick={liked ? undefined : onEdit}>
            {title}
          </h1>
          {p.description && !liked && <p className="sn-pl-desc">{p.description}</p>}
          <div className="sn-header-meta">{n ? stats : 'No songs yet'}</div>
          {smart && (
            <div className="sn-pl-rules">
              {smart.rules.length === 0 && <span className="sn-pl-rule">Your whole library</span>}
              {smart.rules.map((r) => (
                <span key={r.id} className="sn-pl-rule">
                  {describeRule(r)}
                </span>
              ))}
              <span className="sn-pl-rule">
                {smart.limit ? `${smart.limit} songs · ` : ''}
                {describeSort(smart.sort)}
              </span>
            </div>
          )}
        </div>
        <div className="sn-header-actions is-center">{actionsRow}</div>
      </div>
    </div>
  )

  const empty =
    info.rows.length === 0 ? (
      <div className="sn-pl-empty">
        <div className="sn-drop-tile">
          <Icon name={smart ? 'auto_awesome' : liked ? 'favorite' : 'playlist_add'} />
        </div>
        <h2>{smart ? 'Nothing matches yet' : liked ? 'No liked songs yet' : 'This playlist is empty'}</h2>
        <p>
          {smart
            ? 'The list fills itself as you add music and listen. Loosen the rules to see more now.'
            : liked
              ? 'Tap the heart on any song, or in the player, and it lands here.'
              : 'Search your library and add songs, or drag songs here from any list.'}
        </p>
        <div className="acts">
          {smart ? (
            <Button variant="primary" icon="tune" onClick={() => actions.smartPlaylist(p.id)}>
              Edit rules
            </Button>
          ) : (
            <Button variant="primary" icon="search" onClick={focusLibrarySearch}>
              Find songs
            </Button>
          )}
          {!smart && !liked && (
            <Button variant="outlined" icon="edit" onClick={onEdit}>
              Edit details
            </Button>
          )}
        </div>
      </div>
    ) : null

  const tools = info.rows.length > 0 && (
    <div className="sn-pl-tools">
      <label className="sn-search sn-pl-find">
        <Icon name="search" />
        <input type="search" value={query} placeholder={liked ? 'Search liked songs' : 'Find in playlist'} aria-label="Find in playlist" onChange={(e) => setQuery(e.target.value)} />
        {query && <IconButton icon="close" label="Clear" size="sm" onClick={() => setQuery('')} />}
      </label>
      {liked && (
        <div className="sn-chips">
          {LIKED_SORTS.map(({ k, label }) => (
            <Chip key={k} selected={likedSort === k} onClick={() => setLikedSort(k)}>
              {label}
            </Chip>
          ))}
        </div>
      )}
      {!liked && !smart && <Dropdown compact icon="sort" title="Sort by" label="Sort by" value={order} options={PL_ORDERS} onChange={setOrder} />}
      {!liked && !smart && !q && order === 'custom' && !phone && (
        <span className="sn-pl-hint">
          <Icon name="drag_indicator" />
          Drag to reorder
        </span>
      )}
    </div>
  )

  const list = liked ? (
    <LikedList c={c} rows={info.rows} counts={counts} nowId={now.id} playing={now.playing} phone={phone} sort={likedSort} query={query} onPlayIds={(ids, start) => playerStore.playQueue(ids, start, context)} />
  ) : (
    <Table c={c} p={p} fixed={!!q || order !== 'custom'} rows={shownRows} counts={counts} nowId={now.id} playing={now.playing} currentRow={q ? -1 : currentRow} onPlay={playRow} onRemove={(r) => removeFromPlaylist(toast, p.id, [r.entry.entryId])} phone={phone} />
  )
  void setLikedQuery
  void likedQuery
  void current

  const main = (
    <>
      {empty ?? (
        <div className={`sn-pl-tracks ${phone ? 'is-phone' : ''}`}>
          {tools}
          {list}
        </div>
      )}
    </>
  )

  return phone ? (
    <>
      <StickyTitle title={title} sub={n ? stats : 'No songs yet'}>
        <IconButton icon={ctx.playing ? 'pause' : 'play_arrow'} label="Play" variant="play" disabled={!n} onClick={onPlay} />
      </StickyTitle>
      {header}
      {main}
    </>
  ) : (
    <div className="sn-album sn-pl-page">
      <div className="sn-album-side">{header}</div>
      <div className="sn-album-main">{main}</div>
    </div>
  )
}

/* ── Table ──────────────────────────────────────────── */

interface Drag {
  entryId: string
  from: number
  over: number | null
  after: boolean
}

function Table({
  c,
  p,
  fixed,
  rows,
  nowId,
  playing,
  currentRow,
  onPlay,
  onRemove,
  phone,
  counts,
}: {
  c: Catalogue
  p: Playlist
  /** filtered: no reordering */
  fixed?: boolean
  rows: PlaylistRow[]
  counts: Map<string, number>
  nowId: string | null
  playing: boolean
  /** the row playing from this playlist, or -1 */
  currentRow: number
  onPlay: (r: PlaylistRow, i: number) => void
  onRemove: (r: PlaylistRow) => void
  phone: boolean
}) {
  const [drag, setDragState] = useState<Drag | null>(null)
  const likedIx = useLikedIndex()
  const dragRef = useRef<Drag | null>(null)
  /** state for rendering, ref for the event handlers (they run before a re-render) */
  const setDrag = (d: Drag | null) => {
    dragRef.current = d
    setDragState(d)
  }

  const drop = (d: Drag | null) => {
    setDrag(null)
    if (!d || d.over === null) return
    let to = d.over + (d.after ? 1 : 0)
    if (d.from < to) to--
    if (to !== d.from) playlistsStore.moveEntry(p.id, d.entryId, to)
  }

  /* desktop: HTML drag and drop on the whole row (also carries the track to the sidebar) */
  const onDragStart = (r: PlaylistRow, i: number) => (e: DragEvent) => {
    e.dataTransfer.effectAllowed = 'copyMove'
    e.dataTransfer.setData(ENTRY_MIME, r.entry.entryId)
    if (r.track) e.dataTransfer.setData(DRAG_MIME, JSON.stringify([r.track.id]))
    e.dataTransfer.setData('text/plain', r.track ? `${r.track.title} · ${r.track.artist}` : r.entry.title)
    document.documentElement.setAttribute('data-dragging-tracks', '')
    setDrag({ entryId: r.entry.entryId, from: i, over: null, after: false })
  }
  const onDragOver = (i: number) => (e: DragEvent) => {
    if (!dragRef.current || !e.dataTransfer.types.includes(ENTRY_MIME)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const after = e.clientY > box.top + box.height / 2
    const d = dragRef.current
    if (d.over !== i || d.after !== after) setDrag({ ...d, over: i, after })
  }
  const onDragEnd = () => {
    document.documentElement.removeAttribute('data-dragging-tracks')
    setDrag(null)
  }

  /* phone: drag from the grip (pointer events), auto-scroll near the edges */
  const onGripDown = (r: PlaylistRow, i: number) => (e: ReactPointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const start: Drag = { entryId: r.entry.entryId, from: i, over: i, after: false }
    setDrag(start)
    const main = document.getElementById('main')
    let raf = 0
    let lastY = e.clientY
    const tick = () => {
      raf = 0
      if (!main) return
      const edge = 90
      const bottomEdge = window.innerHeight - 220
      const v = lastY < edge ? -(edge - lastY) / 6 : lastY > bottomEdge ? (lastY - bottomEdge) / 6 : 0
      if (v) {
        main.scrollTop += v
        raf = requestAnimationFrame(tick)
      }
    }
    const move = (ev: PointerEvent) => {
      lastY = ev.clientY
      const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('.sn-track[data-i]')
      if (el) {
        const box = el.getBoundingClientRect()
        const over = Number(el.dataset.i)
        const after = ev.clientY > box.top + box.height / 2
        const d = dragRef.current
        if (d && (d.over !== over || d.after !== after)) setDrag({ ...d, over, after })
      }
      if (!raf) raf = requestAnimationFrame(tick)
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      cancelAnimationFrame(raf)
      drop(dragRef.current)
    }
    const cancel = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      cancelAnimationFrame(raf)
      setDrag(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
  }

  return (
    <div
      className={`sn-tracklist ${drag ? 'is-dragging' : ''}`}
      role="list"
      onDragOver={(e) => drag && e.preventDefault()}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes(ENTRY_MIME)) return
        e.preventDefault()
        drop(dragRef.current)
      }}
    >
      {!phone && <ListHead grip={!(fixed || p.smart || p.id === LIKED_ID)} num colA="Album" colB={p.smart ? 'Plays' : 'Added'} />}
      {rows.map((r, i) => (
        <Row
          key={r.entry.entryId}
          c={c}
          p={p}
          r={r}
          i={i}
          current={!!r.track && nowId === r.track.id}
          plays={r.track ? (counts.get(r.track.id) ?? 0) : 0}
          liked={!!r.track && likedIx.ids.has(r.track.id)}
          playing={playing}
          played={currentRow >= 0 && i < currentRow}
          dropLine={drag && drag.over === i && drag.from !== i ? (drag.after ? 'after' : 'before') : null}
          dragging={drag?.from === i}
          phone={phone}
          onPlay={() => onPlay(r, i)}
          onRemove={() => onRemove(r)}
          fixed={!!fixed}
          dragProps={
            fixed || p.smart || p.id === LIKED_ID
              ? // smart rows / Liked songs (newest first) can't be reordered; they still drag onto a sidebar playlist
                phone
                ? null
                : { draggable: true, onDragStart: onDragStart(r, i), onDragOver: () => {}, onDragEnd }
              : phone
                ? null
                : { draggable: true, onDragStart: onDragStart(r, i), onDragOver: onDragOver(i), onDragEnd }
          }
          onGripDown={onGripDown(r, i)}
        />
      ))}
    </div>
  )
}

function Row({
  c,
  p,
  r,
  i,
  current,
  plays,
  liked,
  playing,
  played,
  dropLine,
  dragging,
  phone,
  onPlay,
  onRemove,
  fixed,
  dragProps,
  onGripDown,
}: {
  c: Catalogue
  p: Playlist
  r: PlaylistRow
  i: number
  current: boolean
  plays: number
  liked: boolean
  playing: boolean
  played: boolean
  dropLine: 'before' | 'after' | null
  dragging: boolean
  phone: boolean
  onPlay: () => void
  onRemove: () => void
  fixed: boolean
  dragProps: { draggable: boolean; onDragStart: (e: DragEvent) => void; onDragOver: (e: DragEvent) => void; onDragEnd: () => void } | null
  onGripDown: (e: ReactPointerEvent) => void
}) {
  const t = r.track
  const album = t ? c.albums[t.albumId] : undefined
  const target = t ? (p.smart ? ({ kind: 'track', trackId: t.id } as const) : ({ kind: 'track', trackId: t.id, playlistId: p.id, entryId: r.entry.entryId } as const)) : null
  const missing = !t
  const reorder = !p.smart && p.id !== LIKED_ID
  const artist = t ? (
    <ArtistLinks track={t} />
  ) : (
    r.entry.artist
  )
  const albumLink = album ? (
    <a href={albumHref(album.id)} draggable={false}>
      {album.title}
    </a>
  ) : null
  return (
    <SongRow
      phone={phone}
      numbered
      n={String(i + 1)}
      art={<RowCover fileId={album?.cover} />}
      title={t?.title ?? r.entry.title}
      sub={
        missing ? (
          `${r.entry.artist} · not in your library`
        ) : phone ? (
          <>
            {artist}
            {album ? ' · ' : ''}
            {albumLink}
          </>
        ) : (
          artist
        )
      }
      liked={liked}
      colA={missing ? 'Not in your library' : albumLink}
      colB={p.smart ? playsLabel(plays) : softAdded(r.entry.addedAt)}
      like={t ? <LikeButton trackId={t.id} size="xs" hover /> : null}
      time={missing ? '' : t.duration ? fmtClock(t.duration) : '—'}
      current={current}
      playing={playing}
      played={played}
      dim={missing}
      onPlay={t ? onPlay : undefined}
      onMore={target ? (e) => actions.menu(target, e) : undefined}
      phoneTarget={target ?? undefined}
      onSwipeRemove={!p.smart ? onRemove : undefined}
      end={missing ? <IconButton icon="x" label="Remove from playlist" size="sm" onClick={(e) => (e.stopPropagation(), onRemove())} /> : undefined}
      grip={
        !reorder || fixed ? undefined : phone ? (
          <span className="sn-pl-grip" aria-label="Drag to reorder" role="button" tabIndex={-1} onPointerDown={onGripDown}>
            <Icon name="drag_indicator" />
          </span>
        ) : (
          <Icon name="drag_indicator" />
        )
      }
      className={[dragging && 'is-dragging', dropLine && `is-drop-${dropLine}`].filter(Boolean).join(' ')}
      rowProps={{ ...(dragProps ?? {}), 'data-i': i }}
    />
  )
}

/** "2 days ago" / "12 Mar" for the Added column. */
function softAdded(iso: string): string {
  return iso ? softDate(fmtAgo(iso)) : ''
}

type PlOrder = 'custom' | 'added' | 'title' | 'artist' | 'album'
const PL_ORDERS: { value: PlOrder; label: string }[] = [
  { value: 'custom', label: 'Custom order' },
  { value: 'added', label: 'Recently added' },
  { value: 'title', label: 'Title' },
  { value: 'artist', label: 'Artist' },
  { value: 'album', label: 'Album' },
]
function sortRows(c: Catalogue, rows: PlaylistRow[], order: PlOrder): PlaylistRow[] {
  const key = (r: PlaylistRow) =>
    order === 'title' ? (r.track?.title ?? r.entry.title) : order === 'artist' ? (r.track?.artist ?? r.entry.artist) : order === 'album' ? (r.track ? (c.albums[r.track.albumId]?.title ?? '') : '') : ''
  if (order === 'added') return rows.slice().sort((a, b) => (b.entry.addedAt ?? '').localeCompare(a.entry.addedAt ?? ''))
  return rows.slice().sort((a, b) => key(a).localeCompare(key(b), undefined, { sensitivity: 'base' }))
}
