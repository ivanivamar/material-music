/**
 * New Releases (step 11): a daily MusicBrainz sweep of every artist in the library, kept in Drive
 * `Pelagic/releases.json` so the PC and the phone share one feed — and one sweep a day between them.
 *
 * The file holds what the sweep found (per artist, last ~6 months + upcoming), the tracklists fetched
 * for the feed, and what the user did: marks (new → seen / acquired / dismissed), reminders, muted
 * artists and the "hide reissues" switch. Every entry carries a timestamp and devices merge entry by
 * entry, latest wins — the same Drive pattern as history.json (download only when Drive's `version`
 * moved, write only when this device changed something, re-check the version right before writing).
 *
 * The sweep: due once per day after the Settings hour (06:00 by default). Artists are asked about in
 * groups of 25, one MusicBrainz search per group, and each one is stamped, so a sweep cut short (app
 * closed, phone asleep) carries on where it stopped, and an artist the other device already checked
 * this cycle is skipped. A group MusicBrainz refuses (503) is skipped and tried again at the end; what
 * still fails is looked up on Deezer (ids `dz:…`, lib/releaseMerge.ts) and asked again half an hour
 * later. Only when nothing at all got through is it an error.
 *
 * The search index can lag, so a few artists a day also get the complete artist-by-artist check in the
 * background (`deepCheck`), longest ago first.
 *
 * "In library" is never stored: it's derived from the catalogue (state/releaseViews.ts).
 *
 * Feed filters (type chips, Show seen) are per device, in localStorage `material-music.releases.v1`.
 */
import { useSyncExternalStore } from 'react'
import { RELEASES_NAME } from '../config'
import { AuthError, download, driveFetch, findChild, rootFolder } from '../lib/drive'
import { idbGet, idbSet } from '../lib/idb'
import {
  MbError,
  MbOffline,
  GROUP_SIZE,
  SPECIAL_ARTISTS,
  artistLinks,
  browseReleaseGroups,
  cancelAll,
  classify,
  creditOf,
  findArtist,
  releaseDetail,
  searchRecentReleaseGroups,
  type ArtistLinks,
  type MbReleaseGroup,
  type RelDetail,
  type RelType,
} from '../lib/musicbrainz'
import { fetchDzReleases, fetchDzTop } from '../lib/deezer'
import { fromDeezer, isDzRel, mergeDz, mergeMb, moveKeys, titleKey, type Merged } from '../lib/releaseMerge'
import { DEVICE } from './history'
import { libraryStore, type Catalogue } from './library'
import { onAccountReset, sessionStore } from './session'
import { artistsByName } from './views'
import { settingsStore } from './settings'

/* ── Types ──────────────────────────────────────────── */

export type Mark = 'new' | 'seen' | 'acq' | 'gone'
export type Stamped<T> = [T, number]

/** One release group, as the sweep stores it. */
export interface Rel {
  /** MusicBrainz release-group id, or `dz:<album id>` while only Deezer has told us about it */
  id: string
  t: string
  /** artist credit as MusicBrainz writes it ("Ado", "Spiritbox & Joey Valence") */
  a: string
  type: RelType
  /** remaster / anniversary / deluxe edition */
  re?: 1
  /** first release date: YYYY-MM-DD, YYYY-MM or YYYY */
  date: string
  /** when a sweep first saw it (ms) */
  found: number
  /** cover URL (Deezer releases; MusicBrainz ones come from the Cover Art Archive) */
  c?: string
}

export interface ArtistEntry {
  /** checked (ms) */
  at: number
  /** last complete artist-by-artist check (ms); missing = `at` (entries from before the grouped sweep) */
  full?: number
  /** the last check was Deezer standing in: ask MusicBrainz again soon */
  dz?: 1
  rel: Rel[]
}

export interface ReleasesDoc {
  /** last complete sweep */
  sweep: { at: number | null; by: string | null }
  /** keyed by MusicBrainz artist id */
  artists: Record<string, ArtistEntry>
  /** catalogue artists without an `mbid`: what a name search found (null = not on MusicBrainz) */
  resolved: Record<string, { mbid: string | null; at: number }>
  details: Record<string, RelDetail>
  links: Record<string, ArtistLinks & { at: number }>
  marks: Record<string, Stamped<Mark>>
  /**
   * "I've got it" linked to the library album it's in, when the titles don't match (another edition,
   * a retitled folder…): release group id → catalogue album id (null = unlinked)
   */
  own: Record<string, Stamped<string | null>>
  remind: Record<string, Stamped<boolean>>
  /** keyed by catalogue artist id */
  muted: Record<string, Stamped<boolean>>
  /** library artists you stopped following (not checked at all), keyed by catalogue artist id */
  unfollow?: Record<string, Stamped<boolean>>
  hideReissues: Stamped<boolean>
  /** Discover → Follow: "dz:<deezer id>" → the artist (null = unfollowed). Swept like a library artist. */
  follow: Record<string, Stamped<FollowedExt | null>>
  /** Discover: releases of related artists who aren't in the library, keyed by Deezer artist id */
  discover: Record<string, DiscoverEntry>
  /** Discover → Not interested, keyed by Deezer artist id */
  dzMuted: Record<string, Stamped<boolean>>
}

export interface FollowedExt {
  name: string
  dz: number
  /** Deezer album titles: verify the MusicBrainz name match */
  titles: string[]
}

/** One Deezer release of a Discover artist. */
export interface DzRel {
  /** Deezer album id */
  id: number
  t: string
  type: 'album' | 'ep' | 'single' | 'compile'
  /** YYYY-MM-DD */
  date: string
  cover: string | null
}

export interface DiscoverEntry {
  /** checked (ms) */
  at: number
  name: string
  pic: string | null
  /** library artist ids that list this artist as related, most related first */
  because: string[]
  score: number
  rel: DzRel[]
  /** all the artist's album titles on Deezer (kept for Follow) */
  titles: string[]
}

interface ReleasesFile extends ReleasesDoc {
  format: 'material-music-releases'
  v: 1
  updatedAt: string
}

export interface SweepProgress {
  total: number
  done: number
  /** new releases found by this sweep */
  found: number
  manual: boolean
}

export interface SweepError {
  status: number
  /** ms */
  at: number
  retryAt: number
  reached: number
  total: number
  manual: boolean
}

/** Out now: which releases the status filter shows */
export type StatusFilter = 'all' | 'new' | 'seen'

/** This device's filters (pass 2: shared by Upcoming and Out now). */
export interface ReleasePrefs {
  /** Out now only */
  status: StatusFilter
  /** only this library artist's releases (null = all artists) */
  artist: string | null
  /** Upcoming: furthest first */
  reversed: boolean
}

