/**
 * Deezer related artists for the radio (step 26), through the site's Deezer proxy
 * (`/api/deezer/related` on Firebase; the Android app calls https://material-music-app.web.app).
 *
 * Only artists that are in the library are kept (matched by Deezer id, else by folded name), most
 * related first. Cached in IndexedDB `kv.related` for 30 days, fetched lazily when a radio needs an
 * artist (and for the Radio for you seeds in the background) through a small queue, ~1 request a
 * second. Offline / no proxy (local dev) → nothing, and the radio falls back to genres only.
 */
import { useSyncExternalStore } from 'react'
import { idbGet, idbSet } from './idb'
import { isNative } from '../native/bridge'
import { foldKey } from '../dj/engine'
import type { Catalogue } from '../state/library'
import { onAccountReset } from '../state/session'
import { apiHeaders } from '../sync/apiAuth'

const API_BASE: string = isNative ? ((import.meta.env.VITE_MATERIAL_MUSIC_API as string | undefined) ?? 'https://material-music-app.web.app/') : import.meta.env.BASE_URL
const KEY = 'related'
const TTL = 30 * 86_400_000
const GAP_MS = 1000

interface Entry {
  at: number
  /** Deezer's related artists (id, name), most related first */
  artists: { id: number; name: string }[]
}

let cache: Record<string, Entry> = {}
let loaded: Promise<void> | null = null
let version = 0
const listeners = new Set<() => void>()
const bump = () => {
  version++
  listeners.forEach((l) => l())
}

function load() {
  loaded ??= idbGet<Record<string, Entry>>('kv', KEY)
    .then((rec) => {
      if (rec && typeof rec === 'object') cache = { ...rec, ...cache }
      bump()
    })
    .catch(() => {})
  return loaded
}

let saveTimer = 0
function save() {
  window.clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => void idbSet('kv', KEY, cache), 500)
}

/* ── Queue ──────────────────────────────────────────── */

const queue: { artistId: string; name: string; deezerId?: number; titles: string[]; done: (ok: boolean) => void }[] = []
const queued = new Map<string, Promise<boolean>>()
let running = false
let lastAt = 0

async function pump() {
  if (running) return
  running = true
  try {
    while (queue.length) {
      const job = queue.shift()!
      const wait = lastAt + GAP_MS - Date.now()
      if (wait > 0) await new Promise((r) => setTimeout(r, wait))
      lastAt = Date.now()
      let ok = false
      try {
        const q = new URLSearchParams()
        if (job.deezerId) q.set('id', String(job.deezerId))
        else {
          q.set('name', job.name)
          for (const t of job.titles.slice(0, 40)) q.append('a', t)
        }
        const res = await fetch(`${API_BASE}api/deezer/related?${q}`, { headers: await apiHeaders() })
        if (res.ok && (res.headers.get('content-type') ?? '').includes('application/json')) {
          const j = (await res.json()) as { found?: boolean; artists?: { id: number; name: string }[] }
          cache[job.artistId] = { at: Date.now(), artists: j.found && Array.isArray(j.artists) ? j.artists.slice(0, 60) : [] }
          save()
          bump()
          ok = true
        }
      } catch {
        /* offline / no proxy */
      }
      job.done(ok)
    }
  } finally {
    running = false
  }
}

/* ── Public ─────────────────────────────────────────── */

const fresh = (e: Entry | undefined) => !!e && Date.now() - e.at < TTL

/** Make sure the related artists of `artistId` are (being) fetched. Resolves true once cached. */
export function requestRelated(c: Catalogue, artistId: string): Promise<boolean> {
  void load()
  if (fresh(cache[artistId])) return Promise.resolve(true)
  const hit = queued.get(artistId)
  if (hit) return hit
  const a = c.artists[artistId]
  if (!a || (typeof navigator !== 'undefined' && !navigator.onLine)) return Promise.resolve(false)
  const titles = Object.values(c.albums)
    .filter((al) => al.artistId === artistId)
    .map((al) => al.title)
  const p = loaded!.then(
    () =>
      fresh(cache[artistId])
        ? true
        : new Promise<boolean>((done) => {
            queue.push({ artistId, name: a.name, deezerId: a.deezerId, titles, done })
            void pump()
          }),
  )
  queued.set(artistId, p)
  void p.finally(() => queued.delete(artistId))
  return p
}

const matchMemo = new WeakMap<Catalogue, { byDeezer: Map<number, string>; byName: Map<string, string> }>()
function matcher(c: Catalogue) {
  let m = matchMemo.get(c)
  if (!m) {
    const byDeezer = new Map<number, string>()
    const byName = new Map<string, string>()
    for (const a of Object.values(c.artists)) {
      if (a.deezerId) byDeezer.set(a.deezerId, a.id)
      byName.set(foldKey(a.name), a.id)
    }
    matchMemo.set(c, (m = { byDeezer, byName }))
  }
  return m
}

