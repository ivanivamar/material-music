/**
 * New releases detail (DS ReleaseDetail / FollowedArtists). Desktop: a card floating over the right of the
 * stage (sn-rl-float); Esc or a click outside closes it. Phone: the kit bottom Sheet.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Art, Button, Facts, IconButton, QualityBadge, Sheet, Skeleton, Toggle, artistArt } from '../../components/ui'
import { Icon } from '../../design/icons'
import { bandcampSearchUrl, mbReleaseGroupUrl } from '../../lib/musicbrainz'
import { tracksByAlbum, type Catalogue } from '../../state/library'
import { releasesStore, useReleases } from '../../state/releases'
import { countdown, fmtLength, fmtRelDate, fmtRelShort, followedArtists, isOwned, linkCandidates, trackMatches, type FeedItem } from '../../state/releaseViews'
import { albumHref, artistHref, go } from '../../shell/routes'
import { useNowPlaying } from '../library/playback'
import { togglePreview, usePreview } from '../../state/preview'
import { MatchingVeil, ReleaseCover, Spinner, actionsFor, canPreview, mapPreviews, openExternal, playRelease, typeLabel, useDzPreviews, type ReleaseActions } from './parts'

export type PanelState = { kind: 'rel'; id: string } | { kind: 'artists' } | { kind: 'artistFilter' } | null

/* ── Container ───────────────────────────────────────── */

export function ReleasePanel({ open, phone, contentKey, onClose, children }: { open: boolean; phone: boolean; contentKey: string; onClose: () => void; children: ReactNode }) {
  const label = contentKey === 'artists' ? 'Followed artists' : 'Release details'
  useEffect(() => {
    if (!open || phone) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    const onDown = (e: PointerEvent) => {
      const el = e.target as HTMLElement
      // another release row reopens the card with that release; menus, dialogs and toasts stay out of it
      if (el.closest?.('.sn-rl-float, .sn-rl-row, .sn-soon, .sn-ctx-pop, .sn-toast, .sn-dlg-layer, [data-rl-panel]')) return
      onClose()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onDown)
    }
  }, [open, phone, onClose])

  if (phone)
    return (
      <Sheet open={open} onClose={onClose} label={label}>
        {children}
      </Sheet>
    )
  if (!open) return null
  const stage = document.querySelector('.sn-stage') ?? document.body
  return createPortal(
    <div className="sn-rl-float" role="dialog" aria-label={label} key={contentKey}>
      {children}
    </div>,
    stage,
  )
}

function Top({ kicker, onClose }: { kicker: string; onClose: () => void }) {
  return (
    <div className="sn-rl-detail-top">
      <span className="sn-rl-kicker">{kicker}</span>
      <IconButton icon="close" label="Close" size="sm" onClick={onClose} />
    </div>
  )
}

/* ── Release detail ──────────────────────────────────── */

type Preview = { key: string; url: string }

