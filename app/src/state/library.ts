/**
 * The catalogue: artists, albums, tracks (with their Drive file ids and lyrics) and what was removed.
 *
 * Step 40: it lives in Firestore, one doc per album (with its tracks) and per artist
 * (lib/catalogueDocs.ts). It used to be Drive `Pelagic/library.json`; the first device (or importer
 * run) on the new version copies that file in once, and Settings → Cloud data can then move it to
 * the Drive trash. The music and covers stay on Drive.
 *
 * Launch: show the IndexedDB copy straight away, then attach a live listener that asks only for the
 * docs changed since the newest one held (all of them the first time on a device). Changes from the
 * other device or the importer arrive by themselves. Writes (`update`) go doc by doc in a
 * transaction that checks nobody else wrote those docs in the meantime.
 */
import { useSyncExternalStore } from 'react'
import { AuthError, download, findCatalogue, type DriveFile } from '../lib/drive'
import { idbClear, idbGet, idbSet } from '../lib/idb'
import {
  ALBUMS,
  ARTISTS,
  META,
  allDocs,
  chunks,
  diff,
  halving,
  join,
  tooBig,
  newRev,
  split,
  type Body,
  type Frags,
  type Held,
  type MetaDoc,
  type Write,
} from '../lib/catalogueDocs'
import { isNative } from '../native/bridge'
import { cloudAvailable, cloudFailed, cloudStore, onCloud, whenCloud, withTimeout } from '../sync/cloud'
import type { Changed, CommitResult, SyncBackend } from '../sync/firebase'
import { onAccountReset, sessionStore } from './session'

/* ── Catalogue types (mirror tools/import/src/import.js) ── */

export interface ArtistImage {
  id: string
  v?: number
  source?: 'local' | 'deezer' | 'mosaic'
  /** local: mtime of the source file (the importer and the Upload page both set it) */
  mtime?: number
  /** mosaic: how many albums it was made from */
  albums?: number
}
export interface Artist {
  id: string
  name: string
  addedAt: string
  dir?: string
  image?: ArtistImage
  background?: { id: string; v?: number; mtime?: number }
  mbid?: string
  deezerId?: number
}
export interface Album {
  id: string
  title: string
  artistId: string
  artist: string
  addedAt: string
  year?: number
  date?: string
  genre?: string
  /** Drive file id of covers/<albumId>.jpg (600px) */
  cover: string | null
  trackCount?: number
  /** several album artists (main first, all library artists; `artistId` / `artist` = the first / the list as text). See lib/metaEdit.ts */
  artists?: { name: string; id: string }[]
  /** fields edited in the app ('title' | 'artist' | 'year'): the importer and Upload keep them */
  edited?: string[]
}
export interface Track {
  id: string
  title: string
  /** display text, "A, B, C" */
  artist: string
  albumId: string
  /** main artist */
  artistId: string
  /** the song's artists when set in the app (main first; no id = not in the library). See lib/metaEdit.ts */
  artists?: { name: string; id?: string }[]
  /** fields edited in the app ('title' | 'artist' | 'track' | 'disc'): the importer and Upload keep them */
  edited?: string[]
  disc: number
  track: number | null
  duration?: number
  isrc?: string
  bpm?: number
  lyrics?: string
  syncedLyrics?: boolean
  flac: { id: string; size: number; sampleRate?: number; bitDepth?: number }
  mobile?: { id: string; size: number; codec: 'opus'; bitrate: string }
  source?: { path: string; size: number; mtime: number }
  addedAt: string
}
/**
 * What was removed from the library (state/removal.ts). The full entries are kept so a removal can
 * be undone, and so the importer / Upload page know not to bring them back: the importer skips a
 * file whose `source.path` or track id is listed here (unless `--include-removed`), the Upload page
 * clears the entry when the same track is dropped again.
 */
