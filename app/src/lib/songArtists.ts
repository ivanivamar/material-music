/**
 * Songs with several artists (16 Nov 2026). A track keeps one `artistId` (the main artist) and a
 * display string such as "Night Tide, Kiri no Oto feat. Mira Vell". `songArtists()` turns that
 * string into the list of artists, each linked to the library artist with the same name when there
 * is one, so the player bar, Now Playing, song rows and the ⋯ menu can offer each of them.
 *
 * Splitting: on ", " ";" "&" "feat." "ft." "featuring" "vs." " x " "×" "、" and brackets. Names that
 * contain a separator ("Tyler, The Creator", "Earth, Wind & Fire") stay whole when the library has
 * an artist by that name: at each position the longest run of pieces that is a known name wins.
 * An unknown multi-word piece is kept as one name. Names are matched folded (case, accents,
 * apostrophes, width / NFKC), so "Beyonce" finds "Beyoncé".
 *
 * A song whose artists were set in the app (`track.artists`, lib/metaEdit.ts) uses that list as is.
 *
 * Only type imports, so tests can load it with node --experimental-strip-types.
 */
import type { Catalogue, Track } from '../state/library'

export interface SongArtist {
  /** as written in the song's artist string (or the library name for the main artist) */
  name: string
  /** library artist id; absent = not in the library */
  id?: string
}

const SEP = /(\s*(?:,|;|&|×|、|\(|\)|\[|\]|\s(?:feat\.?|ft\.?|featuring|vs\.?|x)\s)\s*)/i