export interface ReleasesState {
  doc: ReleasesDoc
  loaded: boolean
  sweeping: SweepProgress | null
  error: SweepError | null
  /** the sweep is waiting for a connection */
  offline: boolean
  syncing: boolean
  prefs: ReleasePrefs
  /** release ids with a detail request in flight */
  loadingDetail: string[]
}

export type ReleasesEvent =
  | { kind: 'matched'; id: string; title: string }
  | { kind: 'swept'; manual: boolean; fresh: number; artists: number; since: number | null }
  | { kind: 'reminder'; id: string; title: string; artist: string; have: number; total: number }

/* ── Constants ──────────────────────────────────────── */

const CACHE_KEY = 'releases'
const PREFS_KEY = 'material-music.releases.v1'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'
const DAY = 86_400_000
/** feed window: releases from the last ~6 months, plus everything upcoming */
export const WINDOW_DAYS = 183
/** first time a release is seen and it's older than this → it starts as "seen", not "new" */
const FRESH_DAYS = 30
/** daily sweep after this local hour (Settings → New Releases; 06:00 by default) */
const sweepHour = () => settingsStore.get().sweepHour
const RETRY_MS = 30 * 60_000
/** groups refused in a row before a pass gives up on MusicBrainz */
const MAX_REFUSED = 3
/** complete artist checks per day, in the background */
const DEEP_PER_DAY = 15
/** between Deezer lookups (it allows ~50 requests / 5 s; one lookup is 2 – 5) */
const DZ_GAP_MS = 400
const RESOLVE_AGAIN_MS = 30 * DAY

/** Release types the feed shows (the type chips are gone since pass 2; live / other stay out unless owned). */
export const SHOWN_TYPES: Record<RelType, boolean> = { album: true, ep: true, single: true, live: false, other: false }

const emptyDoc = (): ReleasesDoc => ({
  sweep: { at: null, by: null },
  artists: {},
  resolved: {},
  details: {},
  links: {},
  marks: {},
  own: {},
  remind: {},
  muted: {},
  hideReissues: [true, 0],
  follow: {},
  discover: {},
  dzMuted: {},
})

/** Start of the current sweep cycle: today 06:00, or yesterday's before 06:00. */
export function cycleStart(now = Date.now()): number {
  const d = new Date(now)
  d.setHours(sweepHour(), 0, 0, 0)
  if (d.getTime() > now) d.setDate(d.getDate() - 1)
  return d.getTime()
}
export function nextSweepAt(now = Date.now()): number {
  const d = new Date(cycleStart(now))
  d.setDate(d.getDate() + 1)
  return d.getTime()
}

/** Is this date within the feed window (or upcoming)? */
export function inWindow(date: string, now = Date.now()): boolean {
  const [y, m, d] = date.split('-').map(Number)
  if (!y) return false
  const today = new Date(now)
  if (!m) return y > today.getFullYear() // year only: just announced for next year
  const end = d ? new Date(y, m - 1, d) : new Date(y, m, 0) // month precision → the month's last day
  return end.getTime() >= now - WINDOW_DAYS * DAY
}

/* ── Merge (entry by entry, latest wins) ─────────────── */

function mergeStamped<T>(a: Record<string, Stamped<T>>, b: Record<string, Stamped<T>>): Record<string, Stamped<T>> {
  const out = { ...a }
  for (const [k, v] of Object.entries(b)) if (!out[k] || v[1] > out[k][1]) out[k] = v
  return out
}
function mergeAt<T extends { at: number }>(a: Record<string, T>, b: Record<string, T>): Record<string, T> {
  const out = { ...a }
  for (const [k, v] of Object.entries(b)) if (!out[k] || v.at > out[k].at) out[k] = v
  return out
}
export function mergeDocs(a: ReleasesDoc, b: ReleasesDoc): ReleasesDoc {
  return {
    sweep: (b.sweep.at ?? 0) > (a.sweep.at ?? 0) ? b.sweep : a.sweep,
    artists: mergeAt(a.artists, b.artists),
    resolved: mergeAt(a.resolved, b.resolved),
    details: mergeAt(a.details, b.details),
    links: mergeAt(a.links, b.links),
    marks: mergeStamped(a.marks, b.marks),
    own: mergeStamped(a.own, b.own),
    remind: mergeStamped(a.remind, b.remind),
    muted: mergeStamped(a.muted, b.muted),
    unfollow: mergeStamped(a.unfollow ?? {}, b.unfollow ?? {}),
    hideReissues: b.hideReissues[1] > a.hideReissues[1] ? b.hideReissues : a.hideReissues,
    follow: mergeStamped(a.follow, b.follow),
    discover: mergeAt(a.discover, b.discover),
    dzMuted: mergeStamped(a.dzMuted, b.dzMuted),
  }
}

function normalise(raw: Partial<ReleasesFile> | null | undefined): ReleasesDoc {
  const d = emptyDoc()
  if (!raw || typeof raw !== 'object') return d
  return {
    sweep: raw.sweep && typeof raw.sweep === 'object' ? { at: raw.sweep.at ?? null, by: raw.sweep.by ?? null } : d.sweep,
    artists: raw.artists ?? {},
    resolved: raw.resolved ?? {},
    details: raw.details ?? {},
    links: raw.links ?? {},
    marks: raw.marks ?? {},
    own: raw.own ?? {},
    remind: raw.remind ?? {},
    muted: raw.muted ?? {},
    unfollow: raw.unfollow ?? {},
    hideReissues: Array.isArray(raw.hideReissues) ? raw.hideReissues : d.hideReissues,
    follow: raw.follow ?? {},
    discover: raw.discover ?? {},
    dzMuted: raw.dzMuted ?? {},
  }
}

/** Drop releases that left the window and whatever only they used. */
function prune(doc: ReleasesDoc, now = Date.now()): ReleasesDoc {
  const keep = new Set<string>()
  const artists: Record<string, ArtistEntry> = {}
  for (const [mbid, e] of Object.entries(doc.artists)) {
    const rel = e.rel.filter((r) => inWindow(r.date, now))
    rel.forEach((r) => keep.add(r.id))
    artists[mbid] = rel.length === e.rel.length ? e : { ...e, rel }
  }
  const pick = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).filter(([k]) => keep.has(k)))
  const oldEnough = (ts: number) => ts < now - (WINDOW_DAYS + 30) * DAY
  return {
    ...doc,
    artists,
    details: pick(doc.details),
    // marks of releases out of the window are kept a month longer (a release can re-enter after a date fix)
    marks: Object.fromEntries(Object.entries(doc.marks).filter(([k, v]) => keep.has(k) || !oldEnough(v[1]))),
    remind: pick(doc.remind),
    own: Object.fromEntries(Object.entries(doc.own).filter(([k, v]) => keep.has(k) || !oldEnough(v[1]))),
    // Discover: releases out of the window go; artists not checked for two weeks (no longer suggested) go
    discover: Object.fromEntries(
      Object.entries(doc.discover)
        .filter(([, e]) => e.at > now - 14 * DAY)
        .map(([k, e]) => [k, { ...e, rel: e.rel.filter((r) => inWindow(r.date, now)) }]),
    ),
  }
}

