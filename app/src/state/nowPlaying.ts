/**
 * Player UI state (Sonnar shell):
 * - `open`: the full player (desktop: slides up inside the content card above the bar; phone: over the screen)
 * - `tab`: the full player's panel tab (Up next / Lyrics / Related)
 * - `panel`: the floating popup above the bar's right corner (Up next / Lyrics, or Ask Sonnar)
 * - `devices`: the device picker (desktop popover by the bar's speaker button; phone sheet)
 * - `sheet`: on the phone, the full player's tab sheet is pulled up
 * - `account`: the account menu (desktop popover; phone bottom sheet)
 * - `ask`: on the phone, the Ask Sonnar sheet
 *
 * Opening the full player pushes a history entry (same hash, `history.state.pelagicNp`) so the browser /
 * mouse Back button closes it instead of leaving the page.
 */
import { useSyncExternalStore } from 'react'
import { go } from '../shell/routes'
import { onAccountReset } from './session'

export type NpView = 'np' | 'lyrics'
export type NpTab = 'queue' | 'lyrics' | 'related'
export type NpPanel = 'queue' | 'lyrics' | 'ask'

export interface NowPlayingUi {
  open: boolean
  tab: NpTab
  panel: NpPanel | null
  devices: boolean
  sheet: boolean
  account: boolean
  ask: boolean
  /** compat: the full player shows lyrics */
  view: NpView
  /** compat: the Up next popup is open */
  queue: boolean
}

const derive = (s: Omit<NowPlayingUi, 'view' | 'queue'>): NowPlayingUi => ({ ...s, view: s.tab === 'lyrics' ? 'lyrics' : 'np', queue: s.panel === 'queue' })

let state: NowPlayingUi = derive({ open: false, tab: 'queue', panel: null, devices: false, sheet: false, account: false, ask: false })
const listeners = new Set<() => void>()
function set(patch: Partial<Omit<NowPlayingUi, 'view' | 'queue'>>) {
  state = derive({ ...state, ...patch })
  listeners.forEach((l) => l())
}

const MARK = 'pelagicNp'
const hasEntry = () => !!(window.history.state as Record<string, unknown> | null)?.[MARK]
/** href to visit once our history entry has been popped (link clicked inside the player). */
let pendingHref: string | null = null

// A reload keeps history.state: drop a stale marker so Back isn't swallowed.
if (hasEntry()) window.history.replaceState(null, '')

window.addEventListener('popstate', () => {
  if (state.open && !hasEntry()) set({ open: false, sheet: false })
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
  /** Open the full player (optionally on lyrics). */
  open(view?: NpView) {
    if (!state.open && !hasEntry()) window.history.pushState({ ...(window.history.state ?? {}), [MARK]: true }, '')
    set({ open: true, panel: state.panel === 'ask' ? 'ask' : null, ...(view ? { tab: view === 'lyrics' ? 'lyrics' : 'queue', sheet: view === 'lyrics' } : {}) })
  },
  close() {
    if (!state.open) return
    if (hasEntry()) window.history.back() // popstate closes
    else set({ open: false, sheet: false })
  },
  toggleOpen() {
    if (state.open) nowPlayingStore.close()
    else nowPlayingStore.open()
  },
  /** Close the player and go to an in-app href (album / artist links inside it). */
  closeAndGo(href: string) {
    set({ panel: null, devices: false })
    if (state.open && hasEntry()) {
      pendingHref = href
      window.history.back()
    } else {
      set({ open: false, sheet: false })
      go(href)
    }
  },
  setTab(tab: NpTab) {
    set({ tab })
  },
  setView(view: NpView) {
    set({ tab: view === 'lyrics' ? 'lyrics' : 'queue' })
  },
  /** phone: pull the full player's tab sheet up (or down) */
  setSheet(sheet: boolean, tab?: NpTab) {
    set({ sheet, ...(tab ? { tab } : {}) })
  },
  /**
   * The bar's Up next / Lyrics / Ask buttons. Queue and lyrics open the popup over the page; with the full
   * player open they switch its tab instead. Ask always opens its popup (and closes the full player).
   */
  togglePanel(k: NpPanel) {
    if (k === 'ask') {
      if (state.open && state.panel !== 'ask') nowPlayingStore.close()
      set({ panel: state.panel === 'ask' ? null : 'ask', devices: false })
      return
    }
    if (state.open) set({ tab: k })
    else set({ panel: state.panel === k ? null : k, devices: false })
  },
  closePanel() {
    if (state.panel) set({ panel: null })
  },
  toggleLyrics() {
    nowPlayingStore.togglePanel('lyrics')
  },
  toggleQueue() {
    nowPlayingStore.togglePanel('queue')
  },
  closeQueue() {
    if (state.panel === 'queue' || state.panel === 'lyrics') set({ panel: null })
  },
  setDevices(devices: boolean) {
    set({ devices, ...(devices ? { account: false } : {}) })
  },
  setAccount(account: boolean) {
    set({ account, ...(account ? { devices: false } : {}) })
  },
  /** phone: the Ask Sonnar sheet */
  setAsk(ask: boolean) {
    set({ ask, ...(ask ? { sheet: false } : {}) })
    if (ask && state.open) nowPlayingStore.close()
  },
  /** Nothing to show (queue cleared, signed out): close without touching history beyond our entry. */
  reset() {
    if (state.open && hasEntry()) window.history.back()
    set({ open: false, sheet: false, panel: state.panel === 'ask' ? 'ask' : null, devices: false })
  },
}

onAccountReset(() => {
  if (hasEntry()) window.history.replaceState(null, '')
  pendingHref = null
  set({ open: false, tab: 'queue', panel: null, devices: false, sheet: false, account: false, ask: false })
})

export function useNowPlayingUi(): NowPlayingUi {
  return useSyncExternalStore(nowPlayingStore.subscribe, nowPlayingStore.get, nowPlayingStore.get)
}
