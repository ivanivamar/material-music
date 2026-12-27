/**
 * What the user set in Concerts (home city, radius, shows added by hand, last visit): its shape, how two
 * devices' copies merge, and reading older copies. Pure (type-only imports), so the tests run under node.
 *
 * Kept in Firestore `users/<uid>/state/concerts` (state/concerts.ts). Every entry is `[value, ms]` and the
 * latest wins, entry by entry.
 */
import type { Catalogue } from './library'

export type Stamped<T> = [T, number]
export type Radius = 25 | 50 | 100 | 250
export const RADII: Radius[] = [25, 50, 100, 250]

export interface City {
  name: string
  country: string
  /** ISO country code */
  cc: string
  /** region (Catalonia…), to tell same-named cities apart */
  admin?: string
  lat: number
  lon: number
}

/** An artist on a show added by hand. */
export interface ShowArtist {
  /** library artist id; missing = not in the library */
  id?: string
  /** kept for library artists too, so the show survives the artist leaving the library ('' in old copies) */
  name: string
  /** Deezer artist id and photo, for artists outside the library */
  dz?: number
  img?: string
}

/** A show added by hand ("Add a show yourself"). */
export interface ManualShow {
  id: string
  /** in bill order, headliner first */
  artists: ShowArtist[]
  date: string
  time?: string
  venue: string
  city: string
  link?: string
}

/** "Remind me" on a show that isn't on sale yet. */
export interface SaleReminder {
  /** when the tickets go on sale (ISO) */
  at: string
  who: string
  /** "Sala Marina, Barcelona" */
  place: string
  url?: string
}

export interface ConcertsDoc {
  home: Stamped<City | null>
  radius: Stamped<Radius>
  /** null = deleted (kept so the other device drops it too) */
  manual: Record<string, Stamped<ManualShow | null>>
  /** by event id; null = turned off, or already told */
  remind?: Record<string, Stamped<SaleReminder | null>>
  /** Concerts last opened (ms) */
  seenAt: Stamped<number>
}

const DAY = 86_400_000

export const emptyDoc = (): ConcertsDoc => ({ home: [null, 0], radius: [50, 0], manual: {}, seenAt: [0, 0] })