/** Library artists related to `artistId` (most related first); null = not known (yet). */
export function relatedOf(c: Catalogue, artistId: string): string[] | null {
  const e = cache[artistId]
  if (!e) return null
  const m = matcher(c)
  const out: string[] = []
  for (const a of e.artists) {
    const id = m.byDeezer.get(a.id) ?? m.byName.get(foldKey(a.name))
    if (id && id !== artistId && !out.includes(id)) out.push(id)
  }
  return out
}

/** Deezer's related artists of a library artist as fetched (including ones not in the library); null = not known. */
export function relatedRaw(artistId: string): { id: number; name: string }[] | null {
  return cache[artistId]?.artists ?? null
}

/** Is this Deezer artist in the library (by Deezer id, else by folded name)? */
export function inLibrary(c: Catalogue, a: { id: number; name: string }): boolean {
  const m = matcher(c)
  return m.byDeezer.has(a.id) || m.byName.has(foldKey(a.name))
}

/** Wait until the related-artist cache is read from IndexedDB. */
export const relatedLoaded = () => load()

/** New Releases → Discover: a Deezer artist's releases of the last `days` (through the proxy). */
export interface DzReleases {
  id: number
  name: string
  picture: string | null
  releases: { id: number; t: string; type: 'album' | 'ep' | 'single' | 'compile'; date: string; cover: string | null }[]
  titles: string[]
}
export async function fetchDzReleases(id: number, days = 183): Promise<DzReleases | null> {
  const res = await fetch(`${API_BASE}api/deezer/releases?id=${id}&days=${days}`, { headers: await apiHeaders() })
  if (!res.ok || !(res.headers.get('content-type') ?? '').includes('application/json')) throw new Error(`proxy ${res.status}`)
  const j = (await res.json()) as { found?: boolean } & Partial<DzReleases>
  if (!j.found || !j.id) return null
  return { id: j.id, name: j.name ?? '', picture: j.picture ?? null, releases: Array.isArray(j.releases) ? j.releases : [], titles: Array.isArray(j.titles) ? j.titles : [] }
}

/** A picture of Deezer's as bytes, through the proxy: shown straight from Deezer its colours can't be read. */
export async function fetchDzImage(url: string): Promise<Blob | null> {
  const res = await fetch(`${API_BASE}api/deezer/image?${new URLSearchParams({ url })}`, { headers: await apiHeaders() })
  return res.ok && (res.headers.get('content-type') ?? '').startsWith('image/') ? res.blob() : null
}

/** Concerts → Add a show: artists on Deezer by name, for the ones not in the library. */
export interface DzArtistHit {
  id: number
  name: string
  picture: string | null
}
export async function searchDzArtists(q: string, signal?: AbortSignal): Promise<DzArtistHit[]> {
  const res = await fetch(`${API_BASE}api/deezer/search?${new URLSearchParams({ q })}`, { headers: await apiHeaders(), signal })
  if (!res.ok || !(res.headers.get('content-type') ?? '').includes('application/json')) throw new Error(`proxy ${res.status}`)
  const j = (await res.json()) as { artists?: DzArtistHit[] }
  return Array.isArray(j.artists) ? j.artists : []
}

/** New Releases → Out now: a release's tracks on Deezer with their 30 s preview URLs (p). */
export interface DzPreviewTrack {
  t: string
  d: number | null
  p: string | null
}
export interface DzPreviews {
  id: number
  link: string | null
  tracks: DzPreviewTrack[]
}

/** Preview URLs are signed and expire, so they are only kept in memory for a few minutes. */
const PREVIEW_TTL = 10 * 60_000
const previewMemo = new Map<string, { at: number; p: Promise<DzPreviews | null> }>()

export function fetchDzPreviews(key: string, q: { artists: string[]; dz: number[]; title: string; date: string; n: number; type: string }): Promise<DzPreviews | null> {
  const hit = previewMemo.get(key)
  if (hit && Date.now() - hit.at < PREVIEW_TTL) return hit.p
  const params = new URLSearchParams()
  for (const a of q.artists) params.append('artist', a)
  for (const id of q.dz) params.append('dz', String(id))
  params.set('title', q.title)
  if (q.date) params.set('date', q.date)
  if (q.n) params.set('n', String(q.n))
  params.set('type', q.type)
  const p = apiHeaders()
    .then((headers) => fetch(`${API_BASE}api/deezer/previews?${params}`, { headers }))
    .then(async (res) => {
      if (!res.ok || !(res.headers.get('content-type') ?? '').includes('application/json')) throw new Error(`proxy ${res.status}`)
      const j = (await res.json()) as { found?: boolean } & Partial<DzPreviews>
      if (!j.found || !j.id || !Array.isArray(j.tracks)) return null
      return { id: j.id, link: j.link ?? null, tracks: j.tracks }
    })
  previewMemo.set(key, { at: Date.now(), p })
  // a failure (offline, proxy down) is not remembered: the next ask tries again
  p.catch(() => {
    if (previewMemo.get(key)?.p === p) previewMemo.delete(key)
  })
  return p
}

