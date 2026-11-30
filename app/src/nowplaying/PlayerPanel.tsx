/**
 * Up next / Lyrics / Related (DS PlayerPanel): the panel inside the full player, and the popup the bar's queue
 * and lyrics buttons open over the page (`side`: no Related, a close button).
 *
 * Up next: Playing from …, Save; filter chips (All, Same artist, Hi-Res, Unplayed); Autoplay; then the queue:
 * what played (dimmed), the current song (tinted, live bars) and what's next. Every row but the current one
 * can be dragged to a new place; like and the song's menu show on hover. While the DJ plays the order is the
 * DJ's: no list to read ahead, only what played, the current song and "Next song: a surprise".
 */
import { useMemo, useState, type DragEvent } from 'react'
import { Art, Button, Chip, IconButton, Tabs, Toggle, formatTime, useToast } from '../components/ui'
import { Icon } from '../design/icons'
import { LikeButton } from '../components/LikeButton'
import { actions } from '../actions/actions'
import { createPlaylist } from '../actions/ops'
import { useLibrary, type Catalogue } from '../state/library'
import { nowPlayingStore, useNowPlayingUi, type NpTab } from '../state/nowPlaying'
import { playerStore, usePlayer, usePlayerPosition } from '../state/player'
import { trackOf } from '../state/previews'
import { useDjView } from '../state/djUi'
import { settingsStore, useSettings } from '../state/settings'
import { useHistory } from '../state/history'
import { albumInfos } from '../state/views'
import { askStore } from '../ask/askStore'
import { contextLine } from './player'
import { Lyrics } from './Lyrics'
import { albumHref } from '../shell/routes'

/** rows shown around the current song (a whole library can be queued) */
const SHOW_PLAYED = 30
const SHOW_NEXT = 200

type Filter = 'all' | 'artist' | 'hires' | 'unplayed'

function QueueRow({ c, id, abs, state, dragging, onDragStart, onDragOver, onDrop, onDragEnd }: { c: Catalogue | null; id: string; abs: number; state?: 'played' | 'current'; dragging?: boolean; onDragStart?: (e: DragEvent) => void; onDragOver?: (e: DragEvent) => void; onDrop?: (e: DragEvent) => void; onDragEnd?: () => void }) {
  const t = trackOf(c, id)
  const p = usePlayer()
  if (!t) return null
  const album = c?.albums[t.albumId]
  const cur = state === 'current'
  return (
    <div
      className={`sn-queue-item ${state ? `is-${state}` : ''} ${dragging ? 'is-dragging' : ''}`}
      draggable={cur ? undefined : true}
      // phone sheet: a row being dragged reorders the queue, it doesn't pull the sheet
      data-no-sheet-drag={cur ? undefined : true}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      onDoubleClick={() => !cur && playerStore.jump(abs)}
      onContextMenu={(e) => actions.menu({ kind: 'track', trackId: t.id }, e)}
    >
      <button type="button" className="sn-queue-art" aria-label={cur ? (p.playing ? 'Pause' : 'Play') : `Play ${t.title}`} onClick={() => (cur ? playerStore.toggle() : playerStore.jump(abs))}>
        <Art fileId={album?.cover} hover={cur ? (p.playing ? 'eq' : 'play') : 'play'} playing={p.playing} />
      </button>
      <div className="sn-track-text">
        <span className="sn-track-title">{t.title}</span>
        <span className="sn-track-sub">
          {cur ? (
            <>
              <span className="sn-queue-now">Now playing</span> · {t.artist}
            </>
          ) : (
            t.artist
          )}
        </span>
      </div>
      <div className="end">
        <span className="sn-track-dur">{t.duration ? formatTime(t.duration) : ''}</span>
        <div className="sn-queue-actions" onMouseDown={(e) => e.stopPropagation()}>
          <LikeButton trackId={t.id} size="sm" />
          {!cur && <IconButton icon="close" label="Remove from queue" size="sm" bare onClick={() => playerStore.remove(abs)} />}
          <IconButton icon="more_vert" label="More options" size="sm" bare more onClick={(e) => actions.menu({ kind: 'track', trackId: t.id }, e.currentTarget)} />
        </div>
        {!cur && <Icon name="drag_indicator" className="grip" />}
      </div>
    </div>
  )
}

