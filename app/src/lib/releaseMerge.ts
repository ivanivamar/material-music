/**
 * New Releases: how one artist's stored list changes when a check comes back. Pure (tests/release-merge.test.ts).
 *
 * MusicBrainz is the reference. Deezer is only the backup for artists MusicBrainz didn't answer for; its
 * releases get the id `dz:<album id>` and give way to the MusicBrainz one as soon as that shows up
 * (`moved` says which ids changed, so marks / reminders / links follow).
 */
import type { Rel } from '../state/releases'
import type { RelType } from './musicbrainz'

export const DZ_PREFIX = 'dz:'
export const isDzRel = (id: string) => id.startsWith(DZ_PREFIX)
export const dzAlbumUrl = (id: string) => `https://www.deezer.com/album/${id.slice(DZ_PREFIX.length)}`

/** Any script, full-width → normal, no brackets / "- Single" / feat. / spacing / punctuation. */
export const titleKey = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]|【.*?】/g, '')
    .replace(/\s+[-–—]\s+(single|ep)$/, '')
    .replace(/\s+(feat\.?|ft\.?|featuring)\s.*$/, '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, '')

/** Days between two dates; a month- or year-only date compares only that far (0 or null). */
function gap(a: string, b: string): number | null {
  const n = Math.min(a.length, b.length)
  if (n < 10) return n >= 4 && a.slice(0, n) === b.slice(0, n) ? 0 : null
  const d = Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000
  return Number.isFinite(d) ? d : null
}

/** Reissues only pair with reissues: "X (Deluxe)" isn't "X". */
const sameTitle = (a: Rel, b: Rel) => {
  const k = titleKey(a.t)
  return k !== '' && k === titleKey(b.t) && !!a.re === !!b.re
}

/**
 * The release in `pool` that is the same as `r`: same title within a week, else (titles in another
 * script: romaji vs Japanese) the only one of the same type out on that exact day.
 */
export function sameReleaseIn(r: Rel, pool: Rel[]): Rel | null {
  const near = pool.filter((x) => (gap(x.date, r.date) ?? 99) <= 7)
  const byTitle = near.find((x) => sameTitle(x, r))
  if (byTitle) return byTitle
  if (r.date.length < 10) return null
  const latin = (s: string) => /^[\p{Script=Latin}\p{N}\p{P}\p{S}\p{Z}\p{M}]*$/u.test(s)
  const day = near.filter((x) => x.date === r.date && x.type === r.type && latin(x.t) !== latin(r.t))
  return day.length === 1 ? day[0] : null
}

export interface Merged {
  rel: Rel[]
  /** Deezer id → the MusicBrainz id that replaces it */
  moved: [string, string][]
}

/**
 * MusicBrainz answered. `full`: with everything the artist has, so what's missing is gone. Otherwise it's
 * a search, whose index can lag behind: releases already known stay.
 */
export function mergeMb(prev: Rel[], fresh: Rel[], full: boolean): Merged {
  const before = new Map(prev.map((r) => [r.id, r]))
  const moved: [string, string][] = []
  const rel = fresh.map((r) => {
    const old = before.get(r.id)
    return old ? { ...r, found: old.found } : r
  })
  const ids = new Set(rel.map((r) => r.id))
  for (const old of prev) {
    if (ids.has(old.id)) continue
    if (isDzRel(old.id)) {
      const mb = sameReleaseIn(old, rel.filter((r) => !isDzRel(r.id)))
      if (mb) {
        moved.push([old.id, mb.id])
        const i = rel.indexOf(mb)
        if (i >= 0 && old.found < mb.found) rel[i] = { ...mb, found: old.found }
      } else rel.push(old)
    } else if (!full) rel.push(old)
  }
  return { rel, moved }
}

/** Deezer answered instead: keep everything known, add what isn't there yet (`others`: releases listed under other artists). */
export function mergeDz(prev: Rel[], fresh: Rel[], others: Rel[] = []): Merged {
  const rel = [...prev]
  for (const r of fresh) if (!rel.some((x) => x.id === r.id) && !sameReleaseIn(r, rel) && !sameReleaseIn(r, others)) rel.push(r)
  return { rel, moved: [] }
}

const REISSUE = /\b(remaster(ed)?|anniversary|deluxe|expanded|reissue|re-issue|special edition|collector'?s edition|redux)\b/i
const LIVE = /[([]live\b|\blive (at|in|from)\b/i

export function fromDeezer(d: { id: number; t: string; type: string; date: string; cover: string | null }, artist: string, now: number): Rel {
  const re = REISSUE.test(d.t)
  const type: RelType = LIVE.test(d.t) ? 'live' : re || d.type === 'compile' ? 'other' : d.type === 'ep' || d.type === 'single' ? d.type : 'album'
  return { id: `${DZ_PREFIX}${d.id}`, t: d.t, a: artist, type, date: d.date, found: now, ...(re ? { re: 1 as const } : {}), ...(d.cover ? { c: d.cover } : {}) }
}

/** Move what's stored under a replaced id to the new one (the new id's own entry wins). */
export function moveKeys<T>(o: Record<string, T>, moved: [string, string][]): Record<string, T> {
  if (!moved.some(([from]) => from in o)) return o
  const out = { ...o }
  for (const [from, to] of moved)
    if (from in out) {
      if (!(to in out)) out[to] = out[from]
      delete out[from]
    }
  return out
}
