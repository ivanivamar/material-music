/**
 * Android playback engine (phase C): drives the native ExoPlayer (MaterialMusicPlaybackService) through
 * the MaterialMusicPlayer plugin. Same PlayerEngine contract as the PC engine (htmlEngine.ts).
 *
 * The native side owns playback: it holds a copy of the queue (in the store's play order — shuffle
 * is already applied by the store), advances on its own with the screen off, and serves the
 * notification / lock screen / headset controls. This engine
 *   - sends the queue when a track is loaded, and again (keeping the current track playing) when the
 *     queue is edited, shuffled or the repeat mode changes;
 *   - mirrors native state into the store: position / playing / buffering, and the queue row when
 *     the native player moved by itself (playerStore.engineMoved);
 *   - pushes the Drive token + account to native (it also renews tokens itself in the background);
 *   - on launch adopts what the native player is already doing (music kept playing while the app
 *     was closed) instead of restarting it.
 *
 * Audio: a downloaded copy when there is one (phase D — the service plays the stored file for its
 * Drive URL), else the Opus copy (`track.mobile`) when the importer made one, else the FLAC, streamed
 * from Drive by ExoPlayer (seekable, starts immediately). Covers for the notification load natively too.
 */
import { isNative, MaterialMusicPlayer, type NativePlayerState, type NativeQueueItem } from '../native/bridge'
import { downloadsStore, storedFileOf } from '../state/downloads'
import { libraryStore, type Catalogue } from '../state/library'
import { isIntroId, playerStore, type PlayerEngine } from '../state/player'
import { djIntroInfo } from '../state/dj'
import { djVoice } from '../dj/voice'
import { onAccountReset, sessionStore } from '../state/session'
import { settingsStore } from '../state/settings'
import { isPreviewId, previewsStore, refreshPreviews } from '../state/previews'

const DRIVE = 'https://www.googleapis.com/drive/v3/files/'
const media = (fileId: string) => `${DRIVE}${encodeURIComponent(fileId)}?alt=media`

/** intro item → its prepared file on the phone (filled by prepIntros before a send) */
const introFiles = new Map<string, string | null>()
let markArt: string | null = null

/** Write the DJ intros in the queue to the phone first (prepared one session ahead, so usually instant). */
async function prepIntros(queue: readonly string[]) {
  const todo = queue.filter((id) => isIntroId(id) && !introFiles.has(id))
  if (!todo.length) return
  markArt ??= await djVoice.nativeArt()
  await Promise.all(
    todo.map(async (id) => {
      const info = djIntroInfo(id)
      introFiles.set(id, info ? await djVoice.nativeFile(info.sessionId, info.line) : null)
    }),
  )
  // forget files of intros that left the queue
  for (const k of [...introFiles.keys()]) if (!queue.includes(k)) introFiles.delete(k)
}

function toItem(id: string, dj: boolean): NativeQueueItem {
  if (isIntroId(id)) {
    const info = djIntroInfo(id)
    return {
      id,
      uri: introFiles.get(id) ?? 'https://www.googleapis.com/drive/v3/files/missing?alt=media',
      title: info?.title ?? 'DJ',
      artist: 'Your DJ',
      album: 'Material Music',
      artworkUri: markArt ?? undefined,
      dj: true,
      intro: true,
      volume: info?.gain ?? 0.7,
      line: info?.line,
    }
  }
  if (isPreviewId(id)) {
    // Discovery: Deezer's 30 s clip (URLs refreshed before the queue is sent, see playDiscovery)
    const pv = previewsStore.get(id)
    return {
      id,
      uri: pv?.url ?? 'https://www.googleapis.com/drive/v3/files/missing?alt=media',
      title: pv?.title ?? 'Preview',
      artist: pv ? `${pv.artist} · preview` : '',
      album: pv?.album ?? 'Discovery',
      artworkUri: pv?.cover ?? undefined,
      dj: dj || undefined,
    }
  }
  const data = libraryStore.get().data
  const track = data?.tracks[id]
  const album = track ? data?.albums[track.albumId] : undefined
  // a downloaded copy (either quality) first: the native side plays it from the phone
  const stored = storedFileOf(downloadsStore.get(), track)
  // otherwise stream the copy Settings → Playback → Streaming quality asks for
  const opus = settingsStore.get().streamQuality === 'opus'
  const file = stored ? [track!.mobile, track!.flac].find((f) => f?.id === stored) : opus && track?.mobile?.id ? track.mobile : track?.flac
  return {
    id,
    // a track gone from the catalogue gets a URL that fails, so the native player skips it.
    // #size: Drive sends no Content-Length; the native side needs the size to seek (KnownLengthDataSource)
    uri: media(file?.id || 'missing') + (file?.size ? `#size=${file.size}` : ''),
    title: track?.title ?? 'Unknown track',
    artist: track?.artist ?? '',
    album: album?.title ?? '',
    artworkUri: album?.cover ? media(album.cover) : undefined,
    dj: dj || undefined,
  }
}