function UpNext() {
  const p = usePlayer()
  const { data } = useLibrary()
  const toast = useToast()
  const plays = useHistory().plays
  const autoplay = useSettings().autoplay
  const [filter, setFilter] = useState<Filter>('all')
  const [drag, setDrag] = useState<number | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const current = p.index >= 0 ? trackOf(data, p.queue[p.index]) : undefined
  const ctx = contextLine(p.context)
  const played = useMemo(() => new Set(plays.map((x) => x.trackId)), [plays])

  const keep = (id: string) => {
    if (filter === 'all') return true
    const t = trackOf(data, id)
    if (!t) return false
    if (filter === 'artist') return !!current && t.artist === current.artist
    if (filter === 'hires') return (t.flac?.bitDepth ?? 16) > 16 || (t.flac?.sampleRate ?? 44100) > 48000
    return !played.has(t.id)
  }
  const from = Math.max(0, p.index - SHOW_PLAYED)
  const before = p.queue.slice(from, Math.max(0, p.index)).map((id, i) => ({ id, abs: from + i })).filter((x) => keep(x.id))
  const after = p.queue
    .slice(p.index + 1)
    .map((id, i) => ({ id, abs: p.index + 1 + i }))
    .filter((x) => keep(x.id))
  const more = Math.max(0, after.length - SHOW_NEXT)

  const dragProps = (abs: number) => ({
    dragging: drag === abs,
    onDragStart: (e: DragEvent) => {
      setDrag(abs)
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('text/plain', String(abs))
    },
    onDragOver: (e: DragEvent) => {
      if (drag === null || drag === abs) return
      e.preventDefault()
      if (over !== abs) setOver(abs)
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      if (drag !== null && drag !== abs) playerStore.move(drag, abs)
      setDrag(null)
      setOver(null)
    },
    onDragEnd: () => {
      setDrag(null)
      setOver(null)
    },
  })

  if (p.index < 0)
    return (
      <div className="sn-panel-empty">
        <Icon name="queue_music" />
        <p>Pick something from your library and what plays next shows up here.</p>
      </div>
    )
  return (
    <>
      <div className="sn-queue-head">
        <div className="from">
          {ctx.kicker || 'Playing from'}
          <strong>{ctx.label}</strong>
        </div>
        <Button
          variant="primary"
          size="sm"
          icon="playlist_add"
          onClick={() => {
            const ids = p.queue.filter((id) => !!data?.tracks[id])
            createPlaylist(toast, ctx.label || 'Queue', ids, false)
          }}
        >
          Save
        </Button>
      </div>
      <div className="sn-queue-chips">
        {(
          [
            ['all', 'All'],
            ['artist', 'Same artist'],
            ['hires', 'Hi-Res'],
            ['unplayed', 'Unplayed'],
          ] as [Filter, string][]
        ).map(([k, l]) => (
          <Chip key={k} selected={filter === k} onClick={() => setFilter(k)}>
            {l}
          </Chip>
        ))}
      </div>
      <div className="sn-autoplay">
        <div className="txt">
          <div className="t">Autoplay</div>
          <div className="s">Keep going with similar music from your library</div>
        </div>
        <Toggle label="Autoplay" checked={autoplay} onChange={(v) => settingsStore.set('autoplay', v)} />
      </div>
      <div className="sn-queue-list">
        {before.map((x) => (
          <QueueRow key={x.abs} c={data} id={x.id} abs={x.abs} state="played" {...dragProps(x.abs)} />
        ))}
        <QueueRow c={data} id={p.queue[p.index]} abs={p.index} state="current" />
        {after.slice(0, SHOW_NEXT).map((x) => (
          <QueueRow key={x.abs} c={data} id={x.id} abs={x.abs} {...dragProps(x.abs)} />
        ))}
        {more > 0 && <p className="sn-queue-more">And {more.toLocaleString('en-GB')} more songs</p>}
        {!after.length && filter === 'all' && <p className="sn-queue-more">{autoplay ? 'When this ends, similar music from your library keeps playing.' : 'Nothing after this one.'}</p>}
      </div>
    </>
  )
}

