/** Release helpers shared by the Releases page, Home and the artist page. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useToast } from '../../components/ui'
import { fetchDzPreviews, type DzPreviews } from '../../lib/deezer'
import { coverUrl, mbReleaseGroupUrl } from '../../lib/musicbrainz'
import { dzAlbumUrl, isDzRel } from '../../lib/releaseMerge'
import { MaterialMusicNative, isNative } from '../../native/bridge'
import { libraryStore } from '../../state/library'
import { releasesStore } from '../../state/releases'
import type { FeedItem } from '../../state/releaseViews'
import { playList } from '../library/playback'

/* ── Labels ──────────────────────────────────────────── */

export const typeLabel = (it: FeedItem) => ({ album: 'Album', ep: 'EP', single: 'Single', live: 'Live', other: it.rel.re ? 'Reissue' : 'Other' })[it.rel.type]

/** Where a release comes from: its MusicBrainz page, or Deezer's when only Deezer lists it so far. */
export const sourceLink = (id: string) => (isDzRel(id) ? { label: 'Deezer', url: dzAlbumUrl(id) } : { label: 'MusicBrainz', url: mbReleaseGroupUrl(id) })

/* ── Covers (Cover Art Archive, else a generated sleeve) ── */

export const coverSrc = (it: FeedItem, px: 250 | 500) => {
  if (!isDzRel(it.rel.id)) return coverUrl(it.rel.id, px)
  return it.rel.c?.replace(/\/\d+x\d+-/, `/${px}x${px}-`) ?? null
}

/* ── Actions ─────────────────────────────────────────── */

export function openExternal(url: string) {
  if (isNative) void MaterialMusicNative.openUrl({ url })
  else window.open(url, '_blank', 'noopener,noreferrer')
}

export function playRelease(it: FeedItem, start = 0) {
  if (!it.match?.trackIds.length) return
  playList(it.match.trackIds, { kind: 'album', id: it.match.albumId ?? undefined, label: it.rel.t }, { start })
}

const dayMonth = (it: FeedItem) => new Date(it.day).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })

export function useReleaseActions(opts: { onDismissed?: (id: string) => void } = {}) {
  const toast = useToast()
  const onDismissed = useRef(opts.onDismissed)
  useLayoutEffect(() => {
    onDismissed.current = opts.onDismissed
  })
  return useMemo(() => {
    const markOf = (it: FeedItem) => releasesStore.get().doc.marks[it.rel.id]?.[0] ?? 'new'
    const say = (text: string, undo?: () => void) => void toast.show({ text, ...(undo ? { action: { label: 'Undo', onClick: undo } } : null) })
    return {
      toggleSeen(it: FeedItem) {
        const was = markOf(it)
        const next = was === 'seen' ? 'new' : 'seen'
        releasesStore.mark(it.rel.id, next)
        say(`${it.rel.t} marked as ${next}`, () => releasesStore.mark(it.rel.id, was))
      },
      got(it: FeedItem) {
        if (it.status === 'lib' || it.status === 'pre') return
        const was = markOf(it)
        // pressed again while it is looking: stop
        if (it.status === 'acq') {
          releasesStore.mark(it.rel.id, 'new')
          say(`Stopped looking for ${it.rel.t}`, () => releasesStore.mark(it.rel.id, 'acq'))
          return
        }
        const album = releasesStore.acquire(it.rel.id)
        const title = album ? libraryStore.get().data?.albums[album]?.title : null
        if (album) say(title && title !== it.rel.t ? `${it.rel.t} is in your library as ${title}` : `${it.rel.t} is in your library`, () => releasesStore.link(it.rel.id, null, was === 'acq' ? 'seen' : was))
        else say(`Looking for ${it.rel.t} in your library`, () => releasesStore.mark(it.rel.id, was))
      },
      /** Link by hand to a library album ("Which one is it?"). */
      linkTo(it: FeedItem, albumId: string) {
        const was = markOf(it)
        releasesStore.link(it.rel.id, albumId)
        say(`${it.rel.t} linked to your library`, () => releasesStore.link(it.rel.id, null, was))
      },
      remind(it: FeedItem) {
        const on = !it.reminded
        releasesStore.setReminder(it.rel.id, on)
        say(on ? `Reminder set for ${dayMonth(it)} at 09:00` : 'Reminder off', () => releasesStore.setReminder(it.rel.id, !on))
      },
      dismiss(it: FeedItem) {
        const was = markOf(it)
        releasesStore.mark(it.rel.id, 'gone')
        onDismissed.current?.(it.rel.id)
        say(`${it.rel.t} dismissed`, () => releasesStore.mark(it.rel.id, was === 'gone' ? 'new' : was))
      },
      external(it: FeedItem) {
        openExternal(sourceLink(it.rel.id).url)
      },
    }
  }, [toast])
}
export type ReleaseActions = ReturnType<typeof useReleaseActions>