export function ReleaseDetail({ item, c, phone, online, act, onClose }: { item: FeedItem; c: Catalogue; phone: boolean; online: boolean; act: ReleaseActions; onClose: () => void }) {
  const { doc, loadingDetail } = useReleases()
  const id = item.rel.id
  useEffect(() => {
    void releasesStore.ensureDetail(id, 10)
    void releasesStore.ensureLinks(item.mbid, 5)
  }, [id, item.mbid])

  const lib = isOwned(item.status)
  // pre-release / incomplete with a tracklist: the MusicBrainz tracklist, your songs playable, the rest marked
  const partial = (item.status === 'pre' || item.status === 'part') && !!item.detail?.tracks.length
  const loading = !item.detail && loadingDetail.includes(id)
  const links = doc.links[item.mbid]
  const matches = useMemo(() => (lib && !partial ? [] : trackMatches(c, item)), [c, item, lib, partial])
  const matchedIdx = new Set(matches.map((m) => m.index))
  const owner = item.owners[0]
  const now = useNowPlaying()

  // 30 s Deezer previews of songs you don't have yet (Out now only)
  const previews = useDzPreviews(item, online && canPreview(item))
  const mbTracks = item.detail?.tracks ?? []
  const pvMap = previews.state === 'ok' ? (mbTracks.length ? mapPreviews(mbTracks, previews.dz) : previews.dz.tracks.map((_, j) => j)) : []
  const previewAt = (i: number): Preview | null => {
    const j = pvMap[i]
    if (j == null || previews.state !== 'ok') return null
    const url = previews.dz.tracks[j]?.p
    return url ? { key: `${id}#${j}`, url } : null
  }
  const rows: [string, number | null][] = mbTracks.length ? mbTracks : previews.state === 'ok' ? previews.dz.tracks.map((t) => [t.t, t.d]) : []

  const n = item.detail?.tracks.length ?? 0
  const facts: [string, ReactNode][] = [
    ['Released', item.upcoming ? `${fmtRelDate(item.rel.date)} · ${countdown(item).toLowerCase()}` : fmtRelDate(item.rel.date)],
    ['Length', item.detail ? [n ? `${n} ${n === 1 ? 'track' : 'tracks'}` : 'Tracks not listed yet', item.detail.length ? fmtLength(item.detail.length) : null].filter(Boolean).join(' · ') : loading ? <Skeleton key="t" width="60%" height={12} /> : '—'],
    ['Label', item.detail ? (item.detail.label ?? 'Unknown') : loading ? <Skeleton key="l" width="70%" height={12} /> : '—'],
  ]

  let match: { text: string; kind: 'lib' | 'part' | 'soon' } | null = null
  const album = item.match?.albumId ? c.albums[item.match.albumId] : null
  const as = album && album.title !== item.rel.t ? ` as ${album.title}` : ''
  const day = fmtRelShort(item.rel.date)
  if (item.status === 'pre') {
    const num = item.total ? `${item.have} of ${item.total} songs are` : `${item.have} song${item.have === 1 ? ' is' : 's are'}`
    match = { kind: 'part', text: `${num} already in your library${as}. The rest come out on ${day}${item.reminded ? ', and you’ll be reminded that day' : ''}.` }
  } else if (item.status === 'part') {
    const miss = item.total - item.have
    match = { kind: 'part', text: `${item.have} of ${item.total} songs are in your library${as}. ${miss} missing: it moves to In library when ${miss === 1 ? 'it arrives' : 'they arrive'}.` }
  } else if (lib && item.match) {
    match = { kind: 'lib', text: album && album.title !== item.rel.t ? `In your library as ${album.title}` : 'In your library' }
  } else if (matches.length) {
    const m = matches[0]
    const mbTitle = item.detail!.tracks[m.index][0]
    match = { kind: 'part', text: `${mbTitle} ${mbTitle === m.title ? 'is' : `matches ${m.title}`} on ${m.album}, already in your library.${matches.length > 1 ? ` ${matches.length - 1} more song${matches.length > 2 ? 's' : ''} too.` : ''}` }
  } else if (item.upcoming) {
    match = { kind: 'soon', text: item.reminded ? 'You’ll get a notification on release day.' : 'Turn on Remind me to get a notification on release day.' }
  }

  const acts = lib ? null : actionsFor(item, act, online).filter((a) => a.key !== 'ext')
  const matchById = new Map(matches.map((m) => [m.index, m]))
  const partialIds = partial ? matches.map((m) => m.trackId) : []
  const libTracks = lib && item.match ? item.match.trackIds.map((tid) => c.tracks[tid]).filter(Boolean) : []
  const albumTracks = lib && item.match?.albumId ? (tracksByAlbum(c).get(item.match.albumId) ?? libTracks) : libTracks
  const linkList: { label: string; url: string }[] = [
    { label: 'MusicBrainz', url: mbReleaseGroupUrl(id) },
    { label: 'Bandcamp', url: links?.bandcamp ?? bandcampSearchUrl(owner?.name ?? item.rel.a, item.rel.t) },
    ...(links?.homepage ? [{ label: 'Artist site', url: links.homepage }] : []),
  ]
  const tlNote = partial
    ? `${item.have} of ${item.total} in library`
    : lib
      ? 'From your files'
      : rows.length
        ? previews.state === 'ok'
          ? '30 s previews'
          : 'Not in your library'
        : item.detail
          ? 'Not listed yet'
          : loading
            ? 'Asking MusicBrainz'
            : online
              ? ''
              : 'Needs a connection'

  return (
    <aside className={`sn-rl-detail ${phone ? 'is-phone' : ''}`}>
      <Top kicker={`${typeLabel(item)} · ${item.upcoming ? `out ${day}` : day}`} onClose={onClose} />
      <div className="sn-rl-detail-head">
        <span className="sn-art">
          <ReleaseCover item={item} size="lg" />
          {item.upcoming && (
            <span className="sn-rl-count">
              <b>{countdown(item)}</b>
            </span>
          )}
          {item.status === 'acq' && <MatchingVeil />}
        </span>
        <div className="sn-rl-detail-id">
          <h2>{item.rel.t}</h2>
          <a
            className="sn-rl-detail-artist"
            href={owner && !item.external ? artistHref(owner.id) : undefined}
            onClick={(e) => {
              e.preventDefault()
              if (owner && !item.external) go(artistHref(owner.id))
            }}
          >
            {item.rel.a}
          </a>
        </div>
      </div>

      {match && (
        <div className={`sn-rl-match ${match.kind === 'lib' ? 'is-lib' : match.kind === 'soon' ? 'is-soon' : ''}`}>
          <Icon name={match.kind === 'lib' ? 'check_circle' : match.kind === 'soon' ? 'schedule' : 'library_music'} />
          <span>{match.text}</span>
          {match.kind === 'lib' && item.match?.quality && <QualityBadge kind={/24|hi-?res/i.test(item.match.quality) ? "flac24" : "flac16"}>{item.match.quality}</QualityBadge>}
        </div>
      )}

      <div className="sn-rl-acts">
        {lib ? (
          <>
            <Button variant="primary" size="sm" icon="play_arrow" onClick={() => playRelease(item)}>
              Play
            </Button>
            {item.match?.albumId && (
              <Button variant="outlined" size="sm" icon="album" onClick={() => go(albumHref(item.match!.albumId!))}>
                Open album
              </Button>
            )}
            {item.status === 'pre' && (
              <Button variant={item.reminded ? 'primary' : 'outlined'} size="sm" icon={item.reminded ? 'notifications_active' : 'notifications'} onClick={() => act.remind(item)}>
                {item.reminded ? 'Reminder set' : 'Remind me'}
              </Button>
            )}
            <IconButton
              icon="close"
              label="Dismiss"
              variant="outlined"
              onClick={() => {
                act.dismiss(item)
                onClose()
              }}
            />
          </>
        ) : (
          acts!.map((a) => {
            if (a.key === 'dismiss')
              return (
                <IconButton
                  key={a.key}
                  icon="close"
                  label="Dismiss"
                  variant="outlined"
                  onClick={() => {
                    a.run()
                    onClose()
                  }}
                />
              )
            if (a.key === 'seen') return <IconButton key={a.key} icon={a.on ? 'visibility_off' : 'visibility'} label={a.label} variant="outlined" pressed={a.on} onClick={a.run} />
            const icon = a.key === 'remind' ? (a.on ? 'notifications_active' : 'notifications') : a.key === 'got' ? 'library_add_check' : 'check'
            return (
              <Button key={a.key} variant={a.on ? 'primary' : 'outlined'} size="sm" icon={a.key === 'got' && item.status === 'acq' ? 'progress_activity' : icon} disabled={a.disabled} onClick={a.run}>
                {a.label}
              </Button>
            )
          })
        )}
      </div>

      {item.status === 'acq' && <LinkPicker item={item} c={c} act={act} />}

      <Facts layout="rows" items={facts} />

      <div className="sn-rl-links">
        {linkList.map((l) => (
          <Button key={l.label} variant="text" size="sm" endIcon="open_in_new" disabled={!online} onClick={() => openExternal(l.url)}>
            {l.label}
          </Button>
        ))}
      </div>

      <div className="sn-rl-tl">
        <div className="sn-rl-tl-head">
          <span>Tracklist</span>
          <span>{tlNote}</span>
        </div>
        {partial
          ? item.detail!.tracks.map(([t, d], i) => {
              const m = matchById.get(i)
              if (!m) return <SongRow key={i} n={i + 1} title={t} preview={previewAt(i)} right={item.upcoming ? countdown(item, true) : d ? fmtLength(d) : ''} />
              return <SongRow key={i} n={i + 1} title={t} mine playing={now.id === m.trackId} onPlay={() => playRelease({ ...item, match: { ...item.match!, trackIds: partialIds } }, partialIds.indexOf(m.trackId))} />
            })
          : lib
            ? albumTracks.map((t, i) => <SongRow key={t.id} n={t.track ?? i + 1} title={t.title} mine playing={now.id === t.id} onPlay={() => playRelease({ ...item, match: { ...item.match!, trackIds: albumTracks.map((x) => x.id) } }, i)} />)
            : rows.length
              ? rows.map(([t], i) => <SongRow key={i} n={i + 1} title={t} preview={previewAt(i)} mine={matchedIdx.has(i)} />)
              : loading
                ? Array.from({ length: 5 }, (_, i) => <Skeleton key={i} width={`${50 + ((i * 17) % 35)}%`} height={14} style={{ margin: '13px 0' }} />)
                : item.upcoming && <p className="sn-rl-tl-none">The tracklist shows up here once MusicBrainz lists it.</p>}
      </div>
    </aside>
  )
}

