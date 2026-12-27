/**
 * What is open around the player:
 * - `open`: the full-screen player (phone only)
 * - `panel`: the popup over the player: Up next, Lyrics, Play on or the DJ (phone: a sheet)
 * - `account`: the account menu (desktop popup, phone sheet)
 *
 * Opening the full player pushes a history entry (same hash, `history.state.materialMusicNp`) so the browser /
 * phone Back button closes it instead of leaving the page.
 */
import { useSyncExternalStore } from 'react'
import { go } from '../shell/routes'
import { onAccountReset } from './session'

export type NpPanel = 'queue' | 'lyrics' | 'devices' | 'dj'

export interface NowPlayingUi {
  open: boolean
  panel: NpPanel | null
  account: boolean
}

const CLOSED: NowPlayingUi = { open: false, panel: null, account: false }
let state = CLOSED
const listeners = new Set<() => void>()
function set(patch: Partial<NowPlayingUi>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

const MARK = 'materialMusicNp'
const hasEntry = () => !!(window.history.state as Record<string, unknown> | null)?.[MARK]
/** href to visit once our history entry has been popped (link clicked inside the player). */
let pendingHref: string | null = null

// A reload keeps history.state: drop a stale marker so Back isn't swallowed.
if (hasEntry()) window.history.replaceState(null, '')

window.addEventListener('popstate', () => {
  if (state.open && !hasEntry()) set({ open: false, panel: null })
  if (pendingHref) {
    const to = pendingHref
    pendingHref = null
    go(to)
  }
})

export const nowPlayingStore = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l)
    return () => listeners.delete(l)
  },
  /** The full-screen player (phone). */
  open() {
    if (!state.open && !hasEntry()) window.history.pushState({ ...(window.history.state ?? {}), [MARK]: true }, '')
    set({ open: true, panel: null, account: false })
  },
  close() {
    if (!state.open) return
    if (hasEntry()) window.history.back() // popstate closes
    else set({ open: false, panel: null })
  },
  /** Close the player and its popups and go to an in-app href (album / artist links inside it). */
  closeAndGo(href: string) {
    set({ panel: null })
    if (state.open && hasEntry()) {
      pendingHref = href
      window.history.back()
    } else {
      set({ open: false })
      go(href)
    }
  },
  setPanel(panel: NpPanel | null) {
    set({ panel, ...(panel ? { account: false } : {}) })
  },
  togglePanel(k: NpPanel) {
    nowPlayingStore.setPanel(state.panel === k ? null : k)
  },
  closePanel() {
    if (state.panel) set({ panel: null })
  },
  setAccount(account: boolean) {
    set({ account, ...(account ? { panel: null } : {}) })
  },
  /** Nothing to show (queue cleared, signed out): close without touching history beyond our entry. */
  reset() {
    if (state.open && hasEntry()) window.history.back()
    set({ open: false, panel: null })
  },
}

onAccountReset(() => {
  if (hasEntry()) window.history.replaceState(null, '')
  pendingHref = null
  set(CLOSED)
})

export function useNowPlayingUi(): NowPlayingUi {
  return useSyncExternalStore(nowPlayingStore.subscribe, nowPlayingStore.get, nowPlayingStore.get)
}
