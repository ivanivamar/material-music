/** A playlist, a smart playlist or Liked songs. A playlist's own order can be changed by its grips. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { actions, type ActionTarget } from '../actions/actions'
import { playPlaylist, removeFromPlaylist } from '../actions/ops'
import { usePlayCounts } from '../components/list/listUtils'
import { ListWindow } from '../components/list/SongList'
import { useToast } from '../components/ui'
import { useContextState } from '../pages/library/playback'
import { go, libraryHref } from '../shell/routes'
import { downloadsStore, playlistOffline, useDownloads } from '../state/downloads'
import { useLibrary, type Catalogue } from '../state/library'
import { playerStore, usePlayer } from '../state/player'
import { playlistInfo, type PlaylistRow } from '../state/playlistViews'
import { LIKED_ID, playlistsStore, usePlaylists, type Playlist } from '../state/playlists'
import { fold, focusLibrarySearch } from '../state/search'
import { describeRule, describeSort, type SmartRules } from '../state/smart'
import { useIsPhone } from '../state/viewport'
import { byName } from '../state/views'
import { Chip, Sym, cx, sx } from './kit'
import { usePageHead } from './pageHead'
import { BigCover, Blank, HeadIb, MoreButton, PlayRound, ShuffleChip, useCoverGlow } from './pageParts'
import { playlistPic } from './pics'
import { RowHead, SongRow, SortChip, agoText, lengthText, shortAgo, songsN, type Grip } from './rows'

export function PlaylistPage({ id }: { id: string }) {
  const { data } = useLibrary()
  const { byId, loaded } = usePlaylists()
  const phone = useIsPhone()
  const p = byId.get(id)
  if (!data || (!p && !loaded)) return null
  if (!p)
    return (
      <Blank title="This playlist isn’t here" text="It may have been deleted on another device.">
        <Chip lead={phone} className={phone ? undefined : 'big'} onClick={() => go(libraryHref('playlists'))}>
          Go to Library
        </Chip>
      </Blank>
    )
  return <View c={data} p={p} />
}

type Order = 'custom' | 'added' | 'title' | 'artist' | 'album' | 'plays'
const ORDERS: { value: Order; label: string }[] = [
  { value: 'custom', label: 'Custom' },
  { value: 'added', label: 'Recently added' },
  { value: 'title', label: 'Title' },
  { value: 'artist', label: 'Artist' },
  { value: 'album', label: 'Album' },
]
const LIKED_ORDERS: { value: Order; label: string }[] = [
  { value: 'added', label: 'Recent' },
  { value: 'plays', label: 'Plays' },
  { value: 'title', label: 'A–Z' },
]
/** the order each list was last seen in, while the app is open */
const seen = new Map<string, Order>()

/** "Never played, Artist is “Ado”. The first 50, most played first." */
function rulesText(s: SmartRules): string {
  const rules = s.rules.map((r, i) => (i ? describeRule(r).replace(/^[A-Z](?=[a-z])/, (x) => x.toLowerCase()) : describeRule(r))).join(s.match === 'any' ? ' or ' : ', ')
  const sort = describeSort(s.sort)
  return `${rules || 'Your whole library'}. ${s.limit ? `${s.limit} songs at most, sorted` : 'Sorted'} by ${sort.toLowerCase()}.`
}