/** A tracklist row: play your own copy, or a 30 s preview of one you don't have. */
function SongRow({ n, title, mine, playing, onPlay, preview, right }: { n: number; title: string; mine?: boolean; playing?: boolean; onPlay?: () => void; preview?: Preview | null; right?: string }) {
  const pv = usePreview()
  const on = !!preview && pv.key === preview.key
  return (
    <div className={`sn-rl-song ${playing || on ? 'is-playing' : ''} ${mine ? 'is-mine' : ''}`}>
      <span className="n">{n}</span>
      <span className="t">
        {title}
        {on && (
          <i className="sn-rl-song-bar">
            <b style={{ width: `${Math.round(pv.progress * 100)}%` }} />
          </i>
        )}
      </span>
      {mine ? <Icon name="check" className="sn-rl-song-mine" /> : <span className="sn-t-caption sn-t-faint">{right}</span>}
      {onPlay ? (
        <IconButton icon="play_arrow" label={`Play ${title}`} size="sm" onClick={onPlay} />
      ) : preview ? (
        on && pv.loading ? (
          <Spinner />
        ) : (
          <IconButton icon={on ? 'stop' : 'play_arrow'} label={`${on ? 'Stop preview of' : 'Preview'} ${title}`} size="sm" onClick={() => togglePreview(preview.key, preview.url)} />
        )
      ) : (
        <span />
      )}
    </div>
  )
}

