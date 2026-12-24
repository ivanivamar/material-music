/** New Releases pieces shared by the feed, the hero and the detail panel / sheet. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { Button, IconButton, LoadingShape, useToast } from '../../components/ui'
import { Icon, type IconName } from '../../design/icons'
import { fetchDzPreviews, type DzPreviews } from '../../lib/deezer'
import { coverUrl, mbReleaseGroupUrl } from '../../lib/musicbrainz'
import { dzAlbumUrl, isDzRel } from '../../lib/releaseMerge'
import { PelagicNative, isNative } from '../../native/bridge'
import { libraryStore } from '../../state/library'
import { stopPreview, togglePreview, usePreview } from '../../state/preview'
import { releasesStore } from '../../state/releases'
import { countdown, fmtRelShort, isOwned, type FeedItem } from '../../state/releaseViews'
import { playList } from '../library/playback'
import { releaseSwipeAction } from './swipeGesture'

/* ── Labels ──────────────────────────────────────────── */

export const typeLabel = (it: FeedItem) => ({ album: 'Album', ep: 'EP', single: 'Single', live: 'Live', other: it.rel.re ? 'Reissue' : 'Other' })[it.rel.type]

/* ── In the library: complete, pre-release, incomplete ── */

/** "4 of 11 songs" (pre-release / incomplete), else the quality ("FLAC 16/44.1") */
export function ownedCount(it: FeedItem, short = false): string {
  if (it.status === 'lib') return it.match?.quality ?? ''
  if (it.total) return short ? `${it.have}/${it.total}` : `${it.have} of ${it.total} songs`
  return short ? `${it.have}` : `${it.have} song${it.have === 1 ? '' : 's'} in library`
}

/** Where a release comes from: its MusicBrainz page, or Deezer's when only Deezer lists it so far. */
export const sourceLink = (id: string) => (isDzRel(id) ? { label: 'Deezer', url: dzAlbumUrl(id) } : { label: 'MusicBrainz', url: mbReleaseGroupUrl(id) })

/* ── Covers (Cover Art Archive, else a generated sleeve) ── */

const coverSrc = (it: FeedItem, px: 250 | 500) => {
  if (!isDzRel(it.rel.id)) return coverUrl(it.rel.id, px)
  return it.rel.c?.replace(/\/\d+x\d+-/, `/${px}x${px}-`) ?? null
}

const failed = new Set<string>()

/**
 * Release cover from the Cover Art Archive, inside an sn-art box the caller gives. No art there → the
 * Art placeholder. Not owned yet → softened (new / matching) or low contrast (seen).
 */
export function ReleaseCover({ item, size = 'sm' }: { item: FeedItem; size?: 'xs' | 'sm' | 'lg' }) {
  const id = item.rel.id
  // the same component instance can be handed another release (detail panel): read the set each render
  const [, rerender] = useState(0)
  const src = coverSrc(item, size === 'lg' ? 500 : 250)
  if (!src || failed.has(id)) return <Icon name="album" className="sn-art-ph" />
  return (
    <img
      className={`sn-rl-cover is-${item.status === 'gone' ? 'seen' : item.status}`}
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => {
        failed.add(id)
        rerender((n) => n + 1)
      }}
    />
  )
}

/** Small inline busy mark (buttons, veils): the shared M3 loading indicator. */
export function Spinner() {
  return <LoadingShape size={16} />
}

/** Cover overlay while "I've got it" waits for the album to show up. */
export function MatchingVeil({ compact }: { compact?: boolean }) {
  return (
    <span className={`sn-rl-veil ${compact ? 'is-compact' : ''}`}>
      <Spinner />
      {!compact && 'Matching'}
    </span>
  )
}

export const Dot = () => <span className="sn-rl-dot" aria-label="New" role="img" />

/* ── Actions ─────────────────────────────────────────── */

export function openExternal(url: string) {
  if (isNative) void PelagicNative.openUrl({ url })
  else window.open(url, '_blank', 'noopener,noreferrer')
}

export function playRelease(it: FeedItem, start = 0) {
  if (!it.match?.trackIds.length) return
  playList(it.match.trackIds, { kind: 'album', id: it.match.albumId ?? undefined, label: it.rel.t }, { start })
}

const dayMonth = (date: string) => {
  const s = fmtRelShort(date)
  return /^\d/.test(s) ? s.replace(/^0/, '').replace(/ ([A-Z]{3})/, (_, m: string) => ` ${m[0]}${m.slice(1).toLowerCase()}`) : s
}