function View({ c, p }: { c: Catalogue; p: Playlist }) {
  const phone = useIsPhone()
  const info = playlistInfo(c, p)
  const ctx = useContextState('playlist', p.id)
  const player = usePlayer()
  const counts = usePlayCounts()
  const dl = useDownloads()
  const toast = useToast()
  const liked = p.id === LIKED_ID
  const smart = p.smart ?? null
  const [q, setQ] = useState('')
  const [order, setOrderState] = useState<Order>(() => seen.get(p.id) ?? (liked ? 'added' : 'custom'))
  const setOrder = (o: Order) => (seen.set(p.id, o), setOrderState(o))
  const pic = playlistPic(c, p)
  const [ref, col] = useCoverGlow(pic, liked ? '#3f78ff' : undefined)
  const n = info.ids.length
  const play = () => (ctx.active ? playerStore.toggle() : playPlaylist(p.id))
  usePageHead({ title: p.name, col, playing: ctx.playing, onPlay: n ? play : undefined })

  // a song whose id changed after a tag edit was found again: remember its new id
  useEffect(() => {
    for (const r of info.rows) if (r.relinked && r.track) playlistsStore.relink(p.id, r.entry.entryId, r.track)
  }, [info, p.id])

  const rows = useMemo(() => {
    const w = fold(q.trim())
    const list = w ? info.rows.filter((r) => fold(`${r.track?.title ?? r.entry.title} ${r.track?.artist ?? r.entry.artist} ${r.track ? (c.albums[r.track.albumId]?.title ?? '') : ''}`).includes(w)) : info.rows
    if (smart || order === 'custom') return list
    const t = (r: PlaylistRow) => r.track?.title ?? r.entry.title
    const by: Record<Exclude<Order, 'custom'>, (a: PlaylistRow, b: PlaylistRow) => number> = {
      added: (a, b) => (b.entry.addedAt ?? '').localeCompare(a.entry.addedAt ?? ''),
      title: (a, b) => byName(t(a), t(b)),
      artist: (a, b) => byName(a.track?.artist ?? a.entry.artist, b.track?.artist ?? b.entry.artist),
      album: (a, b) => byName(a.track ? (c.albums[a.track.albumId]?.title ?? '') : '', b.track ? (c.albums[b.track.albumId]?.title ?? '') : ''),
      plays: (a, b) => (counts.get(b.track?.id ?? '') ?? 0) - (counts.get(a.track?.id ?? '') ?? 0),
    }
    return list.slice().sort(by[order])
  }, [info, q, order, smart, c, counts])

  const context = { kind: 'playlist' as const, id: p.id, label: p.name }
  const nowId = player.index >= 0 ? player.queue[player.index] : null
  const playRow = (r: PlaylistRow) => {
    if (!r.track) return void toast.show({ text: `${r.entry.title} isn’t in your library any more` })
    if (ctx.active && nowId === r.track.id) return playerStore.toggle()
    const ids = rows.flatMap((x) => (x.track ? [x.track.id] : []))
    playerStore.playQueue(ids, Math.max(0, ids.indexOf(r.track.id)), context)
  }
  const edit = () => (smart ? actions.smartPlaylist(p.id) : actions.editPlaylist(p.id))
  const off = dl.available ? playlistOffline(dl, c, p) : null
  const text = p.description || (liked ? 'Every song you give a heart to.' : smart ? rulesText(smart) : '')
  const ago = agoText(p.updatedAt)
  const facts = [smart ? 'Smart playlist' : 'Playlist', songsN(n), n ? lengthText(info.seconds) : '', liked ? '' : smart ? 'updates itself' : `edited ${/^(Today|Yesterday)/.test(ago) ? ago.toLowerCase() : ago}`].filter(Boolean).join(', ')

  const shuffle = <ShuffleChip onClick={() => playPlaylist(p.id, { shuffle: true })} />
  const more = <MoreButton what="playlist" target={{ kind: 'playlist', playlistId: p.id }} />
  const editLabel = smart ? 'Edit rules' : 'Edit'
  const canOrder = !smart
  const find = (
    <label className={cx('pill', phone && 'psf')} style={phone ? undefined : sx('width: 300px; height: 48px; padding: 0 18px; border-radius: 24px; display: flex; align-items: center; gap: 12px')}>
      <Sym name="search" size={22} />
      <span className="vh">Search in {p.name}</span>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search in this playlist" autoComplete="off" style={phone ? undefined : sx('flex: 1; min-width: 0; height: 44px; border: 0; outline: 0; background: none; color: inherit; font: inherit; font-size: 16px')} />
    </label>
  )
  const sorter = canOrder && <SortChip label="Order by" value={order} options={liked ? LIKED_ORDERS : ORDERS} onChange={setOrder} compact={phone} />
  const empty = !info.rows.length
  const list = <Rows c={c} p={p} rows={rows} counts={counts} nowId={ctx.active ? nowId : null} playing={ctx.playing} movable={!smart && !liked && order === 'custom' && !q.trim()} onPlay={playRow} onRemove={(r) => removeFromPlaylist(toast, p.id, [r.entry.entryId])} />
  const emptyText = smart ? 'Nothing matches yet.' : liked ? 'Tap the heart on any song, or in the player, and it lands here.' : phone ? 'Search your library and add songs.' : 'Search your library and add songs, or drag songs here.'

  if (phone)
    return (
      <div className="ppg pin">
        <BigCover pic={pic} col={col} innerRef={ref} />
        <h1 className="ph1">{p.name}</h1>
        {text && (
          <p className="pfx" style={{ color: 'var(--ink)' }}>
            {text}
          </p>
        )}
        <p className="pfx">{facts}</p>
        <div className="pac">
          {n > 0 && (
            <>
              <PlayRound on={ctx.playing} title={p.name} onClick={play} />
              {shuffle}
            </>
          )}
          <span style={{ flex: 1 }} />
          {off && n > 0 && <HeadIb label={off.wanted ? 'Remove download' : 'Download'} icon={off.wanted ? 'download_done' : 'download'} on={off.wanted} onClick={() => (off.wanted ? downloadsStore.removePlaylist(p.id) : downloadsStore.pin('playlist', p.id))} />}
          {!liked && <HeadIb label={editLabel} icon="edit" onClick={edit} />}
          {more}
        </div>
        {!empty && (
          <div className="pbar" style={{ gap: 10, marginTop: 22 }}>
            {find}
            {sorter}
          </div>
        )}
        <div style={{ marginTop: 10 }}>{list}</div>
        {!empty && !rows.length && (
          <p className="pend" style={{ fontSize: 20, color: 'var(--ink)' }}>
            No songs match in this playlist.
          </p>
        )}
        {empty && (
          <Blank title={emptyText}>
            <Chip lead onClick={smart ? edit : focusLibrarySearch}>
              {smart ? 'Edit rules' : 'Find songs'}
            </Chip>
          </Blank>
        )}
      </div>
    )
  return (
    <div className="stream" style={{ paddingTop: 24 }}>
      <div style={sx('position: relative; z-index: 3; display: flex; align-items: flex-end; gap: 48px')}>
        <BigCover pic={pic} col={col} innerRef={ref} />
        <div style={sx('flex: 1; min-width: 0; padding-bottom: 4px')}>
          <h1 style={{ margin: '0 0 0 -3px', fontSize: p.name.length > 22 ? 56 : 72, lineHeight: 1.08, fontWeight: 400, letterSpacing: '-.03em', textWrap: 'balance' }}>{p.name}</h1>
          {text && <p style={sx('margin: 14px 0 0; max-width: 640px; font-size: 18px; line-height: 1.45')}>{text}</p>}
          <p style={sx('margin: 8px 0 0; color: var(--q); font-size: 17px')}>{facts}</p>
          <div style={sx('display: flex; align-items: center; gap: 12px; margin-top: 28px')}>
            {n > 0 && (
              <>
                <PlayRound on={ctx.playing} title={p.name} onClick={play} />
                {shuffle}
              </>
            )}
            {!liked && (
              <button type="button" className="chip" onClick={edit}>
                <Sym name="edit" size={22} />
                {editLabel}
              </button>
            )}
            {more}
          </div>
        </div>
      </div>
      {!empty && (
        <div style={sx('position: relative; z-index: 4; width: max-content; display: flex; align-items: center; gap: 12px; margin: -60px 0 12px auto')}>
          {find}
          {sorter}
        </div>
      )}
      {rows.length > 0 && (
        <div style={{ marginTop: 44 }}>
          <RowHead kind="lrw" cols={[[''], ['#'], [''], ['Title'], ['Album'], [smart ? 'Plays' : liked ? 'Liked' : 'Added'], [''], ['Length', true], ['']]} />
          {list}
        </div>
      )}
      {!empty && !rows.length && <p style={sx('margin: 72px 0; font-size: 24px; text-align: center')}>No songs match in this playlist.</p>}
      {empty && (
        <div style={sx('padding: 80px 0; text-align: center')}>
          <p style={sx('margin: 0 auto 28px; max-width: 520px; font-size: 24px; line-height: 1.35')}>{emptyText}</p>
          <Chip lead className="big" onClick={smart ? edit : focusLibrarySearch}>
            {smart ? 'Edit rules' : 'Find songs'}
          </Chip>
        </div>
      )}
    </div>
  )
}

