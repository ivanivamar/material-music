/**
 * Player state: queue, position, transport flags, volume.
 *
 * This is the shape the player bar binds to. The audio engine (step 3d: HTML audio on PC with
 * local FLAC via File System Access or Drive streaming, Media Session; native ExoPlayer on
 * Android) attaches with `playerStore.attach(engine)` and drives `position` / `playing`.
 * Until an engine is attached, transport calls only move the queue.
 *
 * PC engine: `player/htmlEngine.ts`; Android: `player/nativeEngine.ts` (attached in App.tsx).
 *
 * Player sync (step 37, sync/playerSync.ts): while another device plays, this one *follows* it —
 * `remote` is set, the store mirrors that device (queue, track, position) with the local engine
 * unloaded, and the transport / queue calls below are sent to it as commands instead of acting here.
 * A queue taken over from another device is *detached*: nothing is loaded in the engine until Play.
 */
import { useSyncExternalStore } from 'react'
import { onAccountReset } from './session'

export type RepeatMode = 'off' | 'all' | 'one'

export interface PlayContext {
  kind: 'album' | 'artist' | 'playlist' | 'library' | 'search' | 'queue' | 'dj' | 'mix' | 'radio'
  id?: string
  /** "Playing from" label, e.g. the album title */
  label: string
}

export interface PlayerState {
  queue: string[]
  /** index into `queue`; -1 = nothing loaded */
  index: number
  context: PlayContext | null
  playing: boolean
  buffering: boolean
  /** seconds */
  position: number
  volume: number
  muted: boolean
  shuffle: boolean
  /**
   * Queue order from before shuffle was turned on, so turning it off can put it back
   * (null while shuffle is off).
   */
  unshuffled: string[] | null
  repeat: RepeatMode
  /** where the current track's audio comes from (not persisted) */
  source: PlaybackSource | null
  /** step 37: the device this one follows / remote-controls (not persisted; null = playing here) */
  remote: RemoteDevice | null
}

export interface RemoteDevice {
  id: string
  name: string
  platform: 'pc' | 'android'
}

/** What another device sends / shows (step 37): the shareable part of the state. */
/** The state without the fast-moving `position` (what usePlayer() returns). */
export type PlayerView = Omit<PlayerState, 'position'>

export type SharedPlayerState = Pick<PlayerState, 'queue' | 'index' | 'context' | 'position' | 'shuffle' | 'unshuffled' | 'repeat'>

/** Calls a follower sends to the device it follows instead of running them (step 37). */
export const REMOTE_OPS = [
  'toggle',
  'next',
  'prev',
  'back',
  'seek',
  'toggleShuffle',
  'cycleRepeat',
  'jump',
  'move',
  'remove',
  'insert',
  'clearUpcoming',
  'restoreUpcoming',
  'playNext',
  'addToQueue',
  'playQueue',
  'dropTracks',
] as const
export type RemoteOp = (typeof REMOTE_OPS)[number]

export type PlaybackSource = 'local' | 'drive'

export interface PlayerEngine {
  load(trackId: string, opts: { autoplay: boolean; position?: number }): void
  play(): void
  pause(): void
  seek(seconds: number): void
  setVolume(volume: number, muted: boolean): void
  /** Drop the current track (queue cleared / sign-out). */
  unload(): void
  /**
   * The track that will play after the current one (null = none / unknown). Engines that can
   * prepare it ahead of time (PC: gapless playback) do so; others ignore it. Idempotent.
   */
  preload?(trackId: string | null): void
}

/** Things the engine needs the UI to say (toasts). */
export type PlayerNotice =
  | { kind: 'auth'; trackId: string } // Drive stream needs a fresh Google sign-in
  | { kind: 'error'; trackId: string; message: string; skipped: boolean }
  | { kind: 'missing'; trackId: string } // track no longer in the catalogue

/** What the DJ keeps from before it started, to go back to on Stop DJ. */
export type PlayerSnapshot = Pick<PlayerState, 'queue' | 'index' | 'context' | 'position' | 'shuffle' | 'unshuffled' | 'repeat'>