export const isUnfollowed = (doc: ReleasesDoc, artistId: string) => !!doc.unfollow?.[artistId]?.[0]
/** Followed and not muted: their releases and shows appear. */
export const isFollowing = (doc: ReleasesDoc, artistId: string) => !isUnfollowed(doc, artistId) && !doc.muted[artistId]?.[0]

/** Artists followed from Discover (not in the library). */
export function followedExternal(doc: ReleasesDoc): (FollowedExt & { id: string })[] {
  const out: (FollowedExt & { id: string })[] = []
  for (const [id, [f]] of Object.entries(doc.follow)) if (f) out.push({ ...f, id })
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

/* ── Local prefs ─────────────────────────────────────── */

function loadPrefs(): ReleasePrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null') as (Partial<ReleasePrefs> & { showSeen?: boolean }) | null
    if (raw) {
      // pass 1 stored "Show seen": off → only New
      const status: StatusFilter = raw.status === 'new' || raw.status === 'seen' || raw.status === 'all' ? raw.status : raw.showSeen === false ? 'new' : 'all'
      return { status, artist: typeof raw.artist === 'string' ? raw.artist : null, reversed: !!raw.reversed }
    }
  } catch {
    /* ignore */
  }
  return { status: 'all', artist: null, reversed: false }
}
function savePrefs(p: ReleasePrefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p))
  } catch {
    /* ignore */
  }
}

/* ── Store ──────────────────────────────────────────── */

let state: ReleasesState = {
  doc: emptyDoc(),
  loaded: false,
  sweeping: null,
  error: null,
  offline: false,
  syncing: false,
  prefs: loadPrefs(),
  loadingDetail: [],
}
const listeners = new Set<() => void>()
const eventListeners = new Set<(e: ReleasesEvent) => void>()
function set(patch: Partial<ReleasesState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}
const emit = (e: ReleasesEvent) => eventListeners.forEach((l) => l(e))

export function onReleasesEvent(l: (e: ReleasesEvent) => void) {
  eventListeners.add(l)
  return () => {
    eventListeners.delete(l)
  }
}

let fileId: string | null = null
let version: string | null = null
/** this device changed something Drive doesn't have yet */
let dirty = false
let generation = 0
let loading: Promise<void> | null = null
let inflight: Promise<void> | null = null
let sweepRun: Promise<void> | null = null
let deepRunning = false
/** start of the manual sweep in progress (artists checked after it are done) */
let manualCutoff: number | null = null
let syncTimer = 0
let retryTimer = 0
let persistTimer = 0

interface CacheRecord {
  email: string | null
  doc: ReleasesDoc
  fileId: string | null
  version: string | null
  dirty: boolean
}

function persist() {
  window.clearTimeout(persistTimer)
  persistTimer = window.setTimeout(() => {
    if (!state.loaded) return
    void idbSet('kv', CACHE_KEY, { email: sessionStore.get().account?.email ?? null, doc: state.doc, fileId, version, dirty } satisfies CacheRecord)
  }, 300)
}

/** Local change: publish, save, push to Drive a little later. */
function change(doc: ReleasesDoc, syncIn = 15_000) {
  dirty = true
  set({ doc })
  persist()
  scheduleSync(syncIn)
}

function scheduleSync(ms: number) {
  window.clearTimeout(syncTimer)
  syncTimer = window.setTimeout(() => void releasesStore.sync(), ms)
}

async function rootId(): Promise<string | null> {
  return (await rootFolder())?.id ?? null
}