/* ── Rows ───────────────────────────────────────────── */

function Rows({ c, p, rows, counts, nowId, playing, movable, onPlay, onRemove }: { c: Catalogue; p: Playlist; rows: PlaylistRow[]; counts: Map<string, number>; nowId: string | null; playing: boolean; movable: boolean; onPlay: (r: PlaylistRow) => void; onRemove: (r: PlaylistRow) => void }) {
  const phone = useIsPhone()
  const H = phone ? 70 : 68
  const [drag, setDrag] = useState<{ i: number; dy: number; to: number } | null>(null)
  const held = useRef<{ y: number; top: number; last: number; raf: number } | null>(null)
  const smart = !!p.smart
  useEffect(() => () => cancelAnimationFrame(held.current?.raf ?? 0), [])

  const main = () => document.getElementById('main')
  const place = () => {
    const h = held.current
    if (!h) return
    setDrag((d) => {
      if (!d) return d
      const dy = h.last - h.y + (main()?.scrollTop ?? 0) - h.top
      return { ...d, dy, to: Math.max(0, Math.min(rows.length - 1, d.i + Math.round(dy / H))) }
    })
  }
  // near the edge the page scrolls along
  const roll = () => {
    const h = held.current
    const m = main()
    if (!h || !m) return
    const b = m.getBoundingClientRect()
    const v = h.last < b.top + 90 ? (h.last - b.top - 90) / 6 : h.last > b.bottom - 230 ? (h.last - b.bottom + 230) / 6 : 0
    if (v) {
      m.scrollTop += v
      place()
    }
    h.raf = requestAnimationFrame(roll)
  }
  const grip = (r: PlaylistRow, i: number): Grip => ({
    label: `Move ${r.entry.title}`,
    down: (e) => {
      e.preventDefault()
      e.stopPropagation()
      e.currentTarget.setPointerCapture(e.pointerId)
      held.current = { y: e.clientY, top: main()?.scrollTop ?? 0, last: e.clientY, raf: 0 }
      held.current.raf = requestAnimationFrame(roll)
      setDrag({ i, dy: 0, to: i })
    },
    move: (e) => {
      if (!held.current) return
      held.current.last = e.clientY
      place()
    },
    up: () => {
      if (!held.current) return
      cancelAnimationFrame(held.current.raf)
      held.current = null
      setDrag(null)
      if (drag && drag.to !== drag.i) playlistsStore.moveEntry(p.id, r.entry.entryId, drag.to)
    },
    key: (e) => {
      const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
      if (!d || !rows[i + d]) return
      e.preventDefault()
      playlistsStore.moveEntry(p.id, r.entry.entryId, i + d)
    },
  })

  const row = (r: PlaylistRow, i: number) => {
    const t = r.track
    const al = t ? c.albums[t.albumId] : undefined
    const plays = t ? (counts.get(t.id) ?? 0) : 0
    const target: ActionTarget | undefined = t ? (smart ? { kind: 'track', trackId: t.id } : { kind: 'track', trackId: t.id, playlistId: p.id, entryId: r.entry.entryId }) : undefined
    let tf: string | undefined
    if (drag) {
      if (i === drag.i) tf = `translateY(${drag.dy}px)`
      else if (drag.i < drag.to && i > drag.i && i <= drag.to) tf = `translateY(${-H}px)`
      else if (drag.to < drag.i && i >= drag.to && i < drag.i) tf = `translateY(${H}px)`
    }
    const artist = t?.artist ?? r.entry.artist
    return (
      <SongRow
        key={r.entry.entryId}
        kind="lrw"
        n={i + 1}
        track={t}
        title={t?.title ?? r.entry.title}
        sub={t ? artist : `${artist}, no longer in your library`}
        pic={{ fileId: al?.cover }}
        cols={[al?.title ?? '', smart ? (plays ? `${plays.toLocaleString('en-US')} ${plays === 1 ? 'play' : 'plays'}` : 'Never') : shortAgo(r.entry.addedAt)]}
        current={!!t && nowId === t.id}
        playing={playing}
        onPlay={() => onPlay(r)}
        target={target}
        gone={!t}
        onRemove={smart ? undefined : () => onRemove(r)}
        grip={movable ? grip(r, i) : undefined}
        lift={drag?.i === i}
        part={!!drag && drag.i !== i}
        tf={tf}
      />
    )
  }
  // long lists draw only what is near the screen; one being reordered is drawn whole
  if (rows.length > 150 && !movable) return <ListWindow groups={[{ key: p.id, label: '', items: rows }]} rowH={H} headH={0} renderHead={() => null} renderRow={(r, i) => row(r, i)} />
  return <>{rows.map(row)}</>
}