export function isoDay(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Artist name folded for matching (case, accents, "The", punctuation). */
export const normName = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/^the\s+/, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/* ── Reading ────────────────────────────────────────── */

const isStamped = (x: unknown): x is Stamped<unknown> => Array.isArray(x) && typeof x[1] === 'number'

/** One show from any copy; before Dec 2026 a show had a single library `artistId`. */
function readShow(raw: unknown): ManualShow | null {
  if (!raw || typeof raw !== 'object') return null
  const { artistId, artists, ...rest } = raw as Omit<ManualShow, 'artists'> & { artistId?: string; artists?: ShowArtist[] }
  if (typeof rest.id !== 'string' || typeof rest.date !== 'string') return null
  const list = Array.isArray(artists) ? artists.filter((a) => a && typeof a.name === 'string') : artistId ? [{ id: artistId, name: '' }] : []
  return { ...rest, venue: rest.venue ?? '', city: rest.city ?? '', artists: list }
}

export function normalise(raw: Partial<ConcertsDoc> | undefined | null): ConcertsDoc {
  const e = emptyDoc()
  if (!raw || typeof raw !== 'object') return e
  const manual: ConcertsDoc['manual'] = {}
  for (const [k, v] of Object.entries(raw.manual ?? {})) {
    if (!isStamped(v)) continue
    if (v[0] === null) manual[k] = [null, v[1]]
    else {
      const show = readShow(v[0])
      if (show) manual[k] = [show, v[1]]
    }
  }
  const remind: NonNullable<ConcertsDoc['remind']> = {}
  for (const [k, v] of Object.entries(raw.remind ?? {})) if (isStamped(v) && (v[0] === null || typeof v[0].at === 'string')) remind[k] = v
  return {
    ...(Object.keys(remind).length ? { remind } : null),
    home: isStamped(raw.home) ? raw.home : e.home,
    radius: isStamped(raw.radius) && RADII.includes(raw.radius[0]) ? raw.radius : e.radius,
    manual,
    seenAt: isStamped(raw.seenAt) ? raw.seenAt : e.seenAt,
  }
}

/* ── Merging ────────────────────────────────────────── */

const later = <T,>(a: Stamped<T>, b: Stamped<T>): Stamped<T> => (b[1] > a[1] ? b : a)

export function mergeDocs(a: ConcertsDoc, b: ConcertsDoc): ConcertsDoc {
  const manual = { ...a.manual }
  for (const [k, v] of Object.entries(b.manual)) if (!manual[k] || v[1] > manual[k][1]) manual[k] = v
  const remind = { ...a.remind }
  for (const [k, v] of Object.entries(b.remind ?? {})) if (!remind[k] || v[1] > remind[k][1]) remind[k] = v
  return { home: later(a.home, b.home), radius: later(a.radius, b.radius), manual, seenAt: later(a.seenAt, b.seenAt), ...(Object.keys(remind).length ? { remind } : null) }
}

/** Drop deletions older than 60 days (both devices have seen them by then) and shows long past. */
export function prune(doc: ConcertsDoc, now = Date.now()): ConcertsDoc {
  const cutoff = now - 60 * DAY
  const old = isoDay(now - 30 * DAY)
  const manual: ConcertsDoc['manual'] = {}
  for (const [k, v] of Object.entries(doc.manual)) {
    if (v[0] === null && v[1] < cutoff) continue
    if (v[0] && v[0].date < old) continue
    manual[k] = v
  }
  const remind = Object.fromEntries(Object.entries(doc.remind ?? {}).filter(([, v]) => v[0] !== null || v[1] >= cutoff))
  const { remind: _was, ...rest } = doc
  return { ...rest, manual, ...(Object.keys(remind).length ? { remind } : null) }
}

/* ── Artists ────────────────────────────────────────── */

export interface ArtistIndex {
  byName: Map<string, string>
  byDeezer: Map<number, string>
}

const indexes = new WeakMap<Catalogue, ArtistIndex>()

/** Library artist ids by folded name and by Deezer id. */
export function artistIndex(c: Catalogue): ArtistIndex {
  let ix = indexes.get(c)
  if (!ix) {
    ix = { byName: new Map(), byDeezer: new Map() }
    for (const a of Object.values(c.artists)) {
      const k = normName(a.name)
      // names of only symbols ("!!!") fold to nothing: never match on that
      if (k && !ix.byName.has(k)) ix.byName.set(k, a.id)
      if (a.deezerId) ix.byDeezer.set(a.deezerId, a.id)
    }
    indexes.set(c, ix)
  }
  return ix
}

/** Same artist? By library id, Deezer id, else name. */
export const sameArtist = (a: ShowArtist, b: ShowArtist) =>
  (!!a.id && a.id === b.id) || (!!a.dz && a.dz === b.dz) || (!(a.dz && b.dz) && a.name.trim().toLowerCase() === b.name.trim().toLowerCase())

/**
 * A show's artists against today's library: one added from outside becomes a library artist once their
 * music is there, and one who left the library stays by name. Nameless leftovers are dropped.
 */
export function resolveArtists(c: Catalogue, list: ShowArtist[]): ShowArtist[] {
  const ix = artistIndex(c)
  const out: ShowArtist[] = []
  for (const a of list) {
    const id = a.id && c.artists[a.id] ? a.id : ((a.dz ? ix.byDeezer.get(a.dz) : undefined) ?? ix.byName.get(normName(a.name)))
    const r: ShowArtist = id ? { id, name: c.artists[id].name } : { name: a.name, dz: a.dz, img: a.img }
    if (r.name.trim() && !out.some((x) => sameArtist(x, r))) out.push(r)
  }
  return out
}
