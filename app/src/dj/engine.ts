/**
 * DJ engine (step 22a; refactored Nov 2026): pure functions, no stores, no DOM — headless-testable
 * (tests/dj-engine.test.ts, `npm test`).
 *
 * A DJ run is a chain of sessions: 6–9 songs (random per session) around one theme, introduced by
 * a short spoken line. This file decides everything about a session except playing it:
 *
 *   buildLibrary()  per-track facts the DJ needs (plays, last played, added, genres, era), once per
 *                   catalogue / history / genres change
 *   buildSession()  pick a theme (weighted by what the DJ has learned, ~15 % exploration, never the
 *                   same kind twice in a row), a size, the songs, an order with a gentle arc, a
 *                   title and the line
 *   featureScores() learning: session outcomes → scores per feature (theme kind, genre, decade,
 *                   new / familiar / never played), exponential decay with a 60-day half-life
 *
 * Where things live:
 *   KINDS           every session type in one entry: label, weight, liked share, pool, when it's
 *                   usable, its theme (and optional era / genre narrowing), fit, ranked fallbacks
 *   pickSongs()     every variety rule: max 1 per album / 2 per artist (then 2 / 3), big
 *                   discographies weighted ~1/√songs, the last session's artists step back, and
 *                   the ladder: the theme's songs close to the anchor, and only when those don't
 *                   even make a short session, the theme's other songs → the theme without its
 *                   narrowing → close songs from the fallbacks → the fallbacks. The caps are only
 *                   lifted once every pool is used up
 *   closeness()     how well two songs go together (genres, related artists, era, tempo)
 *   pickAnchors()   the song a session is built around; the rest have to be close to it
 *   orderForFlow()  the arc, then spreadArtists(): never the same artist twice in a row
 *   describe()      the words
 *
 * Themes. The four session types Ivan can choose (Genre, Never played, Forgotten, New additions);
 * Endless mode (all four on) also mixes in Favourites, Decade, Artist sets, Wildcards and Liked
 * songs. Forgotten = played before, not for a good while: half of the time there is history for,
 * from 45 days up to six months (see `forgottenAfter`; history only starts on Oct 15 2026, so it
 * reaches six months in October 2027). With too few of those it borrows never-played songs.
 * Sub-themes (an era or a genre inside Never played etc.) and the DJ's own genre picks need a few
 * artists: a one-artist genre or decade once turned a whole session into that artist.
 *
 * Liked songs (Nov 2026). The hearts matter to some sessions, not all (`likedShare`: about how
 * much of the session goes to liked songs first, ±25 %, when the theme has them; the rest is
 * picked as usual and may hold more by chance):
 *   - Favourites counts a liked song as a favourite even with few plays: about half hearts;
 *   - Forgotten digs up liked songs first ("you even gave some of these a heart"): about half;
 *   - Genre, Decade and Artist sets lean towards liked songs a little: about a quarter to a third;
 *   - Never played, New additions and Wildcards ignore them (those are about discovery).
 * The share grows or shrinks with what the DJ learns (feature `liked:yes`: sessions that were
 * mostly hearts, played through or skipped).
 * Endless also has its own Liked songs session (kind `liked`): only hearted songs, the ones not
 * heard lately first, sometimes narrowed to a genre or an era. Liking a song during a session
 * counts as keeping it (learning +0.3, like saving it to a playlist).
 */

/** `recap`: the recap of the year, built by dj/recap.ts, never by this file */
export type DjType = 'genre' | 'never' | 'forgotten' | 'new' | 'recap'
export type ThemeKind = DjType | 'favourites' | 'decade' | 'artist' | 'wild' | 'liked'
export const DJ_TYPES: DjType[] = ['genre', 'never', 'forgotten', 'new']

const DAY = 86_400_000
export const FORGOTTEN_MS = 182 * DAY
/** the shortest time not heard that counts as forgotten, while history is young */
export const FORGOTTEN_LEAST = 45 * DAY
/** How long a song must not have been played to be forgotten, by when the first play was (ms, 0 = none). */
export const forgottenAfter = (firstPlay: number, now: number) => (firstPlay ? Math.max(FORGOTTEN_LEAST, Math.min(FORGOTTEN_MS, (now - firstPlay) / 2)) : FORGOTTEN_MS)
export const NEW_DAYS = 30
const RECENT_MS = 3 * DAY
/** a liked song not heard for this long is a "forgotten heart" (Liked songs sessions dig these up first) */
const LIKED_STALE_MS = 30 * DAY
export const MIN_SIZE = 6
export const MAX_SIZE = 9
/**
 * Songs shorter than this (seconds) don't go into a DJ set, a mix or a radio (Ivan, Dec 2026), unless
 * short songs are normal where they come from (see `isFiller`). Left-out songs stay in `byId` (a
 * short song can still seed a radio or be "this song" in Ask), but not in `tracks`, the pool every
 * generator picks from. Unknown length (0) always stays.
 */
export const MIN_SONG_SECONDS = 180

/** Titles that say "not really a song": Intro, Outro, Interlude, Skit, Prelude… */
const FILLER_TITLE = /(^|[\s([\-–—:/])(intro|outro|interlude|intermission|skit|prelude|prologue|epilogue|segue|interludio|interlúdio|zwischenspiel)(?=$|[\s)\]\-–—:.,/])/i
/** genres where songs under three minutes are the norm (but not post-hardcore) */
const SHORT_GENRES = /(^|\s)(punk|hardcore|grind|grindcore|powerviolence|crust|d beat|crossover|oi|garage|surf|ska|thrashcore|fastcore|emoviolence|screamo)(\s|$)/

/**
 * Is a song filler (an intro, an interlude, a skit) rather than a song to put in a set?
 *   - a filler title under four minutes: always
 *   - three minutes or more: never
 *   - shorter, on an album of normal-length songs and not in a short-song genre: filler
 *   - shorter, where short songs are normal (punk, hardcore, grind…, or the album's songs are
 *     mostly short): only the ones far shorter than the rest of the album (under ~45 % of its
 *     median), or under 30 s when the album's length isn't known
 */
export function isFiller(t: { title: string; duration: number }, albumMedian: number | null, genreKeys: readonly string[]): boolean {
  const d = t.duration
  if (!d) return false
  if (d < 240 && FILLER_TITLE.test(t.title)) return true
  if (d >= MIN_SONG_SECONDS) return false
  const shortAlbum = albumMedian !== null && albumMedian < 170
  const shortGenre = genreKeys.some((k) => !k.startsWith('post ') && SHORT_GENRES.test(k))
  if (!shortAlbum && !shortGenre) return true
  return albumMedian !== null ? d < albumMedian * 0.45 : d < 30
}

/* ── Random ─────────────────────────────────────────── */

export type Rng = () => number

/** Small seedable PRNG (mulberry32) so tests are repeatable; the app passes Math.random. */
export function seeded(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function weighted<T>(items: T[], weight: (t: T) => number, rng: Rng): T | null {
  let total = 0
  const ws = items.map((t) => {
    const w = Math.max(0, weight(t))
    total += w
    return w
  })
  if (!items.length || total <= 0) return items.length ? items[Math.floor(rng() * items.length)] : null
  let r = rng() * total
  for (let i = 0; i < items.length; i++) {
    r -= ws[i]
    if (r <= 0) return items[i]
  }
  return items[items.length - 1]
}

/* ── Library facts ──────────────────────────────────── */

export interface DjTrack {
  id: string
  title: string
  artist: string
  artistId: string
  albumId: string
  /** track number (album neighbours) */
  no: number
  year: number | null
  duration: number
  bpm: number | null
  /** ms */
  addedAt: number
  /** display names, as the genres store gives them */
  genres: string[]
  /** folded keys of `genres` */
  gkeys: string[]
  plays: number
  /** ms of the last play, 0 = never */
  last: number
  /** skipped early recently: picked less for a while */
  penalty: boolean
  /** in Liked songs: when it was liked (ms), 0 = not liked */
  liked: number
}

export interface GenreInfo {
  key: string
  name: string
  /** songs (in the allowed set) */
  count: number
}

export interface DjLibrary {
  tracks: DjTrack[]
  byId: Map<string, DjTrack>
  /** most songs first */
  genres: GenreInfo[]
  genreByKey: Map<string, GenreInfo>
  /** genre key → keys that share albums with it, most shared first */
  neighbours: Map<string, string[]>
  now: number
  /** not heard for this long = forgotten (ms, see forgottenAfter) */
  forgottenMs: number
  /** songs with at least one genre */
  withGenre: number
  /** liked songs (in the allowed set) */
  likedCount: number
  /** songs left out of `tracks` as filler (intros, interludes, short songs; still in `byId`) */
  shortCount: number
}

export interface LibraryInput {
  tracks: Iterable<{ id: string; title: string; artist: string; artistId: string; albumId: string; track: number | null; disc?: number; duration?: number; bpm?: number; addedAt: string }>
  albums: Record<string, { id: string; title: string; year?: number; date?: string; addedAt?: string }>
  /** album id → its genres (display names) */
  genreOf: (albumId: string) => string[]
  /** plays, any order; `at` in Unix seconds */
  plays: Iterable<{ trackId: string; at: number }>
  /** only these tracks (offline on the phone); null = all */
  allowed?: Set<string> | null
  /** trackId → ms until which an early skip still counts against it */
  penalties?: Record<string, number>
  /** trackId → when it was liked (ms): the Liked songs playlist */
  liked?: ReadonlyMap<string, number>
  now: number
  /** false = keep every song, short or not (default: leave filler out, see `isFiller`) */
  dropFiller?: boolean
}

export const foldKey = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[\s_-]+/g, ' ')
    .trim()