/** Folded key for matching names: lower case, no accents / apostrophes, one space between words. */
export function nameKey(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’‘`´]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

const indexes = new WeakMap<Catalogue, Map<string, string>>()

/** folded artist name → library artist id (first one wins on a clash). */
function nameIndex(c: Catalogue): Map<string, string> {
  let m = indexes.get(c)
  if (!m) {
    m = new Map()
    for (const a of Object.values(c.artists)) {
      const k = nameKey(a.name)
      if (k && !m.has(k)) m.set(k, a.id)
    }
    indexes.set(c, m)
  }
  return m
}

const compounds = new WeakMap<Catalogue, Map<string, boolean>>()

/**
 * A library artist named after several others ("Night Tide, Kiri no Oto": a collab album's album
 * artist became an artist of its own): split into pieces, one of them is a library artist.
 * "Tyler, The Creator" and "Simon & Garfunkel" aren't (no piece is a library artist).
 */
function isCompound(key: string, name: string, c: Catalogue, index: Map<string, string>): boolean {
  let m = compounds.get(c)
  if (!m) compounds.set(c, (m = new Map()))
  let v = m.get(key)
  if (v === undefined) {
    const pieces = name.replace(/[([]\s*(?:feat\.?|ft\.?|featuring)\s+/gi, ', ').split(SEP).filter((_, i) => i % 2 === 0).map(nameKey).filter(Boolean)
    v = pieces.length > 1 && pieces.some((k) => k !== key && index.has(k))
    m.set(key, v)
  }
  return v
}

const cache = new WeakMap<Catalogue, Map<string, SongArtist[]>>()

/** The artists of a song, main artist first. One entry for a single-artist song. */
export function songArtists(t: Pick<Track, 'artist' | 'artistId' | 'artists'>, c: Catalogue): SongArtist[] {
  let byKey = cache.get(c)
  if (!byKey) cache.set(c, (byKey = new Map()))
  const key = `${t.artistId}\u0000${t.artist}${t.artists?.length ? `\u0000${JSON.stringify(t.artists)}` : ''}`
  let out = byKey.get(key)
  if (!out) byKey.set(key, (out = compute(t, c)))
  return out
}

function compute(t: Pick<Track, 'artist' | 'artistId' | 'artists'>, c: Catalogue): SongArtist[] {
  // set in the app (Edit song info): the list as picked, with library names for linked artists
  if (t.artists?.length) {
    const seen = new Set<string>()
    const out: SongArtist[] = []
    for (const a of t.artists) {
      const lib = a.id ? c.artists[a.id] : undefined
      const e: SongArtist = lib ? { name: lib.name, id: lib.id } : { name: a.name }
      const k = e.id ?? `?${nameKey(e.name)}`
      if (!e.name || seen.has(k)) continue
      seen.add(k)
      out.push(e)
    }
    if (out.length) return out
  }
  const index = nameIndex(c)
  const main = c.artists[t.artistId]
  const whole = (t.artist ?? '').trim()
  const one = (): SongArtist[] => [main ? { name: whole || main.name, id: main.id } : { name: whole }]
  if (!whole) return main ? [{ name: main.name, id: main.id }] : []
  // the whole string is one artist (or names the main artist): nothing to split, unless it's a
  // compound artist ("A, B" from a collab album): then its pieces are offered, and it goes last
  const wk = nameKey(whole)
  const wholeId = index.get(wk) ?? (main && nameKey(main.name) === wk ? main.id : undefined)
  if (wholeId && !isCompound(wk, c.artists[wholeId]?.name ?? whole, c, index)) return one()
  /** compound artists met on the way, offered after the others */
  const later: SongArtist[] = []

  // pieces and the separators between them: [p0, s0, p1, s1, p2 …]
  // ("A (feat. B)" / "A feat. B" at the start of a piece: the feat. word goes, the comma splits)
  const raw = whole.replace(/[([]\s*(?:feat\.?|ft\.?|featuring)\s+/gi, ', ').split(SEP)
  const parts: string[] = []
  const seps: string[] = []
  for (let i = 0; i < raw.length; i++) {
    if (i % 2 === 0) parts.push(raw[i])
    else seps.push(raw[i])
  }
  const joined = (a: number, b: number) => {
    let s = parts[a]
    for (let k = a; k < b; k++) s += seps[k] + parts[k + 1]
    return s.trim()
  }

  const found: SongArtist[] = []
  let i = 0
  while (i < parts.length) {
    if (!parts[i].trim()) {
      i++
      continue
    }
    let taken = false
    for (let j = parts.length - 1; j > i; j--) {
      if (!parts[j].trim()) continue // a run never ends on an empty piece ("…Oto)" + "")
      const name = joined(i, j)
      const k = nameKey(name)
      const id = index.get(k)
      if (id && isCompound(k, name, c, index)) {
        later.push({ name: c.artists[id].name, id })
        continue // look for its pieces instead
      }
      if (id) {
        found.push({ name, id })
        i = j + 1
        taken = true
        break
      }
    }
    if (taken) continue
    const name = parts[i].trim()
    const k = nameKey(name)
    if (k) found.push({ name, id: index.get(k) ?? (main && nameKey(main.name) === k ? main.id : undefined) })
    i++
  }

  // one entry per artist
  const seen = new Set<string>()
  const list = found.filter((a) => {
    const k = a.id ?? `?${nameKey(a.name)}`
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
  if (wholeId && !later.some((a) => a.id === wholeId)) later.push({ name: c.artists[wholeId]?.name ?? whole, id: wholeId })
  const compoundIds = new Set(later.map((a) => a.id))
  for (let k = list.length - 1; k >= 0; k--) if (compoundIds.has(list[k].id)) list.splice(k, 1)
  if (list.length <= 1 && !later.length) return one()

  // the main artist first; if no piece matched it, it's the first name spelled another way
  // (not when the main artist is the combined "A, B" one: that goes last, below)
  if (main && !compoundIds.has(main.id)) {
    const at = list.findIndex((a) => a.id === main.id)
    if (at > 0) list.unshift(...list.splice(at, 1))
    else if (at < 0) {
      if (!list[0].id) list[0] = { name: list[0].name, id: main.id }
      else list.unshift({ name: main.name, id: main.id })
    }
  }
  for (const a of later) if (!list.some((b) => b.id === a.id)) list.push(a)
  return list.length > 1 ? list : one()
}

/** Deezer artist search, for an artist who isn't in the library. */
export const deezerArtistSearch = (name: string) => `https://www.deezer.com/search/${encodeURIComponent(name)}/artist`