/* ── "It's in my library as…" (matching) ─────────────── */

/**
 * While a release is matching: the album may already be in the library under another title (another edition,
 * a renamed folder) or another artist. Its artists' albums, newest first, or any album by search.
 */
function LinkPicker({ item, c, act }: { item: FeedItem; c: Catalogue; act: ReleaseActions }) {
  const [q, setQ] = useState('')
  const cands = useMemo(() => linkCandidates(c, item), [c, item])
  const fq = q.trim().toLowerCase()
  const shown = fq ? Object.values(c.albums).filter((a) => a.title.toLowerCase().includes(fq) || a.artist.toLowerCase().includes(fq)).slice(0, 30) : cands.slice(0, 30)
  return (
    <div className="sn-rl-tl">
      <div className="sn-rl-tl-head">
        <span>Already in your library?</span>
      </div>
      <p className="sn-rl-tl-none">Still looking for an album called {item.rel.t}. If you have it under another name, pick it:</p>
      <label className="sn-search">
        <Icon name="search" />
        <input type="search" placeholder="Search your albums" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search your albums" />
      </label>
      {shown.length ? (
        shown.map((a) => (
          <button key={a.id} type="button" className="sn-rl-song sn-rl-link" onClick={() => act.linkTo(item, a.id, a.title)}>
            <Art fileId={a.cover} size={32} />
            <span className="t">{a.title}</span>
            <span className="sn-t-caption sn-t-faint">{fq ? a.artist : (a.year ?? '')}</span>
            <Icon name="check" />
          </button>
        ))
      ) : (
        <p className="sn-rl-tl-none">{fq ? 'No album matches.' : 'No albums by this artist in your library. Search for it above.'}</p>
      )}
    </div>
  )
}