/** DJ intro items in the queue (step 22): `dj:intro:<sessionId>`; never a catalogue track. */
export const isIntroId = (id: string | null | undefined): id is string => !!id && id.startsWith('dj:intro:')

const KEY = 'material-music.player.v1'
/**
 * The position on its own (`{ id, p }`: the track it belongs to + seconds). It moves all the time
 * while playing, so it is saved here every few seconds instead of rewriting the whole queue under KEY.
 */
const POS_KEY = 'material-music.player.pos.v1'
/** the fields saved under KEY besides the position: a change to one of them rewrites KEY */
const SAVED: readonly (keyof PlayerState)[] = ['queue', 'index', 'context', 'volume', 'muted', 'shuffle', 'unshuffled', 'repeat']
type Persisted = Pick<PlayerState, 'queue' | 'index' | 'context' | 'position' | 'volume' | 'muted' | 'shuffle' | 'unshuffled' | 'repeat'>

const DEFAULTS: PlayerState = {
  queue: [],
  index: -1,
  context: null,
  playing: false,
  buffering: false,
  position: 0,
  volume: 0.8,
  muted: false,
  shuffle: false,
  unshuffled: null,
  repeat: 'off',
  source: null,
  remote: null,
}

function load(): PlayerState {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const s: PlayerState = { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Persisted>), playing: false, buffering: false, source: null, remote: null }
      // the position saved since the queue was last written, if it is still for the same track
      const pos = JSON.parse(localStorage.getItem(POS_KEY) ?? 'null') as { id?: string; p?: number } | null
      if (pos && typeof pos.p === 'number' && pos.id !== undefined && pos.id === s.queue[s.index]) s.position = pos.p
      return s
    }
  } catch {
    /* ignore */
  }
  return { ...DEFAULTS }
}

let state = load()
/**
 * What React reads through usePlayer(): the state as of the last change to anything but `position`.
 * The engine reports position several times a second; keeping it out of this snapshot means only
 * the components that show progress (usePlayerPosition) re-render at that rate.
 */
let view: PlayerView = state
let engine: PlayerEngine | null = null
const listeners = new Set<() => void>()
const noticeListeners = new Set<(n: PlayerNotice) => void>()
const movedListeners = new Set<(from: number, to: number) => void>()
let persistTimer = 0
let positionTimer = 0
/** a field saved under KEY changed since it was last written */
let dirty = false
/** set by suspendForReload(): the page is about to reload, keep the saved position as it is */
let frozen = false
/** set by holdForUpdate(): an app update is finishing at boot, don't open a Drive stream yet */
let holdLoad = false
/** `go()` loads the track first and tells the engine about the next one afterwards */
let holdPreload = false
let lastPreload: string | null | undefined
/** step 37: the engine has nothing loaded for the current row (taken over / mirrored); Play loads it */
let detached = false
/** step 37: sends a follower's call to the device it follows */
let remoteCtl: ((op: RemoteOp, args: unknown[]) => void) | null = null
/** step 37: something that only runs here (DJ, radio) starts while following: play here first */
let localTakeover: (() => void) | null = null

/** Following another device: send `op` there instead of running it here. */
function routed(op: RemoteOp, args: unknown[]): boolean {
  if (!state.remote) return false
  remoteCtl?.(op, args)
  return true
}
/** Engine events are stale while nothing of ours is loaded (mirroring / taken-over queue). */
const engineQuiet = () => detached || state.remote !== null

/** Save the position alone (a few bytes). */
function persistPosition() {
  window.clearTimeout(positionTimer)
  positionTimer = 0
  if (frozen) return
  try {
    localStorage.setItem(POS_KEY, JSON.stringify({ id: state.queue[state.index] ?? null, p: state.position }))
  } catch {
    /* ignore */
  }
}

/** Save what changed: the queue and settings only when one of them did, the position always. */
function persist() {
  window.clearTimeout(persistTimer)
  persistTimer = 0
  if (frozen) return
  if (dirty) {
    const { queue, index, context, position, volume, muted, shuffle, unshuffled, repeat } = state
    try {
      localStorage.setItem(KEY, JSON.stringify({ queue, index, context, position, volume, muted, shuffle, unshuffled, repeat } satisfies Persisted))
      dirty = false
    } catch {
      /* ignore: stays dirty, the next change tries again */
    }
  }
  persistPosition()
}