function yearOf(a: { year?: number; date?: string } | undefined): number | null {
  if (!a) return null
  if (a.year && a.year > 0) return a.year
  const m = /^(\d{4})/.exec(a.date ?? '')
  return m ? Number(m[1]) : null
}

export function buildLibrary(input: LibraryInput): DjLibrary {
  const count = new Map<string, number>()
  const last = new Map<string, number>()
  let firstPlay = 0
  for (const p of input.plays) {
    if (p.at > 0 && (!firstPlay || p.at * 1000 < firstPlay)) firstPlay = p.at * 1000
    count.set(p.trackId, (count.get(p.trackId) ?? 0) + 1)
    const ms = p.at * 1000
    if (ms > (last.get(p.trackId) ?? 0)) last.set(p.trackId, ms)
  }
  const genreCache = new Map<string, { names: string[]; keys: string[] }>()
  const tracks: DjTrack[] = []
  const gcount = new Map<string, { name: string; n: number }>()
  const pairs = new Map<string, Map<string, number>>()
  const seenAlbum = new Set<string>()
  const short: DjTrack[] = []
  const dropFiller = input.dropFiller ?? true
  const inputTracks = [...input.tracks]
  // median song length per album (3+ known lengths): tells a short-song album from an interlude
  const lengths = new Map<string, number[]>()
  for (const t of inputTracks) {
    if (!t.duration) continue
    let l = lengths.get(t.albumId)
    if (!l) lengths.set(t.albumId, (l = []))
    l.push(t.duration)
  }
  const albumMedian = new Map<string, number>()
  for (const [id, l] of lengths) if (l.length >= 3) albumMedian.set(id, l.sort((a, b) => a - b)[Math.floor(l.length / 2)])
  /** albums per genre (for how strongly two genres go together) */
  const galbums = new Map<string, number>()
  let withGenre = 0
  for (const t of inputTracks) {
    if (input.allowed && !input.allowed.has(t.id)) continue
    let g = genreCache.get(t.albumId)
    if (!g) {
      const names: string[] = []
      const keys: string[] = []
      for (const n of input.genreOf(t.albumId)) {
        const k = foldKey(n)
        if (!k || keys.includes(k)) continue
        keys.push(k)
        names.push(n)
      }
      genreCache.set(t.albumId, (g = { names, keys }))
    }
    const album = input.albums[t.albumId]
    const added = Date.parse(t.addedAt || album?.addedAt || '') || 0
    const duration = t.duration ?? 0
    const fact: DjTrack = {
      id: t.id,
      title: t.title,
      artist: t.artist,
      artistId: t.artistId,
      albumId: t.albumId,
      no: (t.disc ?? 1) * 1000 + (t.track ?? 0),
      year: yearOf(album),
      duration,
      bpm: t.bpm && t.bpm > 30 && t.bpm < 260 ? t.bpm : null,
      addedAt: added,
      genres: g.names,
      gkeys: g.keys,
      plays: count.get(t.id) ?? 0,
      last: last.get(t.id) ?? 0,
      penalty: (input.penalties?.[t.id] ?? 0) > input.now,
      liked: input.liked?.get(t.id) ?? 0,
    }
    if (dropFiller && isFiller(fact, albumMedian.get(t.albumId) ?? null, g.keys)) {
      short.push(fact)
      continue
    }
    tracks.push(fact)
    if (g.keys.length) withGenre++
    g.keys.forEach((k, i) => {
      const cur = gcount.get(k)
      if (cur) cur.n++
      else gcount.set(k, { name: g.names[i], n: 1 })
    })
    if (!seenAlbum.has(t.albumId)) {
      seenAlbum.add(t.albumId)
      for (const k of g.keys) galbums.set(k, (galbums.get(k) ?? 0) + 1)
      for (const a of g.keys)
        for (const b of g.keys) {
          if (a === b) continue
          let m = pairs.get(a)
          if (!m) pairs.set(a, (m = new Map()))
          m.set(b, (m.get(b) ?? 0) + 1)
        }
    }
  }
  const genres = [...gcount].map(([key, v]) => ({ key, name: v.name, count: v.n })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  // neighbours: genres that really go together. One album tagged "Metalcore, Pop" doesn't make pop a
  // neighbour of metalcore: they need 2+ shared albums that are at least a fifth of the smaller one's
  const neighbours = new Map<string, string[]>()
  for (const [k, m] of pairs) {
    const close = [...m].filter(([x, n]) => n >= 2 && n / Math.max(1, Math.min(galbums.get(k) ?? 1, galbums.get(x) ?? 1)) >= 0.2)
    if (close.length) neighbours.set(k, close.sort((a, b) => b[1] - a[1]).map(([x]) => x))
  }
  const likedCount = tracks.reduce((n, t) => n + (t.liked ? 1 : 0), 0)
  const byId = new Map([...short, ...tracks].map((t) => [t.id, t]))
  return { tracks, byId, genres, genreByKey: new Map(genres.map((g) => [g.key, g])), neighbours, now: input.now, forgottenMs: forgottenAfter(firstPlay, input.now), withGenre, likedCount, shortCount: short.length }
}

/* ── Pools ──────────────────────────────────────────── */

export const isNever = (t: DjTrack) => t.plays === 0
export const isForgotten = (t: DjTrack, now: number, after = FORGOTTEN_MS) => t.plays > 0 && t.last < now - after
export const isNew = (t: DjTrack, now: number, days = NEW_DAYS) => t.addedAt > now - days * DAY
export const isLiked = (t: DjTrack) => t.liked > 0

export interface TypeCounts {
  total: number
  never: number
  forgotten: number
  new: number
}

export function typeCounts(lib: DjLibrary): TypeCounts {
  let never = 0
  let forgotten = 0
  let fresh = 0
  for (const t of lib.tracks) {
    if (isNever(t)) never++
    else if (isForgotten(t, lib.now, lib.forgottenMs)) forgotten++
    if (isNew(t, lib.now)) fresh++
  }
  return { total: lib.tracks.length, never, forgotten, new: fresh }
}

/** Songs for a genre selection (any of the keys). */
export function genreSongCount(lib: DjLibrary, keys: string[]): number {
  if (!keys.length) return 0
  const set = new Set(keys)
  let n = 0
  for (const t of lib.tracks) if (t.gkeys.some((k) => set.has(k))) n++
  return n
}

/**
 * How much a song is "of" these genres, 0 … 1. An album's genres are ranked (tag order, or
 * MusicBrainz votes), so the first one says most: an album tagged "Pop Punk, Emo, Metalcore" is a
 * weak metalcore match (~0.18), "Metalcore, Post-Hardcore" a strong one (~0.65). 0 = no match.
 */
const RANK_WEIGHT = [1, 0.6, 0.35, 0.25, 0.2]
export function genreFit(t: DjTrack, keys: ReadonlySet<string> | readonly string[]): number {
  if (!t.gkeys.length) return 0
  const has = Array.isArray(keys) ? (k: string) => (keys as readonly string[]).includes(k) : (k: string) => (keys as ReadonlySet<string>).has(k)
  let hit = 0
  let all = 0
  t.gkeys.forEach((k, i) => {
    const w = RANK_WEIGHT[Math.min(i, RANK_WEIGHT.length - 1)]
    all += w
    if (has(k)) hit += w
  })
  return hit / all
}
/** A song whose first genre is in the set, or most of whose genres are. */
export const STRONG_FIT = 0.5

/**
 * A requested genre and its sub-genres in the library: "metalcore" also takes "melodic metalcore",
 * "metal" takes "heavy metal" and "death metal" (whole words only: "metal" doesn't take "metalcore").
 */
export function genreFamily(lib: DjLibrary, keys: readonly string[]): string[] {
  const out = new Set(keys)
  for (const k of keys) {
    const re = new RegExp(`(^|\\s)${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)
    // "post hardcore" is not hardcore
    for (const g of lib.genres) if (g.key !== k && re.test(g.key) && !g.key.startsWith('post ')) out.add(g.key)
  }
  return [...out]
}

/**
 * The songs of a genre selection in tiers, closest first: strong matches, then the rest of the
 * matches. Generators fill from the first tier and only reach the next when it runs short.
 */
export function genreTiers(pool: readonly DjTrack[], keys: readonly string[]): { strong: DjTrack[]; weak: DjTrack[] } {
  const set = new Set(keys)
  const strong: DjTrack[] = []
  const weak: DjTrack[] = []
  for (const t of pool) {
    const f = genreFit(t, set)
    if (f >= STRONG_FIT) strong.push(t)
    else if (f > 0) weak.push(t)
  }
  return { strong, weak }
}

/* ── Sessions ───────────────────────────────────────── */

export interface Theme {
  kind: ThemeKind
  /** genre keys (genre sessions; also a sub-theme of never / forgotten) */
  genres?: string[]
  decade?: number
  artistId?: string
}

export interface Mode {
  /** session types this run may use (at least one) */
  types: DjType[]
  /** genres picked on the start view (keys); empty = the DJ picks */
  genres: string[]
  /** Endless (Start DJ): extra theme kinds when all four types are on */
  endless: boolean
}

export interface SessionPlan {
  theme: Theme
  /** songs in play order */
  songs: string[]
  title: string
  /** spoken intro */
  line: string
  /** shortage note under the subtitle, e.g. "Only 3 never-played songs left, mixing in forgotten ones." */
  note: string | null
  /** learning features */
  features: string[]
}

export interface BuildContext {
  /** songs already in this run (never twice in a run) */
  used: Set<string>
  /** songs skipped early in this run (soft) */
  skipped?: Set<string>
  /** the theme before this one (no same kind twice; genre drift) */
  last?: Theme | null
  /** the previous session was skipped with the DJ button */
  lastSkipped?: boolean
  scores?: Map<string, number>
  rng?: Rng
  /** number of this session in the run (1-based) */
  n?: number
  /** songs of the session before this one (its artists step back a little, so sessions differ) */
  lastSongs?: string[]
  /** Deezer's related artists that are in the library, most related first; null = not known (yet) */
  related?: (artistId: string) => readonly string[] | null
}

const score = (scores: Map<string, number> | undefined, f: string) => scores?.get(f) ?? 0
const boost = (scores: Map<string, number> | undefined, f: string) => Math.exp(0.6 * score(scores, f))

const EXPLORE = 0.15

const decadeOf = (y: number | null) => (y ? Math.floor(y / 10) * 10 : null)

function dominant<T>(items: T[], min: number): T | null {
  const m = new Map<T, number>()
  for (const x of items) m.set(x, (m.get(x) ?? 0) + 1)
  let best: T | null = null
  let n = 0
  for (const [k, v] of m)
    if (v > n) {
      best = k
      n = v
    }
  return best !== null && n / Math.max(1, items.length) >= min ? best : null
}

function countBy<T>(xs: T[]): Map<T, number> {
  const m = new Map<T, number>()
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1)
  return m
}

/**
 * A (sub-)theme needs enough artists to fill a session within the per-artist cap (2), else a niche
 * genre or decade owned by one artist turned a whole Never played session into that artist.
 */
const minArtists = (size: number) => Math.max(4, Math.ceil(size / 2))

/** Is the song mostly one of these genres: its first one, or most of what it is tagged with? */
const isMostly = (t: DjTrack, keys: readonly string[]) => keys.includes(t.gkeys[0]) || genreFit(t, keys) >= STRONG_FIT

/** Genre keys for a genre session: the start view's picks, else a seed + 0–2 neighbours. */
function pickGenres(lib: DjLibrary, mode: Mode, avail: DjTrack[], ctx: BuildContext, rng: Rng): string[] | null {
  const counts = new Map<string, number>()
  for (const t of avail) for (const k of t.gkeys) counts.set(k, (counts.get(k) ?? 0) + 1)
  if (mode.genres.length) {
    const live = mode.genres.filter((k) => (counts.get(k) ?? 0) > 0)
    if (!live.length) return null
    if (live.length <= 2) return live
    // more than two picked: take turns with 2–3 of them so sessions differ
    const size = Math.min(live.length, 2 + Math.floor(rng() * 2))
    const order = [...live].sort(() => rng() - 0.5)
    return order.slice(0, size)
  }
  const lastG = new Set(ctx.last?.genres ?? [])
  const near = new Set([...lastG].flatMap((k) => (lib.neighbours.get(k) ?? []).slice(0, 4)))
  const gArtists = new Map<string, Set<string>>()
  for (const t of avail)
    for (const k of t.gkeys) {
      let s = gArtists.get(k)
      if (!s) gArtists.set(k, (s = new Set()))
      s.add(t.artistId)
    }
  // the DJ's own picks: genres with a few artists in them (a one-artist genre is an Artist set, not a Genre session)
  let cands = [...counts].filter(([k, n]) => n >= 3 && (gArtists.get(k)?.size ?? 0) >= 3).map(([k]) => k)
  if (!cands.length) cands = [...counts].filter(([, n]) => n >= 3).map(([k]) => k)
  const seed = weighted(cands, (k) => Math.sqrt(counts.get(k)!) * boost(ctx.scores, `genre:${k}`) * (near.has(k) ? 1.8 : lastG.has(k) ? 0.6 : 1), rng)
  if (!seed) return null
  const out = [seed]
  const want = Math.floor(rng() * 3) // 0–2 neighbours
  for (const k of lib.neighbours.get(seed) ?? []) {
    if (out.length > want) break
    if ((counts.get(k) ?? 0) >= 2 && rng() < 0.75) out.push(k)
  }
  return out
}

/** Optional sub-theme for never / forgotten / new / liked: a decade or a genre with enough songs. */
function subTheme(pool: DjTrack[], size: number, rng: Rng): { decade?: number; genres?: string[] } {
  if (pool.length < size * 3 || rng() < 0.4) return {}
  // songs and artists per candidate: a sub-theme needs enough of both (see minArtists)
  const tally = <K,>(keysOf: (t: DjTrack) => K[]) => {
    const m = new Map<K, { n: number; artists: Set<string> }>()
    for (const t of pool)
      for (const k of keysOf(t)) {
        let e = m.get(k)
        if (!e) m.set(k, (e = { n: 0, artists: new Set() }))
        e.n++
        e.artists.add(t.artistId)
      }
    return weighted(
      [...m].filter(([, e]) => e.n >= size + 2 && e.artists.size >= minArtists(size)).map(([k]) => k),
      (k) => Math.sqrt(m.get(k)!.n * m.get(k)!.artists.size),
      rng,
    )
  }
  if (rng() < 0.5) {
    const d = tally((t) => {
      const x = decadeOf(t.year)
      return x ? [x] : []
    })
    return d ? { decade: d } : {}
  }
  const g = tally((t) => t.gkeys.filter((k) => isMostly(t, [k])))
  return g ? { genres: [g] } : {}
}

function inTheme(t: DjTrack, th: Theme): boolean {
  if (th.decade && decadeOf(t.year) !== th.decade) return false
  if (th.genres?.length && !isMostly(t, th.genres)) return false
  return true
}

/* ── Session types ──────────────────────────────────── */

interface Picked {
  theme: Theme
  pool: DjTrack[]
  /**
   * The same session without its sub-theme (era / genre narrowing), tried before the fallback.
   * Songs from here (not `pool`) switch the session to this theme, so the title doesn't promise
   * an era it no longer keeps.
   */
  wide?: { theme: Theme; pool: DjTrack[] }
}

/** What a session type needs to know while a session is being planned. */
interface Plan {
  lib: DjLibrary
  mode: Mode
  /** the library minus this run's songs */
  avail: DjTrack[]
  size: number
  ctx: BuildContext
  rng: Rng
  /** a type's own pool (memoised per session) */
  pool: (kind: ThemeKind) => DjTrack[]
}

/**
 * One session type, all in one place. The words (title, spoken line, shortage note) live in
 * `describe()` below: they share too much phrasing to split per type.
 */
interface KindDef {
  label: string
  /** mono label (session type line, panel) */
  upper: string
  /** only in Endless (all four types on) */
  endless?: boolean
  /** how often it comes up before learning */
  weight: (p: Plan) => number
  /** about how much of the session goes to liked songs first; absent = ignores hearts */
  likedShare?: number
  /** its songs; default: the whole (available) library */
  pool?: (lib: DjLibrary, avail: DjTrack[]) => DjTrack[]
  /** enough songs to run a session of this type */
  usable: (p: Plan) => boolean
  /** the theme and its pool; null = play a Wildcard instead */
  theme: (p: Plan) => Picked | null
  /** fit to the theme, per song (1 = neutral) */
  fit?: (t: DjTrack, theme: Theme, now: number) => number
  /** where to look when the theme runs short, best first */
  fallback: (p: Plan, theme: Theme) => DjTrack[][]
}

/** The type's pool, maybe narrowed to an era or a genre (never / forgotten / new / liked). */
function narrowed(p: Plan, kind: ThemeKind): Picked {
  const pool = p.pool(kind)
  const sub = subTheme(pool, p.size, p.rng)
  const theme: Theme = { kind, ...sub }
  if (!sub.decade && !sub.genres) return { theme, pool }
  return { theme, pool: pool.filter((t) => inTheme(t, theme)), wide: { theme: { kind }, pool } }
}

const whole = (p: Plan) => [p.avail]
const played = (p: Plan) => p.avail.filter((t) => t.plays > 0)
const mostPlayed = (p: Plan) => p.avail.filter((t) => t.plays >= 2)

export const KINDS: Record<ThemeKind, KindDef> = {
  genre: {
    label: 'Genre',
    upper: 'GENRE',
    weight: () => 3,
    likedShare: 0.3,
    usable: (p) => p.avail.some((t) => t.gkeys.length),
    theme: (p) => {
      const genres = pickGenres(p.lib, p.mode, p.avail, p.ctx, p.rng)
      if (!genres?.length) return null
      // songs that are mostly these genres first; a song that only lists one of them third is a
      // weak match and only comes in when the strong ones run short (see `wide`)
      const fam = p.mode.genres.length ? genreFamily(p.lib, genres) : genres
      const { strong, weak } = genreTiers(p.avail, fam)
      const all = [...strong, ...weak]
      const base = strong.length >= p.size ? strong : all
      // a big pool may narrow to one era so sessions of the same genres differ (not when you picked
      // several: an era that only one of them has would leave the others out)
      const sub = !(p.mode.genres.length && genres.length > 1) && base.length > p.size * 4 && p.rng() < 0.35 ? subTheme(base, p.size, p.rng) : {}
      if (!sub.decade) return { theme: { kind: 'genre', genres }, pool: base, ...(base === all ? {} : { wide: { theme: { kind: 'genre', genres }, pool: all } }) }
      const theme: Theme = { kind: 'genre', genres, decade: sub.decade }
      return { theme, pool: base.filter((t) => inTheme(t, theme)), wide: { theme: { kind: 'genre', genres }, pool: all } }
    },
    // closest fit first within the pool
    fit: (t, theme) => 0.4 + genreFit(t, theme.genres ?? []),
    // genres you picked are a promise: never anything outside them. The DJ's own picks may borrow
    // from close neighbours (genres that share a good part of their albums), never the whole library
    fallback: (p, theme) => {
      // ...except a genre you picked that only one or two artists play: then close neighbours, or
      // the whole session would be one artist back to back
      if (p.mode.genres.length) {
        const fam = new Set(genreFamily(p.lib, theme.genres ?? []))
        const artists = new Set(p.avail.filter((t) => genreFit(t, fam) > 0).map((t) => t.artistId))
        if (artists.size >= minArtists(p.size)) return []
      }
      const near = new Set((theme.genres ?? []).flatMap((k) => (p.lib.neighbours.get(k) ?? []).slice(0, 3)))
      return [p.avail.filter((t) => genreFit(t, near) >= STRONG_FIT)]
    },
  },
  never: {
    label: 'Never played',
    upper: 'NEVER PLAYED',
    weight: () => 2,
    pool: (_, avail) => avail.filter(isNever),
    usable: (p) => p.pool('never').length > 0,
    theme: (p) => narrowed(p, 'never'),
    // forgotten songs feel closest to unplayed ones, then anything played
    fallback: (p) => [p.avail.filter((t) => isForgotten(t, p.lib.now, p.lib.forgottenMs)), played(p)],
  },
  forgotten: {
    label: 'Forgotten',
    upper: 'FORGOTTEN',
    // rarer when there are too few and it has to borrow never-played songs
    weight: (p) => (p.pool('forgotten').length >= p.size ? 1.4 : 0.56),
    likedShare: 0.5,
    pool: (lib, avail) => avail.filter((t) => isForgotten(t, lib.now, lib.forgottenMs)),
    // Forgotten borrows never-played songs while history is young
    usable: (p) => p.pool('forgotten').length > 0 || p.pool('never').length > 0,
    theme: (p) => narrowed(p, 'forgotten'),
    fallback: (p) => [p.pool('never'), p.avail],
  },
  new: {
    label: 'New additions',
    upper: 'NEW ADDITIONS',
    weight: () => 1.6,
    // the last 30 days, widening to 60 / 90 when that's too few
    pool: (lib, avail) => {
      for (const days of [NEW_DAYS, 60]) {
        const p = avail.filter((t) => isNew(t, lib.now, days))
        if (p.length >= MIN_SIZE) return p
      }
      return avail.filter((t) => isNew(t, lib.now, 90))
    },
    usable: (p) => p.pool('new').length > 0,
    theme: (p) => narrowed(p, 'new'),
    fit: (t, _, now) => 1 + Math.max(0, 1 - (now - t.addedAt) / (90 * DAY)),
    fallback: (p) => [p.pool('never'), p.avail],
  },
  favourites: {
    label: 'Favourites',
    upper: 'FAVOURITES',
    endless: true,
    weight: () => 1.1,
    likedShare: 0.5,
    // the most played, plus every liked song (a heart makes it a favourite even before the plays do)
    pool: (_, avail) => [
      ...avail.filter(isLiked),
      ...avail
        .filter((t) => t.plays >= 2 && !isLiked(t))
        .sort((a, b) => b.plays - a.plays)
        .slice(0, 150),
    ],
    usable: (p) => p.pool('favourites').length >= p.size,
    theme: (p) => ({ theme: { kind: 'favourites' }, pool: p.pool('favourites') }),
    fit: (t) => Math.log2(2 + t.plays),
    fallback: whole,
  },
  decade: {
    label: 'Decade',
    upper: 'DECADE',
    endless: true,
    weight: () => 1,
    likedShare: 0.3,
    usable: (p) => p.avail.some((t) => t.year),
    theme: (p) => {
      const m = new Map<number, { n: number; artists: Set<string> }>()
      for (const t of p.avail) {
        const d = decadeOf(t.year)
        if (!d) continue
        let e = m.get(d)
        if (!e) m.set(d, (e = { n: 0, artists: new Set() }))
        e.n++
        e.artists.add(t.artistId)
      }
      // decades with a few artists in them, if there are any
      const varied = [...m.keys()].filter((d) => m.get(d)!.artists.size >= minArtists(p.size))
      const decade = weighted(varied.length ? varied : [...m.keys()], (d) => Math.sqrt(m.get(d)!.n) * boost(p.ctx.scores, `decade:${d}`), p.rng)
      return decade ? { theme: { kind: 'decade', decade }, pool: p.avail.filter((t) => decadeOf(t.year) === decade) } : null
    },
    fallback: whole,
  },
  artist: {
    label: 'Artist set',
    upper: 'ARTIST SET',
    endless: true,
    weight: () => 1,
    likedShare: 0.25,
    usable: (p) => p.avail.length >= p.size,
    theme: (p) => {
      const m = countBy(p.avail.map((t) => t.artistId))
      const left = new Set([...m].filter(([, n]) => n >= 4).map(([k]) => k))
      for (let i = 0; i < ANCHOR_TRIES && left.size; i++) {
        const artistId = weighted([...left], (k) => Math.sqrt(m.get(k)!), p.rng)!
        left.delete(artistId)
        // the artist, plus "friends": artists Deezer relates to them, or songs that are mostly the
        // genres this artist is mostly about (sharing a third tag like "Rock" isn't enough)
        const own = p.avail.filter((t) => t.artistId === artistId)
        const main = countBy(own.flatMap((t) => t.gkeys.slice(0, 1)))
        const keys = [...main].filter(([, n]) => n >= own.length * 0.25).map(([k]) => k)
        const friends = p.avail.filter((t) => t.artistId !== artistId && (relatedness(p.ctx, artistId, t.artistId) > 0 || isMostly(t, keys)))
        // without a few friends there's no set to build around them
        if (countBy(friends.map((t) => t.artistId)).size >= ARTIST_SET_OWN) return { theme: { kind: 'artist', artistId }, pool: [...own, ...friends] }
      }
      return null
    },
    fit: (t, theme) => (t.artistId === theme.artistId ? 2.2 : 1),
    fallback: whole,
  },
  wild: {
    label: 'Wildcard',
    upper: 'WILDCARD',
    endless: true,
    weight: () => 0.7,
    usable: (p) => p.avail.length > 0,
    theme: (p) => ({ theme: { kind: 'wild' }, pool: p.avail }),
    fallback: whole,
  },
  liked: {
    label: 'Liked songs',
    upper: 'LIKED SONGS',
    endless: true,
    weight: () => 1.2,
    pool: (_, avail) => avail.filter(isLiked),
    usable: (p) => p.pool('liked').length >= p.size,
    theme: (p) => narrowed(p, 'liked'),
    // a Liked songs session digs up the hearts not heard lately first
    fit: (t, _, now) => (t.last < now - LIKED_STALE_MS ? 2.2 : 1),
    // favourites by plays, then anything
    fallback: (p) => [mostPlayed(p), p.avail],
  },
  // only its name: dj/recap.ts makes these
  recap: {
    label: 'Recap',
    upper: 'RECAP',
    endless: true,
    weight: () => 0,
    usable: () => false,
    theme: () => null,
    fallback: whole,
  },
}

const kindTable = <T,>(f: (d: KindDef) => T) => Object.fromEntries(Object.entries(KINDS).map(([k, d]) => [k, f(d)])) as Record<ThemeKind, T>
export const TYPE_LABEL: Record<ThemeKind, string> = kindTable((d) => d.label)
/** mono label (session type line, panel) */
export const TYPE_UPPER: Record<ThemeKind, string> = kindTable((d) => d.upper)
/**
 * Share of a session kept for liked songs, per session kind. The kinds left out don't look at the
 * hearts at all (a Liked songs session is all hearts by its pool).
 */
export const LIKED_SHARE: Partial<Record<ThemeKind, number>> = Object.fromEntries(Object.entries(KINDS).flatMap(([k, d]) => (d.likedShare ? [[k, d.likedShare]] : [])))

/** Which theme next (Endless: weighted over kinds; a type-only run keeps to its types). */
function pickTheme(p: Plan): Picked {
  const allTypes = DJ_TYPES.every((k) => p.mode.types.includes(k))
  const kinds = (Object.keys(KINDS) as ThemeKind[]).filter((k) => (KINDS[k].endless ? p.mode.endless && allTypes : p.mode.types.includes(k as DjType)))
  const usable = kinds.filter((k) => KINDS[k].usable(p))
  let cands = usable.length ? usable : (['wild'] as ThemeKind[])
  if (cands.length > 1 && p.ctx.last) cands = cands.filter((k) => k !== p.ctx.last!.kind) // never twice in a row
  const kind = p.rng() < EXPLORE ? cands[Math.floor(p.rng() * cands.length)] : weighted(cands, (k) => KINDS[k].weight(p) * boost(p.ctx.scores, `type:${k}`), p.rng)!
  return KINDS[kind].theme(p) ?? KINDS.wild.theme(p)!
}

/* ── Picking songs (every variety rule lives here) ──── */

type Limits = [perAlbum: number, perArtist: number][]
/** max 1 per album / 2 per artist, then 2 / 3: when there isn't enough to choose from */
const STRICT: Limits = [
  [1, 2],
  [2, 3],
]
/** two songs an artist at most, from two albums first: a third is half of a short session */
const PAIRS: Limits = [
  [1, 2],
  [2, 2],
]
/** last resort, once every pool is used up */
const LOOSE: Limits = [[99, 99]]
/** an Artist set's own artist may have this many (at most half the session, so they never sit back to back) */
const ARTIST_SET_OWN = 4
/** artists from the session before step back this much */
const PREV_ARTIST = 0.35

/* How well songs go together */

/** sounds like the anchor / still goes with it (see closeness) */
export const CLOSE = 0.6
export const NEAR = 0.4

/** 0 … 1: how related two artists are by Deezer, either way round (1 = the same artist, 0 = not, or not known). */
function relatedness(ctx: Pick<BuildContext, 'related'>, a: string, b: string): number {
  if (a === b) return 1
  const one = (x: string, y: string) => {
    const list = ctx.related?.(x)
    const i = list ? list.indexOf(y) : -1
    return i < 0 ? 0 : 1 - (i / list!.length) * 0.6
  }
  return Math.max(one(a, b), one(b, a))
}

/** 0 … 1: how much two albums' genres say the same. Ranked; a genre half the library has says little. */
function genreCloseness(lib: DjLibrary, a: readonly string[], b: readonly string[]): number {
  if (!a.length || !b.length) return 0.3 // not tagged: no idea
  const w = (i: number) => RANK_WEIGHT[Math.min(i, RANK_WEIGHT.length - 1)]
  let dot = 0
  let aa = 0
  let bb = 0
  let telling = 0
  a.forEach((k, i) => {
    aa += w(i) ** 2
    const j = b.indexOf(k)
    if (j >= 0) {
      dot += w(i) * w(j)
      // up to 5 % of the library: says a lot; 40 % or more: hardly anything
      const share = (lib.genreByKey.get(k)?.count ?? 0) / Math.max(1, lib.withGenre)
      telling = Math.max(telling, 1 - Math.max(0, Math.min(1, (share - 0.05) / 0.35)))
    } else if (lib.neighbours.get(k)?.some((x) => b.includes(x))) dot += w(i) * 0.3
  })
  b.forEach((_, j) => (bb += w(j) ** 2))
  const same = Math.min(1, dot / Math.sqrt(aa * bb))
  return telling ? same * (0.7 + 0.3 * telling) : same
}

/**
 * How well two songs go together, 0 … 1: mostly their genres, then their years and tempo. Artists
 * that Deezer relates to each other come closer, whatever their tags say; not being related (or not
 * known yet) never counts against a song.
 */
export function closeness(lib: DjLibrary, a: DjTrack, b: DjTrack, related?: BuildContext['related']): number {
  const era = a.year && b.year ? Math.max(0, 1 - Math.abs(a.year - b.year) / 15) : 0.4
  const tempo = a.bpm && b.bpm ? Math.max(0, 1 - Math.abs(a.bpm - b.bpm) / 50) : 0.5
  const base = 0.77 * genreCloseness(lib, a.gkeys, b.gkeys) + 0.16 * era + 0.07 * tempo
  return 1 - (1 - base) * (1 - 0.55 * relatedness({ related }, a.artistId, b.artistId))
}

/** closeness() to the nearest of `anchors`, remembered per song. */
function nearTo(lib: DjLibrary, anchors: DjTrack[], ctx: BuildContext): (t: DjTrack) => number {
  const memo = new Map<string, number>()
  return (t) => {
    let c = memo.get(t.id)
    if (c === undefined) memo.set(t.id, (c = Math.max(...anchors.map((a) => closeness(lib, a, t, ctx.related)))))
    return c
  }
}

/** What has been learned about songs like this: unplayed / new / familiar. */
const freshOf = (t: DjTrack, now: number) => (t.plays === 0 ? 'never' : isNew(t, now) ? 'new' : 'familiar')

/** How much the DJ wants each song of `pool`, before chance and before how close it is to the anchor. */
function songWeight(pool: DjTrack[], theme: Theme, lib: DjLibrary, ctx: BuildContext): (t: DjTrack) => number {
  const now = lib.now
  const kindFit = KINDS[theme.kind].fit
  // variety: an artist with a big discography shouldn't win most picks just by having more songs
  // (weight ~ 1/√ songs in the pool), and the last session's artists step back a little
  const perArtist = countBy(pool.map((t) => t.artistId))
  const prevArtists = new Set((ctx.lastSongs ?? []).map((id) => lib.byId.get(id)?.artistId).filter((a): a is string => !!a))
  return (t) => {
    let w = kindFit ? kindFit(t, theme, now) : 1
    if (!(theme.kind === 'artist' && t.artistId === theme.artistId)) {
      w /= Math.sqrt(perArtist.get(t.artistId) ?? 1)
      if (prevArtists.has(t.artistId)) w *= PREV_ARTIST
    }
    if (t.last > now - RECENT_MS) w *= 0.25 // played in the last 3 days
    if (t.penalty) w *= 0.3
    if (ctx.skipped?.has(t.id)) w *= 0.2
    return w * boost(ctx.scores, `fresh:${freshOf(t, now)}`)
  }
}

/** songs tried as the anchor before settling for the best of them */
const ANCHOR_TRIES = 12

/**
 * The song a session is built around: drawn from the theme's songs (learned genres and eras more
 * often, the last session's genre less), as long as enough of the theme goes with it. Genres you
 * picked get a song each, so none of them is left out. `pool` is the theme's songs, or where it
 * borrows from when it has none (Forgotten, while history is young). None for a Wildcard: that one has no thread
 * on purpose.
 */
function pickAnchors(p: Plan, theme: Theme, pool: DjTrack[]): DjTrack[] {
  const { lib, ctx, rng, size } = p
  if (theme.kind === 'wild' || theme.kind === 'recap' || !pool.length) return []
  const base = songWeight(pool, theme, lib, ctx)
  const before = dominant((ctx.lastSongs ?? []).flatMap((id) => lib.byId.get(id)?.gkeys.slice(0, 1) ?? []), 0.5)
  const weight = (t: DjTrack) => {
    let w = base(t)
    if (!t.gkeys.length) w *= 0.2 // nothing to go on
    if (t.gkeys[0] && t.gkeys[0] === before && !p.mode.genres.length) w *= 0.35
    return w * boost(ctx.scores, `genre:${t.gkeys[0]}`) * boost(ctx.scores, `decade:${decadeOf(t.year)}`)
  }
  const one = (from: DjTrack[], want: number): DjTrack | null => {
    // a weighted draw of a few songs, in order
    const tries = from
      .map((t) => ({ t, key: Math.log(Math.max(1e-9, rng())) / Math.max(1e-6, weight(t)) }))
      .sort((a, b) => b.key - a.key)
      .slice(0, ANCHOR_TRIES)
    let best: DjTrack | null = null
    let most = -1
    for (const { t } of tries) {
      const near = countBy(from.filter((x) => closeness(lib, t, x, ctx.related) >= NEAR).map((x) => x.artistId))
      // what the normal caps would let in: two songs an artist
      let n = 0
      for (const k of near.values()) n += Math.min(2, k)
      if (n >= want) return t
      if (n > most) {
        most = n
        best = t
      }
    }
    return best
  }
  if (theme.kind === 'artist') {
    const a = one(pool.filter((t) => t.artistId === theme.artistId), 1)
    return a ? [a] : []
  }
  if (theme.kind === 'genre' && p.mode.genres.length && (theme.genres?.length ?? 0) > 1) {
    const out: DjTrack[] = []
    for (const g of theme.genres!) {
      const fam = genreFamily(lib, [g])
      const a = one(pool.filter((t) => isMostly(t, fam) && !out.some((x) => x.artistId === t.artistId)), Math.ceil(size / theme.genres!.length))
      if (a) out.push(a)
    }
    if (out.length) return out
  }
  const a = one(pool, size)
  return a ? [a] : []
}

/**
 * Songs for a session from `tiers` (the theme, the theme without its narrowing, the fallbacks), best
 * tier first, around `anchors`. Hearts first (the type's liked share), then the theme's songs that
 * go with the anchor. If that makes at least a short session it's done: shorter beats songs that
 * don't belong. Otherwise it is filled up to a short one: the theme's other songs, then close songs
 * from the other tiers, then anything in them, and last of all without the caps.
 */
function pickSongs(tiers: DjTrack[][], own: number, size: number, theme: Theme, lib: DjLibrary, ctx: BuildContext, rng: Rng, anchors: DjTrack[]): DjTrack[] {
  const near = anchors.length ? nearTo(lib, anchors, ctx) : () => 1
  const close = (pool: DjTrack[]) => pool.filter((t) => near(t) >= CLOSE)
  const related = (pool: DjTrack[]) => pool.filter((t) => near(t) >= NEAR)
  let out: DjTrack[] = anchors.slice(0, size)
  const fill = (pool: DjTrack[], to: number, limits: Limits) => {
    if (out.length < to) out = fillSongs(pool, to, theme, lib, ctx, rng, out, limits, near)
  }
  const [main, ...rest] = tiers
  const good = related(main)
  const share = KINDS[theme.kind].likedShare
  if (share) {
    // learned: heart-heavy sessions that landed ask for more
    const want = Math.round(size * Math.min(0.75, share * boost(ctx.scores, 'liked:yes')) * (0.75 + rng() * 0.5))
    const extra = want - out.filter(isLiked).length
    if (extra > 0) fill(good.filter(isLiked), Math.min(out.length + extra, size), PAIRS)
  }
  fill(close(good), size, PAIRS.slice(0, 1))
  fill(good, size, PAIRS)
  // (long enough to keep an Artist set's own songs apart)
  const least = Math.max(MIN_SIZE, theme.kind === 'artist' ? 2 * out.filter((t) => t.artistId === theme.artistId).length - 1 : 0)
  if (out.length >= least) return out
  // the theme itself (with and without its era / genre) before anything from outside it
  const mine = [main, ...rest.slice(0, own - 1)]
  for (const t of mine) {
    fill(related(t), least, PAIRS)
    fill(t, least, PAIRS)
  }
  for (const t of mine) fill(t, least, STRICT)
  for (const t of rest.slice(own - 1)) fill(related(t), least, STRICT)
  for (const t of rest.slice(own - 1)) fill(t, least, STRICT)
  fill(tiers.flat(), least, LOOSE)
  return out
}

function fillSongs(pool: DjTrack[], size: number, theme: Theme, lib: DjLibrary, ctx: BuildContext, rng: Rng, taken: DjTrack[], limits: Limits, near: (t: DjTrack) => number): DjTrack[] {
  const out = [...taken]
  const have = new Set(out.map((t) => t.id))
  const ownArtist = (t: DjTrack) => theme.kind === 'artist' && t.artistId === theme.artistId
  const weight = songWeight(pool, theme, lib, ctx)
  // pools can overlap (a fallback tier often holds the tiers above): each song once
  const fresh = new Map<string, DjTrack>()
  for (const t of pool) if (!ctx.used.has(t.id) && !have.has(t.id)) fresh.set(t.id, t)
  const scored = [...fresh.values()].map((t) => ({ t, w: weight(t) * near(t) ** 2 * (0.35 + rng()) })).sort((a, b) => b.w - a.w)
  for (const [perAlbum, artistCap] of limits) {
    if (out.length >= size) break
    const albums = countBy(out.map((t) => t.albumId))
    const artists = countBy(out.map((t) => t.artistId))
    for (const { t } of scored) {
      if (out.length >= size) break
      if (have.has(t.id)) continue
      if ((albums.get(t.albumId) ?? 0) >= perAlbum || (artists.get(t.artistId) ?? 0) >= (ownArtist(t) ? Math.max(Math.min(ARTIST_SET_OWN, Math.ceil(size / 2)), artistCap) : artistCap)) continue
      out.push(t)
      have.add(t.id)
      albums.set(t.albumId, (albums.get(t.albumId) ?? 0) + 1)
      artists.set(t.artistId, (artists.get(t.artistId) ?? 0) + 1)
    }
  }
  return out
}

/**
 * No artist twice in a row, moving as little as possible: walk the order and take the first
 * remaining song that doesn't repeat the last artist and still leaves an arrangement without
 * repeats (most songs by one artist ≤ half of what's left). The old swap pass could get stuck
 * (A B A C B B stayed as it was).
 */
export function spreadArtists(songs: DjTrack[]): DjTrack[] {
  const clashes = songs.some((t, i) => i > 0 && t.artistId === songs[i - 1].artistId)
  if (!clashes) return songs
  const rest = [...songs]
  const out: DjTrack[] = []
  const left = countBy(rest.map((t) => t.artistId))
  // can `r` songs with these counts follow `prev` without a repeat?
  const fine = (prev: string, r: number) => {
    for (const [a, n] of left) if (n > (a === prev ? Math.floor(r / 2) : Math.ceil(r / 2))) return false
    return true
  }
  while (rest.length) {
    const prev = out[out.length - 1]?.artistId ?? ''
    let i = rest.findIndex((t) => {
      if (t.artistId === prev) return false
      left.set(t.artistId, left.get(t.artistId)! - 1)
      const ok = fine(t.artistId, rest.length - 1)
      left.set(t.artistId, left.get(t.artistId)! + 1)
      return ok
    })
    if (i < 0) i = rest.findIndex((t) => t.artistId !== prev) // can't be done: as few repeats as we can
    if (i < 0) i = 0
    const [t] = rest.splice(i, 1)
    left.set(t.artistId, left.get(t.artistId)! - 1)
    out.push(t)
  }
  return out
}

/**
 * Order for flow (no mixing, so this is about the feel): a strong opener, the "big" songs in the
 * middle, a calmer closer (play counts and BPM as hints), genre / era drift rather than jumps,
 * and never the same artist twice in a row.
 */
export function orderForFlow(songs: DjTrack[], rng: Rng): DjTrack[] {
  const n = songs.length
  if (n <= 2) return songs
  const strength = new Map(songs.map((t) => [t.id, Math.log1p(t.plays) + (t.bpm ? Math.max(-1, Math.min(1, (t.bpm - 110) / 50)) : 0) + rng() * 0.6]))
  const sorted = [...songs].sort((a, b) => strength.get(b.id)! - strength.get(a.id)!)
  const slots: (DjTrack | null)[] = Array(n).fill(null)
  const mid = Math.floor(n / 2)
  slots[mid] = sorted[0]
  slots[0] = sorted[1]
  slots[n - 1] = sorted[n - 1]
  const rest = sorted.slice(2, n - 1)
  const order: number[] = []
  for (let d = 1; order.length < n; d++) {
    if (mid - d >= 0) order.push(mid - d)
    if (mid + d < n) order.push(mid + d)
    if (mid - d < 0 && mid + d >= n) break
  }
  for (const i of order) if (!slots[i] && rest.length) slots[i] = rest.shift()!
  const out = slots.filter((x): x is DjTrack => !!x)
  // drift: between the fixed opener / peak / closer, neighbours that share a genre or era sit together
  const similar = (a: DjTrack, b: DjTrack) => (a.gkeys.some((k) => b.gkeys.includes(k)) ? 1 : 0) + (decadeOf(a.year) === decadeOf(b.year) ? 0.5 : 0)
  for (let i = 1; i < n - 2; i++) {
    if (i === mid || i + 1 === mid) continue
    if (similar(out[i - 1], out[i + 1]) > similar(out[i - 1], out[i]) && similar(out[i + 1], out[i + 2] ?? out[i + 1]) <= similar(out[i], out[i + 2] ?? out[i])) {
      ;[out[i], out[i + 1]] = [out[i + 1], out[i]]
    }
  }
  // no artist back to back: swap a clashing song with one that clashes with nothing where it lands
  return spreadArtists(out)
}

/* ── Words ──────────────────────────────────────────── */

const NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen']
export const numWord = (n: number) => NUM[n] ?? String(n)
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const SEASON = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter']
/** "2010s" in titles; the voice reads "twenty-tens"-style names poorly, so lines say "the 2010s" too */
const decadeName = (d: number) => `${d}s`

function list(names: string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

function pick<T>(xs: T[], rng: Rng): T {
  return xs[Math.floor(rng() * xs.length)]
}

function describe(theme: Theme, songs: DjTrack[], lib: DjLibrary, mode: Mode, ctx: BuildContext, rng: Rng, shortage: { have: number; kind: ThemeKind } | null): { title: string; line: string; note: string | null } {
  // never say how many songs a session has (Ivan doesn't want to know)
  const first = songs[0]?.artist ?? ''
  const gname = (k: string) => lib.genreByKey.get(k)?.name ?? k
  const decade = theme.decade ?? dominant(songs.map((t) => decadeOf(t.year)).filter((d): d is number => !!d), 0.6)
  const gTop = theme.genres?.length ? theme.genres : ((g) => (g ? [g] : []))(dominant(songs.flatMap((t) => t.gkeys.slice(0, 1)), 0.5))
  const flavour = [decade ? decadeName(decade) : null, gTop[0] ? gname(gTop[0]).toLowerCase() : null].filter(Boolean).join(' ')
  const start = pick([`Starting with ${first}.`, `First up, ${first}.`, `${first} gets us going.`], rng)
  let title = TYPE_LABEL[theme.kind]
  let line = ''
  let note: string | null = null

  switch (theme.kind) {
    case 'never': {
      title = flavour ? `Never played · ${flavour}` : 'Never played'
      line = pick(
        [
          `Songs you've never played${flavour ? `. Mostly ${flavour}` : ''}. ${start}`,
          `Next up, songs you own and haven't played yet${flavour ? `, mostly ${flavour}` : ''}. ${start}`,
          `Here are some you've never pressed play on. ${start}`,
        ],
        rng,
      )
      break
    }
    case 'forgotten': {
      const lasts = songs.map((t) => t.last).filter(Boolean).sort((a, b) => a - b)
      if (lasts.length >= Math.ceil(songs.length / 2)) {
        const mid = lasts[Math.floor(lasts.length / 2)]
        const d = new Date(mid)
        // the month while that says enough ("back in November"), the season further back
        const when = lib.now - mid < 150 * DAY ? MONTH[d.getMonth()] : `${SEASON[d.getMonth()]} ${d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear()}`
        title = `Forgotten · ${when}`
        line = pick([`You played these back in ${when}, then stopped. ${start}`, `Songs you haven't heard since ${when}. ${start}`], rng)
      } else if (lasts.length) {
        title = flavour ? `Forgotten · ${flavour}` : 'Forgotten'
        line = `Songs you haven't played in a long while. ${start}`
      } else {
        title = flavour ? `Forgotten · ${flavour}` : 'Forgotten'
        line = `Nothing has been gone long enough to be forgotten yet, so here are some you've never played. ${start}`
      }
      break
    }
    case 'new': {
      const artists = dominant(
        songs.map((t) => t.artist),
        0.5,
      )
      title = 'New arrivals'
      line = pick(
        [`Fresh in the library: new arrivals${artists ? `, and most of them are ${artists}` : ''}. ${start}`, `Songs you added recently${artists ? `, mostly ${artists}` : ''}. ${start}`],
        rng,
      )
      break
    }
    case 'genre': {
      const names = (theme.genres ?? []).map(gname)
      title = names.slice(0, 2).join(' × ') + (names.length > 2 ? ` +${names.length - 2}` : '') + (theme.decade ? ` · ${decadeName(theme.decade)}` : '')
      const era = theme.decade ? ` from the ${decadeName(theme.decade)}` : ''
      const learned = score(ctx.scores, `genre:${theme.genres?.[0]}`) > 1.5
      line = mode.genres.length
        ? `You asked for ${list(names)}${era ? `. Here it is${era}` : ''}${names.length > 1 ? ', taking turns' : ''}. ${start}`
        : learned
          ? `You kept the last ${names[0]} sets going, so here's more of that${era}. ${start}`
          : pick([`Some ${list(names)} now${era}. ${start}`, `${cap(list(names))} for a while${era}. ${start}`], rng)
      break
    }
    case 'favourites':
      title = flavour ? `Favourites · ${flavour}` : 'Favourites'
      line = pick([`Songs you keep coming back to. ${start}`, `Some of your most played. ${start}`], rng)
      break
    case 'decade':
      title = `The ${decadeName(theme.decade ?? 2000)}`
      line = pick([`Back to the ${decadeName(theme.decade ?? 2000)}. ${start}`, `Songs from the ${decadeName(theme.decade ?? 2000)}. ${start}`], rng)
      break
    case 'artist': {
      const a = songs.find((t) => t.artistId === theme.artistId)?.artist ?? first
      title = `${a} and friends`
      line = `A set built around ${a}, with a few neighbours in between. ${start}`
      break
    }
    case 'wild':
      title = 'Wildcard'
      line = `No theme this time, just songs from anywhere in the library. ${start}`
      break
    case 'liked': {
      const stale = songs.filter((t) => t.liked && t.last < lib.now - LIKED_STALE_MS).length
      title = flavour ? `Liked songs · ${flavour}` : 'Liked songs'
      line =
        stale >= Math.ceil(songs.length / 2)
          ? pick([`Songs you gave a heart, and haven't heard in a while. ${start}`, `Some of your liked songs you've been neglecting${flavour ? `, mostly ${flavour}` : ''}. ${start}`], rng)
          : pick([`Straight from your liked songs${flavour ? `, mostly ${flavour}` : ''}. ${start}`, `Only songs you've hearted this time. ${start}`, `A run through your liked songs. ${start}`], rng)
      break
    }
  }

  // sessions that lean on the hearts sometimes say so (never with a number)
  const hearts = songs.filter(isLiked).length
  if (LIKED_SHARE[theme.kind] && hearts >= Math.max(2, Math.ceil(songs.length / 3)) && rng() < 0.5) {
    const tail = theme.kind === 'forgotten' ? ` You even gave some of these a heart.` : theme.kind === 'favourites' ? ` Your liked songs are in here too.` : ` Some of your liked songs are in the mix.`
    if (line.endsWith(start)) line = `${line.slice(0, -start.length).trimEnd()}${tail} ${start}`
  }

  if (shortage) {
    // no numbers: they would hint at how long the session is
    const what: Partial<Record<ThemeKind, [string, string]>> = {
      never: [`Running low on never-played songs, mixing in forgotten ones.`, `Running low on songs you've never played, so I've mixed in some you've forgotten.`],
      forgotten: [`Few forgotten songs so far, mixing in never-played ones.`, `Not much is forgotten yet, so I've mixed in some you've never played.`],
      new: [`Few new arrivals, mixing in older songs.`, `Not many new arrivals, so there are some older songs in here too.`],
      genre: [`Running low on ${(theme.genres ?? []).map(gname).join(' and ')}, mixing in neighbouring genres.`, `Running low on those, so I've mixed in some neighbours.`],
      liked: [`Running low on liked songs, mixing in favourites.`, `Not many liked songs left for now, so I've mixed in some favourites.`],
    }
    const w = what[shortage.kind]
    if (w && shortage.have > 0) {
      note = w[0]
      line = `${w[1]} ${start}`
    }
  }
  if (ctx.lastSkipped) line = `${pick(['Fair enough, moving on.', 'Something else, then.', 'Right, changing it up.'], rng)} ${line}`
  return { title, line, note }
}