export interface Removed {
  /** `into`: the copy that was kept, when it went as a duplicate (its plays and likes count for that one) */
  tracks: Record<string, { at: string; track: Track; into?: string }>
  albums: Record<string, { at: string; album: Album }>
  artists: Record<string, { at: string; artist: Artist }>
}
/** The copy that stands for this song now: itself, or the one kept when it was removed as a duplicate. */
export function keptCopy(c: Catalogue | null, id: string): string {
  let at = id
  for (let i = 0; c && i < 10 && !c.tracks[at]; i++) {
    const next = c.removed?.tracks?.[at]?.into
    if (!next) break
    at = next
  }
  return at
}
export interface Catalogue {
  version: number
  updatedAt: string | null
  artists: Record<string, Artist>
  albums: Record<string, Album>
  tracks: Record<string, Track>
  removed?: Removed
}

/* ── Store ─────────────────────────────────────────── */

export type LibraryStatus =
  | 'idle' // nothing cached, not started
  | 'loading' // first download (no cached copy)
  | 'ready'
  | 'missing' // signed in, but there is no library (no Firestore catalogue, no Drive library.json)
  | 'error'

export interface LibraryState {
  status: LibraryStatus
  data: Catalogue | null
  /** where `data` came from this session */
  source: 'cache' | 'cloud' | null
  /** first-download progress (docs or bytes) */
  received: number
  total: number
  /** connecting / catching up in the background */
  refreshing: boolean
  /** server time (ms) of the newest change seen, as a string (was the Drive file version) */
  fileVersion: string | null
  syncedAt: number | null
  error: string | null
  /** the IndexedDB copy has been looked at (avoids flashing the loading screen at boot) */
  cacheChecked: boolean
  /** the live Firestore listener has the whole catalogue (writes wait for this) */
  live: boolean
}

/** IndexedDB copy (step 40): the docs as last seen, so the next start only asks for what changed. */
interface CacheRecord {
  email: string | null
  frags: Frags
  lastU: number
  syncedAt: number
}
/** The library.json-era cache (whole catalogue); read once to show something at the first start. */
interface OldCacheRecord {
  email: string | null
  syncedAt: number
  data: Catalogue
}

const CACHE_KEY = 'catalogue.v2'
const OLD_CACHE_KEY = 'catalogue'
/** re-ask for docs a little older than the newest seen (cheap insurance for writes landing out of order) */
const OVERLAP_MS = 2 * 60_000
/** our own write: ignore older versions of that doc arriving in this window */
const OWN_WRITE_MS = 30_000

