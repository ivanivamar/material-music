/**
 * Edit song / album info in the app (12 Dec 2026). Pure: changes a Catalogue in place, so it runs
 * inside `libraryStore.update()` (which retries it on top of another device's version) and in tests.
 *
 * Only the catalogue changes (Firestore). The FLAC / Opus files on Drive keep their own tags, and ids
 * never change, so plays, likes, playlists and downloads all stay attached.
 *
 * Multiple artists:
 *   track.artists  [{ name, id? }, …] main artist first; an `id` links a library artist, no id = a
 *                  credit who isn't in the library (the artist picker offers a Deezer search). Only kept
 *                  when there is more than one, or the only one isn't a library artist.
 *   track.artist   the same list as text ("A, B, C"), for search, sorting and everything that shows text.
 *   track.artistId the first linked artist (else the album's artist).
 *   album.artists  [{ name, id }, …] library artists only (an album belongs to an artist page); a new
 *                  name creates the artist. `album.artistId` = the first one, the album also shows on
 *                  the others' pages (state/views.ts artistInfos).
 *
 * `edited` lists what was changed by hand, so the importer and the Upload page don't put the file's
 * tags back over it (tools/import/src/import.js has a JS copy of `carryEdits`: keep them in step).
 *
 * Only type imports (and the pure songArtists), so tests can load it with node --experimental-strip-types.
 */
import type { Album, Artist, Catalogue, Track } from '../state/library'
import { songArtists } from './songArtists.ts'

export interface Credit {
  name: string
  /** library artist id; absent = not in the library */
  id?: string
}

export type TrackField = 'title' | 'artist' | 'track' | 'disc'
export type AlbumField = 'title' | 'artist' | 'year'

/** Catalogue keys each edited field stands for. */
export const TRACK_KEYS: Record<TrackField, (keyof Track)[]> = {
  title: ['title'],
  artist: ['artist', 'artists', 'artistId'],
  track: ['track'],
  disc: ['disc'],
}
export const ALBUM_KEYS: Record<AlbumField, (keyof Album)[]> = {
  title: ['title'],
  artist: ['artist', 'artists', 'artistId'],
  year: ['year', 'date'],
}

/** Folded key for comparing names (same rule as lib/songArtists.ts nameKey). */
export function foldName(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’‘`´]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** The importer's artist / album id rule (tools/import/src/library.js slug). */
export function slug(s: string): string {
  const ascii = s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  if (ascii) return ascii
  const key = s.normalize('NFKC').trim().toLowerCase()
  if (!key) return 'x'
  let h = 0x811c9dc5
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return `u-${h.toString(16).padStart(8, '0')}`
}

export const creditsText = (list: Credit[]) =>
  list
    .map((a) => a.name.trim())
    .filter(Boolean)
    .join(', ')

/** One entry per artist (same id, or same folded name), empty names dropped. */
export function cleanCredits(list: Credit[]): Credit[] {
  const seen = new Set<string>()
  const out: Credit[] = []
  for (const a of list) {
    const name = a.name.trim()
    if (!name) continue
    const k = a.id ? `#${a.id}` : `?${foldName(name)}`
    if (seen.has(k)) continue
    seen.add(k)
    out.push(a.id ? { name, id: a.id } : { name })
  }
  return out
}

/** The library artist with this name (folded), if any. */
export function findArtistByName(c: Catalogue, name: string): Artist | undefined {
  const k = foldName(name)
  if (!k) return undefined
  return Object.values(c.artists).find((a) => foldName(a.name) === k)
}

/** The library artist for a typed name: an existing one, else a new record (id like the importer's). */
export function ensureArtist(c: Catalogue, name: string, now = new Date().toISOString()): Artist {
  const found = findArtistByName(c, name)
  if (found) return found
  const base = slug(name)
  let id = base
  for (let n = 2; c.artists[id]; n++) id = `${base}-${n}`
  return (c.artists[id] = { id, name: name.trim(), addedAt: now })
}

function mark<F extends string>(edited: string[] | undefined, fields: F[]): string[] | undefined {
  const set = new Set([...(edited ?? []), ...fields])
  return set.size ? [...set].sort() : undefined
}

/** Set a track's artists (list, text and main id). */
function setTrackArtists(t: Track, list: Credit[], fallbackId: string) {
  const clean = cleanCredits(list)
  if (!clean.length) return
  t.artist = creditsText(clean)
  t.artistId = clean.find((a) => a.id)?.id ?? fallbackId
  if (clean.length > 1 || !clean[0].id) t.artists = clean
  else delete t.artists
}

