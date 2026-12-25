/**
 * Artist descriptions for About (lib/wikipedia.ts), kept in IndexedDB `kv.bios` so they open at once
 * and work offline: 90 days, or 7 when nothing was found. Looked up again when the artist gets a new id.
 */
import { idbGet, idbSet } from '../lib/idb'
import { SPECIAL_ARTISTS } from '../lib/musicbrainz'
import { fetchBio, type Bio } from '../lib/wikipedia'
import type { Artist } from './library'
import { onAccountReset } from './session'

const KEY = 'bios'
const DAY = 86_400_000

interface Entry {
  at: number
  /** the ids it was looked up with */
  ids: string
  bio: Bio | null
}

let cache: Record<string, Entry> = {}
let loaded: Promise<void> | null = null
const load = () =>
  (loaded ??= idbGet<Record<string, Entry>>('kv', KEY).then((rec) => {
    if (rec && typeof rec === 'object') cache = { ...rec, ...cache }
  }))

/** Throws only when there's nothing saved and the sites can't be reached. */
export async function artistBio(artist: Artist, resolvedMbid?: string | null): Promise<{ bio: Bio | null }> {
  await load()
  const mbid = artist.mbid ?? resolvedMbid ?? null
  if (mbid && SPECIAL_ARTISTS.has(mbid)) return { bio: null }
  const ids = `${mbid ?? ''}|${artist.deezerId ?? ''}`
  const hit = cache[artist.id]
  if (hit?.ids === ids && Date.now() - hit.at < (hit.bio ? 90 : 7) * DAY) return { bio: hit.bio }
  const mine = cache
  try {
    const bio = await fetchBio({ mbid, deezerId: artist.deezerId })
    // signed out meanwhile: don't write into the next account's cache
    if (mine === cache) {
      cache[artist.id] = { at: Date.now(), ids, bio }
      void idbSet('kv', KEY, cache)
    }
    return { bio }
  } catch (e) {
    if (hit?.bio && hit.ids === ids) return { bio: hit.bio }
    throw e
  }
}

onAccountReset(() => {
  cache = {}
  loaded = Promise.resolve()
  void idbSet('kv', KEY, {})
})