let state: LibraryState = {
  status: 'idle',
  data: null,
  source: null,
  received: 0,
  total: 0,
  refreshing: false,
  fileVersion: null,
  syncedAt: null,
  error: null,
  cacheChecked: false,
  live: false,
}
const listeners = new Set<() => void>()
function set(patch: Partial<LibraryState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

export interface SyncResult {
  changed: boolean
  added: { albums: number; tracks: number }
}
const syncListeners = new Set<(r: SyncResult) => void>()
/** Fires (debounced) when another device or the importer added albums / songs. */
export function onLibraryUpdated(l: (r: SyncResult) => void) {
  syncListeners.add(l)
  return () => {
    syncListeners.delete(l)
  }
}

function validate(x: unknown): Catalogue {
  const c = x as Catalogue
  if (!c || typeof c !== 'object' || !c.tracks || !c.albums || !c.artists) {
    throw new Error('library.json is not a Material Music catalogue (missing artists / albums / tracks).')
  }
  return c
}

/* ── Docs held here ── */

let frags: Frags = { albums: {}, artists: {} }
let lastU = 0
/**
 * doc path → our last write to it. Until the listener brings that version back, another version of
 * the doc is either older (delivered late) or newer (someone wrote after us): listeners deliver in
 * order, so it is kept aside and used only if ours hasn't shown up within OWN_WRITE_MS.
 */
const ownWrites = new Map<string, { rev: string; at: number; skipped?: { d: Record<string, unknown> | null; u: number } }>()

function markOwn(col: Write['col'], id: string, rev: string) {
  const path = `${col}/${id}`
  ownWrites.set(path, { rev, at: Date.now() })
  const my = gen
  window.setTimeout(() => {
    const o = ownWrites.get(path)
    if (my !== gen || !o || o.rev !== rev) return
    ownWrites.delete(path)
    if (o.skipped) {
      hold(col, id, o.skipped.d, o.skipped.u)
      rebuild()
    }
  }, OWN_WRITE_MS)
}

const iso = (ms: number) => (ms ? new Date(ms).toISOString() : null)

function rebuild(patch: Partial<LibraryState> = {}) {
  const data = join(frags, iso(lastU))
  set({ data, fileVersion: lastU ? String(lastU) : null, ...patch })
  saveCacheSoon()
}

let cacheTimer = 0
function saveCacheSoon() {
  window.clearTimeout(cacheTimer)
  cacheTimer = window.setTimeout(() => {
    void idbSet('kv', CACHE_KEY, { email: sessionStore.get().account?.email ?? null, frags, lastU, syncedAt: state.syncedAt ?? Date.now() } satisfies CacheRecord)
  }, 1500)
}

const strip = (d: Record<string, unknown>) => {
  const { u: _u, rev: _rev, ...body } = d
  return body as unknown as Body
}

/** Store a server version of a doc. Returns true if it was someone else's change. */
function hold(col: Write['col'], id: string, d: Record<string, unknown> | null, u: number): boolean {
  const target = (col === ALBUMS ? frags.albums : frags.artists) as Record<string, Held>
  const path = `${col}/${id}`
  const rev = (d?.rev as string | undefined) ?? null
  const own = ownWrites.get(path)
  if (own) {
    if (rev !== own.rev) {
      own.skipped = { d, u }
      return false
    }
    ownWrites.delete(path)
    if (target[id]) target[id] = { ...target[id], u }
    if (u > lastU) lastU = u
    return false
  }
  if (!d) delete target[id]
  else target[id] = { body: strip(d), rev, u }
  if (u > lastU) lastU = u
  return true
}

/* ── Live listener ── */

let gen = 0 // bumps on sign-out so stale work is dropped
let detach: (() => void) | null = null
let liveWaiters: (() => void)[] = []
let pendingAdded = { albums: 0, tracks: 0 }
let addedTimer = 0

function announce(prev: Catalogue | null) {
  const now = state.data
  if (!prev || !now) return
  pendingAdded.albums += Object.keys(now.albums).filter((k) => !prev.albums[k]).length
  pendingAdded.tracks += Object.keys(now.tracks).filter((k) => !prev.tracks[k]).length
  window.clearTimeout(addedTimer)
  addedTimer = window.setTimeout(() => {
    const added = pendingAdded
    pendingAdded = { albums: 0, tracks: 0 }
    if (added.albums || added.tracks) syncListeners.forEach((l) => l({ changed: true, added }))
  }, 3000)
}

function listen() {
  detach?.()
  const my = gen
  detach = onCloud((b) => {
    const since = lastU ? lastU - OVERLAP_MS : 0
    const done = { [ALBUMS]: false, [ARTISTS]: false }
    const onBatch = (col: Write['col']) => (docs: Changed<Record<string, unknown>>[], initial: boolean) => {
      if (my !== gen) return
      const prev = state.data
      let remote = false
      if (initial && since === 0) {
        // full load: what the server has is the whole truth (drops anything only the old cache had)
        if (col === ALBUMS) frags.albums = {}
        else frags.artists = {}
      }
      for (const x of docs) {
        if (x.pending) continue
        if (hold(col, x.id, x.data, x.u)) remote = true
      }
      if (initial) done[col] = true
      const live = done[ALBUMS] && done[ARTISTS]
      if (!live && !state.live) return // wait for both collections before showing a full load
      const patch: Partial<LibraryState> = { syncedAt: Date.now(), error: null }
      if (live && !state.live) Object.assign(patch, { live: true, status: 'ready', source: 'cloud', refreshing: false })
      rebuild(patch)
      if (live) {
        liveWaiters.forEach((w) => w())
        liveWaiters = []
      }
      if (remote && prev && state.live && !(initial && since === 0)) announce(prev)
    }
    const failed = (e: Error) => {
      set({ live: false })
      cloudFailed(e)
    }
    const offA = b.watchChanged<Record<string, unknown>>(ALBUMS, since, onBatch(ALBUMS), failed)
    const offB = b.watchChanged<Record<string, unknown>>(ARTISTS, since, onBatch(ARTISTS), failed)
    return () => {
      offA()
      offB()
      set({ live: false })
    }
  })
}

/** Resolves when the listener holds the whole catalogue (rejects after `ms`). */
function whenLive(ms = 60_000): Promise<void> {
  if (state.live) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const t = window.setTimeout(() => {
      liveWaiters = liveWaiters.filter((w) => w !== ok)
      reject(new Error('The cloud library took too long to load.'))
    }, ms)
    const ok = () => {
      window.clearTimeout(t)
      resolve()
    }
    liveWaiters.push(ok)
  })
}