async function writeFile(doc: ReleasesDoc, parent: string, existingId: string | null): Promise<{ id: string; version: string | null }> {
  const body = JSON.stringify({ format: 'material-music-releases', v: 1, updatedAt: new Date().toISOString(), ...doc } satisfies ReleasesFile)
  let res: Response
  if (existingId) {
    res = await driveFetch(`${UPLOAD}/${existingId}?uploadType=media&fields=id,version`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body,
    })
  } else {
    const boundary = `materialmusic${Math.random().toString(36).slice(2)}`
    res = await driveFetch(`${UPLOAD}?uploadType=multipart&fields=id,version`, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body:
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: RELEASES_NAME, parents: [parent], mimeType: 'application/json' })}\r\n` +
        `--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`,
    })
  }
  const j = (await res.json()) as { id: string; version?: string }
  return { id: j.id, version: j.version ?? null }
}

/* ── Sweep targets ───────────────────────────────────── */

export interface SweepTarget {
  artistId: string
  name: string
  mbid: string | null
  albumTitles: string[]
  /** followed from Discover, not in the library */
  external?: boolean
}

const VARIOUS = /^(various artists?|va|soundtrack|unknown artist)$/i

/** Library artists to follow (one per MusicBrainz id); `all`: also those you stopped following. */
export function sweepTargets(c: Catalogue, doc: ReleasesDoc, all = false): SweepTarget[] {
  const seen = new Set<string>()
  const out: SweepTarget[] = []
  for (const info of artistsByName(c)) {
    const a = info.artist
    if (VARIOUS.test(a.name.trim()) || (!all && isUnfollowed(doc, a.id))) continue
    const mbid = a.mbid ?? doc.resolved[a.id]?.mbid ?? null
    if (mbid && (SPECIAL_ARTISTS.has(mbid) || seen.has(mbid))) continue
    if (mbid) seen.add(mbid)
    out.push({ artistId: a.id, name: a.name, mbid, albumTitles: info.albums.map((x) => x.title) })
  }
  // followed from Discover: swept the same way, found on MusicBrainz by name + Deezer album titles
  for (const f of followedExternal(doc)) {
    const mbid = doc.resolved[f.id]?.mbid ?? null
    if (mbid && (SPECIAL_ARTISTS.has(mbid) || seen.has(mbid))) continue
    if (mbid) seen.add(mbid)
    out.push({ artistId: f.id, name: f.name, mbid, albumTitles: f.titles, external: true })
  }
  return out
}

/** Does this target still need checking in the cycle that started at `cutoff`? */
function needsCheck(t: SweepTarget, doc: ReleasesDoc, cutoff: number, now: number): boolean {
  if (t.mbid) return (doc.artists[t.mbid]?.at ?? 0) < cutoff
  const r = doc.resolved[t.artistId]
  return !r || (r.mbid === null && r.at < now - RESOLVE_AGAIN_MS)
}

/* ── Storing what a check found ──────────────────────── */

/** First month of the feed window, "YYYY-MM" (month-only dates have to fit in too). */
export function sinceMonth(now = Date.now()): string {
  const d = new Date(now - WINDOW_DAYS * DAY)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** MusicBrainz release groups → stored releases, inside the window. */
function toRels(rgs: MbReleaseGroup[], name: string, now: number): Rel[] {
  const out: Rel[] = []
  for (const rg of rgs) {
    const date = rg['first-release-date'] ?? ''
    if (!date || !inWindow(date, now)) continue
    const { type, reissue } = classify(rg)
    out.push({ id: rg.id, t: rg.title, a: creditOf(rg, name), type, date, found: now, ...(reissue ? { re: 1 as const } : {}) })
  }
  return out
}

/**
 * Store several artists' results in one go. Returns how many releases are news: a release never seen
 * before and older than FRESH_DAYS (first sweep, or added to MusicBrainz late) starts as seen.
 */
function store(updates: { mbid: string; merged: Merged; entry: Omit<ArtistEntry, 'rel'> }[]): number {
  const now = Date.now()
  const known = new Set(allRels().map((r) => r.id))
  const moved = updates.flatMap((u) => u.merged.moved)
  for (const [, to] of moved) known.add(to)
  const marks = { ...moveKeys(state.doc.marks, moved) }
  const artists = { ...state.doc.artists }
  let news = 0
  for (const { mbid, merged, entry } of updates) {
    artists[mbid] = { ...entry, rel: merged.rel }
    for (const r of merged.rel) {
      if (known.has(r.id)) continue
      known.add(r.id)
      if (dayOf(r.date) >= now - FRESH_DAYS * DAY) news++
      else if (!marks[r.id]) marks[r.id] = ['seen', now]
    }
  }
  change({ ...state.doc, artists, marks, own: moveKeys(state.doc.own, moved), remind: moveKeys(state.doc.remind, moved) }, 60_000)
  return news
}

/** One search's results, handed to the artists credited on each release. */
function storeGroup(group: SweepTarget[], rgs: MbReleaseGroup[]): number {
  const now = Date.now()
  return store(
    group.map((t) => {
      const mbid = t.mbid!
      const prev = state.doc.artists[mbid]
      const mine = rgs.filter((g) => g['artist-credit']?.some((x) => x.artist?.id === mbid))
      return { mbid, merged: mergeMb(prev?.rel ?? [], toRels(mine, t.name, now), false), entry: { at: now, full: prev ? (prev.full ?? prev.at) : 0 } }
    }),
  )
}

/** One artist's complete list. Returns how many releases are news. */
async function checkArtist(mbid: string, name: string, live: () => boolean, priority = 0): Promise<number> {
  let rgs: MbReleaseGroup[]
  try {
    rgs = await browseReleaseGroups(mbid, 5, priority)
  } catch (e) {
    if (!(e instanceof MbError) || e.status !== 404) throw e
    if (!live()) return 0
    // the id was merged away on MusicBrainz: keep what we have, look the artist up again next time
    const resolved = { ...state.doc.resolved }
    for (const [k, v] of Object.entries(resolved)) if (v.mbid === mbid) resolved[k] = { mbid: null, at: 0 }
    const now = Date.now()
    change({ ...state.doc, resolved, artists: { ...state.doc.artists, [mbid]: { rel: state.doc.artists[mbid]?.rel ?? [], at: now, full: now } } }, 60_000)
    return 0
  }
  if (!live()) return 0
  const now = Date.now()
  return store([{ mbid, merged: mergeMb(state.doc.artists[mbid]?.rel ?? [], toRels(rgs, name, now), true), entry: { at: now, full: now } }])
}

/** The artist on Deezer: the library's id, a follow's, else by name + album titles. */
async function deezerIdOf(c: Catalogue, t: SweepTarget): Promise<number | null> {
  const id = c.artists[t.artistId]?.deezerId ?? state.doc.follow[t.artistId]?.[0]?.dz
  if (id) return id
  // the proxy compares names in Latin letters only, so others could match anyone
  if (!/[a-z]/i.test(t.name) || /[^\p{Script=Latin}\p{N}\p{P}\p{S}\p{Z}\p{M}]/u.test(t.name)) return null
  const hit = await fetchDzTop({ name: t.name, titles: t.albumTitles, limit: 1 })
  return hit && titleKey(hit.name) === titleKey(t.name) ? hit.id : null
}

/**
 * Artists MusicBrainz didn't answer for, on Deezer instead. Takes the ones it could check out of `failed`;
 * returns how many that were. One already checked this cycle isn't asked again.
 */
async function checkOnDeezer(c: Catalogue, failed: SweepTarget[], cutoff: number, live: () => boolean, progress: (n: number, fresh?: number) => void): Promise<number> {
  let ok = 0
  let streak = 0
  for (const t of [...failed]) {
    const mbid = t.mbid!
    const prev = state.doc.artists[mbid]
    if (prev && prev.at >= cutoff) continue
    if (streak >= MAX_REFUSED || !navigator.onLine) break
    try {
      const dz = await deezerIdOf(c, t)
      const res = dz ? await fetchDzReleases(dz, WINDOW_DAYS) : null
      if (!live()) return ok
      streak = 0
      if (res) {
        const now = Date.now()
        const rel = prev?.rel ?? []
        const key = titleKey(t.name)
        // a release shared with another of your artists is already listed under them
        const others = key ? allRels().filter((r) => titleKey(r.a).includes(key)) : []
        const fresh = res.releases.filter((r) => inWindow(r.date, now)).map((r) => fromDeezer(r, res.name || t.name, now))
        const news = store([{ mbid, merged: mergeDz(rel, fresh, others), entry: { at: now, full: prev ? (prev.full ?? prev.at) : 0, dz: 1 } }])
        failed.splice(failed.indexOf(t), 1)
        ok++
        progress(1, news)
      }
    } catch {
      streak++
    }
    await new Promise((r) => setTimeout(r, DZ_GAP_MS))
    if (!live()) return ok
  }
  return ok
}

/* ── Store API ──────────────────────────────────────── */

export const releasesStore = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l)
    return () => listeners.delete(l)
  },

  /** Read the IndexedDB copy (once). */
  load(): Promise<void> {
    loading ??= (async () => {
      const gen = generation
      const rec = await idbGet<CacheRecord>('kv', CACHE_KEY)
      if (gen !== generation) return
      const email = sessionStore.get().account?.email ?? null
      if (rec?.doc && (!email || !rec.email || rec.email === email)) {
        fileId = rec.fileId
        version = rec.version
        dirty = rec.dirty
        set({ doc: mergeDocs(normalise(rec.doc), state.doc), loaded: true })
      } else set({ loaded: true })
    })()
    return loading
  },

  /** Pull the other device's sweep and marks, push ours. */
  sync(): Promise<void> {
    if (inflight) return inflight
    if (sessionStore.get().status !== 'signed-in') return Promise.resolve()
    window.clearTimeout(syncTimer)
    const gen = generation
    inflight = (async () => {
      await releasesStore.load()
      set({ syncing: true })
      try {
        const parent = await rootId()
        if (gen !== generation || !parent) return
        for (let attempt = 1; ; attempt++) {
          const meta = await findChild(RELEASES_NAME, parent, false)
          if (gen !== generation) return
          if (!meta) {
            // nothing worth a file yet (no sweep, no marks): wait for the first sweep
            const d = state.doc
            dirty = d.sweep.at !== null || Object.keys(d.artists).length > 0 || Object.keys(d.marks).length > 0 || Object.keys(d.muted).length > 0
            fileId = null
            version = null
          } else if (meta.id !== fileId || meta.version !== version) {
            const raw = JSON.parse(new TextDecoder().decode(await download(meta.id))) as Partial<ReleasesFile>
            if (gen !== generation) return
            set({ doc: mergeDocs(state.doc, normalise(raw)) })
            fileId = meta.id
            version = meta.version ?? null
          }
          if (!dirty) break
          if (meta && attempt < 4) {
            const now = await findChild(RELEASES_NAME, parent, false)
            if (now && now.version !== meta.version) continue
          }
          const doc = prune(state.doc)
          dirty = false
          const w = await writeFile(doc, parent, meta?.id ?? null)
          if (gen !== generation) return
          fileId = w.id
          version = w.version
          break
        }
        persist()
      } catch (e) {
        if (gen !== generation) return
        dirty = true
        if (!(e instanceof AuthError)) scheduleSync(120_000)
      } finally {
        if (gen === generation) set({ syncing: false })
      }
    })().finally(() => {
      inflight = null
    })
    return inflight
  },

  /** Is a sweep due (none this cycle)? */
  due(now = Date.now()): boolean {
    return (state.doc.sweep.at ?? 0) < cycleStart(now)
  },

  /**
   * Sweep every followed artist not yet checked this cycle (`manual`: all of them, now).
   * Safe to call repeatedly; one sweep at a time.
   */
  sweep(opts: { manual?: boolean; resume?: boolean; extra?: boolean } = {}): Promise<void> {
    if (sweepRun) return sweepRun
    const gen = generation
    sweepRun = (async () => {
      await releasesStore.load()
      await libraryStore.loadCache()
      // the other device may have swept already today
      if (sessionStore.get().status === 'signed-in') await releasesStore.sync().catch(() => undefined)
      if (gen !== generation) return
      const c = libraryStore.get().data
      if (!c) return
      const manual = !!opts.manual
      // `extra`: only artists not checked yet today (a new follow, a refused group), not the day's sweep
      const extra = !manual && !!opts.extra && !releasesStore.due()
      if (!manual && !extra && !releasesStore.due()) return
      if (!navigator.onLine) {
        set({ offline: true })
        return
      }
      window.clearTimeout(retryTimer)
      const started = Date.now()
      // a manual sweep checks everyone again; retrying one carries on from where it stopped
      if (manual && !(opts.resume && manualCutoff)) manualCutoff = started
      const cutoff = manual ? manualCutoff! : cycleStart(started)
      const targets = sweepTargets(c, state.doc)
      // `extra` also picks up what MusicBrainz refused earlier today (Deezer stood in, or nothing did)
      const todo = targets.filter((t) => needsCheck(t, state.doc, cutoff, started) || (extra && !!t.mbid && !!state.doc.artists[t.mbid]?.dz))
      if (extra && !todo.length) return
      const previousSweep = state.doc.sweep.at
      let found = 0
      let reached = 0
      let done = targets.length - todo.length
      let lastStatus = 0
      const progress = (n: number, fresh = 0) => {
        done += n
        found += fresh
        reached += n
        set({ sweeping: { total: targets.length, done, found, manual } })
      }
      progress(0)

      const live = () => gen === generation
      /** a MusicBrainz refusal is noted and survived; anything else (offline, signed out) ends the sweep */
      const refused = (e: unknown) => {
        if (!(e instanceof MbError)) throw e
        lastStatus = e.status
      }
      const since = sinceMonth(started)

      /** One artist, everything they have (the way every sweep worked before groups). */
      const oneByOne = async (list: SweepTarget[]): Promise<SweepTarget[]> => {
        const left: SweepTarget[] = []
        let streak = 0
        for (const t of list) {
          if (streak >= MAX_REFUSED) {
            left.push(t)
            continue
          }
          try {
            const fresh = await checkArtist(t.mbid!, t.name, live)
            if (!live()) return []
            streak = 0
            progress(1, fresh)
          } catch (e) {
            refused(e)
            streak++
            left.push(t)
          }
        }
        return left
      }

      /** Groups of artists, one search each. Returns the artists MusicBrainz didn't answer for. */
      let grouped = true
      const inGroups = async (list: SweepTarget[]): Promise<SweepTarget[]> => {
        const left: SweepTarget[] = []
        let streak = 0
        for (let i = 0; i < list.length; i += GROUP_SIZE) {
          const group = list.slice(i, i + GROUP_SIZE)
          if (!grouped) {
            left.push(...(await oneByOne(group)))
            continue
          }
          if (streak >= MAX_REFUSED) {
            left.push(...group)
            continue
          }
          try {
            const rgs = await searchRecentReleaseGroups(
              group.map((t) => t.mbid!),
              since,
            )
            if (!live()) return []
            // nothing at all, though we know of releases well inside the window: the search isn't working
            const recent = (r: Rel) => !isDzRel(r.id) && dayOf(r.date) > started - (WINDOW_DAYS - 31) * DAY
            if (!rgs.length && group.some((t) => state.doc.artists[t.mbid!]?.rel.some(recent))) {
              grouped = false
              i -= GROUP_SIZE
              continue
            }
            streak = 0
            progress(group.length, storeGroup(group, rgs))
          } catch (e) {
            refused(e)
            if (lastStatus === 400 || lastStatus === 414) {
              // the search itself was turned down: go artist by artist
              grouped = false
              i -= GROUP_SIZE
              continue
            }
            streak++
            left.push(...group)
          }
        }
        return left
      }

      try {
        let failed = await inGroups(todo.filter((t) => t.mbid))
        if (!live()) return

        // artists without a MusicBrainz id: look them up by name, then check them together
        const resolved: SweepTarget[] = []
        const unresolved: SweepTarget[] = []
        let streak = 0
        for (const t of todo.filter((x) => !x.mbid)) {
          if (streak >= MAX_REFUSED) {
            unresolved.push(t)
            continue
          }
          try {
            const mbid = await findArtist(t.name, t.albumTitles)
            if (!live()) return
            streak = 0
            change({ ...state.doc, resolved: { ...state.doc.resolved, [t.artistId]: { mbid, at: Date.now() } } }, 60_000)
            if (mbid && !SPECIAL_ARTISTS.has(mbid)) resolved.push({ ...t, mbid })
            else progress(1)
          } catch (e) {
            refused(e)
            streak++
            unresolved.push(t)
          }
        }
        failed.push(...(await inGroups(resolved)))
        if (!live()) return

        // second go at what was refused, now that some time has passed
        if (failed.length && reached) failed = await inGroups(failed)
        if (!live()) return

        // still nothing: Deezer stands in (once per cycle)
        const viaDz = failed.length ? await checkOnDeezer(c, failed, cutoff, live, progress) : 0
        if (!live()) return

        if (!reached && todo.length && !extra) {
          const now = Date.now()
          set({ sweeping: null, error: { status: lastStatus, at: now, retryAt: now + RETRY_MS, reached: done, total: targets.length, manual } })
          persist()
          scheduleSync(2_000)
          retryTimer = window.setTimeout(() => releasesStore.retry(), RETRY_MS)
          return
        }
        manualCutoff = null
        if (extra) change(state.doc, 5_000)
        else change({ ...prune(state.doc), sweep: { at: Date.now(), by: DEVICE } }, 1_000)
        set({ sweeping: null, error: null })
        if (!extra) emit({ kind: 'swept', manual, fresh: found, artists: targets.length, since: previousSweep })
        autoRemind()
        // ask MusicBrainz again later about the ones it refused; no banner, the rest is up to date
        if (failed.length || unresolved.length || viaDz) retryTimer = window.setTimeout(() => void releasesStore.sweep({ extra: true }), RETRY_MS)
        void releasesStore.background()
      } catch (e) {
        if (!live()) return
        if (e instanceof MbOffline) {
          set({ sweeping: null, offline: true })
          persist()
          return
        }
        const now = Date.now()
        set({ sweeping: null, error: { status: 0, at: now, retryAt: now + RETRY_MS, reached: done, total: targets.length, manual } })
        persist()
        retryTimer = window.setTimeout(() => releasesStore.retry(), RETRY_MS)
      }
    })().finally(() => {
      sweepRun = null
      if (state.sweeping) set({ sweeping: null })
    })
    return sweepRun
  },

  /** Retry after an error: the artists still not checked. */
  retry() {
    window.clearTimeout(retryTimer)
    const manual = !!state.error?.manual
    set({ error: null })
    void releasesStore.sweep({ manual, resume: true })
  },

  /** Tracklist / label for one release (the open detail panel asks with a high priority). */
  async ensureDetail(id: string, priority = 0): Promise<void> {
    const d = state.doc.details[id]
    const rel = findRel(id)
    // Deezer's: no MusicBrainz tracklist (the panel lists Deezer's own with the previews)
    if (!rel || isDzRel(id)) return
    const upcoming = isUpcoming(rel.date)
    // upcoming tracklists still change; released ones are fetched once
    if (d && (!upcoming || d.at > Date.now() - 3 * DAY)) return
    if (state.loadingDetail.includes(id)) return
    set({ loadingDetail: [...state.loadingDetail, id] })
    const gen = generation
    try {
      const detail = await releaseDetail(id, priority)
      if (gen !== generation) return
      change({ ...state.doc, details: { ...state.doc.details, [id]: detail } }, 30_000)
    } catch {
      /* offline / rate-limited: the panel shows what it has */
    } finally {
      if (gen === generation) set({ loadingDetail: state.loadingDetail.filter((x) => x !== id) })
    }
  },

  /** Homepage / Bandcamp links of an artist (cached 30 days). */
  async ensureLinks(mbid: string, priority = 5): Promise<void> {
    const l = state.doc.links[mbid]
    if (l && l.at > Date.now() - 30 * DAY) return
    const gen = generation
    try {
      const links = await artistLinks(mbid, priority)
      if (gen !== generation) return
      change({ ...state.doc, links: { ...state.doc.links, [mbid]: { ...links, at: Date.now() } } }, 30_000)
    } catch {
      /* best effort */
    }
  },

  /** Background: tracklists for the feed (track counts and lengths on the cards). */
  async fillDetails(): Promise<void> {
    const gen = generation
    for (;;) {
      if (gen !== generation || state.sweeping || !navigator.onLine) return
      const next = allRels().find((r) => {
        if (isDzRel(r.id)) return false
        if (state.doc.marks[r.id]?.[0] === 'gone') return false
        const d = state.doc.details[r.id]
        return !d || (isUpcoming(r.date) && d.at < Date.now() - 3 * DAY)
      })
      if (!next || state.loadingDetail.includes(next.id)) return
      const before = state.doc.details[next.id]
      await releasesStore.ensureDetail(next.id, 0)
      // failed (offline / rate-limited): stop, the next sweep or page visit tries again
      if (state.doc.details[next.id] === before) return
    }
  },

  /** After a sweep, on launch, when the app comes back: tracklists, then the day's complete checks. */
  async background(): Promise<void> {
    await releasesStore.fillDetails()
    await releasesStore.deepCheck()
  },

  /**
   * A few artists a day, longest ago first: everything they have on MusicBrainz, one by one. Catches what
   * the search index missed, moved dates and releases removed there. Silent; stops at the first refusal.
   */
  async deepCheck(): Promise<void> {
    if (deepRunning) return
    deepRunning = true
    const gen = generation
    const live = () => gen === generation
    try {
      for (;;) {
        const c = libraryStore.get().data
        if (!live() || !c || state.sweeping || !navigator.onLine || releasesStore.due()) return
        const fullAt = (t: SweepTarget) => {
          const e = state.doc.artists[t.mbid!]
          return e ? (e.full ?? e.at) : 0
        }
        const list = sweepTargets(c, state.doc).filter((t) => t.mbid)
        // entries from before the grouped sweep count as complete, but not as today's
        const today = list.filter((t) => (state.doc.artists[t.mbid!]?.full ?? 0) >= cycleStart()).length
        const next = list.filter((t) => (state.doc.artists[t.mbid!]?.full ?? 0) < cycleStart()).sort((a, b) => fullAt(a) - fullAt(b))[0]
        if (!next || today >= DEEP_PER_DAY) return
        await checkArtist(next.mbid!, next.name, live, -1)
      }
    } catch {
      /* busy / offline: the next launch or sweep carries on */
    } finally {
      deepRunning = false
    }
  },

  /* ── User actions (each one stamped, synced) ── */

  mark(id: string, mark: Mark) {
    change({ ...state.doc, marks: { ...state.doc.marks, [id]: [mark, Date.now()] } })
  },
  /** Mark several at once (e.g. "Bring everything back"). */
  markMany(ids: string[], mark: Mark) {
    if (!ids.length) return
    const now = Date.now()
    const marks = { ...state.doc.marks }
    for (const id of ids) marks[id] = [mark, now]
    change({ ...state.doc, marks })
  },
  /**
   * "I've got it": if the release is already in the library under another title (or another
   * artist's folder), link it to that album right away; otherwise watch the catalogue for it
   * (MATCHING). Returns the linked album id, or null when it's now matching.
   */
  acquire(id: string): string | null {
    const c = libraryStore.get().data
    const r = findRel(id)
    const album = c && r && linker ? linker(c, r) : null
    const now = Date.now()
    if (album) {
      change({ ...state.doc, own: { ...state.doc.own, [id]: [album, now] }, marks: { ...state.doc.marks, [id]: ['seen', now] } })
      return album
    }
    change({ ...state.doc, marks: { ...state.doc.marks, [id]: ['acq', now] } })
    // the tracklist helps the loose match: fetch it, then look again
    void releasesStore.ensureDetail(id, 0).then(() => resolveAcquired())
    return null
  },
  /** Link a release to a library album by hand (null: unlink), and stop matching. */
  link(id: string, albumId: string | null, mark: Mark = 'seen') {
    const now = Date.now()
    change({ ...state.doc, own: { ...state.doc.own, [id]: [albumId, now] }, marks: { ...state.doc.marks, [id]: [mark, now] } })
  },
  setReminder(id: string, on: boolean) {
    change({ ...state.doc, remind: { ...state.doc.remind, [id]: [on, Date.now()] } })
  },
  setMuted(artistId: string, muted: boolean) {
    change({ ...state.doc, muted: { ...state.doc.muted, [artistId]: [muted, Date.now()] } })
  },
  /** Follow or stop following a library artist. Following again also unmutes, and checks them if today's check missed them. */
  setFollowing(artistId: string, on: boolean) {
    const at = Date.now()
    change({ ...state.doc, unfollow: { ...state.doc.unfollow, [artistId]: [!on, at] }, ...(on ? { muted: { ...state.doc.muted, [artistId]: [false, at] } } : null) })
    if (on) void releasesStore.sweep({ manual: false, extra: true })
  },
  /** The same for the whole library at once (first run). */
  setFollowingAll(ids: string[], on: boolean) {
    const at = Date.now()
    const all = (v: boolean) => Object.fromEntries(ids.map((id) => [id, [v, at] as [boolean, number]]))
    change({ ...state.doc, unfollow: { ...state.doc.unfollow, ...all(!on) }, ...(on ? { muted: { ...state.doc.muted, ...all(false) } } : null) })
  },
  setHideReissues(on: boolean) {
    change({ ...state.doc, hideReissues: [on, Date.now()] })
  },
  /** Discover → Follow / Unfollow (swept from the next sweep on; a new follow is checked right away). */
  follow(dz: number, f: FollowedExt | null) {
    const id = `dz:${dz}`
    const resolved = { ...state.doc.resolved }
    if (!f) delete resolved[id]
    change({ ...state.doc, follow: { ...state.doc.follow, [id]: [f, Date.now()] }, resolved })
    if (f) void releasesStore.sweep({ manual: false, extra: true })
  },
  /** Discover → Not interested (or back). */
  setDzMuted(dz: number, on: boolean) {
    change({ ...state.doc, dzMuted: { ...state.doc.dzMuted, [String(dz)]: [on, Date.now()] } })
  },
  /** Discover: one artist's entry (state/discover.ts). */
  putDiscover(dz: number, e: DiscoverEntry | null) {
    const discover = { ...state.doc.discover }
    if (e) discover[String(dz)] = e
    else delete discover[String(dz)]
    change({ ...state.doc, discover }, 60_000)
  },

  /* ── Local filters ── */

  setPrefs(patch: Partial<ReleasePrefs>) {
    const prefs = { ...state.prefs, ...patch }
    savePrefs(prefs)
    set({ prefs })
  },

  reset() {
    generation++
    cancelAll()
    window.clearTimeout(syncTimer)
    window.clearTimeout(retryTimer)
    fileId = null
    version = null
    dirty = false
    inflight = null
    sweepRun = null
    manualCutoff = null
    loading = Promise.resolve()
    set({ doc: emptyDoc(), loaded: true, sweeping: null, error: null, offline: false, syncing: false, loadingDetail: [] })
  },

  /**
   * Boot: read the local copy, sync with Drive, sweep when due (a few seconds after launch, so it
   * doesn't compete with the app starting up), check reminders, and keep "acquired" releases
   * watching the catalogue.
   */
  init() {
    void releasesStore.load().then(() => {
      checkReminders()
      autoRemind()
      resolveAcquired()
    })
    let kickTimer = 0
    const kick = (ms: number) => {
      window.clearTimeout(kickTimer)
      kickTimer = window.setTimeout(() => {
        if (!libraryStore.get().data) return
        if (releasesStore.due()) void releasesStore.sweep()
        else void releasesStore.background()
        checkReminders()
        autoRemind()
      }, ms)
    }
    sessionStore.subscribe(() => {
      if (sessionStore.get().status === 'signed-in' && !inflight) scheduleSync(2_500)
    })
    if (sessionStore.get().status === 'signed-in') scheduleSync(2_500)
    kick(8_000)
    let lastCatalogue: Catalogue | null = libraryStore.get().data
    libraryStore.subscribe(() => {
      const c = libraryStore.get().data
      if (c === lastCatalogue) return
      const prev = lastCatalogue
      lastCatalogue = c
      if (!c) return
      if (!prev) kick(8_000)
      else {
        watchAcquired(prev, c)
        autoRemind()
      }
      resolveAcquired()
    })
    window.addEventListener('online', () => {
      if (state.offline) set({ offline: false })
      kick(2_000)
    })
    window.addEventListener('offline', () => state.sweeping && set({ offline: true }))
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        if (dirty) void releasesStore.sync()
      } else kick(3_000)
    })
    // a new day while the app stays open
    window.setInterval(() => releasesStore.due() && kick(0), 15 * 60_000)
  },
}

/* ── Helpers used by the store ───────────────────────── */

function allRels(): Rel[] {
  const out: Rel[] = []
  const seen = new Set<string>()
  for (const e of Object.values(state.doc.artists))
    for (const r of e.rel)
      if (!seen.has(r.id)) {
        seen.add(r.id)
        out.push(r)
      }
  return out.sort((a, b) => b.date.localeCompare(a.date))
}
function findRel(id: string): Rel | undefined {
  for (const e of Object.values(state.doc.artists)) {
    const r = e.rel.find((x) => x.id === id)
    if (r) return r
  }
  return undefined
}

/** Local midnight of a (partial) release date. */
export function dayOf(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1).getTime()
}
const todayStart = () => {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}
export function isUpcoming(date: string): boolean {
  const [y, m] = date.split('-').map(Number)
  if (!m) return y > new Date().getFullYear()
  return dayOf(date) > todayStart()
}

/** Reminders whose day has come: one toast, then the reminder is spent (on every device). */
function checkReminders() {
  const due: Rel[] = []
  for (const [id, [on]] of Object.entries(state.doc.remind)) {
    if (!on) continue
    const r = findRel(id)
    if (r && !isUpcoming(r.date)) due.push(r)
  }
  if (!due.length) return
  const now = Date.now()
  const remind = { ...state.doc.remind }
  for (const r of due) remind[r.id] = [false, now]
  change({ ...state.doc, remind })
  const c = libraryStore.get().data
  for (const r of due) {
    const p = c && matcher ? matcher(c, r) : null
    emit({ kind: 'reminder', id: r.id, title: r.t, artist: r.a, have: p?.have ?? 0, total: p?.total ?? 0 })
  }
}

/**
 * Pre-releases are reminded by default: an upcoming release (with a day) that's already in the
 * library under its name — the singles out so far — gets a reminder unless one was ever set or
 * turned off for it.
 */
function autoRemind() {
  const c = libraryStore.get().data
  if (!c || !matcher || !state.loaded) return
  const now = Date.now()
  let remind: ReleasesDoc['remind'] | null = null
  for (const r of allRels()) {
    if (state.doc.remind[r.id] || !isUpcoming(r.date) || r.date.split('-').length < 3) continue
    if (state.doc.marks[r.id]?.[0] === 'gone' || !matcher(c, r)) continue
    remind ??= { ...state.doc.remind }
    remind[r.id] = [true, now]
  }
  if (remind) change({ ...state.doc, remind })
}

/** How much of a release the library has (null: not in it). */
export function matchProgressOf(rel: Rel): MatchProgress | null {
  const c = libraryStore.get().data
  return c && matcher ? matcher(c, rel) : null
}

/** A release by id (any artist). */
export const findRelease = (id: string) => findRel(id)
/** Every release in the window. */
export const allReleases = () => allRels()

/**
 * The catalogue changed: an "acquired" release whose album / single just appeared is now in the
 * library. Announce it once and drop the mark back to "seen" (the match itself is derived).
 */
export interface MatchProgress {
  have: number
  total: number
  /** every tracklist song is in the library (or the tracklist isn't known) */
  complete: boolean
}
let matcher: ((c: Catalogue, rel: Rel) => MatchProgress | null) | null = null
export function setMatcher(fn: (c: Catalogue, rel: Rel) => MatchProgress | null) {
  matcher = fn
}
/**
 * Loose match for "I've got it" (state/releaseViews.ts): the library album a release most likely is
 * when the titles differ. Only asked for releases the user said they have, never for the whole feed.
 */
let linker: ((c: Catalogue, rel: Rel) => string | null) | null = null
export function setLinker(fn: (c: Catalogue, rel: Rel) => string | null) {
  linker = fn
}
/** Releases left MATCHING whose album is already in the library under another name: link them. */
function resolveAcquired() {
  const c = libraryStore.get().data
  if (!c || !linker || !matcher || !state.loaded) return
  const found: [Rel, string][] = []
  for (const [id, [m]] of Object.entries(state.doc.marks)) {
    if (m !== 'acq') continue
    const r = findRel(id)
    if (!r || matcher(c, r)) continue
    const album = linker(c, r)
    if (album) found.push([r, album])
  }
  if (!found.length) return
  const now = Date.now()
  const own = { ...state.doc.own }
  const marks = { ...state.doc.marks }
  for (const [r, album] of found) {
    own[r.id] = [album, now]
    marks[r.id] = ['seen', now]
  }
  change({ ...state.doc, own, marks })
  for (const [r] of found) emit({ kind: 'matched', id: r.id, title: r.t })
}

/** Watching acquired / incomplete releases: announce the ones the catalogue change completed. */
function watchAcquired(prev: Catalogue, next: Catalogue) {
  if (!matcher) return
  const acquired: Rel[] = []
  const completed: Rel[] = []
  for (const [id, [m]] of Object.entries(state.doc.marks)) {
    if (m !== 'acq') continue
    const r = findRel(id)
    if (r && matcher(next, r) && !matcher(prev, r)) acquired.push(r)
  }
  // an incomplete album (or a pre-release that came out) whose missing songs just arrived
  for (const r of allRels()) {
    if (isUpcoming(r.date) || acquired.includes(r) || state.doc.marks[r.id]?.[0] === 'gone') continue
    const before = matcher(prev, r)
    if (!before || before.complete) continue
    if (matcher(next, r)?.complete) completed.push(r)
  }
  if (acquired.length)
    releasesStore.markMany(
      acquired.map((r) => r.id),
      'seen',
    )
  for (const r of [...acquired, ...completed]) emit({ kind: 'matched', id: r.id, title: r.t })
}

onAccountReset(() => releasesStore.reset())

export function useReleases(): ReleasesState {
  return useSyncExternalStore(releasesStore.subscribe, releasesStore.get, releasesStore.get)
}