/** Learning features of a finished session. */
function featuresOf(theme: Theme, songs: DjTrack[], now: number): string[] {
  const f = [`type:${theme.kind}`]
  const gkeys = theme.genres?.length ? theme.genres : ((g) => (g ? [g] : []))(dominant(songs.flatMap((t) => t.gkeys.slice(0, 1)), 0.5))
  for (const k of gkeys.slice(0, 2)) f.push(`genre:${k}`)
  const d = theme.decade ?? dominant(songs.map((t) => decadeOf(t.year)).filter((x): x is number => !!x), 0.5)
  if (d) f.push(`decade:${d}`)
  const fresh = dominant(
    songs.map((t) => freshOf(t, now)),
    0.5,
  )
  if (fresh) f.push(`fresh:${fresh}`)
  // mostly hearts: learning whether heart-heavy sessions land (Liked songs sessions are their own type)
  if (theme.kind !== 'liked' && songs.filter(isLiked).length * 2 >= songs.length) f.push('liked:yes')
  return f
}

/**
 * A Genre run on genres you picked keeps to them for good: once (almost) every song of them has
 * played in this run, the ones heard longest ago come back, rather than the DJ wandering off into
 * other genres (it used to fall back to a Wildcard). The last session's songs never come straight back.
 */
function recycleGenres(lib: DjLibrary, mode: Mode, ctx: BuildContext): BuildContext {
  if (!mode.genres.length || mode.endless || mode.types.some((t) => t !== 'genre')) return ctx
  const fam = new Set(genreFamily(lib, mode.genres))
  const inGenre = lib.tracks.filter((t) => genreFit(t, fam) > 0)
  const left = inGenre.filter((t) => !ctx.used.has(t.id)).length
  if (left >= MAX_SIZE || inGenre.length <= left) return ctx
  // keep the newest half of what's been played (in run order) blocked, free the rest
  const ids = new Set(inGenre.map((t) => t.id))
  const order = [...ctx.used].filter((id) => ids.has(id))
  const keep = new Set([...order.slice(Math.floor(order.length / 2)), ...(ctx.lastSongs ?? [])])
  const used = new Set([...ctx.used].filter((id) => !ids.has(id) || keep.has(id)))
  return { ...ctx, used }
}

