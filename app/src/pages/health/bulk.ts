/**
 * Library health bulk fixes and "Check again" (DS HealthPage: "Find all covers", "Look up all" years).
 *
 * The bulk runner walks the albums one at a time with the same lookups and the same save path as the single
 * fixes in the rows (coverCandidates → setAlbumCover, yearSuggestions → setAlbumYear), taking the best match
 * (the first one the lookup returns, as the rows mark it). One album per ~1.1 s keeps MusicBrainz's one
 * request a second. It keeps going if you leave the page; Stop ends it after the album in hand.
 *
 * "Check again" pulls library.json from Drive and re-runs the scan (state/health.ts analyses whatever the
 * catalogue holds, so a fresh catalogue is a fresh check).
 */
import { useSyncExternalStore } from 'react'
import { AuthError } from '../../lib/drive'
import { coverCandidates, setAlbumCover, setAlbumYear, yearSuggestions } from '../../state/health'
import { libraryStore, type Album } from '../../state/library'

export type BulkKind = 'cover' | 'year'

export interface BulkState {
  kind: BulkKind | null
  running: boolean
  total: number
  done: number
  /** saved a cover / year */
  fixed: number
  /** nothing found online */
  missed: number
  /** the lookup or the save failed */
  failed: number
  error: string | null
  /** "Check again" */
  checking: boolean
  checkedAt: number
}

const GAP_MS = 1100

let state: BulkState = { kind: null, running: false, total: 0, done: 0, fixed: 0, missed: 0, failed: 0, error: null, checking: false, checkedAt: Date.now() }
const listeners = new Set<() => void>()
const set = (p: Partial<BulkState>) => {
  state = { ...state, ...p }
  listeners.forEach((l) => l())
}
let stopFlag = false

export const bulkStore = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l)
    return () => listeners.delete(l)
  },
}

export function useBulk(): BulkState {
  return useSyncExternalStore(bulkStore.subscribe, bulkStore.get, bulkStore.get)
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function fixOne(kind: BulkKind, a: Album): Promise<'fixed' | 'missed'> {
  if (kind === 'cover') {
    const cands = await coverCandidates(a)
    if (!cands.length) return 'missed'
    await setAlbumCover(a.id, cands[0].full)
    return 'fixed'
  }
  const years = await yearSuggestions(a)
  if (!years.length) return 'missed'
  await setAlbumYear(a.id, years[0].year)
  return 'fixed'
}

/** Find covers / years for these albums, best match each. */
export async function runBulk(kind: BulkKind, albums: Album[]): Promise<void> {
  if (state.running || !albums.length) return
  stopFlag = false
  set({ kind, running: true, total: albums.length, done: 0, fixed: 0, missed: 0, failed: 0, error: null })
  for (const a of albums) {
    if (stopFlag) break
    const started = Date.now()
    try {
      const r = await fixOne(kind, a)
      set(r === 'fixed' ? { fixed: state.fixed + 1 } : { missed: state.missed + 1 })
    } catch (e) {
      if (e instanceof AuthError) {
        set({ error: 'Your sign-in ran out. Sign in again, then run it again.', failed: state.failed + 1, done: state.done + 1 })
        break
      }
      set({ failed: state.failed + 1 })
    }
    set({ done: state.done + 1 })
    const left = GAP_MS - (Date.now() - started)
    if (left > 0 && !stopFlag) await wait(left)
  }
  set({ running: false })
}

export function stopBulk() {
  stopFlag = true
}

export function clearBulk() {
  if (!state.running) set({ kind: null })
}

/** Catch up with the cloud library and re-run the scan. */
export async function checkAgain(): Promise<void> {
  if (state.checking) return
  set({ checking: true })
  try {
    await libraryStore.sync({ force: true })
  } catch {
    /* offline / signed out: the library store shows its own notice; the scan runs on what is cached */
  } finally {
    set({ checking: false, checkedAt: Date.now() })
  }
}
