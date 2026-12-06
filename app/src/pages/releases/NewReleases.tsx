/**
 * New releases (Nov 2026 canvas "New releases page"): one page, your artists only — the daily
 * MusicBrainz sweep of the library artists plus the Deezer artists you follow. Related artists live
 * on the artist pages now (Fans also like), so there is no Discover tab, no hero and no tabs.
 *
 *   FROM 142 ARTISTS YOU FOLLOW · CHECKED TODAY 06:12
 *   New releases                                              ⟳  [⚙ Followed artists]
 *   (All) (Albums) (Singles & EPs)                     2 NEW · 3 SEEN   (Show seen)
 *   COMING SOON ——— n          compact cards, bell = remind me (notification at 09:00 on Android)
 *   THIS WEEK ———               rows: cover · title / artist / facts · status · Preview | Play · ✓ 👁 ✕
 *   EARLIER THIS MONTH ———
 *   OLDER ———
 *
 * A row opens the release panel (tracklist with previews, links, match), or the album when it's
 * already in the library (all or some songs; desktop rows keep an ⓘ for the panel). Phone: swipe a row right for
 * seen, left to dismiss. `#/new?rel=<id>` (Home, notifications) opens a release; `?artists` the list.
 */
import { useEffect, useMemo, useState, type MouseEvent } from 'react'
import { Alert, Button, Chip, IconButton, LinearProgress, OfflineBanner, StickyTitle } from '../../components/ui'
import { Icon } from '../../design/icons'
import { PreviewRing } from '../../components/list/PreviewRing'
import { useOnline } from '../../state/downloads'
import { useHistory } from '../../state/history'
import { useLibrary, type Catalogue } from '../../state/library'
import { nowPlayingStore } from '../../state/nowPlaying'
import { releasesStore, sweepTargets, useReleases } from '../../state/releases'
import { buildFeed, fmtStamp, isOwned, type FeedItem } from '../../state/releaseViews'
import { stopPreview, usePreview } from '../../state/preview'
import { useIsPhone } from '../../state/viewport'
import { go, href, replace } from '../../shell/routes'
import { registerBack } from '../../native/backButton'
import { FollowedArtists, ReleaseDetail, ReleasePanel, type PanelState } from './ReleasePanel'
import { MatchingVeil, PreviewButton, ReleaseCover, SwipeRow, canPreview, ownedCount, playRelease, useReleaseActions, type ReleaseActions } from './parts'
import { agoLabel, firstClip, ownedAlbumHref, relFacts, typeWord } from './relText'

type TypeFilter = 'all' | 'album' | 'short'
const TYPES: [TypeFilter, string][] = [
  ['all', 'All'],
  ['album', 'Albums'],
  ['short', 'Singles & EPs'],
]
let sessionType: TypeFilter = 'all'
const DAY = 86_400_000
const SOON_SHOWN = 6

export function NewReleases() {
  const { data } = useLibrary()
  if (!data) return null
  return <Page c={data} />
}

function panelFromHash(): PanelState {
  const h = window.location.hash
  if (h.includes('?artists')) return { kind: 'artists' }
  const m = /\?rel=([^&]+)/.exec(h)
  if (m) {
    try {
      return { kind: 'rel', id: decodeURIComponent(m[1]) }
    } catch {
      return null
    }
  }
  return null
}

/** Seen by the user (a release that's partly in the library follows its stored mark). */
const isSeen = (it: FeedItem) => it.status === 'seen' || (isOwned(it.status) && it.mark === 'seen')

