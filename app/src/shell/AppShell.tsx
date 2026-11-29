/**
 * App shell (DS AppShell / PhoneShell).
 * Desktop: the Sidebar on the black shell; beside it the content card (22px corners, 10px inset) with the
 * sticky Topbar, the scrolling page, the Up next / Lyrics / Ask popup, the full player sheet and the player
 * bar pinned to its bottom.
 * Phone: the page edge to edge under the phone top bar, the mini player above the NavBar, the full player
 * over the screen, and the account / Ask / device sheets.
 * Keeps the library in sync and surfaces session / sync events as toasts.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useToast } from '../components/ui'
import { libraryStore, onLibraryUpdated, useLibrary } from '../state/library'
import { FullPlayer, FullPlayerPhone } from '../nowplaying/FullPlayer'
import { PlayerPanel } from '../nowplaying/PlayerPanel'
import { nowPlayingStore, useNowPlayingUi } from '../state/nowPlaying'
import { onPlayerNotice, playerStore } from '../state/player'
import { focusLibrarySearch } from '../state/search'
import { sessionStore, useSession } from '../state/session'
import { PlayerBar } from './PlayerBar'
import { NavBar, PhoneMiniPlayer, PhoneTopBar } from './PhoneBars'
import { Topbar } from './Topbar'
import { useIsPhone } from '../state/viewport'
import { appUpdate, usePwa } from '../lib/pwa'
import { nativeUpdates, useNativeUpdates } from '../native/updates'
import { Sidebar } from './Sidebar'
import { TopbarSlot } from './topbarSlot'
import { markStuck } from './sticky'
import { ActionHost } from '../actions/ActionHost'
import { ArtistPickerHost } from '../components/ArtistPicker'
import { djStore } from '../state/dj'
import { albumHref, go, href, navKeyOf, releaseHref, type Route } from './routes'
import { albumOffline, downloadsStore, qualityOf, trackOffline } from '../state/downloads'
import { fmtBytes, plural } from '../state/views'
import { onAlbumAdded, useUpload } from '../state/upload'
import { onLyricsRun } from '../state/health'
import { uploadSummary } from '../state/uploadViews'
import { onReleasesEvent, releasesStore, useReleases } from '../state/releases'
import { buildFeed, fmtClock } from '../state/releaseViews'
import { historyStore, useHistory } from '../state/history'
import { playRelease } from '../pages/releases/parts'
import { useConcerts } from '../state/concerts'
import { buildShows, nearbyShows } from '../state/concertViews'
import { syncStore } from '../sync/playerSync'
import { AccountMenu } from '../pages/AccountMenu'
import { AskPanel, AskSheet } from '../ask/AskPanel'
import { useAmbienceUrl } from '../state/ambience'

export function AppShell({ route, children }: { route: Route; children: ReactNode }) {
  const toast = useToast()
  const session = useSession()
  const lib = useLibrary()
  const mainRef = useRef<HTMLElement>(null)
  const np = useNowPlayingUi()
  const phone = useIsPhone()

  // phone layout flag for CSS that lives outside the shell (toasts)
  useEffect(() => {
    if (!phone) return
    document.documentElement.setAttribute('data-phone', '')
    return () => document.documentElement.removeAttribute('data-phone')
  }, [phone])

  // Check Drive for a newer library.json whenever we (re)gain a valid session.
  useEffect(() => {
    if (session.status === 'signed-in') void libraryStore.sync()
  }, [session.status])

  // "Library updated" after a background refresh
  useEffect(
    () =>
      onLibraryUpdated(({ added }) => {
        const parts = [added.albums && plural(added.albums, 'album', 'albums'), added.tracks && plural(added.tracks, 'song', 'songs')].filter(Boolean)
        toast.show({ icon: 'check', text: 'Library updated from Drive.', meta: parts.length ? `${parts.join(' and ')} added` : 'Tags changed' })
      }),
    [toast],
  )

  // Android (phase D): an album finished downloading.
  useEffect(
    () =>
      downloadsStore.onAlbumDone((albumId) => {
        const s = downloadsStore.get()
        const album = libraryStore.get().data?.albums[albumId]
        const off = albumOffline(s, albumId)
        if (!album) return
        toast.show({
          icon: 'check',
          text: `${album.title} downloaded`,
          meta: `${fmtBytes(off.bytesDone)} · ${s.prefs.quality === 'flac' ? 'FLAC' : 'Opus 160'}`,
          action: { label: 'View', onClick: () => go(albumHref(albumId)) },
        })
      }),
    [toast],
  )

  // Android: a song downloaded on its own (track menu → Download) finished.
  useEffect(
    () =>
      downloadsStore.onTrackDone((trackId) => {
        const s = downloadsStore.get()
        const t = libraryStore.get().data?.tracks[trackId]
        if (!t) return
        const off = trackOffline(s, t)
        toast.show({
          icon: 'check',
          text: `${t.title} downloaded`,
          meta: `${fmtBytes(off.bytes)} · ${qualityOf(s.prefs, t.albumId) === 'flac' || !t.mobile?.id ? 'FLAC' : 'Opus 160'}`,
          action: { label: 'View', onClick: () => go(albumHref(t.albumId)) },
        })
      }),
    [toast],
  )

  // Upload (steps 10, 24): progress toast while away from the Upload page, "added" toast per release,
  // nav badge "4 !" while releases need you (else "n/m" while uploading).
  const up = useUpload()
  const upRun = uploadSummary(up, lib.data)
  const onUploadPage = route.kind === 'app' && route.key === 'upload'
  const upToast = useRef<number | null>(null)
  const upAlbum = upRun.active
  useEffect(() => {
    if (!upRun.running || onUploadPage || !upAlbum) {
      if (upToast.current !== null) toast.dismiss(upToast.current)
      upToast.current = null
      return
    }
    const t = {
      icon: 'upload' as const,
      text: `Uploading ${upAlbum.title}`,
      meta: `${Math.min(upRun.total, upRun.done + 1)} of ${upRun.total}`,
      progress: upRun.ratio,
      action: { label: 'Show', onClick: () => go(href('upload')) },
      duration: 0,
    }
    if (upToast.current === null) upToast.current = toast.show(t)
    else toast.update(upToast.current, t)
  }, [upRun.running, onUploadPage, upAlbum, upRun.done, upRun.total, upRun.ratio, toast])
  useEffect(
    () =>
      onAlbumAdded((r) => {
        toast.show({
          icon: 'check',
          text: `${r.title} is in your library.`,
          meta: r.failed ? `${plural(r.added, 'song', 'songs')} added · ${r.failed} failed` : `${plural(r.added, 'song', 'songs')} added`,
          action: { label: 'View', onClick: () => go(albumHref(r.albumId)) },
        })
      }),
    [toast],
  )

  // Library health (step 35): lyrics found for freshly uploaded songs
  useEffect(
    () =>
      onLyricsRun((e) => {
        if (!e.auto || !e.saved) return
        toast.show({ icon: 'lyrics', text: `Lyrics saved for ${plural(e.saved, 'song', 'songs')}.`, meta: e.tried > e.saved ? `${e.tried - e.saved} not on LRCLIB` : 'From LRCLIB', action: { label: 'Health', onClick: () => go(href('health')) } })
      }),
    [toast],
  )

  // New releases (step 11): sidebar count / tab dot, and the feed's toasts from anywhere in the app.
  const rs = useReleases()
  const plays = useHistory().plays
  const newReleases = lib.data && rs.doc.sweep.at !== null ? buildFeed(rs.doc, lib.data, plays, rs.prefs).counts.new : 0
  // Concerts: shows near home first seen since Concerts was last opened (cleared by opening it)
  const cs = useConcerts()
  const newConcerts = useMemo(() => {
    if (!lib.data || !cs.doc.home[0]) return 0
    const b = buildShows(lib.data, cs, cs.doc, rs.doc, cs.doc.seenAt[0])
    return nearbyShows(b, cs.doc.radius[0]).filter((s) => s.isNew).length
  }, [lib.data, cs, rs.doc])
  useEffect(
    () =>
      onReleasesEvent((e) => {
        if (e.kind === 'swept') {
          if (!e.manual) return
          toast.show({
            icon: 'refresh',
            text: e.fresh ? `Sweep finished. ${e.fresh} new release${e.fresh === 1 ? '' : 's'}.` : e.since ? `Sweep finished. Nothing new since ${fmtClock(e.since)}.` : 'Sweep finished. Nothing new.',
            meta: `${e.artists} artists`,
          })
        } else if (e.kind === 'matched') {
          const c = libraryStore.get().data
          const st = releasesStore.get()
          const item = c ? buildFeed(st.doc, c, historyStore.get().plays, st.prefs).byId.get(e.id) : undefined
          toast.show({
            icon: 'playF',
            text: `${e.title} is in your library.`,
            meta: item?.match?.quality,
            action: item?.match ? { label: 'Play', onClick: () => playRelease(item) } : undefined,
          })
        } else if (e.kind === 'reminder') {
          // a pre-release you already have part of says how much
          const have = e.total ? `You have ${e.have} of ${e.total} songs.` : e.have ? `You have ${e.have} song${e.have === 1 ? '' : 's'} of it.` : ''
          toast.show({ icon: 'bellF', text: `${e.title} by ${e.artist} is out today.${have ? ` ${have}` : ''}`, meta: 'New release', action: { label: 'View', onClick: () => go(releaseHref(e.id)) }, duration: 8000 })
        }
      }),
    [toast],
  )

  // A new deploy is installed and waiting (PWA, step 7): one toast that stays until used.
  const { updateReady } = usePwa()
  useEffect(() => {
    if (!updateReady) return
    const id = toast.show({
      icon: 'refresh',
      text: 'A new version of Sonnar is ready.',
            action: { label: 'Reload', onClick: () => appUpdate.apply() },
      duration: 0,
    })
    return () => toast.dismiss(id)
  }, [updateReady, toast])

  // Android: a newer APK is on GitHub Releases.
  const apk = useNativeUpdates().available
  useEffect(() => {
    if (!apk) return
    const id = toast.show({
      icon: 'download',
      text: `Sonnar ${apk.versionName} is available.`,
            action: { label: 'Install', onClick: () => nativeUpdates.install() },
      duration: 0,
    })
    return () => toast.dismiss(id)
  }, [apk, toast])

  // Session expired while the shell is up: keep browsing the cached library, offer one-click sign-in.
  const expiredToast = useRef<number | null>(null)
  useEffect(() => {
    if (session.status === 'expired' && expiredToast.current === null) {
      expiredToast.current = toast.show({
        icon: 'alert',
        mutedIcon: true,
        text: 'Your sign-in ran out. Your library still plays from this device.',
        action: { label: 'Sign in', onClick: () => void sessionStore.signIn() },
        duration: 0,
      })
    } else if (session.status !== 'expired' && expiredToast.current !== null) {
      toast.dismiss(expiredToast.current)
      expiredToast.current = null
    }
  }, [session.status, toast])
  useEffect(
    () => () => {
      // leaving the shell (sign-out): take the toast with it
      if (expiredToast.current !== null) toast.dismiss(expiredToast.current)
      expiredToast.current = null
    },
    [toast],
  )

  // Player notices (3d): Drive needs a fresh token, a track failed, a track left the catalogue
  useEffect(
    () =>
      onPlayerNotice((n) => {
        const title = libraryStore.get().data?.tracks[n.trackId]?.title
        if (n.kind === 'auth') {
          // One "sign in" toast: reuse the session-expired one; signing in from it resumes playback.
          const t = {
            icon: 'alert' as const,
            mutedIcon: true,
            text: 'Sign in again to stream from Drive.',
            meta: title,
            action: {
              label: 'Sign in',
              onClick: () =>
                void sessionStore.signIn().then(() => {
                  if (sessionStore.get().status === 'signed-in') playerStore.toggle()
                }),
            },
            duration: 0,
          }
          if (expiredToast.current !== null) toast.dismiss(expiredToast.current)
          expiredToast.current = toast.show(t)
        } else if (n.kind === 'missing') {
          toast.show({ icon: 'alert', mutedIcon: true, text: 'That song is no longer in your library.' })
        } else {
          toast.show({
            icon: 'alert',
            tone: 'danger',
            text: title ? `Couldn’t play “${title}”. ${n.message}` : n.message,
            meta: n.skipped ? 'Skipped' : 'Stopped',
          })
        }
      }),
    [toast],
  )

  // Player sync (step 37): another device has a different, newer queue while this one plays
  const offerToast = useRef<number | null>(null)
  useEffect(() => {
    let shown: number | null = null
    const sync = () => {
      const o = syncStore.get().offer
      const key = o ? o.at : null
      if (key === shown) return
      if (offerToast.current !== null) toast.dismiss(offerToast.current)
      offerToast.current = null
      shown = key
      if (!o) return
      const title = o.trackId ? libraryStore.get().data?.tracks[o.trackId]?.title : undefined
      offerToast.current = toast.show({
        icon: o.device.platform === 'android' ? 'smartphone' : 'computer',
        text: `${o.device.name} has a different queue.`,
        meta: title,
        action: { label: 'Switch to it', onClick: () => syncStore.acceptOffer() },
        duration: 12_000,
      })
    }
    sync()
    const off = syncStore.subscribe(sync)
    return () => {
      off()
      if (offerToast.current !== null) toast.dismiss(offerToast.current)
      offerToast.current = null
    }
  }, [toast])

  // DJ stopped (step 22): by Stop DJ, or because something else was played
  useEffect(
    () =>
      djStore.onNotice((n) => {
        if (n.reason === 'user')
          toast.show({
            icon: 'auto_awesome',
            text: n.label ? `DJ stopped. Back to ${n.label}, where you left off.` : 'DJ stopped.',
            action: { label: 'Start again', onClick: () => void djStore.start() },
          })
        else if (n.reason === 'replaced')
          toast.show({
            icon: 'auto_awesome',
            text: n.label ? `DJ stopped because you played ${n.label}.` : 'DJ stopped.',
            action: { label: 'Resume DJ', onClick: () => void djStore.start(n.mode ?? {}) },
          })
      }),
    [toast],
  )

  // Space toggles playback (unless typing or a control has focus)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      const el = e.target as HTMLElement | null
      if (el?.closest('input, textarea, select, button, a, [contenteditable="true"], [role="slider"], [role="menuitem"], [role="link"]')) return
      if (playerStore.get().index < 0) return
      e.preventDefault()
      playerStore.toggle()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // "/" or Ctrl/⌘+K: focus the Library search field, going to Library first (from anywhere, unless typing)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const slash = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey
      const k = (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k'
      if (!slash && !k) return
      const el = e.target as HTMLElement | null
      if (slash && el?.closest('input, textarea, select, [contenteditable="true"]')) return
      e.preventDefault()
      focusLibrarySearch()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Esc closes the queue panel first, then the full-screen player
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      const ui = nowPlayingStore.get()
      if (!ui.panel && !ui.open) return
      const el = e.target as HTMLElement | null
      if (el?.closest('input, textarea, select, [contenteditable="true"]')) return
      e.preventDefault()
      if (ui.panel) nowPlayingStore.closePanel()
      else nowPlayingStore.close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Any navigation (e.g. "/" to Library search) takes the full-screen player and queue panel down with it
  const npPath = useRef(route.path)
  useEffect(() => {
    if (npPath.current === route.path) return
    npPath.current = route.path
    const ui = nowPlayingStore.get()
    if (ui.open) nowPlayingStore.close()
    if (ui.panel === 'queue' || ui.panel === 'lyrics') nowPlayingStore.closePanel()
    if (ui.account) nowPlayingStore.setAccount(false)
  }, [route.path])

  // Background sync failure (first-load failures have their own screen)
  const lastError = useRef<string | null>(null)
  useEffect(() => {
    if (lib.error && lib.data && lib.error !== lastError.current) {
      toast.show({ icon: 'alert', tone: 'danger', text: 'Couldn’t reach Drive. Check your connection.', meta: 'Using the library on this device', action: { label: 'Retry', onClick: () => void libraryStore.sync() } })
    }
    lastError.current = lib.error
  }, [lib.error, lib.data, toast])

  // New page starts at the top; going back to a page restores where it was scrolled to.
  // Scrolling also blurs the top bar and marks the sticky bars that are stuck (sticky.ts).
  const scrolls = useRef(new Map<string, number>())
  const pathRef = useRef(route.path)
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const main = mainRef.current
    if (!main) return
    const onScroll = () => {
      scrolls.current.set(pathRef.current, main.scrollTop)
      setScrolled(main.scrollTop > (phone ? 16 : 24))
      markStuck(main)
    }
    onScroll()
    main.addEventListener('scroll', onScroll, { passive: true })
    return () => main.removeEventListener('scroll', onScroll)
  }, [phone])
  useLayoutEffect(() => {
    const main = mainRef.current
    if (!main || pathRef.current === route.path) return
    pathRef.current = route.path
    const y = scrolls.current.get(route.path) ?? 0
    main.scrollTo({ top: y })
    if (y) requestAnimationFrame(() => main.scrollTo({ top: y }))
    requestAnimationFrame(() => markStuck(main))
  }, [route.path])

  // the Up next / Lyrics / Ask popup closes on a click outside it (or on its button again)
  useEffect(() => {
    if (!np.panel || phone) return
    const down = (e: MouseEvent) => {
      const t = e.target as Element
      if (!t.closest?.('.sn-popup-panel, .sn-player-panel-btn, .sn-ctx-pop, .sn-dlg-scrim, .sn-dd-pop')) nowPlayingStore.closePanel()
    }
    document.addEventListener('mousedown', down)
    return () => document.removeEventListener('mousedown', down)
  }, [np.panel, phone])

  const key = route.kind === 'app' ? route.key : null
  const ambience = useAmbienceUrl()
  const amb = ambience ? (
    <div className="sn-ambience" aria-hidden>
      <img src={ambience} alt="" />
    </div>
  ) : null
  const pushed = key === 'album' || key === 'artist' || key === 'playlist' || key === 'mix' || key === 'settings' || key === 'health' || key === 'stats' || key === 'concerts' || key === 'downloads' || key === 'upload'

  if (phone)
    return (
      <TopbarSlot.Provider value={null}>
        <div className="sn-phone-screen sn-app is-phone">
          <div className="sn-scroll is-scrollable" ref={mainRef as React.RefObject<HTMLDivElement>} id="main" tabIndex={-1} inert={np.open}>
            {amb}
            <PhoneTopBar variant={key === 'search' ? 'search' : pushed ? 'back' : 'home'} scrolled={scrolled} />
            <div className="sn-phone-page">{children}</div>
          </div>
          <PhoneMiniPlayer />
          <NavBar active={navKeyOf(route) === 'concerts' ? 'home' : navKeyOf(route)} counts={{ new: newReleases }} />
          <FullPlayerPhone />
          {np.account && (
            <div className="sn-dlg-scrim sn-dlg-layer is-phone" onMouseDown={(e) => e.target === e.currentTarget && nowPlayingStore.setAccount(false)}>
              <div className="sn-acct-sheet">
                <span className="sn-dlg-grab" aria-hidden />
                <AccountMenu phone />
              </div>
            </div>
          )}
          {np.ask && <AskSheet />}
          <ActionHost />
          <ArtistPickerHost />
        </div>
      </TopbarSlot.Provider>
    )

  return (
    <TopbarSlot.Provider value={null}>
      <div className="sn-shell sn-app">
        <Sidebar
          active={navKeyOf(route)}
          activePlaylist={route.kind === 'app' && route.key === 'playlist' ? route.id : null}
          badges={{
            ...(upRun.badge ? { upload: upRun.badge } : {}),
            ...(newReleases ? { new: String(newReleases) } : {}),
            ...(newConcerts ? { concerts: String(newConcerts) } : {}),
          }}
        />
        <div className="sn-content-card">
          <div className="sn-stage">
            <div className="sn-scroll is-scrollable" ref={mainRef as React.RefObject<HTMLDivElement>} id="main" tabIndex={-1} aria-hidden={np.open || undefined} inert={np.open}>
              {amb}
              <Topbar scrolled={scrolled} onUpload={key === 'upload'} />
              <main className="sn-page">{children}</main>
            </div>
            <div className={`sn-popup-panel ${np.panel === 'ask' ? 'is-ask' : ''} ${np.panel && (!np.open || np.panel === 'ask') ? 'is-open' : ''}`} role="dialog" aria-label={np.panel === 'lyrics' ? 'Lyrics' : np.panel === 'ask' ? 'Ask Sonnar' : 'Up next'} aria-hidden={np.panel ? undefined : true}>
              {np.panel === 'ask' ? <AskPanel /> : np.panel ? <PlayerPanel side /> : null}
            </div>
            <FullPlayer />
          </div>
          <PlayerBar />
        </div>
        <ActionHost />
        <ArtistPickerHost />
      </div>
    </TopbarSlot.Provider>
  )
}