/* ── Discovery mix (Nov 2026) ───────────────────────── */

/** A Deezer song with its preview: id, title, duration, preview URL, rank; album and artist. */
export interface DzTopTrack {
  id: number
  t: string
  d: number | null
  p: string | null
  al: { id: number; t: string; c: string | null }
  ar: { id: number; n: string }
  link: string | null
}

/**
 * An artist's most popular songs on Deezer (up to `limit`, with previews), by Deezer id, else looked
 * up by name + album titles (like the radio's related artists). null = artist not found.
 */
export async function fetchDzTop(q: { id?: number; name?: string; titles?: string[]; limit?: number }): Promise<{ id: number; name: string; tracks: DzTopTrack[] } | null> {
  const params = new URLSearchParams()
  if (q.id) params.set('id', String(q.id))
  else {
    params.set('name', q.name ?? '')
    for (const t of (q.titles ?? []).slice(0, 40)) params.append('a', t)
  }
  params.set('limit', String(q.limit ?? 40))
  const res = await fetch(`${API_BASE}api/deezer/top?${params}`, { headers: await apiHeaders() })
  if (!res.ok || !(res.headers.get('content-type') ?? '').includes('application/json')) throw new Error(`proxy ${res.status}`)
  const j = (await res.json()) as { found?: boolean; id?: number; name?: string; tracks?: DzTopTrack[] }
  if (!j.found || !j.id) return null
  return { id: j.id, name: j.name ?? '', tracks: Array.isArray(j.tracks) ? j.tracks : [] }
}

/* ── Artists who aren't in the library (28 Dec 2026) ── */

export type DzKind = 'album' | 'ep' | 'single' | 'compile'
export interface DzDisc {
  id: number
  name: string
  picture: string | null
  albums: { id: number; t: string; type: DzKind; date: string; cover: string | null }[]
}
export interface DzAlbumFull {
  id: number
  t: string
  type: DzKind
  date: string
  cover: string | null
  artist: { id: number; name: string }
  link: string | null
  tracks: DzTopTrack[]
}
export interface DzFound {
  artists: DzArtistHit[]
  albums: { id: number; t: string; type: DzKind; cover: string | null; ar: { id: number; n: string } }[]
  tracks: DzTopTrack[]
}
async function ask<T>(what: string, q: Record<string, string>, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${API_BASE}api/deezer/${what}?${new URLSearchParams(q)}`, { headers: await apiHeaders(), signal })
  if (!res.ok || !(res.headers.get('content-type') ?? '').includes('application/json')) throw new Error(`proxy ${res.status}`)
  return (await res.json()) as T
}
const found = <T,>(j: T & { found?: boolean }): T | null => (j.found ? j : null)
export const fetchDzDiscography = (id: number) => ask<DzDisc & { found?: boolean }>('discography', { id: String(id) }).then(found)
export const fetchDzAlbum = (id: number) => ask<DzAlbumFull & { found?: boolean }>('album', { id: String(id) }).then(found)
export const fetchDzSimilar = (id: number) => ask<{ artists?: DzArtistHit[] }>('related', { id: String(id), pics: '1' }).then((j) => j.artists ?? [])
export const findOnDeezer = (q: string, signal?: AbortSignal) => ask<DzFound>('find', { q }, signal)

/** The library's artist for a Deezer one (by Deezer id, else by folded name). */
export function libraryArtistOf(c: Catalogue, a: { id: number; name: string }): string | null {
  const m = matcher(c)
  return m.byDeezer.get(a.id) ?? m.byName.get(foldKey(a.name)) ?? null
}

/** Fresh preview URLs (they expire) for up to 40 Deezer songs. */
export async function fetchDzTracks(ids: number[]): Promise<{ id: number; p: string | null }[]> {
  if (!ids.length) return []
  const params = new URLSearchParams()
  for (const id of ids.slice(0, 40)) params.append('id', String(id))
  const res = await fetch(`${API_BASE}api/deezer/tracks?${params}`, { headers: await apiHeaders() })
  if (!res.ok || !(res.headers.get('content-type') ?? '').includes('application/json')) throw new Error(`proxy ${res.status}`)
  const j = (await res.json()) as { tracks?: { id: number; p: string | null }[] }
  return Array.isArray(j.tracks) ? j.tracks : []
}

/** Re-render when related artists arrive. */
export function useRelatedVersion(): number {
  return useSyncExternalStore(
    (l) => {
      void load()
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => version,
    () => version,
  )
}

onAccountReset(() => {
  cache = {}
  queue.length = 0
  bump()
})

/** Library artists whose cached related artists include Deezer artist `dz`, most related first. */
export function listersOf(dz: number): string[] {
  const out: { id: string; at: number }[] = []
  for (const [artistId, e] of Object.entries(cache)) {
    const i = e.artists.findIndex((a) => a.id === dz)
    if (i >= 0) out.push({ id: artistId, at: i })
  }
  return out.sort((a, b) => a.at - b.at).map((x) => x.id)
}
