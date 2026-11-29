/**
 * Jump back in (DS Quick picks): the last things played *from* (synced PC ↔ phone through Firestore,
 * state/recent.ts), newest first, as QuickRows in a grid. Click plays that context (again: pause / resume
 * when it's the one playing); the title opens its page; right-click / ⋯ opens its menu.
 */
import { QuickRow, artistArt, type ArtProps } from '../../components/ui'
import { actions, type ActionTarget } from '../../actions/actions'
import { playPlaylist } from '../../actions/ops'
import { parseRadioId } from '../../lib/mixing'
import { albumPlays } from '../../state/homeViews'
import type { Play } from '../../state/history'
import type { Catalogue } from '../../state/library'
import { playMix, radioTitle, type MixSet } from '../../state/mixes'
import { playerStore, usePlayer } from '../../state/player'
import type { Playlist } from '../../state/playlists'
import { playlistInfo } from '../../state/playlistViews'
import { radioStore } from '../../state/radio'
import type { RecentItem } from '../../state/recent'
import { albumTrackIds, artistTrackIds, playList } from '../library/playback'
import { coverOfPlaylist, hueOf } from '../playlists/PlaylistCover'
import { albumHref, artistHref, go, mixHref, playlistHref } from '../../shell/routes'
import { mixArt } from './cards'

export interface Tile {
  key: string
  name: string
  /** "Album · Ines Varga", "Playlist · 38 songs" */
  sub: string
  art: ArtProps
  /** player context this tile stands for */
  ctxKind: string
  ctxId: string
  play: () => void
  open?: () => void
  menu?: ActionTarget
}

/** Recent items → tiles (gone ones skipped; a mix not in today's set is skipped). */
export function jumpTiles(c: Catalogue, items: RecentItem[], lists: Map<string, Playlist>, mixes: MixSet | null, plays: readonly Play[], max: number): Tile[] {
  const out: Tile[] = []
  const add = (t: Tile | null) => t && out.length < max && !out.some((x) => x.key === t.key) && out.push(t)
  for (const r of items) {
    if (out.length >= max) break
    add(tileOf(c, r, lists, mixes))
  }
  // nothing synced yet: history-derived albums
  if (!items.length) {
    const byLast = [...albumPlays(c, plays).values()].sort((a, b) => b.last - a.last)
    for (const s of byLast) add(tileOf(c, { kind: 'album', id: s.album.id, at: s.last, dev: '' }, lists, mixes))
  }
  return out
}

function tileOf(c: Catalogue, r: RecentItem, lists: Map<string, Playlist>, mixes: MixSet | null): Tile | null {
  switch (r.kind) {
    case 'album': {
      const a = c.albums[r.id]
      if (!a) return null
      return {
        key: `album|${a.id}`,
        name: a.title,
        sub: `Album · ${a.artist}`,
        art: { fileId: a.cover, placeholder: 'album' },
        ctxKind: 'album',
        ctxId: a.id,
        play: () => playList(albumTrackIds(c, a.id), { kind: 'album', id: a.id, label: a.title }),
        open: () => go(albumHref(a.id)),
        menu: { kind: 'album', albumId: a.id },
      }
    }
    case 'playlist':
    case 'smart': {
      const p = lists.get(r.id)
      if (!p) return null
      const n = playlistInfo(c, p).ids.length
      return {
        key: `playlist|${p.id}`,
        name: p.name,
        sub: `${p.id === 'liked' ? 'Auto playlist' : p.smart ? 'Smart playlist' : 'Playlist'} · ${n.toLocaleString('en-GB')} songs`,
        art: coverOfPlaylist(c, p),
        ctxKind: 'playlist',
        ctxId: p.id,
        play: () => playPlaylist(p.id),
        open: () => go(playlistHref(p.id)),
        menu: { kind: 'playlist', playlistId: p.id },
      }
    }
    case 'artist': {
      const a = c.artists[r.id]
      if (!a) return null
      return {
        key: `artist|${a.id}`,
        name: a.name,
        sub: 'Artist',
        art: artistArt(a),
        ctxKind: 'artist',
        ctxId: a.id,
        play: () => playList(artistTrackIds(c, a.id), { kind: 'artist', id: a.id, label: a.name }, { shuffle: true }),
        open: () => go(artistHref(a.id)),
        menu: { kind: 'artist', artistId: a.id },
      }
    }
    case 'mix': {
      const m = mixes?.items.find((x) => x.id === r.id)
      if (mixes && !m) return null
      return {
        key: `mix|${r.id}`,
        name: m?.title ?? r.label ?? 'Mix',
        sub: m ? `Mix · ${m.sub}` : 'Mix',
        art: m ? mixArt(m) : { mix: { hue: hueOf(r.id) } },
        ctxKind: 'mix',
        ctxId: r.id,
        play: () => m && playMix(m),
        open: () => go(mixHref(r.id)),
        menu: m ? { kind: 'mix', mixId: m.id } : undefined,
      }
    }
    case 'radio': {
      const seed = parseRadioId(r.id)
      const t = seed ? radioTitle(c, seed) : null
      if (!seed || !t) return null
      return {
        key: `radio|${r.id}`,
        name: t.title,
        sub: `Radio · based on ${t.name}`,
        art: { mix: { hue: hueOf(r.id), icon: 'sensors' } },
        ctxKind: 'radio',
        ctxId: r.id,
        play: () => radioStore.start(seed),
      }
    }
  }
}

/** "Today", "Yesterday", "3 days ago", "2 weeks ago", "Mar 2025". */
export function agoLabel(sec: number, nowMs = Date.now()): string {
  if (!sec) return ''
  const days = Math.floor((new Date(nowMs).setHours(0, 0, 0, 0) - new Date(sec * 1000).setHours(0, 0, 0, 0)) / 86_400_000)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days} days ago`
  if (days < 14) return '1 week ago'
  if (days < 60) return `${Math.floor(days / 7)} weeks ago`
  return new Date(sec * 1000).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })
}

function TileRow({ t }: { t: Tile }) {
  const p = usePlayer()
  const active = p.index >= 0 && p.context?.kind === t.ctxKind && p.context.id === t.ctxId
  return (
    <QuickRow
      title={t.name}
      subtitle={t.sub}
      art={t.art}
      current={active}
      playing={active && p.playing}
      onPlay={() => (active ? playerStore.toggle() : t.play())}
      onOpen={t.open}
      onMore={t.menu ? (e) => actions.menu(t.menu!, e) : undefined}
    />
  )
}

export function JumpBackIn({ tiles }: { tiles: Tile[] }) {
  return (
    <>
      {tiles.map((t) => (
        <TileRow key={t.key} t={t} />
      ))}
    </>
  )
}