function set(patch: Partial<PlayerState>) {
  const before = state
  state = { ...state, ...patch }
  let moved = false
  for (const k of Object.keys(patch) as (keyof PlayerState)[]) {
    if (Object.is(before[k], state[k])) continue
    if (k === 'position') moved = true
    else view = state
    if (SAVED.includes(k)) dirty = true
  }
  listeners.forEach((l) => l())
  // throttle, not debounce. The queue is written (at most once a second) only when it or a setting
  // changed; the position, which the engine reports several times a second, every 5 s on its own.
  if (dirty) {
    if (!persistTimer) persistTimer = window.setTimeout(persist, 1000)
  } else if (moved && !persistTimer && !positionTimer) positionTimer = window.setTimeout(persistPosition, 5000)
  if (!holdPreload) syncPreload()
}

/** Id of the track that follows the current one, as the queue / repeat mode stand now. */
function nextId(): string | null {
  const { queue, index, repeat } = state
  if (index < 0 || repeat === 'one') return null
  const next = index < queue.length - 1 ? queue[index + 1] : repeat === 'all' ? queue[0] : undefined
  return next && next !== queue[index] ? next : null
}

/** Tell the engine which track to prepare (only when it changed, unless `force`). */
function syncPreload(force = false) {
  if (!engine?.preload) return
  if (detached || state.remote) return
  const id = nextId()
  if (!force && id === lastPreload) return
  lastPreload = id
  engine.preload(id)
}
window.addEventListener('pagehide', persist)