/* ── Previews (Deezer, 30 s) ─────────────────────────── */

/** Out now releases that aren't (fully) in the library get previews. */
export const canPreview = (it: FeedItem) => !it.upcoming && it.status !== 'lib'

function previewQuery(it: FeedItem) {
  const artists = [it.rel.a, ...it.owners.map((o) => o.name)].filter((a, i, all) => a && all.indexOf(a) === i).slice(0, 3)
  // Deezer artist ids we already know: the library catalogue's, or a Discover follow's
  const follow = releasesStore.get().doc.follow
  const dz = it.owners.map((o) => o.deezerId ?? follow[o.id]?.[0]?.dz ?? null).filter((x): x is number => typeof x === 'number' && x > 0)
  return { artists, dz: [...new Set(dz)].slice(0, 3), title: it.rel.t, date: it.rel.date, n: it.detail?.tracks.length ?? 0, type: it.rel.type }
}

export const loadPreviews = (it: FeedItem) => fetchDzPreviews(it.rel.id, previewQuery(it))

export type PreviewLoad = { state: 'off' | 'loading' | 'none' } | { state: 'ok'; dz: DzPreviews }

/** The release's Deezer previews, fetched while `enabled` (the open detail panel). */
export function useDzPreviews(it: FeedItem, enabled: boolean): PreviewLoad {
  const [res, setRes] = useState<{ key: string; dz: DzPreviews | null } | null>(null)
  const q = enabled ? JSON.stringify(previewQuery(it)) : null
  const key = `${it.rel.id}|${q}`
  useEffect(() => {
    if (!q) return
    let live = true
    fetchDzPreviews(it.rel.id, JSON.parse(q) as ReturnType<typeof previewQuery>).then(
      (dz) => live && setRes({ key, dz }),
      () => live && setRes({ key, dz: null }),
    )
    return () => {
      live = false
    }
  }, [key, q, it.rel.id])
  if (!q) return { state: 'off' }
  if (!res || res.key !== key) return { state: 'loading' }
  return res.dz && res.dz.tracks.some((t) => t.p) ? { state: 'ok', dz: res.dz } : { state: 'none' }
}

/** Same folding as the proxy: any script, full-width → normal, no spacing / punctuation (Japanese titles vary there). */
const normT = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]|（.*?）|【.*?】/g, '')
    .replace(/\s+(feat\.?|ft\.?|featuring)\s.*$/, '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, '')

/** MusicBrainz tracklist index → Deezer track index (by title, else by position when both lists are the same length). */
export function mapPreviews(mb: [string, number | null][], dz: DzPreviews): (number | null)[] {
  const used = new Set<number>()
  const out = mb.map(([t]) => {
    const k = normT(t)
    const j = dz.tracks.findIndex((d, j) => !used.has(j) && normT(d.t) === k)
    if (j < 0) return null
    used.add(j)
    return j
  })
  if (dz.tracks.length !== mb.length) return out
  return out.map((j, i) => j ?? (used.has(i) ? null : i))
}