/** The next session of a run. Null only when nothing in the library can be played. */
export function buildSession(lib: DjLibrary, mode: Mode, ctx: BuildContext): SessionPlan | null {
  const rng = ctx.rng ?? Math.random
  ctx = recycleGenres(lib, mode, ctx)
  const avail = lib.tracks.filter((t) => !ctx.used.has(t.id))
  if (!avail.length) return null
  const size = MIN_SIZE + Math.floor(rng() * (MAX_SIZE - MIN_SIZE + 1))
  const pools = new Map<ThemeKind, DjTrack[]>()
  const p: Plan = {
    lib,
    mode,
    avail,
    size,
    ctx,
    rng,
    pool: (k) => {
      let x = pools.get(k)
      if (!x) pools.set(k, (x = KINDS[k].pool?.(lib, avail) ?? avail))
      return x
    },
  }
  const picked = pickTheme(p)
  let theme = picked.theme
  // the pool ladder: the theme → the theme without its era / genre narrowing → the type's fallbacks
  const tiers = [picked.pool, ...(picked.wide ? [picked.wide.pool] : []), ...KINDS[theme.kind].fallback(p, theme)]
  const songs = pickSongs(tiers, picked.wide ? 2 : 1, size, theme, lib, ctx, rng, pickAnchors(p, theme, tiers.find((t) => t.length) ?? []))
  if (!songs.length) return null
  const inPool = (pool: DjTrack[]) => {
    const ids = new Set(pool.map((t) => t.id))
    return (t: DjTrack) => ids.has(t.id)
  }
  // widened past the narrowing: the title / line no longer promise that era or genre
  if (picked.wide && !songs.every(inPool(picked.pool))) theme = picked.wide.theme
  // the shortage note only when songs really came from outside the theme
  const own = inPool(picked.wide?.pool ?? picked.pool)
  const shortage = songs.every(own) ? null : { have: songs.filter(own).length, kind: theme.kind }
  // album neighbours (short interludes) keep their album order when two of an album made it in
  const ordered = orderForFlow(songs, rng)
  const { title, line, note } = describe(theme, ordered, lib, mode, ctx, rng, shortage)
  return { theme, songs: ordered.map((t) => t.id), title, line, note, features: featuresOf(theme, ordered, lib.now) }
}


