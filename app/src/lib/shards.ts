/**
 * New releases and genres as Firestore documents (Dec 2026; they were Drive `releases.json` and
 * `genres.json`). Each is one object of keyed entries, too big or too busy for a single document, so the
 * entries are dealt out by their key over a fixed number of docs:
 *
 *   users/<uid>/releases/main          sweep, hide reissues, and what the user did (marks, reminders, follows…)
 *   users/<uid>/releases/found-<n>     what the sweep found, per artist
 *   users/<uid>/releases/details-<n>   tracklists, per release
 *   users/<uid>/genres/g-<n>           albums, artists, checked
 *
 * Every doc also has `rev` (random per write, to notice someone else wrote it) and `u` (server time, for the
 * "changed since" listener). The bucket counts and the hash can't change without moving what's stored.
 *
 * Pure (type-only imports): tests/shards.test.ts. The syncing itself is sync/shardSync.ts.
 */
import type { GenresDoc } from '../state/genres'
import type { ReleasesDoc } from '../state/releases'

export type Shard = Record<string, unknown>
export type Shards = Record<string, Shard>

const FOUND = 16
const DETAILS = 16
const GENRES = 8

/** FNV-1a */
export function bucket(key: string, n: number): number {
  let h = 2166136261
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619)
  return (h >>> 0) % n
}

/** Deal a section's entries over `<prefix>-0…n-1`. */
function deal(out: Shards, prefix: string, n: number, section: string, entries: Record<string, unknown> | undefined) {
  for (const [k, v] of Object.entries(entries ?? {})) {
    // not allowed as a Firestore field name
    if (!k || /^__.*__$/.test(k) || v === undefined) continue
    const doc = (out[`${prefix}-${bucket(k, n)}`] ??= {})
    ;((doc[section] ??= {}) as Record<string, unknown>)[k] = v
  }
}

/** Put the shards' sections back together. */
function gather(shards: Shards, section: string): Record<string, never> {
  const out: Record<string, never> = {}
  for (const s of Object.values(shards)) Object.assign(out, s[section])
  return out
}

/* ── Releases ───────────────────────────────────────── */

const MAIN = ['sweep', 'hideReissues', 'marks', 'own', 'remind', 'muted', 'unfollow', 'follow', 'dzMuted'] as const
const BY_ARTIST = ['artists', 'resolved', 'links', 'discover'] as const

type Details = ReleasesDoc['details']

/**
 * In writing order: the releases go up before what hangs on them (reminders, tracklists), because a device
 * drops the tracklists of releases it doesn't know.
 */
export function splitReleases(doc: ReleasesDoc): Shards {
  const out: Shards = {}
  for (const s of BY_ARTIST) deal(out, 'found', FOUND, s, doc[s])
  out.main = Object.fromEntries(MAIN.map((k) => [k, doc[k] ?? {}]))
  // Firestore has no lists inside lists: [title, seconds] → { t, s }
  const details = Object.fromEntries(Object.entries(doc.details).map(([k, d]) => [k, { ...d, tracks: d.tracks.map(([t, s]) => ({ t, s })) }]))
  deal(out, 'details', DETAILS, 'details', details)
  return out
}

/** Any of the shards → the part of the doc they hold. */
export function joinReleases(shards: Shards): Partial<ReleasesDoc> {
  const details: Details = {}
  for (const [k, d] of Object.entries(gather(shards, 'details') as Record<string, Omit<Details[string], 'tracks'> & { tracks?: { t: string; s: number | null }[] }>))
    details[k] = { ...d, tracks: (d.tracks ?? []).map((x) => [x.t, x.s ?? null]) }
  return { ...(shards.main as Partial<ReleasesDoc> | undefined), ...Object.fromEntries(BY_ARTIST.map((s) => [s, gather(shards, s)])), details }
}

/* ── Genres ─────────────────────────────────────────── */

const GENRE_SECTIONS = ['albums', 'artists', 'checked'] as const

export function splitGenreDoc(doc: GenresDoc): Shards {
  const out: Shards = {}
  for (const s of GENRE_SECTIONS) deal(out, 'g', GENRES, s, doc[s])
  return out
}

export function joinGenreDoc(shards: Shards): Partial<GenresDoc> {
  return Object.fromEntries(GENRE_SECTIONS.map((s) => [s, gather(shards, s)]))
}

/* ── Comparing ──────────────────────────────────────── */

/** Short fingerprint of a string (cyrb53), so a device can remember what the cloud holds without a second copy. */
export function fingerprint(s: string): string {
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    a = Math.imul(a ^ c, 2654435761)
    b = Math.imul(b ^ c, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}