/** What Up next shows while the DJ plays: the order is the DJ's, so nothing ahead. */
function DjQueue() {
  const p = usePlayer()
  const { data } = useLibrary()
  const played = p.queue.slice(Math.max(0, p.index - 10), p.index).map((id, i) => ({ id, abs: Math.max(0, p.index - 10) + i }))
  return (
    <div className="sn-djq">
      <div className="sn-djq-card">
        <span className="sn-djq-ic">
          <Icon name="auto_awesome" filled />
        </span>
        <div>
          <b>The DJ picks what comes next</b>
          <span>There’s no queue to see or shuffle. Each song is chosen as the last one ends, from what you play and skip.</span>
        </div>
        <Button variant="outlined" size="sm" icon="auto_awesome" onClick={() => askStore.open('dj')}>
          Talk to the DJ
        </Button>
      </div>
      <span className="sn-dj-k sn-djq-k">Now playing</span>
      {p.index >= 0 && <QueueRow c={data} id={p.queue[p.index]} abs={p.index} state="current" />}
      {played.length > 0 && <span className="sn-dj-k sn-djq-k">Played this session</span>}
      {played.reverse().map((x) => (
        <QueueRow key={x.abs} c={data} id={x.id} abs={x.abs} state="played" />
      ))}
      <div className="sn-djq-next">
        <Icon name="help" />
        <span>Next song: a surprise</span>
      </div>
    </div>
  )
}

function LyricsTab() {
  const p = usePlayer()
  const { data } = useLibrary()
  const pos = usePlayerPosition()
  const t = p.index >= 0 ? trackOf(data, p.queue[p.index]) : undefined
  if (!t)
    return (
      <div className="sn-panel-empty">
        <Icon name="lyrics" />
        <p>Lyrics show up here while a song plays.</p>
      </div>
    )
  return <Lyrics track={t} position={pos} playing={p.playing} />
}

/** More from what's playing: the album, the artist's other records. */
function Related() {
  const p = usePlayer()
  const { data } = useLibrary()
  const t = p.index >= 0 ? trackOf(data, p.queue[p.index]) : undefined
  if (!t || !data) return null
  const album = data.albums[t.albumId]
  const others = [...albumInfos(data).values()].filter((a) => a.album.artistId === album?.artistId && a.album.id !== album?.id).slice(0, 8)
  const list = [album, ...others.map((o) => o.album)].filter(Boolean)
  return (
    <div className="sn-related">
      {list.map((a) => (
        <div key={a!.id} className="sn-queue-item" role="link" tabIndex={0} onClick={() => nowPlayingStore.closeAndGo(albumHref(a!.id))} onContextMenu={(e) => actions.menu({ kind: 'album', albumId: a!.id }, e)}>
          <Art fileId={a!.cover} />
          <div className="sn-track-text">
            <span className="sn-track-title">{a!.title}</span>
            <span className="sn-track-sub">{['Album', a!.artist, a!.year].filter(Boolean).join(' · ')}</span>
          </div>
          <span />
        </div>
      ))}
    </div>
  )
}

export function PlayerPanel({ side }: { side?: boolean }) {
  const ui = useNowPlayingUi()
  const dj = useDjView().on
  const tab: NpTab = side ? (ui.panel === 'lyrics' ? 'lyrics' : 'queue') : ui.tab
  const items = (side ? ['queue', 'lyrics'] : ['queue', 'lyrics', 'related']) as NpTab[]
  const labels: Record<NpTab, string> = { queue: 'Up next', lyrics: 'Lyrics', related: 'Related' }
  return (
    <aside className={`sn-full-panel ${side ? 'sn-side-panel-body' : ''}`}>
      <div className="sn-panel-tabs">
        <Tabs
          label="Player panel"
          value={tab}
          full
          items={items.map((v) => ({ value: v, label: labels[v] }))}
          onChange={(v) => (side ? nowPlayingStore.togglePanel(v === 'related' ? 'queue' : v) : nowPlayingStore.setTab(v))}
        />
        {side && <IconButton icon="close" label="Close panel" onClick={() => nowPlayingStore.closePanel()} />}
      </div>
      <div className="sn-panel-body" data-sheet-scroll>{tab === 'lyrics' ? <LyricsTab /> : tab === 'related' ? <Related /> : dj ? <DjQueue /> : <UpNext />}</div>
    </aside>
  )
}