/* ── Learning ───────────────────────────────────────── */

export interface Outcome {
  id: string
  /** ms, when the session ended */
  at: number
  kind: ThemeKind
  features: string[]
  /** songs heard through / skipped (the DJ's own songs only) */
  played: number
  skipped: number
  /** skipped with the DJ button: index of the song it was on (-1 = during the intro); null = played through */
  sessionSkip: number | null
  /** songs saved to a playlist during the session */
  saved: number
  /** the DJ was stopped, or something else was played, in the middle of it (`sessionSkip` = where) */
  stopped?: boolean
}

const HALF_LIFE = 60 * DAY

/**
 * How well a session landed, about -1 … 1 (more with songs saved). Reaching its end only counts as
 * far as its songs were heard: skipping them one by one is a no too. Stopping the DJ is a mild one,
 * since there are other reasons to stop, and not one at all after a good part of a session.
 */
export function outcomeValue(o: Outcome): number {
  const n = o.played + o.skipped
  const heard = n ? (2 * o.played) / n - 1 : 0
  let v: number
  if (o.stopped) v = o.played >= 4 ? 0.5 * heard : -0.2 - (n ? (0.6 * o.skipped) / n : 0)
  else if (o.sessionSkip === null) v = heard
  else v = o.sessionSkip <= 1 ? -1 : Math.min(-0.3, heard)
  return v + 0.3 * o.saved
}