function shuffled<T>(list: T[]): T[] {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/**
 * Shuffle off: put the queue back in its pre-shuffle order, keeping only what's still queued
 * (removals stick) and the current track playing. Tracks added while shuffled have no original
 * place, so they go right after the current one.
 */
function unshuffledOrder(): Pick<PlayerState, 'queue' | 'index'> | null {
  const orig = state.unshuffled
  if (!orig || state.index < 0) return null
  const cur = state.queue[state.index]
  const left = new Map<string, number>()
  state.queue.forEach((id, i) => i !== state.index && left.set(id, (left.get(id) ?? 0) + 1))
  const out: string[] = []
  let at = -1
  for (const id of orig) {
    if (at < 0 && id === cur) {
      at = out.length
      out.push(id)
    } else if ((left.get(id) ?? 0) > 0) {
      left.set(id, left.get(id)! - 1)
      out.push(id)
    }
  }
  if (at < 0) {
    at = 0
    out.unshift(cur)
  }
  const extras = [...left].flatMap(([id, n]) => Array<string>(n).fill(id))
  out.splice(at + 1, 0, ...extras)
  return { queue: out, index: at }
}

const current = () => (state.index >= 0 ? (state.queue[state.index] ?? null) : null)

function go(index: number, autoplay: boolean) {
  detached = false
  holdPreload = true
  try {
    set({ index, position: 0 })
  } finally {
    holdPreload = false
  }
  const id = current()
  if (id && engine) engine.load(id, { autoplay })
  syncPreload(true) // after load(): the engine may have just taken over the preloaded track
}

export const playerStore = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l)
    return () => listeners.delete(l)
  },
  currentId: current,
  nextId,
  hasEngine: () => engine !== null,

  /** Step 3d: the engine reports back through `report`. */
  attach(e: PlayerEngine) {
    engine = e
    e.setVolume(state.volume, state.muted)
    const id = current()
    if (id && !state.remote && !holdLoad) e.load(id, { autoplay: false, position: state.position })
    else detached = !!id
    syncPreload(true)
    return () => {
      if (engine === e) engine = null
    }
  },
  report(patch: Partial<Pick<PlayerState, 'playing' | 'buffering' | 'position' | 'source'>>) {
    if (engineQuiet()) return
    set(patch)
  },
  notify(n: PlayerNotice) {
    noticeListeners.forEach((l) => l(n))
  },
  /**
   * Native engine (Android): the player moved to another queue row on its own — auto-advance,
   * repeat, lock-screen / headset next & previous. Only the store follows; nothing is sent back.
   */
  engineMoved(index: number) {
    if (engineQuiet()) return
    if (index === state.index || index < 0 || index >= state.queue.length) return
    const from = state.index
    movedListeners.forEach((l) => l(from, index))
    set({ index, position: 0 })
  },
  /** Engine calls this when a track finishes. */
  ended() {
    if (engineQuiet()) return
    if (state.repeat === 'one') return go(state.index, true)
    if (state.index < state.queue.length - 1) return go(state.index + 1, true)
    if (state.repeat === 'all' && state.queue.length) return go(0, true)
    set({ playing: false, position: 0 })
    const last = state.queue[state.index]
    if (last) queueEndListeners.forEach((l) => l(last, state.context))
  },

  /**
   * Replace the queue and play from `start`. With shuffle on (or `opts.shuffle`, which turns it on)
   * the starting track goes first and the rest of the list is shuffled after it.
   */
  playQueue(ids: string[], start = 0, context: PlayContext | null = null, opts: { shuffle?: boolean } = {}) {
    if (!ids.length) return
    if (routed('playQueue', [ids, start, context, opts])) return
    const shuffle = state.shuffle || !!opts.shuffle
    let queue = ids
    let index = start
    if (shuffle) {
      queue = [ids[start], ...shuffled(ids.filter((_, i) => i !== start))]
      index = 0
    }
    lastCleared = null
    set({ queue, context, shuffle, unshuffled: shuffle ? ids : null })
    go(index, true)
  },
  toggle() {
    if (routed('toggle', [])) return
    if (!engine || state.index < 0) return
    if (detached) return void playerStore.loadDetached(true)
    if (state.playing) engine.pause()
    else engine.play()
  },
  next() {
    if (routed('next', [])) return
    if (state.index < 0) return
    if (state.index < state.queue.length - 1) go(state.index + 1, state.playing)
    else if (state.repeat === 'all') go(0, state.playing)
  },
  /** Restarts the track when more than 3 s in, like every other player. */
  prev() {
    if (routed('prev', [])) return
    if (state.index < 0) return
    if (state.position > 3 || state.index === 0) {
      set({ position: 0 })
      if (!detached) engine?.seek(0)
    } else go(state.index - 1, state.playing)
  },
  /** Straight to the previous queue row (phone cover swipe) — unlike prev(), never just restarts. */
  back() {
    if (routed('back', [])) return
    const { index, queue, repeat } = state
    if (index < 0) return
    if (index > 0) go(index - 1, state.playing)
    else if (repeat === 'all' && queue.length > 1) go(queue.length - 1, state.playing)
  },
  seek(seconds: number) {
    set({ position: seconds }) // following: shown right away, the device it follows confirms it
    if (routed('seek', [seconds])) return
    if (!detached) engine?.seek(seconds)
  },
  setVolume(volume: number) {
    set({ volume, muted: volume === 0 ? state.muted : false })
    engine?.setVolume(state.volume, state.muted)
  },
  toggleMute() {
    set({ muted: !state.muted })
    engine?.setVolume(state.volume, state.muted)
  },
  /**
   * Shuffle on: the current track moves to the top of the queue and everything else (played and
   * upcoming) is shuffled after it. Shuffle off: the original order comes back (see unshuffledOrder).
   */
  toggleShuffle() {
    if (routed('toggleShuffle', [])) return
    if (state.context?.kind === 'dj' || state.context?.kind === 'radio') return // not used by the DJ / radio
    if (!state.shuffle) {
      if (state.index < 0) return set({ shuffle: true, unshuffled: null })
      const cur = state.queue[state.index]
      const others = state.queue.filter((_, i) => i !== state.index)
      set({ shuffle: true, unshuffled: state.queue, queue: [cur, ...shuffled(others)], index: 0 })
    } else {
      set({ shuffle: false, unshuffled: null, ...unshuffledOrder() })
    }
  },
  cycleRepeat() {
    if (routed('cycleRepeat', [])) return
    if (state.context?.kind === 'dj' || state.context?.kind === 'radio') return
    set({ repeat: state.repeat === 'off' ? 'all' : state.repeat === 'all' ? 'one' : 'off' })
  },
  /**
   * App update (lib/pwa.ts): save the queue + position, then close the audio streams. A Drive
   * stream goes through the service worker, and Chrome won't retire the old worker while one is
   * open (even paused), so the new version couldn't take over. The reloaded page restores paused.
   */
  suspendForReload() {
    persist()
    frozen = true
    engine?.unload()
    // nothing may reopen a stream (preload, sync) before the reload; Play would load it again
    detached = current() !== null
  },
  /**
   * App update finishing at boot (lib/pwa.ts, before attach()): keep the restored queue detached so
   * no Drive stream holds the old service worker. Play loads it as usual if the update gives up.
   */
  holdForUpdate() {
    holdLoad = true
  },
  /** The boot-time update didn't go through: back to normal (the queue stays detached until Play). */
  releaseUpdateHold() {
    holdLoad = false
  },
  clear() {
    engine?.unload()
    detached = false
    lastCleared = null
    set({ ...DEFAULTS, volume: state.volume, muted: state.muted })
  },

  /* ── Queue editing (step 6: queue panel) ──────────────
   * The queue is one list; "Next up" is everything after `index`. Edits keep the current track
   * (and its playback) untouched and only shift `index` when rows move around it. */

  /** Play queue row `i` (click in the queue panel). */
  jump(i: number) {
    if (routed('jump', [i])) return
    if (i < 0 || i >= state.queue.length) return
    if (i === state.index) return playerStore.toggle()
    go(i, true)
  },
  /** Move row `from` so it ends up at index `to` (drag to reorder). */
  move(from: number, to: number) {
    if (routed('move', [from, to])) return
    const n = state.queue.length
    if (from === to || from < 0 || from >= n || to < 0 || to >= n) return
    const queue = [...state.queue]
    const [id] = queue.splice(from, 1)
    queue.splice(to, 0, id)
    let index = state.index
    if (from === index) index = to
    else if (from < index && to >= index) index--
    else if (from > index && to <= index) index++
    set({ queue, index })
  },
  /** Remove an upcoming / earlier row (the current track is not removable here). */
  remove(i: number) {
    if (routed('remove', [i])) return
    if (i < 0 || i >= state.queue.length || i === state.index) return
    const queue = state.queue.filter((_, k) => k !== i)
    set({ queue, index: i < state.index ? state.index - 1 : state.index })
  },
  /** Put a track back at row `i` (Undo after a queue row was removed). */
  insert(i: number, id: string) {
    if (routed('insert', [i, id])) return
    if (state.index < 0) return
    const at = Math.max(0, Math.min(i, state.queue.length))
    const queue = [...state.queue]
    queue.splice(at, 0, id)
    set({ queue, index: at <= state.index ? state.index + 1 : state.index })
  },
  /** Drop everything after the current track. Returns what was removed (for "Restore queue"). */
  clearUpcoming(): string[] {
    if (routed('clearUpcoming', [])) return []
    if (state.index < 0) return []
    const removed = state.queue.slice(state.index + 1)
    if (!removed.length) return removed
    lastCleared = removed
    set({ queue: state.queue.slice(0, state.index + 1) })
    return removed
  },
  /** What the last "Clear" removed, while it can still be put back. */
  clearedUpcoming: () => lastCleared,
  restoreUpcoming() {
    if (routed('restoreUpcoming', [])) return
    if (!lastCleared?.length || state.index < 0) return
    const ids = lastCleared
    lastCleared = null
    set({ queue: [...state.queue.slice(0, state.index + 1), ...ids, ...state.queue.slice(state.index + 1)] })
  },
  /** Insert tracks right after the current one (or start playing them if nothing is loaded). */
  playNext(ids: string[]) {
    if (!ids.length) return
    if (routed('playNext', [ids])) return
    if (state.index < 0) return playerStore.playQueue(ids, 0, { kind: 'queue', label: 'Queue' })
    const queue = [...state.queue]
    queue.splice(state.index + 1, 0, ...ids)
    set({ queue })
  },
  /**
   * Songs left the library (state/removal.ts): take every row of them out of the queue. If the
   * current song is one of them, the next remaining row takes its place (playing on if it was
   * playing); nothing left → the queue is cleared.
   */
  dropTracks(ids: Set<string>) {
    if (routed('dropTracks', [[...ids]])) return
    if (lastCleared) lastCleared = lastCleared.filter((id) => !ids.has(id))
    if (!state.queue.some((id) => ids.has(id))) return
    const unshuffled = state.unshuffled ? state.unshuffled.filter((id) => !ids.has(id)) : null
    const queue: string[] = []
    let index = -1
    state.queue.forEach((id, i) => {
      if (i === state.index) index = queue.length
      if (!ids.has(id)) queue.push(id)
    })
    if (!queue.length) return playerStore.clear()
    const cur = current()
    if (state.index < 0 || !cur || !ids.has(cur)) return set({ queue, unshuffled, index: state.index < 0 ? -1 : index })
    const playing = state.playing
    set({ queue, unshuffled })
    if (index < queue.length) go(index, playing)
    else {
      // the removed song was the last one: stop on the new last row
      engine?.pause()
      go(queue.length - 1, false)
    }
  },
  /** Append tracks to the end of the queue. */
  addToQueue(ids: string[]) {
    if (!ids.length) return
    if (routed('addToQueue', [ids])) return
    if (state.index < 0) return playerStore.playQueue(ids, 0, { kind: 'queue', label: 'Queue' })
    set({ queue: [...state.queue, ...ids] })
  },

  /* ── DJ (step 22) ───────────────────────────────────── */

  /** What's loaded now, to come back to later (Stop DJ). */
  snapshot(): PlayerSnapshot | null {
    if (state.index < 0) return null
    const { queue, index, context, position, shuffle, unshuffled, repeat } = state
    return { queue, index, context, position, shuffle, unshuffled, repeat }
  },
  /** Load a snapshot paused at its position (Stop DJ: "back to … where you left off"). */
  restore(snap: PlayerSnapshot) {
    engine?.pause()
    detached = false
    lastCleared = null
    holdPreload = true
    try {
      set({ ...snap, playing: false, buffering: false })
    } finally {
      holdPreload = false
    }
    const id = current()
    if (id && engine) engine.load(id, { autoplay: false, position: snap.position })
    syncPreload(true)
  },
  /**
   * Android: take over a queue the native player is already playing that the store doesn't have
   * (the home screen widget's Resume started the last queue while nothing was loaded here).
   * Nothing is sent to the engine — the native engine adopts it as what it has sent.
   */
  adopt(queue: string[], index: number, context: PlayContext | null) {
    if (!queue.length || index < 0 || index >= queue.length) return
    if (state.remote) return
    detached = false
    lastCleared = null
    holdPreload = true
    try {
      set({ queue, index, context, position: 0, shuffle: false, unshuffled: null })
    } finally {
      holdPreload = false
    }
  },
  /** Start a DJ run or a radio: replaces the queue (shuffle and repeat off) and plays row 0. */
  playDj(ids: string[], context: PlayContext) {
    if (!ids.length) return
    // the DJ / a radio runs on this device: following another one → play here from now on
    if (state.remote) localTakeover?.()
    if (state.remote) return
    lastCleared = null
    set({ queue: ids, context, shuffle: false, unshuffled: null, repeat: 'off' })
    go(0, true)
  },
  setContext(context: PlayContext) {
    set({ context })
  },
  /**
   * Replace rows [start, end) with `ids`. The current row must not be inside the range; `index`
   * shifts when the range is before it. (DJ: drop old sessions, swap the prepared next session.)
   */
  splice(start: number, end: number, ids: string[]) {
    const n = state.queue.length
    start = Math.max(0, Math.min(start, n))
    end = Math.max(start, Math.min(end, n))
    if (state.index >= start && state.index < end) return
    if (start === end && !ids.length) return
    const queue = [...state.queue.slice(0, start), ...ids, ...state.queue.slice(end)]
    set({ queue, index: state.index >= end ? state.index + ids.length - (end - start) : state.index })
  },

  /* ── Player sync (step 37, sync/playerSync.ts) ──────── */

  /** Calls made while following go through `ctl`; `takeover` runs when the DJ / radio starts here. */
  setRemoteControl(ctl: ((op: RemoteOp, args: unknown[]) => void) | null, takeover: (() => void) | null) {
    remoteCtl = ctl
    localTakeover = takeover
  },
  /** Run a call another device sent (this device plays; it isn't following anyone). */
  runRemote(op: RemoteOp, args: unknown[]) {
    if (state.remote || !(REMOTE_OPS as readonly string[]).includes(op)) return
    const a = args as never[]
    switch (op) {
      case 'dropTracks':
        return playerStore.dropTracks(new Set(a[0] as string[]))
      case 'playQueue':
        return playerStore.playQueue(a[0], a[1], a[2], a[3])
      default:
        return (playerStore[op] as (...x: unknown[]) => unknown)(...a)
    }
  },
  /** The engine has nothing loaded for the current row (step 37). */
  isDetached: () => detached,
  /** Load the current row into the engine now (Play after a takeover), at the stored position. */
  loadDetached(autoplay: boolean) {
    const id = current()
    if (!detached || !id || !engine || state.remote) return
    detached = false
    engine.setVolume(state.volume, state.muted)
    engine.load(id, { autoplay, position: state.position })
    syncPreload(true)
  },
  /**
   * Follow another device: show its state here, with the local engine stopped. Called again on every
   * change over there. `playing` / `position` are what it reports (the follower extrapolates).
   */
  mirror(shared: SharedPlayerState, playing: boolean, device: RemoteDevice) {
    if (!state.remote) {
      if (state.playing) engine?.pause()
      if (!detached && current()) engine?.unload()
      detached = true
      lastCleared = null
    }
    holdPreload = true
    try {
      set({ ...shared, playing, buffering: false, source: null, remote: device })
    } finally {
      holdPreload = false
    }
  },
  /** Stop following: what was mirrored stays as this device's own queue, paused and detached. */
  unmirror() {
    if (!state.remote) return
    detached = state.index >= 0
    set({ remote: null, playing: false, buffering: false })
  },
  /**
   * Take another device's queue as this device's own (handoff). Paused and detached unless `play`,
   * which starts it here at `shared.position`.
   */
  takeState(shared: SharedPlayerState, play: boolean) {
    if (state.playing && !state.remote) engine?.pause()
    if (!detached && !state.remote && current()) engine?.unload()
    lastCleared = null
    holdPreload = true
    try {
      set({ ...shared, playing: false, buffering: false, source: null, remote: null })
    } finally {
      holdPreload = false
    }
    detached = state.index >= 0
    if (play) playerStore.loadDetached(true)
  },
}