/* ── Followed artists ────────────────────────────────── */

export function FollowedArtists({ c, phone, onClose }: { c: Catalogue; phone: boolean; onClose: () => void }) {
  const { doc } = useReleases()
  const [q, setQ] = useState('')
  const rows = useMemo(() => followedArtists(c, doc), [c, doc])
  const mutedN = rows.filter((r) => r.muted).length
  const fq = q.trim().toLowerCase()
  const shown = fq ? rows.filter((r) => r.artist.name.toLowerCase().includes(fq)) : rows
  const hideRe = doc.hideReissues[0]

  return (
    <aside className={`sn-rl-detail sn-rl-artists ${phone ? 'is-phone' : ''}`}>
      <Top kicker="New releases · settings" onClose={onClose} />
      <div>
        <h2 className="sn-rl-artists-title">Followed artists</h2>
        <p className="sn-rl-artists-sub">
          {rows.length} artists · {mutedN} muted
        </p>
      </div>
      <p className="sn-rl-explain">Every artist in your library is followed, plus the ones you follow from outside it. Muted artists are still checked, just kept out of the list.</p>
      <div className="sn-rl-opt">
        <div>
          <div className="t">Hide reissues and deluxe editions</div>
          <div className="s">Remasters, anniversary and expanded editions</div>
        </div>
        <Toggle checked={hideRe} onChange={(v) => releasesStore.setHideReissues(v)} label="Hide reissues and deluxe editions" />
      </div>
      <label className="sn-search">
        <Icon name="search" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Filter ${rows.length} artists`} aria-label="Filter artists" />
        {q && <IconButton icon="close" label="Clear filter" size="sm" onClick={() => setQ('')} />}
      </label>
      <div className="sn-rl-artist-list" data-sheet-scroll>
        {shown.map((r) => (
          <div key={r.artist.id} className={`sn-rl-artist ${r.muted ? 'is-muted' : ''}`}>
            <Art {...artistArt(r.artist)} />
            <div className="sn-rl-artist-text">
              <div className="t">{r.artist.name}</div>
              <div className="s">{r.dz != null ? `Not in your library · ${r.line}` : r.line}</div>
            </div>
            {r.dz != null && (
              <Button variant="text" size="sm" onClick={() => releasesStore.follow(r.dz!, null)}>
                Unfollow
              </Button>
            )}
            <Toggle checked={!r.muted} onChange={(v) => releasesStore.setMuted(r.artist.id, !v)} label={`${r.muted ? 'Unmute' : 'Mute'} ${r.artist.name}`} />
          </div>
        ))}
        {!shown.length && <p className="sn-rl-explain">No artist matches “{q.trim()}”.</p>}
      </div>
    </aside>
  )
}