/** The credits a track has now (its own list, else its artist text split as the artist picker does). */
export function trackCredits(t: Track, c: Catalogue): Credit[] {
  const list: Credit[] = songArtists(t, c).map((a) => {
    // a name that is a library artist links that one (not the main artist it was shown under)
    const id = findArtistByName(c, a.name)?.id ?? a.id
    return id ? { name: a.name, id } : { name: a.name }
  })
  // a collab album's combined artist ("A, B", offered last by the picker) isn't one of the credits
  if (list.length > 2 && !t.artists?.length) {
    const last = list[list.length - 1]
    const others = new Set(list.slice(0, -1).flatMap((a) => foldName(a.name).split(' ')))
    if (foldName(last.name).split(' ').every((w) => others.has(w))) list.pop()
  }
  return cleanCredits(list)
}

/** The credits an album has now (library artists). */
export function albumCredits(a: Album, c: Catalogue): Credit[] {
  if (a.artists?.length) return a.artists.filter((x) => x.id).map((x) => ({ name: c.artists[x.id!]?.name ?? x.name, id: x.id }))
  return [{ name: c.artists[a.artistId]?.name ?? a.artist, id: a.artistId }]
}

/* ── Song ──────────────────────────────────────────── */

export interface TrackPatch {
  title?: string
  /** main artist first */
  artists?: Credit[]
  track?: number | null
  disc?: number
}

/** Apply a song edit. Returns the fields that really changed (empty = nothing to save). */
export function applyTrackEdit(c: Catalogue, trackId: string, p: TrackPatch): TrackField[] {
  const t = c.tracks[trackId]
  if (!t) return []
  const changed: TrackField[] = []
  if (p.title != null && p.title.trim() && p.title.trim() !== t.title) {
    t.title = p.title.trim()
    changed.push('title')
  }
  if (p.artists) {
    const before = JSON.stringify([t.artist, t.artistId, t.artists ?? null])
    setTrackArtists(t, p.artists, c.albums[t.albumId]?.artistId ?? t.artistId)
    if (JSON.stringify([t.artist, t.artistId, t.artists ?? null]) !== before) changed.push('artist')
  }
  if (p.track !== undefined && p.track !== t.track) {
    t.track = p.track
    changed.push('track')
  }
  if (p.disc != null && p.disc !== t.disc) {
    t.disc = p.disc
    changed.push('disc')
  }
  if (changed.length) t.edited = mark(t.edited, changed)
  return changed
}

/* ── Album ─────────────────────────────────────────── */

export interface AlbumPatch {
  title?: string
  /** main artist first; names without an id become library artists */
  artists?: Credit[]
  /** null = no year */
  year?: number | null
  /** songs credited to the album's old artist(s) follow the new album artists */
  retagSongs?: boolean
}

export interface AlbumEditResult {
  fields: AlbumField[]
  /** songs whose artists followed the album */
  retagged: string[]
  /** library artists created for new names */
  created: string[]
}