function Page({ c }: { c: Catalogue }) {
  const rs = useReleases()
  const history = useHistory()
  const phone = useIsPhone()
  const online = useOnline()
  const feed = buildFeed(rs.doc, c, history.plays, rs.prefs)
  const artistsN = useMemo(() => sweepTargets(c, rs.doc).length, [c, rs.doc])
  const [type, setTypeState] = useState<TypeFilter>(sessionType)
  const setType = (t: TypeFilter) => {
    sessionType = t
    setTypeState(t)
  }
  const showSeen = rs.prefs.status !== 'new'
  const [allSoon, setAllSoon] = useState(false)

  const [panel, setPanelState] = useState<PanelState>(() => panelFromHash())
  const [shown, setShown] = useState<PanelState>(panel)
  useEffect(() => {
    const take = () => {
      const p = panelFromHash()
      if (!p) return
      setPanelState(p)
      setShown(p)
      if (p.kind === 'rel') {
        const m = releasesStore.get().doc.marks[p.id]?.[0]
        if (!m || m === 'new') releasesStore.mark(p.id, 'seen')
      }
      replace(href('new'))
    }
    take()
    window.addEventListener('hashchange', take)
    return () => window.removeEventListener('hashchange', take)
  }, [])

  const setPanel = (p: PanelState | ((prev: PanelState) => PanelState)) =>
    setPanelState((prev) => {
      const next = typeof p === 'function' ? p(prev) : p
      if (next) setShown(next)
      return next
    })
  const close = () => setPanelState(null)
  const act = useReleaseActions({ onDismissed: (id) => setPanel((p) => (p?.kind === 'rel' && p.id === id ? null : p)) })

  // a song preview doesn't follow you out of New releases
  useEffect(() => () => stopPreview(), [])

  useEffect(() => {
    if (releasesStore.due()) void releasesStore.sweep()
    else void releasesStore.fillDetails()
  }, [])

  useEffect(() => {
    if (!panel) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (nowPlayingStore.get().open) return
      e.preventDefault()
      setPanelState(null)
    }
    window.addEventListener('keydown', onKey)
    const unBack = registerBack(() => {
      setPanelState(null)
      return true
    })
    return () => {
      window.removeEventListener('keydown', onKey)
      unBack()
    }
  }, [panel])

  const details = (it: FeedItem) => {
    if (it.status === 'new') releasesStore.mark(it.rel.id, 'seen')
    setPanel({ kind: 'rel', id: it.rel.id })
  }
  // in the library (all or some songs) → its album; else the panel
  const open = (it: FeedItem) => {
    const lib = ownedAlbumHref(it)
    if (!lib) return details(it)
    if (it.status === 'new' || it.mark === 'new') releasesStore.mark(it.rel.id, 'seen')
    go(lib)
  }
  const detailItem = shown?.kind === 'rel' ? feed.byId.get(shown.id) : undefined

  // what the page shows: visible releases (not dismissed, not complete in the library, artist followed)
  const view = useMemo(() => {
    const byType = (it: FeedItem) => type === 'all' || (type === 'album' ? it.rel.type === 'album' : it.rel.type === 'ep' || it.rel.type === 'single')
    const live = feed.all.filter((it) => it.visible && byType(it))
    const soon = live.filter((it) => it.upcoming).sort((a, b) => a.day - b.day)
    const out = live.filter((it) => !it.upcoming)
    const counts = { fresh: out.filter((it) => !isSeen(it)).length, seen: out.filter(isSeen).length }
    const list = showSeen ? out : out.filter((it) => it.status === 'acq' || !isSeen(it))
    const t0 = new Date()
    t0.setHours(0, 0, 0, 0)
    const weekStart = t0.getTime() - 6 * DAY
    const monthStart = new Date(t0.getFullYear(), t0.getMonth(), 1).getTime()
    const groups = [
      { key: 'week', label: 'This week', items: list.filter((it) => it.day >= weekStart) },
      { key: 'month', label: 'Earlier this month', items: list.filter((it) => it.day < weekStart && it.day >= monthStart) },
      { key: 'older', label: 'Older', items: list.filter((it) => it.day < Math.min(weekStart, monthStart)) },
    ].filter((g) => g.items.length)
    return { soon, counts, groups, any: live.length > 0 }
  }, [feed, type, showSeen])

  const firstSweep = !rs.doc.sweep.at
  const soonShown = allSoon ? view.soon : view.soon.slice(0, phone ? 12 : SOON_SHOWN)
  const sw = rs.sweeping
  const at = rs.doc.sweep.at
  const line = sw ? `Checking · ${sw.done} of ${sw.total} artists` : at ? `${phone ? '' : `From ${artistsN} artists you follow · `}checked ${fmtStamp(at).toLowerCase()}` : `${artistsN} artists · not checked yet`
  const check = () => !sw && void releasesStore.sweep({ manual: true })
  const artistsBtn = (sm?: boolean) =>
    phone ? (
      <IconButton icon="tune" label="Followed artists" size={sm ? 'sm' : undefined} onClick={() => setPanel({ kind: 'artists' })} />
    ) : (
      <Button variant={panel?.kind === 'artists' ? 'primary' : 'outlined'} size="sm" icon="tune" onClick={() => setPanel(panel?.kind === 'artists' ? null : { kind: 'artists' })}>
        Followed artists
      </Button>
    )

  return (
    <div className={`sn-rl ${phone ? 'is-phone' : ''}`}>
      <StickyTitle title="New releases" sub={line}>
        <IconButton icon="refresh" label="Check now" size="sm" className={sw ? 'is-spinning' : undefined} disabled={!online && !sw} onClick={check} />
        {artistsBtn(true)}
      </StickyTitle>
      <header className="sn-rl-head">
        <div className="sn-rl-head-text">
          <span className="sn-rl-kicker">{line}</span>
          <h1>New releases</h1>
        </div>
        <IconButton icon="refresh" label={sw ? 'Checking MusicBrainz' : 'Check now'} className={sw ? 'is-spinning' : undefined} disabled={!online && !sw} onClick={check} />
        {artistsBtn()}
      </header>
      {sw && <LinearProgress value={sw.total ? sw.done / sw.total : 0} />}

      {!online && <OfflineBanner meta={rs.doc.sweep.at ? `Last checked ${fmtStamp(rs.doc.sweep.at).toLowerCase()}` : undefined} />}
      {rs.error && (
        <Alert
          tone="danger"
          icon="error"
          role="alert"
          actions={
            <Button variant="text" size="sm" onClick={() => void releasesStore.sweep({ manual: true })}>
              Retry
            </Button>
          }
        >
          Couldn’t finish the check. {rs.error.status === 503 || rs.error.status === 429 ? 'MusicBrainz is busy; it retries shortly.' : 'MusicBrainz didn’t answer.'}
        </Alert>
      )}

      {(view.any || type !== 'all' || !firstSweep) && (
        <div className="sn-rl-tools">
          <div className="sn-chips">
            {TYPES.map(([k, label]) => (
              <Chip key={k} selected={type === k} onClick={() => setType(k)}>
                {label}
              </Chip>
            ))}
          </div>
          <span className="sn-rl-flex" />
          {!phone && (
            <span className="sn-rl-counts">
              {view.counts.fresh} new · {view.counts.seen} seen
            </span>
          )}
          <Chip selected={showSeen} onClick={() => releasesStore.setPrefs({ status: showSeen ? 'new' : 'all' })}>
            <Icon name={showSeen ? 'visibility' : 'visibility_off'} />
            Show seen
          </Chip>
        </div>
      )}

      {view.soon.length > 0 && (
        <section className="sn-rl-sec">
          <div className="sn-rl-sec-head">
            <h2>Coming soon</h2>
            <span>{phone ? view.soon.length : `${view.soon.length} · tap the bell for a notification on the day`}</span>
          </div>
          <div className="sn-soon-row">
            {soonShown.map((it) => (
              <SoonCard key={it.rel.id} item={it} act={act} onOpen={open} selected={!phone && shown?.kind === 'rel' && shown.id === it.rel.id && !!panel} />
            ))}
          </div>
          {view.soon.length > soonShown.length && (
            <button type="button" className="sn-link-btn" onClick={() => setAllSoon(true)}>
              Show all {view.soon.length}
            </button>
          )}
        </section>
      )}

      {view.groups.map((g) => (
        <section key={g.key} className="sn-rl-sec">
          <div className="sn-rl-sec-head">
            <h2>{g.label}</h2>
            <span>{g.items.length}</span>
          </div>
          <div className="sn-rl-rows">
            {g.items.map((it) =>
              phone ? (
                <SwipeRow key={it.rel.id} seenWord={it.status === 'seen' ? 'Unseen' : 'Seen'} onTap={() => open(it)} onSeen={() => act.toggleSeen(it)} onDismiss={() => act.dismiss(it)}>
                  <Row item={it} act={act} online={online} onOpen={open} onDetails={details} phone />
                </SwipeRow>
              ) : (
                <Row key={it.rel.id} item={it} act={act} online={online} onOpen={open} onDetails={details} selected={shown?.kind === 'rel' && shown.id === it.rel.id && !!panel} />
              ),
            )}
          </div>
        </section>
      ))}
      {phone && view.groups.length > 0 && <p className="sn-rl-hint">Swipe right for seen, left to dismiss</p>}

      {!rs.sweeping && view.groups.length === 0 && view.soon.length === 0 && (
        <div className="sn-rl-empty">
          <div className="sn-drop-tile">
            <Icon name={firstSweep ? 'radar' : 'done_all'} />
          </div>
          <h2>{firstSweep ? 'Nothing checked yet' : type !== 'all' || !showSeen ? 'Nothing here with these filters' : 'All caught up'}</h2>
          <p>
            {firstSweep
              ? 'Your artists are checked on MusicBrainz once a day. The first check starts as soon as you’re online.'
              : type !== 'all' || !showSeen
                ? 'Try All, or turn on Show seen.'
                : 'Recent releases from your artists are in your library or dismissed. The next check runs at 06:00.'}
          </p>
          {firstSweep ? (
            <Button variant="primary" icon="refresh" onClick={check}>
              Check now
            </Button>
          ) : (
            <Button variant="outlined" icon="tune" onClick={() => setPanel({ kind: 'artists' })}>
              Followed artists
            </Button>
          )}
        </div>
      )}

      <ReleasePanel open={!!panel} phone={phone} onClose={close} contentKey={shown?.kind === 'rel' ? shown.id : (shown?.kind ?? '')}>
        {shown?.kind === 'artists' && <FollowedArtists c={c} phone={phone} onClose={close} />}
        {detailItem && <ReleaseDetail item={detailItem} c={c} phone={phone} online={online} act={act} onClose={close} />}
      </ReleasePanel>
    </div>
  )
}