export function useReleaseActions(opts: { onDismissed?: (id: string) => void } = {}) {
  const toast = useToast()
  const onDismissed = useRef(opts.onDismissed)
  useLayoutEffect(() => {
    onDismissed.current = opts.onDismissed
  })
  return useMemo(
    () => ({
      toggleSeen(it: FeedItem) {
        releasesStore.mark(it.rel.id, it.status === 'seen' ? 'new' : 'seen')
      },
      got(it: FeedItem) {
        if (isOwned(it.status)) return
        const prev = releasesStore.get().doc.marks[it.rel.id]?.[0] ?? 'new'
        // tapping MATCHING again stops watching
        if (it.status === 'acq') {
          releasesStore.mark(it.rel.id, 'seen')
          toast.show({
            icon: 'x',
            mutedIcon: true,
            text: `Stopped matching ${it.rel.t}.`,
            action: { label: 'Undo', onClick: () => releasesStore.mark(it.rel.id, 'acq') },
          })
          return
        }
        const album = releasesStore.acquire(it.rel.id)
        const title = album ? libraryStore.get().data?.albums[album]?.title : null
        if (album)
          toast.show({
            icon: 'check',
            text: title && title !== it.rel.t ? `${it.rel.t} is in your library as ${title}.` : `${it.rel.t} is in your library.`,
            action: { label: 'Undo', onClick: () => releasesStore.link(it.rel.id, null, prev === 'acq' ? 'seen' : prev) },
          })
        else toast.show({ icon: 'check', text: `Watching your library for ${it.rel.t}.`, meta: 'OR PICK THE ALBUM IN ITS DETAILS' })
      },
      /** Link by hand to a library album (the panel's "It's in my library as…" list). */
      linkTo(it: FeedItem, albumId: string, albumTitle: string) {
        const prev = releasesStore.get().doc.marks[it.rel.id]?.[0] ?? 'new'
        releasesStore.link(it.rel.id, albumId)
        toast.show({
          icon: 'check',
          text: `Linked ${it.rel.t} to ${albumTitle}.`,
          action: { label: 'Undo', onClick: () => releasesStore.link(it.rel.id, null, prev) },
        })
      },
      remind(it: FeedItem) {
        const on = !it.reminded
        releasesStore.setReminder(it.rel.id, on)
        if (on)
          toast.show({
            icon: 'bellF',
            text: `Reminder set for ${dayMonth(it.rel.date)}.`,
            action: { label: 'Undo', onClick: () => releasesStore.setReminder(it.rel.id, false) },
          })
      },
      dismiss(it: FeedItem) {
        const prev = releasesStore.get().doc.marks[it.rel.id]?.[0] ?? 'new'
        releasesStore.mark(it.rel.id, 'gone')
        onDismissed.current?.(it.rel.id)
        toast.show({
          icon: 'x',
          mutedIcon: true,
          text: `Dismissed ${it.rel.t}.`,
          action: { label: 'Undo', onClick: () => releasesStore.mark(it.rel.id, prev === 'gone' ? 'new' : prev) },
        })
      },
      external(it: FeedItem) {
        openExternal(sourceLink(it.rel.id).url)
      },
    }),
    [toast],
  )
}
export type ReleaseActions = ReturnType<typeof useReleaseActions>

export interface ActionDef {
  key: 'seen' | 'got' | 'ext' | 'remind' | 'dismiss'
  icon: IconName
  label: string
  short: string
  on: boolean
  disabled?: boolean
  run: () => void
}

/** Card / panel actions for a release that isn't in the library. */
export function actionsFor(it: FeedItem, act: ReleaseActions, online: boolean): ActionDef[] {
  const seen = it.status === 'seen'
  const acq = it.status === 'acq'
  const out: ActionDef[] = [
    { key: 'seen', icon: 'eye', label: seen ? 'Mark unseen' : 'Mark seen', short: seen ? 'Unseen' : 'Seen', on: seen, run: () => act.toggleSeen(it) },
    { key: 'got', icon: 'check', label: acq ? 'Stop matching' : 'I’ve got it', short: acq ? 'Matching' : 'Got it', on: acq, run: () => act.got(it) },
    { key: 'ext', icon: 'ext', label: `Open on ${sourceLink(it.rel.id).label}`, short: 'Open', on: false, disabled: !online, run: () => act.external(it) },
  ]
  if (it.upcoming)
    out.push({ key: 'remind', icon: it.reminded ? 'bellF' : 'bell', label: it.reminded ? 'Reminder set' : 'Remind me', short: it.reminded ? 'Set' : 'Remind', on: it.reminded, run: () => act.remind(it) })
  out.push({ key: 'dismiss', icon: 'x', label: 'Dismiss', short: 'Dismiss', on: false, run: () => act.dismiss(it) })
  return out
}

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