/* ── Migration from Drive library.json (once, by the first device or importer run) ── */

async function migrateFromDrive(b: SyncBackend, first: boolean, my: number): Promise<boolean> {
  const meta: DriveFile | null = await findCatalogue()
  if (my !== gen) return false
  if (!meta) return false
  const bytes = await download(meta.id, {
    total: Number(meta.size) || 0,
    onProgress: first ? (received, total) => my === gen && set({ received, total }) : undefined,
  })
  if (my !== gen) return false
  const data = validate(JSON.parse(new TextDecoder().decode(bytes)))
  // someone else may have finished in the meantime
  const again = await b.read<MetaDoc>(META)
  if (again?.migratedAt) return true
  for (const part of chunks(allDocs(data))) {
    await halving(part, (p) => withTimeout(b.putAll(p.map((w) => ({ path: `${w.col}/${w.id}`, data: { ...w.body, rev: newRev() } }))), 120_000))
    if (my !== gen) return false
  }
  await b.set(META, { migratedAt: Date.now(), by: isNative ? 'Phone' : 'PC', fromVersion: meta.version ?? null } satisfies MetaDoc)
  return true
}

let cacheLoaded: Promise<void> | null = null
let inflight: Promise<void> | null = null

export const libraryStore = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l)
    return () => listeners.delete(l)
  },

  /** Read the IndexedDB copy (once). Independent of the session so it works offline / expired. */
  loadCache(): Promise<void> {
    cacheLoaded ??= (async () => {
      const email = sessionStore.get().account?.email ?? null
      const mine = (e: string | null) => !email || !e || e === email
      const rec = await idbGet<CacheRecord>('kv', CACHE_KEY)
      if (state.data === null && rec?.frags && mine(rec.email)) {
        frags = rec.frags
        lastU = rec.lastU || 0
        set({ status: 'ready', data: join(frags, iso(lastU)), source: 'cache', fileVersion: lastU ? String(lastU) : null, syncedAt: rec.syncedAt })
      } else if (state.data === null) {
        // first start after the move: show the library.json copy; the first cloud load replaces it whole
        const old = await idbGet<OldCacheRecord>('kv', OLD_CACHE_KEY)
        if (old?.data && mine(old.email)) {
          const s = split(old.data)
          frags = {
            albums: Object.fromEntries(Object.entries(s.albums).map(([id, body]) => [id, { body, rev: null, u: 0 }])),
            artists: Object.fromEntries(Object.entries(s.artists).map(([id, body]) => [id, { body, rev: null, u: 0 }])),
          }
          lastU = 0
          set({ status: 'ready', data: old.data, source: 'cache', fileVersion: null, syncedAt: old.syncedAt })
        }
      }
      set({ cacheChecked: true })
    })()
    return cacheLoaded
  },

  /**
   * Connect to the cloud catalogue (copying Drive library.json in the first time) and keep it live.
   * Safe to call repeatedly; `force` restarts the listener (catches up from the last change seen).
   */
  sync(opts: { force?: boolean } = {}): Promise<void> {
    if (inflight) return inflight
    if (state.live && !opts.force) return Promise.resolve()
    const my = gen
    inflight = (async () => {
      await libraryStore.loadCache()
      const first = !state.data
      set(first ? { status: 'loading', received: 0, total: 0, error: null } : { refreshing: true, error: null })
      try {
        const b = await whenCloud()
        if (my !== gen) return
        if (!b) {
          const why = !cloudAvailable() ? 'The cloud isn’t set up in this build (config.ts).' : sessionStore.get().status !== 'signed-in' ? null : (cloudStore.get().error ?? 'Couldn’t reach the cloud.')
          if (!why) set(first ? { status: 'idle', refreshing: false } : { refreshing: false })
          else set(first ? { status: 'error', error: why, refreshing: false } : { refreshing: false, error: why })
          return
        }
        const meta = await withTimeout(b.read<MetaDoc>(META))
        if (my !== gen) return
        if (!meta?.migratedAt && !(await migrateFromDrive(b, first, my))) {
          if (my !== gen) return
          set(first ? { status: 'missing', refreshing: false } : { refreshing: false })
          return
        }
        if (my !== gen) return
        if (opts.force || !detach) {
          set({ live: false })
          listen()
        }
        await whenLive()
      } catch (e) {
        if (my !== gen) return
        if (e instanceof AuthError) {
          set(first ? { status: 'idle', refreshing: false } : { refreshing: false })
          return
        }
        const msg = (e as Error).message || 'Could not load the library.'
        set(state.data ? { refreshing: false, error: msg } : { status: 'error', error: msg, refreshing: false })
      }
    })().finally(() => {
      inflight = null
    })
    return inflight
  },

  /** Nothing in the cloud and no library.json in Drive: start an empty library, as the importer does. */
  async begin(): Promise<void> {
    const my = gen
    try {
      const b = await whenCloud()
      if (!b) throw new Error('Couldn’t reach the cloud.')
      const meta = await withTimeout(b.read<MetaDoc>(META))
      if (my !== gen) return
      if (!meta?.migratedAt) await withTimeout(b.set(META, { migratedAt: Date.now(), by: isNative ? 'Phone' : 'PC', fromVersion: null } satisfies MetaDoc))
    } catch (e) {
      if (my === gen) set({ status: 'error', error: (e as Error).message })
      return
    }
    if (my === gen) await libraryStore.sync()
  },

  /**
   * Apply `change` to the newest catalogue and write the docs it changed (step 40; was a
   * read-merge-write of library.json). If another device or the importer wrote one of those docs in
   * the meantime, takes their version and runs `change` again on top of it.
   */
  async update(change: (c: Catalogue) => void): Promise<Catalogue> {
    const my = gen
    const b = await whenCloud()
    if (!b) throw new Error('Not connected to the cloud. Try again when you’re online.')
    if (!state.live) {
      // The live listener can be slow. With a cloud copy on this device it isn't needed: every write below checks the
      // docs' `rev` on the server, and takes the server's version first if this copy is behind.
      const held = lastU > 0
      void libraryStore.sync()
      try {
        await whenLive(held ? 12_000 : 60_000)
      } catch (e) {
        if (!held) throw state.error ? new Error(state.error) : e
      }
    }
    for (let attempt = 1; ; attempt++) {
      if (my !== gen) throw new Error('Signed out.')
      const next = structuredClone(state.data ?? join(frags))
      change(next)
      const writes = diff(frags, next)
      if (!writes.length) return state.data ?? next
      let conflict = false
      const parts = chunks(writes)
      while (parts.length) {
        const part = parts.shift()!
        const revs = part.map(() => newRev())
        let res: CommitResult
        try {
          res = await withTimeout(b.commitIf(part.map((w, i) => ({ path: `${w.col}/${w.id}`, data: { ...w.body, rev: revs[i] }, expect: w.expect }))), 60_000)
        } catch (e) {
          // Firestore found the commit too big: the two halves on their own
          if (part.length < 2 || !tooBig(e)) throw e
          const mid = Math.ceil(part.length / 2)
          parts.unshift(part.slice(0, mid), part.slice(mid))
          continue
        }
        if (my !== gen) throw new Error('Signed out.')
        if (!res.ok) {
          for (const cur of res.current) {
            const [col, id] = cur.path.split('/') as [Write['col'], string]
            ownWrites.delete(cur.path)
            hold(col, id, cur.data, cur.u)
          }
          conflict = true
          break
        }
        part.forEach((w, i) => {
          const target = (w.col === ALBUMS ? frags.albums : frags.artists) as Record<string, Held>
          target[w.id] = { body: w.body, rev: revs[i], u: target[w.id]?.u ?? 0 }
          markOwn(w.col, w.id, revs[i])
        })
      }
      rebuild()
      if (!conflict) return state.data!
      if (attempt >= 5) throw new Error('The library kept changing on another device. Try again.')
    }
  },

  /** Kept for callers of the library.json era: `update` already put the result in place. */
  adopt(_data: Catalogue, _fileId?: string, _version?: string | null) {},

  /** Drop the catalogue and the cover cache (sign-out / account switch). */
  async reset() {
    gen++
    detach?.()
    detach = null
    inflight = null
    cacheLoaded = Promise.resolve()
    frags = { albums: {}, artists: {} }
    lastU = 0
    ownWrites.clear()
    liveWaiters = []
    window.clearTimeout(cacheTimer)
    set({ status: 'idle', data: null, source: null, received: 0, total: 0, refreshing: false, fileVersion: null, syncedAt: null, error: null, cacheChecked: true, live: false })
    await Promise.all([idbClear('kv'), idbClear('covers')])
  },
}