const TOP_SCORE = 2.5
/** how many sessions' worth of doubt there is before the first one */
const DOUBT = 1.5

/**
 * Session outcomes → a score per feature, -2.5 … 2.5: the average outcome (recent ones count more),
 * held back while there are few. One good session gives 1. It used to be a sum, which put anything
 * heard three times at the top, however often it was skipped later.
 */
export function featureScores(outcomes: readonly Outcome[], now: number): Map<string, number> {
  const m = new Map<string, { sum: number; n: number }>()
  for (const o of outcomes) {
    const decay = Math.pow(0.5, Math.max(0, now - o.at) / HALF_LIFE)
    const v = outcomeValue(o) * decay
    for (const f of o.features) {
      const e = m.get(f) ?? { sum: 0, n: 0 }
      m.set(f, { sum: e.sum + v, n: e.n + decay })
    }
  }
  return new Map([...m].map(([f, e]) => [f, Math.max(-TOP_SCORE, Math.min(TOP_SCORE, (TOP_SCORE * e.sum) / (e.n + DOUBT)))]))
}

const FRESH_LABEL: Record<string, string> = { never: 'Unplayed songs', new: 'New songs', familiar: 'Familiar songs' }

export function featureLabel(f: string, genreName: (key: string) => string | undefined): string | null {
  const [k, v] = [f.slice(0, f.indexOf(':')), f.slice(f.indexOf(':') + 1)]
  if (k === 'type') return v === 'genre' ? 'Genre sessions' : (TYPE_LABEL[v as ThemeKind] ?? null)
  if (k === 'genre') return genreName(v) ?? v.replace(/(^|\s)\S/g, (s) => s.toUpperCase())
  if (k === 'decade') return `${v}s`
  if (k === 'fresh') return FRESH_LABEL[v] ?? null
  if (k === 'liked') return 'Sets full of hearts'
  return null
}

/** "Plays more" / "plays less" chips: the strongest learned features either way (max 3 each). */
export function learnedChips(scores: Map<string, number>, genreName: (key: string) => string | undefined): { more: string[]; less: string[] } {
  const rows = [...scores].map(([f, s]) => ({ label: featureLabel(f, genreName), s })).filter((r): r is { label: string; s: number } => !!r.label)
  const more = rows
    .filter((r) => r.s >= 0.6)
    .sort((a, b) => b.s - a.s)
    .slice(0, 3)
    .map((r) => r.label)
  const less = rows
    .filter((r) => r.s <= -0.6)
    .sort((a, b) => a.s - b.s)
    .slice(0, 3)
    .map((r) => r.label)
  return { more, less }
}