/** Upcoming rows removed by the last "Clear" (memory only; dropped when a new list starts). */
let lastCleared: string[] | null = null

onAccountReset(() => playerStore.clear())

/** The queue played to its end (no repeat): Autoplay keeps going from the last song. */
const queueEndListeners = new Set<(lastId: string, context: PlayContext | null) => void>()
export function onQueueEnd(l: (lastId: string, context: PlayContext | null) => void) {
  queueEndListeners.add(l)
  return () => queueEndListeners.delete(l)
}

export function onPlayerNotice(l: (n: PlayerNotice) => void) {
  noticeListeners.add(l)
  return () => {
    noticeListeners.delete(l)
  }
}

/**
 * The native engine moved from queue row `from` to `to` by itself (fires before the store changes).
 * The play counter uses it to account for tracks that played while the app's JS was asleep.
 */
export function onEngineMoved(l: (from: number, to: number) => void) {
  movedListeners.add(l)
  return () => {
    movedListeners.delete(l)
  }
}

const getView = () => view
const getPosition = () => state.position

/** Player state for components — everything except `position` (see usePlayerPosition). */
export function usePlayer(): PlayerView {
  return useSyncExternalStore(playerStore.subscribe, getView, getView)
}

/** Playback position in seconds. Re-renders several times a second while playing: keep it in small components. */
export function usePlayerPosition(): number {
  return useSyncExternalStore(playerStore.subscribe, getPosition, getPosition)
}
