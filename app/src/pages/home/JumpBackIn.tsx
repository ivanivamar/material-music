/**
 * Jump back in: the last things played *from* (synced between devices through Firestore, state/recent.ts), newest
 * first. Home draws them as cards.
 */
import type { ActionTarget } from '../../actions/actions'
import { playPlaylist } from '../../actions/ops'
import { parseRadioId } from '../../lib/mixing'
import { albumPlays } from '../../state/homeViews'
import type { Play } from '../../state/history'
import type { Catalogue } from '../../state/library'
import { playMix, radioTitle, type MixSet } from '../../state/mixes'
import type { Playlist } from '../../state/playlists'
import { playlistInfo } from '../../state/playlistViews'
import { radioStore } from '../../state/radio'
import type { RecentItem } from '../../state/recent'
import { albumTrackIds, artistTrackIds, playList } from '../library/playback'
import { albumHref, artistHref, go, mixHref, playlistHref } from '../../shell/routes'

export interface Tile {
  key: string
  name: string
  /** "Album · Ines Varga", "Playlist · 38 songs" */
  sub: string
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
        ctxKind: 'radio',
        ctxId: r.id,
        play: () => radioStore.start(seed),
      }
    }
  }
}