/** Hero / card button: previews the release's first song that has one. */
export function PreviewButton({ item, variant }: { item: FeedItem; variant: 'card' | 'hero' | 'heroPhone' }) {
  const toast = useToast()
  const pv = usePreview()
  const [busy, setBusy] = useState(false)
  const on = !!pv.key && pv.key.startsWith(`${item.rel.id}#`)
  const label = on ? 'Stop preview' : 'Preview'
  const click = (e: MouseEvent) => {
    e.stopPropagation()
    if (on) return stopPreview()
    if (busy) return
    setBusy(true)
    loadPreviews(item)
      .then((dz) => {
        const j = dz ? dz.tracks.findIndex((t) => t.p) : -1
        if (dz && j >= 0) togglePreview(`${item.rel.id}#${j}`, dz.tracks[j].p!)
        else toast.show({ icon: 'searchOff', mutedIcon: true, text: `No preview found for ${item.rel.t}.` })
      })
      .catch(() => toast.show({ icon: 'offline', mutedIcon: true, text: 'Couldn’t reach Deezer for a preview.' }))
      .finally(() => setBusy(false))
  }
  const icon = on ? 'stop' : 'headphones'
  if (variant === 'card' || variant === 'heroPhone')
    return busy || (on && pv.loading) ? <Spinner /> : <IconButton icon={icon} label={label} pressed={on} variant={variant === 'card' ? 'standard' : 'outlined'} onClick={click} />
  return (
    <Button variant={on ? 'primary' : 'outlined'} size="sm" icon={busy || (on && pv.loading) ? 'progress_activity' : icon} onClick={click}>
      {label}
    </Button>
  )
}

/** Countdown chip on upcoming covers. */
export const Countdown = ({ item, short }: { item: FeedItem; short?: boolean }) => <span className="sn-rl-count">{countdown(item, short)}</span>

/* ── Phone row: drag right = seen, left = dismiss, tap = sheet ── */

export function SwipeRow({
  children,
  seenWord,
  onTap,
  onSeen,
  onDismiss,
}: {
  children: ReactNode
  seenWord: string
  onTap: () => void
  onSeen: () => void
  onDismiss: () => void
}) {
  const [dx, setDx] = useState(0)
  const [drag, setDrag] = useState(false)
  const g = useRef<{ x: number; y: number; id: number; axis: 'x' | 'y' | null; dx: number } | null>(null)
  const suppressClick = useRef(false)

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button > 0) return
    suppressClick.current = false
    g.current = { x: e.clientX, y: e.clientY, id: e.pointerId, axis: null, dx: 0 }
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const s = g.current
    if (!s || s.id !== e.pointerId) return
    const mx = e.clientX - s.x
    const my = e.clientY - s.y
    if (!s.axis) {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return
      s.axis = Math.abs(mx) > Math.abs(my) ? 'x' : 'y'
      if (s.axis === 'x') {
        try {
          e.currentTarget.setPointerCapture(e.pointerId)
        } catch {
          /* ignore */
        }
        setDrag(true)
      }
    }
    if (s.axis !== 'x') return
    s.dx = Math.max(-170, Math.min(170, mx))
    setDx(s.dx)
  }
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const s = g.current
    if (!s || s.id !== e.pointerId) return
    g.current = null
    setDrag(false)
    const action = releaseSwipeAction(s.dx, e.type === 'pointercancel')
    if (e.type === 'pointercancel') {
      setDx(0)
      return
    }
    if (!s.axis) return
    if (s.axis !== 'x') return
    suppressClick.current = true
    if (action === 'dismiss') {
      setDx(-480)
      window.setTimeout(() => {
        onDismiss()
        setDx(0)
      }, 260)
      return
    }
    if (action === 'seen') onSeen()
    setDx(0)
  }

  return (
    <div className="sn-swipe">
      <div className={`sn-swipe-under ${dx > 0 ? 'is-seen' : 'is-dismiss'}`} aria-hidden style={{ opacity: Math.min(1, Math.abs(dx) / 30) }}>
        <span className={dx > 0 ? '' : 'is-off'}>
          <Icon name="visibility" />
          {seenWord}
        </span>
        <span className={dx < 0 ? '' : 'is-off'}>
          Dismiss
          <Icon name="close" />
        </span>
      </div>
      <div
        className={`sn-swipe-row ${drag ? 'is-drag' : ''}`}
        style={{ transform: dx ? `translate3d(${dx}px,0,0)` : undefined }}
        role="button"
        tabIndex={0}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onClick={(e) => {
          if (suppressClick.current) {
            suppressClick.current = false
            e.preventDefault()
            return
          }
          onTap()
        }}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault()
            onTap()
          }
        }}
      >
        {children}
      </div>
    </div>
  )
}