/* ── Coming soon card ────────────────────────────────── */

function SoonCard({ item, act, onOpen, selected }: { item: FeedItem; act: ReleaseActions; onOpen: (it: FeedItem) => void; selected?: boolean }) {
  return (
    <div className={`sn-soon ${selected ? 'is-selected' : ''}`} role="button" tabIndex={0} onClick={() => onOpen(item)} onKeyDown={(e) => e.key === 'Enter' && onOpen(item)}>
      <span className="sn-art">
        <ReleaseCover item={item} size="xs" />
      </span>
      <div className="sn-soon-text">
        <span className={`sn-soon-when ${item.reminded ? 'is-on' : ''}`}>
          {item.daysTo <= 1 ? 'Tomorrow' : `In ${item.daysTo} days`} · {new Date(item.day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
        </span>
        <span className="sn-soon-t">{item.rel.t}</span>
        <span className="sn-soon-a">
          {item.owners[0]?.name ?? item.rel.a} · {typeWord(item)}
        </span>
      </div>
      <IconButton
        icon={item.reminded ? 'notifications_active' : 'notifications'}
        label={item.reminded ? 'Reminder set' : 'Remind me'}
        pressed={item.reminded}
        onClick={(e: MouseEvent) => {
          e.stopPropagation()
          act.remind(item)
        }}
      />
    </div>
  )
}

/* ── Rows ────────────────────────────────────────────── */

function StatusTag({ item }: { item: FeedItem }) {
  if (item.status === 'lib')
    return (
      <span className="sn-rl-tag is-lib">
        <Icon name="check" />
        In library
      </span>
    )
  if (isOwned(item.status)) return <span className="sn-rl-tag is-part">{ownedCount(item)}</span>
  if (item.status === 'acq') return <span className="sn-rl-tag is-part">Matching</span>
  if (item.status === 'seen') return <span className="sn-rl-tag is-seen">Seen</span>
  return null
}

function PreviewLine({ item }: { item: FeedItem }) {
  const pv = usePreview()
  if (!pv.key || !pv.key.startsWith(`${item.rel.id}#`)) return null
  const n = Number(pv.key.split('#')[1]) + 1
  return (
    <div className="sn-rl-pv">
      <span>Preview · song {n}</span>
      <i>
        <b style={{ width: `${Math.round(pv.progress * 100)}%` }} />
      </i>
      <span>{Math.round(pv.progress * 30)} s / 30 s</span>
    </div>
  )
}

function Row({ item, act, online, onOpen, onDetails, phone, selected }: { item: FeedItem; act: ReleaseActions; online: boolean; onOpen: (it: FeedItem) => void; onDetails: (it: FeedItem) => void; phone?: boolean; selected?: boolean }) {
  const owned = isOwned(item.status)
  const seen = item.status === 'seen'
  const stop = (e: MouseEvent) => e.stopPropagation()
  const facts = `${relFacts(item)} · ${agoLabel(item).toLowerCase()}`
  return (
    <div className={`sn-rl-row ${selected ? 'is-selected' : ''} ${seen && !owned ? 'is-seen' : ''} ${phone ? 'is-phone' : ''}`} role={phone ? undefined : 'button'} tabIndex={phone ? undefined : 0} onClick={phone ? undefined : () => onOpen(item)} onKeyDown={phone ? undefined : (e) => e.key === 'Enter' && onOpen(item)}>
      <span className="sn-art">
        <ReleaseCover item={item} size="sm" />
        {item.status === 'acq' && <MatchingVeil compact />}
      </span>
      <div className="sn-rl-text">
        <div className="sn-rl-title">
          {item.status === 'new' && <span className="sn-rl-dot" role="img" aria-label="New" />}
          <span>{item.rel.t}</span>
        </div>
        <div className="sn-rl-artist">{item.owners.map((x) => x.name).join(', ') || item.rel.a}</div>
        <div className="sn-rl-facts">
          {phone ? `${typeWord(item)} · ${agoLabel(item).toLowerCase()}` : facts}
          {phone && <StatusTag item={item} />}
        </div>
        <PreviewLine item={item} />
      </div>
      {phone ? (
        <span onClick={stop} onPointerDown={stop}>
          {owned ? <IconButton icon="play_arrow" label={`Play ${item.rel.t}`} variant="filled" onClick={() => playRelease(item)} /> : canPreview(item) && online && <PreviewRing id={item.rel.id} load={() => firstClip(item)} label={`Preview ${item.rel.t}`} size={40} />}
        </span>
      ) : (
        <>
          <div className="sn-rl-side">
            <StatusTag item={item} />
            <div className="sn-rl-hover" onClick={stop}>
              {!owned && <IconButton icon="library_add_check" label={item.status === 'acq' ? 'Stop matching' : 'I’ve got it'} size="sm" pressed={item.status === 'acq'} onClick={() => act.got(item)} />}
              {!owned && <IconButton icon={seen ? 'visibility_off' : 'visibility'} label={seen ? 'Mark unseen' : 'Mark seen'} size="sm" onClick={() => act.toggleSeen(item)} />}
              {owned && <IconButton icon="info" label="Release details" size="sm" onClick={() => onDetails(item)} />}
              <IconButton icon="close" label="Dismiss" size="sm" onClick={() => act.dismiss(item)} />
            </div>
          </div>
          <span onClick={stop}>
            {owned ? (
              <Button variant="primary" size="sm" icon="play_arrow" onClick={() => playRelease(item)}>
                Play
              </Button>
            ) : (
              canPreview(item) && online && <PreviewButton item={item} variant="hero" />
            )}
          </span>
        </>
      )}
    </div>
  )
}