onAccountReset(() => void libraryStore.reset())

// The cloud came (back) after a failed first try: load the library then.
cloudStore.subscribe(() => {
  if (cloudStore.get().status !== 'on' || detach || inflight) return
  if (state.status === 'missing' || sessionStore.get().status !== 'signed-in') return
  void libraryStore.sync()
})

export function useLibrary(): LibraryState {
  return useSyncExternalStore(libraryStore.subscribe, libraryStore.get, libraryStore.get)
}

/* ── Derived views (memoised per catalogue object) ── */

const memo = <T,>(fn: (c: Catalogue) => T) => {
  const cache = new WeakMap<Catalogue, T>()
  return (c: Catalogue): T => {
    let v = cache.get(c)
    if (v === undefined) cache.set(c, (v = fn(c)))
    return v
  }
}

export const albumsByAdded = memo((c) =>
  Object.values(c.albums).sort((a, b) => (b.addedAt ?? '').localeCompare(a.addedAt ?? '') || a.title.localeCompare(b.title)),
)

/** Album tracks in disc / track order. */
export const tracksByAlbum = memo((c) => {
  const map = new Map<string, Track[]>()
  for (const t of Object.values(c.tracks)) {
    let list = map.get(t.albumId)
    if (!list) map.set(t.albumId, (list = []))
    list.push(t)
  }
  for (const list of map.values()) list.sort((a, b) => a.disc - b.disc || (a.track ?? 999) - (b.track ?? 999) || a.title.localeCompare(b.title))
  return map
})

export const libraryStats = memo((c) => {
  let bytes = 0
  let seconds = 0
  for (const t of Object.values(c.tracks)) {
    bytes += t.flac?.size ?? 0
    seconds += t.duration ?? 0
  }
  return {
    artists: Object.keys(c.artists).length,
    albums: Object.keys(c.albums).length,
    tracks: Object.keys(c.tracks).length,
    bytes,
    seconds,
  }
})
