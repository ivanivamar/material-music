/**
 * The app around a page. Desktop: the sidebar (or the menu as a top bar, as chosen in Settings), and beside it the page's own card with the top bar, the glow
 * and the floating player. Phone: the page under its top bar, the mini player over the four tabs, the full
 * player and the sheets. Also keeps the library in sync and turns the app's events into messages.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useToast } from '../components/ui'
import { libraryStore, onLibraryUpdated, useLibrary } from '../state/library'
import { nowPlayingStore } from '../state/nowPlaying'
import { onPlayerNotice, playerStore } from '../state/player'
import { focusLibrarySearch } from '../state/search'
import { sessionStore, useSession } from '../state/session'
import { useSettings } from '../state/settings'
import { useIsPhone } from '../state/viewport'
import { appUpdate, usePwa } from '../lib/pwa'
import { updateMessage, useNativeUpdates } from '../native/updates'
import { ActionHost } from '../actions/ActionHost'
import { ArtistPickerHost } from '../components/ArtistPicker'
import { GuestHost } from '../mm/GuestPopup'
import { djDefault, djStore } from '../state/dj'
import { albumHref, go, href, navKeyOf, playlistHref, releaseHref, replace, type Route } from './routes'
import { downloadsStore } from '../state/downloads'
import { playlistsStore } from '../state/playlists'
import { plural } from '../state/views'
import { onAlbumAdded } from '../state/upload'
import { onLyricsRun } from '../state/health'
import { onReleasesEvent, releasesStore, useReleases } from '../state/releases'
import { buildFeed } from '../state/releaseViews'
import { historyStore, useHistory } from '../state/history'
import { openExternal, playRelease } from '../pages/releases/parts'
import { concertsStore, useConcerts } from '../state/concerts'
import { buildShows, nearbyShows } from '../state/concertViews'
import { Dock } from '../mm/Dock'
import { PhoneFull, PhoneMini, PhoneNav, PhoneSheets, PhoneTop, Voice } from '../mm/PhoneShell'
import { AccountPop, Sidebar } from '../mm/Sidebar'
import { TopBar } from '../mm/TopBar'
import { TopMenu } from '../mm/TopMenu'
import { useNow, type Now } from '../mm/playing'
import { installSheets } from '../mm/sheets'
import { useVoice } from '../mm/useVoice'
import { Background } from '../mm/Background'
import { anim } from '../mm/fx'
import { cx } from '../mm/kit'
import { useTheme } from '../mm/theme'
import { UploadHost } from '../mm/Upload'
import { uploadUi } from '../mm/uploadUi'
import { useHead } from '../mm/pageHead'
import { useSearch, searchStore } from '../state/search'
import { syncStore } from '../sync/playerSync'

export function AppShell({ route, children }: { route: Route; children: ReactNode }) {
  const toast = useToast()
  const session = useSession()
  const lib = useLibrary()
  const mainRef = useRef<HTMLElement>(null)
  const phone = useIsPhone()
  const top = useSettings().menu === 'top'

  // phone layout flag for CSS that lives outside the shell (toasts)
  useEffect(() => {
    if (!phone) return
    document.documentElement.setAttribute('data-phone', '')
    return () => document.documentElement.removeAttribute('data-phone')
  }, [phone])

  // Connect the live cloud library whenever we (re)gain a valid session.
  useEffect(() => {
    if (session.status === 'signed-in') void libraryStore.sync()
  }, [session.status])

  // "Library updated" when another device or the importer added music
  useEffect(
    () =>
      onLibraryUpdated(({ added }) => {
        const parts = [added.albums && plural(added.albums, 'album', 'albums'), added.tracks && plural(added.tracks, 'song', 'songs')].filter(Boolean)
        toast.show({ icon: 'check', text: 'Library updated.', meta: parts.length ? `${parts.join(' and ')} added` : 'Tags changed' })
      }),
    [toast],
  )

  // Android (phase D): an album finished downloading.
  useEffect(
    () =>
      downloadsStore.onAlbumDone((albumId) => {
        // the whole library: not a message for each album
        if (downloadsStore.get().prefs.pins.some((p) => p.kind === 'all')) return
        const album = libraryStore.get().data?.albums[albumId]
        if (!album) return
        toast.show({
          icon: 'check',
          text: `${album.title} is on this phone`,
          action: { label: 'View', onClick: () => go(albumHref(albumId)) },
        })
      }),
    [toast],
  )

  // Android: a song downloaded on its own (track menu → Download) finished.
  useEffect(
    () =>
      downloadsStore.onTrackDone((trackId) => {
        const t = libraryStore.get().data?.tracks[trackId]
        if (!t) return
        toast.show({
          icon: 'check',
          text: `${t.title} is on this phone`,
          action: { label: 'View', onClick: () => go(albumHref(t.albumId)) },
        })
      }),
    [toast],
  )

  useEffect(
    () =>
      downloadsStore.onPlaylistDone((id) => {
        const p = playlistsStore.get().byId.get(id)
        if (p) toast.show({ icon: 'check', text: `${p.name} is on this phone`, action: { label: 'View', onClick: () => go(playlistHref(id)) } })
      }),
    [toast],
  )

  // Upload is a popup, not a page: its address opens it over Home
  useEffect(
    () =>
      onAlbumAdded((r) => {
        if (uploadUi.open()) return // the popup shows it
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
        if (!e.auto) {
          const songs = plural(e.saved, 'song', 'songs')
          const text = e.error
            ? `The lyrics couldn’t be saved. ${e.error}`
            : e.offline || (e.only && !e.saved && !e.missed && !e.stopped)
              ? 'LRCLIB isn’t answering. Try again in a moment'
              : e.stopped
                ? 'Stopped. What was found is saved'
                : e.only
                  ? e.saved
                    ? `Lyrics added to ${e.only}`
                    : `LRCLIB doesn’t have ${e.only}`
                  : e.saved
                    ? `Lyrics added to ${songs}${e.missed ? `, ${e.missed.toLocaleString('en')} not found` : ''}`
                    : 'Still not on LRCLIB'
          toast.show({ icon: 'lyrics', text, tone: e.error || e.offline ? 'danger' : 'default' })
          return
        }
        if (!e.saved) return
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
            text: `Checked ${plural(e.artists, 'artist', 'artists')}, ${e.fresh ? plural(e.fresh, 'new release', 'new releases') : 'nothing new'}`,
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

  // Concerts: tickets you asked to be reminded of are on sale
  useEffect(() => {
    const tell = () => {
      for (const r of concertsStore.takeDue()) toast.show({ text: `Tickets for ${r.who} are on sale`, action: { label: r.url ? 'Tickets' : 'View', onClick: () => (r.url ? openExternal(r.url) : go(href('concerts'))) }, duration: 12_000 })
    }
    const first = window.setTimeout(tell, 5_000)
    const t = window.setInterval(tell, 60_000)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(t)
    }
  }, [toast])

  // A new deploy is installed and waiting (PWA, step 7): one toast that stays until used.
  const { updateReady } = usePwa()
  useEffect(() => {
    if (!updateReady) return
    const id = toast.show({
      icon: 'refresh',
      text: 'A new version of Material Music is ready.',
            action: { label: 'Reload', onClick: () => appUpdate.apply() },
      duration: 0,
    })
    return () => toast.dismiss(id)
  }, [updateReady, toast])

  // Android: a newer version; one message that says where it stands (native/updates.ts)
  const news = updateMessage(useNativeUpdates())
  const newsRef = useRef(news)
  newsRef.current = news
  const newsId = useRef<number | null>(null)
  const newsKey = news?.key
  useEffect(() => {
    const n = newsRef.current
    if (!n) return
    const id = toast.show({ icon: 'download', text: n.text, action: n.action, duration: 0 })
    newsId.current = id
    return () => toast.dismiss(id)
  }, [newsKey, toast])
  useEffect(() => {
    if (news && newsId.current !== null) toast.update(newsId.current, { text: news.text })
  }, [news?.text, toast]) // eslint-disable-line react-hooks/exhaustive-deps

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
            action: { label: 'Start again', onClick: () => void djStore.start(djDefault()) },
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
      if (!ui.panel && !ui.open && !ui.account) return
      const el = e.target as HTMLElement | null
      if (el?.closest('input, textarea, select, [contenteditable="true"]')) return
      e.preventDefault()
      if (ui.account) nowPlayingStore.setAccount(false)
      else if (ui.panel) nowPlayingStore.closePanel()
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
    if (phone && ui.panel) nowPlayingStore.closePanel()
    if (ui.account) nowPlayingStore.setAccount(false)
  }, [route.path, phone])

  // Background sync failure (first-load failures have their own screen)
  const lastError = useRef<string | null>(null)
  useEffect(() => {
    if (lib.error && lib.data && lib.error !== lastError.current) {
      toast.show({ icon: 'alert', tone: 'danger', text: 'Couldn’t check your library. Using the copy on this device.', meta: lib.error, action: { label: 'Retry', onClick: () => void libraryStore.sync({ force: true }) } })
    }
    lastError.current = lib.error
  }, [lib.error, lib.data, toast])

  // New page starts at the top; going back to a page restores where it was scrolled to.
  // Scrolling also blurs the top bar and marks the sticky bars that are stuck (sticky.ts).
  const scrolls = useRef(new Map<string, number>())
  const pathRef = useRef(route.path)
  const pageRef = useRef('')
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const main = mainRef.current
    if (!main) return
    const onScroll = () => {
      scrolls.current.set(pathRef.current, main.scrollTop)
      setScrolled(main.scrollTop > (main.querySelector('.acov') ? 300 : 24))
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
  }, [route.path])
  // a new page fades in; a tab of the same page doesn't
  const page = route.kind === 'app' ? `${route.key} ${'id' in route ? route.id : ''}` : ''
  useLayoutEffect(() => {
    if (pageRef.current && pageRef.current !== page) anim(phone ? mainRef.current : mainRef.current?.firstElementChild, [{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'ease-out' })
    pageRef.current = page
  }, [page, phone])

  const key = route.kind === 'app' ? route.key : null
  const now = useNow()
  const theme = useTheme()
  const root = useRef<HTMLDivElement>(null)
  useVoice(root)
  useSurge(root, now)

  // the phone's gestures
  useEffect(() => (phone && root.current ? installSheets(root.current) : undefined), [phone])

  // search: the desktop field takes the focus itself; the phone opens its search screen
  const [searching, setSearching] = useState(false)
  const closeSearch = useCallback(() => setSearching(false), [])
  const { focusTick } = useSearch()
  useEffect(() => {
    if (phone && searchStore.takeFocus()) setSearching(true)
  }, [phone, focusTick])
  useEffect(() => {
    if (key !== 'upload') return
    replace(href('home'))
    uploadUi.show()
  }, [key])
  useEffect(() => {
    if (key !== 'search') return
    replace(href('home'))
    focusLibrarySearch()
  }, [key])
  useEffect(() => setSearching(false), [route.path])

  const nav = navKeyOf(route)
  const badges = { new: newReleases, concerts: newConcerts }
  const head = useHead()
  const aura = head && <div className="aura" style={{ color: head.col, opacity: scrolled ? 0 : theme === 'dark' ? 0.55 : 0.26 }} />

  // Discovery takes the whole card, under the top bar and the player too
  const whole = key === 'discovery'

  if (phone) {
    const main = key === 'home' || key === 'search' || key === 'library' || key === 'discovery' || key === 'new'
    const title = !scrolled ? '' : key === 'settings' ? 'Settings' : key === 'health' ? 'Library health' : key === 'downloads' ? 'Downloads' : key === 'concerts' ? 'Concerts' : undefined
    return (
      <div className={cx(theme, 'app phone')} ref={root} data-recap={now.recap || undefined}>
        <div className="glow" />
        {aura}
        <Voice on={now.intro} />
        <PhoneTop main={main} title={title} solid={scrolled} onSearch={() => setSearching(true)} />
        <main className={cx('scr pscr', whole && 'mm-whole', !now.track && !now.intro && 'mm-noplayer')} ref={mainRef} id="main" tabIndex={-1}>
          {children}
        </main>
        <PhoneMini now={now} />
        <PhoneNav active={nav} badges={badges} />
        <PhoneFull now={now} />
        <UploadHost />
        <PhoneSheets search={searching} closeSearch={closeSearch} concerts={newConcerts} />
        <ActionHost />
        <ArtistPickerHost />
        <GuestHost />
      </div>
    )
  }

  const menu = { active: nav, activePlaylist: route.kind === 'app' && route.key === 'playlist' ? route.id : null, badges }
  return (
    <div className={cx(theme, 'app mm-desk', top && 'mm-top')} ref={root} data-recap={now.recap || undefined}>
      {top ? <TopMenu {...menu} deep={scrolled} /> : <Sidebar {...menu} />}
      <main className="pane" style={{ position: 'relative', flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'clip' }}>
        <div className="glow" />
        <Voice on={now.intro} />
        {aura}
        <div className="tint" style={{ color: now.col }} />
        <Background dark={theme === 'dark'} col={now.track ? now.col : null} playing={now.on} />
        {!top && <TopBar deep={scrolled} />}
        <div className={cx('scr', whole ? 'mm-whole' : 'fade')} ref={mainRef as React.RefObject<HTMLDivElement>} id="main" tabIndex={-1} style={whole ? undefined : { position: 'relative', zIndex: 1, flex: 1, minHeight: 0, overflowY: 'auto', padding: `${top ? 16 : 0}px 56px 190px` }}>
          <div className="page">{children}</div>
        </div>
        <Dock now={now} />
      </main>
      <UploadHost />
      <AccountPop />
      <ActionHost />
      <ArtistPickerHost />
      <GuestHost />
    </div>
  )
}

/** A new song: its colour floods the glow, the cover turns in and the title follows. */
function useSurge(root: React.RefObject<HTMLDivElement | null>, now: Now) {
  const was = useRef({ id: now.id, index: now.p.index })
  useEffect(() => {
    const w = was.current
    was.current = { id: now.id, index: now.p.index }
    const el = root.current
    if (!el || w.id === now.id || !now.id) return
    const d = now.p.index < w.index ? -1 : 1
    anim(el.querySelector('.tint'), [{ opacity: 0, transform: 'scaleY(.5)' }, { opacity: 0.7, transform: 'scaleY(1.1)', offset: 0.3 }, { opacity: 0, transform: 'scaleY(1)' }], { duration: 1700, easing: 'ease-out' })
    anim(el.querySelector('.dock .np-c'), [{ transform: `rotate(${-70 * d}deg) scale(.6)`, opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: 650, easing: 'cubic-bezier(.34,1.45,.5,1)' })
    anim(el.querySelector('.dock .np-t'), [{ transform: `translateX(${26 * d}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420 })
  }, [now.id, now.p.index, root])
}