/**
 * The catalogue maps track ids to Drive files. At a cold start it is still being read from
 * IndexedDB (or downloaded) when the player restores the saved queue; a queue sent before that has
 * a "missing" URL on every row, so the native player skipped them all, and kept skipping, because a
 * re-send of the same ids didn't replace the items (Dec 8, 2026). Sends wait for it.
 */
function libraryData(): Promise<void> {
  return libraryStore.loadCache().then(() => {
    if (libraryStore.get().data) return
    return new Promise<void>((resolve) => {
      const off = libraryStore.subscribe(() => {
        if (!libraryStore.get().data) return
        off()
        resolve()
      })
    })
  })
}

const isStored = (trackId: string | null) => !!trackId && !!storedFileOf(downloadsStore.get(), libraryStore.get().data?.tracks[trackId])

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i])

export function createNativeEngine(): PlayerEngine {
  if (!isNative) throw new Error('createNativeEngine is for the Android app')

  /** queue + repeat the native player currently has from us (null: nothing sent yet) */
  let sentQueue: string[] | null = null
  let sentRepeat = playerStore.get().repeat
  /** the catalogue the sent items were built from; a newer one (background sync) re-sends them */
  let sentData: Catalogue | null = null
  let itemsStale = false
  /** a load() waiting to be flushed (wins over a plain queue sync) */
  let loadReq: { autoplay: boolean; position?: number } | null = null
  let flushQueued = false
  /**
   * After a load() (Next, Previous, cover swipe, tapping a row) the store is already on the new
   * track, but the native player keeps reporting the old one until it has processed setQueue. Those
   * late events must not count as "native moved by itself" — engineMoved() would jump the store back
   * to the old track for a beat (the cover / title flicker on swipe). Ignore events until one shows
   * the track we asked for; give up after EXPECT_MS (e.g. native skipped a broken track).
   */
  let expect: { id: string; until: number } | null = null
  const EXPECT_MS = 4000
  /**
   * The track we just left with a load(). Even after native has reported the new track, a late /
   * queued event can still carry the old one (seen on the phone: the old cover kept flashing in and
   * out after a swipe). Events naming it are dropped for LEFT_MS.
   */
  let left: { id: string; until: number } | null = null
  const LEFT_MS = 2500
  /** what native last reported (accepted events only) */
  let nativeId: string | null = null
  /**
   * "Native moved by itself" must be seen twice in a row before the store follows, so one stray
   * event can never jump the store. When it is first seen, a getState() 350 ms later confirms it
   * (native may not send another event while paused).
   */
  let candidate: { index: number; mediaId: string } | null = null
  let confirmTimer = 0

  /* ── launch: adopt what the native player is already doing ── */
  const ready: Promise<void> = MaterialMusicPlayer.getState()
    .then((st) => {
      const s = playerStore.get()
      if (st.count > 0 && same(st.ids, s.queue) && st.index >= 0) {
        sentQueue = s.queue
        sentRepeat = s.repeat
        // keep playing where it is: don't let the restore's load() rewind it
        if (loadReq && !loadReq.autoplay) loadReq = null
        // native may have moved on while the app was closed: follow it now, not the restored track
        if (!loadReq) {
          expect = null
          if (st.index !== s.index && s.queue[st.index] === st.mediaId) playerStore.engineMoved(st.index)
        }
        apply(st)
      } else if (st.count > 0 && s.index < 0) void adoptNative()
    })
    .catch(() => {})

  /**
   * The native player has a queue while the store has none: the home screen widget's Resume started
   * the last queue (app closed, or nothing loaded). Follow it instead of ignoring it. Not right after
   * an unload (late events from before the stop), not for DJ queues (their run lives in the app).
   */
  let adopting = false
  let quietUntil = 0
  async function adoptNative() {
    if (adopting || performance.now() < quietUntil) return
    adopting = true
    try {
      const st = await MaterialMusicPlayer.getState()
      if (playerStore.get().index >= 0 || loadReq || st.count === 0 || st.index < 0 || st.index >= st.ids.length) return
      if (st.ids.some((id) => isIntroId(id))) return
      playerStore.adopt(st.ids, st.index, { kind: 'queue', label: 'Queue' })
      sentQueue = playerStore.get().queue
      sentRepeat = playerStore.get().repeat
      expect = null
      left = null
      apply(st)
    } catch {
      /* not now */
    } finally {
      adopting = false
    }
  }

  function flush() {
    if (flushQueued) return
    flushQueued = true
    queueMicrotask(() => {
      flushQueued = false
      void ready
        .then(libraryData)
        .then(() => prepIntros(playerStore.get().queue))
        .then(() => prepIntros(playerStore.get().queue)) // the queue may have grown meanwhile
        // Discovery previews: their signed URLs expire, get fresh ones before handing the queue over
        .then(() => refreshPreviews(playerStore.get().queue.filter(isPreviewId)).catch(() => {}))
        .then(send)
    })
  }

  function send() {
    const s = playerStore.get()
    if (s.index < 0 || !s.queue.length) {
      if (sentQueue) void MaterialMusicPlayer.stop().catch(() => {})
      sentQueue = null
      loadReq = null
      return
    }
    const req = loadReq
    loadReq = null
    if (!req && !itemsStale && sentQueue === s.queue && sentRepeat === s.repeat) return
    if (!req && !itemsStale && sentQueue === s.queue) {
      sentRepeat = s.repeat
      void MaterialMusicPlayer.setRepeat({ mode: s.repeat }).catch(() => {})
      return
    }
    sentQueue = s.queue
    sentRepeat = s.repeat
    sentData = libraryStore.get().data
    itemsStale = false
    void MaterialMusicPlayer.setQueue({
      items: s.queue.map((id) => toItem(id, s.context?.kind === 'dj')),
      index: s.index,
      positionMs: req ? Math.round((req.position ?? 0) * 1000) : undefined,
      play: req?.autoplay ?? false,
      // a queue edit / shuffle: rebuild around the playing track without interrupting it
      keepCurrent: !req,
      repeat: s.repeat,
    }).catch(() => playerStore.report({ playing: false, buffering: false }))
  }

  // queue edits, shuffle, repeat
  playerStore.subscribe(() => {
    const s = playerStore.get()
    if (sentQueue === null && !loadReq) return
    if (s.queue !== sentQueue || s.repeat !== sentRepeat || (s.index < 0 && sentQueue)) flush()
  })

  // a new catalogue (background sync: re-uploaded files, new Opus copies): rebuild the sent items,
  // keeping the current track playing (native only swaps rows whose URL changed)
  libraryStore.subscribe(() => {
    const data = libraryStore.get().data
    if (!sentQueue || !data || data === sentData) return
    itemsStale = true
    flush()
  })

  /* ── native → store ── */
  /**
   * `fresh`: the state comes from a getState() call (what native is doing right now), not from an
   * event. On wake-up it is followed at once, without the second-report check below.
   */
  function apply(st: NativePlayerState, fresh = false) {
    if (st.count === 0) return
    if (playerStore.get().index < 0 && !sentQueue && !loadReq) {
      void adoptNative()
      return
    }
    const now = performance.now()
    if (expect) {
      if (st.mediaId === expect.id || now > expect.until) {
        expect = null
        if (left) left.until = now + LEFT_MS // the echo window starts once native is on the new track
      } else return // still the track from before our load(): stale
    }
    if (left && (now > left.until || left.id === playerStore.currentId())) left = null
    if (left && st.mediaId === left.id) return // late echo of the track we just left
    nativeId = st.mediaId ?? null
    const s = playerStore.get()
    // moved by itself (auto-advance, lock screen): follow, but only if the row really matches and
    // a second report agrees
    if (st.index >= 0 && st.index !== s.index && st.mediaId && s.queue[st.index] === st.mediaId) {
      if (fresh || (candidate && candidate.index === st.index && candidate.mediaId === st.mediaId)) {
        candidate = null
        window.clearTimeout(confirmTimer)
        playerStore.engineMoved(st.index)
      } else {
        candidate = { index: st.index, mediaId: st.mediaId }
        window.clearTimeout(confirmTimer)
        confirmTimer = window.setTimeout(() => void MaterialMusicPlayer.getState().then(apply).catch(() => {}), 350)
        return
      }
    } else candidate = null
    const cur = playerStore.get()
    if (cur.queue[cur.index] !== st.mediaId) return // stale event from before a queue change
    const active = st.playWhenReady && !st.ended && !st.idle
    playerStore.report({
      playing: active,
      buffering: active && st.buffering,
      position: Math.max(0, st.positionMs / 1000),
      source: isStored(st.mediaId) ? 'local' : 'drive',
    })
  }
  /**
   * Native state events are coalesced: only the newest one is applied, once per frame (or right
   * after the current task while the app is in the background, where frames don't run).
   * With the screen off the WebView sleeps and Android queues every event native sends (several a
   * second, for every song that played); on wake-up they all arrive at once. Applied one by one, each
   * rendered: the slider ran to the end of every song in turn until it caught up (Oct 29, 2026).
   */
  let pendingState: NativePlayerState | null = null
  let drainRaf = 0
  let drainTimer = 0
  function drain() {
    if (drainRaf) cancelAnimationFrame(drainRaf)
    window.clearTimeout(drainTimer)
    drainRaf = 0
    drainTimer = 0
    const st = pendingState
    pendingState = null
    if (st) apply(st)
  }
  function onNativeState(st: NativePlayerState) {
    pendingState = st
    if (drainRaf || drainTimer) return
    const visible = document.visibilityState === 'visible'
    if (visible) drainRaf = requestAnimationFrame(drain)
    // fallback: the page may be hidden before the frame comes (rAF doesn't run in the background)
    drainTimer = window.setTimeout(drain, visible ? 250 : 0)
  }
  void MaterialMusicPlayer.addListener('state', onNativeState)

  // The service retries a 401 once and skips broken tracks (max 3 in a row) by itself; wait a moment
  // to see how that went before telling the user.
  void MaterialMusicPlayer.addListener('error', (e) => {
    window.setTimeout(() => {
      void MaterialMusicPlayer.getState()
        .then((st) => {
          if (st.playing && st.mediaId === e.mediaId) return // recovered (fresh token)
          const trackId = e.mediaId ?? playerStore.currentId()
          if (!trackId) return
          if (sessionStore.get().status === 'expired') return playerStore.notify({ kind: 'auth', trackId })
          playerStore.notify({ kind: 'error', trackId, message: e.message, skipped: st.mediaId !== e.mediaId && st.playWhenReady })
        })
        .catch(() => {})
    }, 1500)
  })

  // back in the foreground: jump straight to what native plays now (song + position), whatever
  // happened while JS was asleep; the backlog of queued events is dropped
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return
    void MaterialMusicPlayer.getState()
      .then((st) => {
        pendingState = null
        apply(st, true)
      })
      .catch(() => {})
  })

  /* ── auth for native Drive requests ── */
  let lastToken: string | null = null
  const pushAuth = () => {
    const info = sessionStore.tokenInfo()
    const email = sessionStore.get().account?.email ?? null
    if (!info || info.token === lastToken) return
    lastToken = info.token
    void MaterialMusicPlayer.setAuth({ email, token: info.token, expiresAt: info.expiresAt }).catch(() => {})
  }
  pushAuth()
  sessionStore.subscribe(pushAuth)
  onAccountReset(() => {
    lastToken = null
    void MaterialMusicPlayer.clearAuth().catch(() => {})
  })

  /* ── PlayerEngine ── */
  const engine: PlayerEngine = {
    load(_id, { autoplay, position }) {
      loadReq = { autoplay, position }
      const now = performance.now()
      expect = { id: _id, until: now + EXPECT_MS }
      left = nativeId && nativeId !== _id ? { id: nativeId, until: now + EXPECT_MS + LEFT_MS } : null
      candidate = null
      window.clearTimeout(confirmTimer)
      if (autoplay) playerStore.report({ playing: true, buffering: true, source: isStored(_id) ? 'local' : 'drive' })
      flush()
    },
    play() {
      playerStore.report({ playing: true })
      // nothing sent yet (fresh launch): send the queue and start
      if (!sentQueue) {
        loadReq = { autoplay: true, position: playerStore.get().position }
        flush()
        return
      }
      void ready.then(() => MaterialMusicPlayer.play()).catch(() => playerStore.report({ playing: false }))
    },
    pause() {
      playerStore.report({ playing: false, buffering: false })
      void MaterialMusicPlayer.pause().catch(() => {})
    },
    seek(seconds) {
      void MaterialMusicPlayer.seek({ positionMs: Math.round(seconds * 1000) }).catch(() => {})
    },
    // the phone's volume buttons control the output; the in-app volume stays at full
    setVolume() {
      void MaterialMusicPlayer.setVolume({ volume: 1 }).catch(() => {})
    },
    unload() {
      sentQueue = null
      loadReq = null
      quietUntil = performance.now() + 3000
      void MaterialMusicPlayer.stop().catch(() => {})
    },
  }
  return engine
}