export function applyAlbumEdit(c: Catalogue, albumId: string, p: AlbumPatch, now = new Date().toISOString()): AlbumEditResult {
  const a = c.albums[albumId]
  const res: AlbumEditResult = { fields: [], retagged: [], created: [] }
  if (!a) return res
  if (p.title != null && p.title.trim() && p.title.trim() !== a.title) {
    a.title = p.title.trim()
    res.fields.push('title')
  }
  if (p.year !== undefined && (p.year ?? undefined) !== a.year) {
    if (p.year == null) {
      delete a.year
      delete a.date
    } else {
      a.year = p.year
      // a full release date of another year no longer holds
      if (a.date && !a.date.startsWith(String(p.year))) delete a.date
    }
    res.fields.push('year')
  }
  if (p.artists) {
    const oldText = a.artist
    const oldCredits = albumCredits(a, c)
    const linked: Credit[] = []
    for (const x of cleanCredits(p.artists)) {
      if (x.id && c.artists[x.id]) linked.push({ name: c.artists[x.id].name, id: x.id })
      else {
        const had = findArtistByName(c, x.name)
        const art = had ?? ensureArtist(c, x.name, now)
        if (!had) res.created.push(art.id)
        linked.push({ name: art.name, id: art.id })
      }
    }
    const clean = cleanCredits(linked)
    if (clean.length) {
      const before = JSON.stringify([a.artist, a.artistId, a.artists ?? null])
      a.artist = creditsText(clean)
      a.artistId = clean[0].id!
      if (clean.length > 1) a.artists = clean as { name: string; id: string }[]
      else delete a.artists
      if (JSON.stringify([a.artist, a.artistId, a.artists ?? null]) !== before) {
        res.fields.push('artist')
        if (p.retagSongs) {
          const oldKey = foldName(oldText)
          const oldIds = JSON.stringify(oldCredits.map((x) => x.id ?? foldName(x.name)))
          for (const t of Object.values(c.tracks)) {
            if (t.albumId !== albumId) continue
            const mine = trackCredits(t, c)
            const same = foldName(t.artist) === oldKey || JSON.stringify(mine.map((x) => x.id ?? foldName(x.name))) === oldIds
            if (!same) continue
            setTrackArtists(t, clean, a.artistId)
            t.edited = mark(t.edited, ['artist'])
            res.retagged.push(t.id)
          }
        }
        // the album's other songs pointed at the old album artist as their main artist (the importer's
        // rule): now their own artist when it's a library artist, else the new album artist
        for (const t of Object.values(c.tracks)) {
          if (t.albumId !== albumId || t.edited?.includes('artist') || t.artists?.length) continue
          if (c.artists[t.artistId] && t.artistId !== oldCredits[0]?.id) continue
          const own = trackCredits(t, c)[0]?.id
          t.artistId = own && own !== oldCredits[0]?.id ? own : a.artistId
        }
      }
    }
  }
  if (res.fields.length) a.edited = mark(a.edited, res.fields)
  return res
}

/* ── Importer / Upload: keep what was edited by hand ── */

/**
 * `next` is a track entry rebuilt from the file's tags. Puts back the fields edited in the app (from
 * `prev`, the entry it replaces), and for a new song of an album whose artist was edited in the app,
 * follows the album: same credits when the file says the song is by the album artist, and the album
 * artist as main artist. `tagAlbumArtist`: the file's album artist.
 */
export function carryEdits(prev: Track | undefined, next: Track, album: Album | undefined, tagAlbumArtist: string): Track {
  if (prev?.edited?.length) {
    const rec = next as unknown as Record<string, unknown>
    const old = prev as unknown as Record<string, unknown>
    for (const f of prev.edited as TrackField[])
      for (const k of TRACK_KEYS[f] ?? []) {
        if (old[k] === undefined) delete rec[k]
        else rec[k] = old[k]
      }
    next.edited = [...prev.edited]
  } else if (!prev && album?.edited?.includes('artist')) {
    next.artistId = album.artistId
    if (foldName(next.artist) === foldName(tagAlbumArtist)) {
      next.artist = album.artist
      if (album.artists?.length) next.artists = album.artists.map((x) => ({ ...x }))
    }
  }
  return next
}

/** The album fields a file's tags may set (year / date only when the year wasn't edited in the app). */
export function albumTagPatch(album: Album, tags: { year?: number; date?: string; genre?: string }): Partial<Album> {
  const out: Partial<Album> = { genre: tags.genre ?? album.genre }
  if (!album.edited?.includes('year')) {
    out.year = tags.year ?? album.year
    out.date = tags.date ?? album.date
  }
  return out
}

/* ── Undo ──────────────────────────────────────────── */

function putBack<T extends object>(cur: T, prev: T, keys: (keyof T)[], edited: string[] | undefined) {
  const rec = cur as Record<string, unknown>
  const old = prev as Record<string, unknown>
  for (const k of keys as string[]) {
    if (old[k] === undefined) delete rec[k]
    else rec[k] = structuredClone(old[k])
  }
  if (edited?.length) rec.edited = [...edited]
  else delete rec.edited
}

/** Undo a song edit: the changed fields go back to `prev` (anything else changed meanwhile stays). */
export function restoreTrack(c: Catalogue, prev: Track, fields: TrackField[]) {
  const t = c.tracks[prev.id]
  if (t) putBack(t, prev, fields.flatMap((f) => TRACK_KEYS[f]), prev.edited)
}

/** Undo an album edit, with the songs that followed its artist. */
export function restoreAlbum(c: Catalogue, prev: Album, fields: AlbumField[], prevTracks: Track[]) {
  const a = c.albums[prev.id]
  if (a) putBack(a, prev, fields.flatMap((f) => ALBUM_KEYS[f]), prev.edited)
  if (fields.includes('artist')) for (const t of prevTracks) if (c.tracks[t.id]) putBack(c.tracks[t.id], t, TRACK_KEYS.artist, t.edited)
}
