/**
 * Ask Sonnar UI state: which view the panel shows (start, thinking, chat, the DJ on air, DJ settings).
 * The panel itself is the desktop popup (nowPlaying panel = 'ask') or the phone sheet (nowPlaying ask).
 */
import { useSyncExternalStore } from 'react'
import { nowPlayingStore } from '../state/nowPlaying'
import { PHONE_QUERY } from '../state/viewport'

export type AskMode = 'start' | 'thinking' | 'chat' | 'dj' | 'djsettings'

export interface AskState {
  mode: AskMode
}

let state: AskState = { mode: 'start' }
const listeners = new Set<() => void>()
function set(patch: Partial<AskState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

const phone = () => window.matchMedia(PHONE_QUERY).matches

export const askStore = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l)
    return () => listeners.delete(l)
  },
  setMode(mode: AskMode) {
    set({ mode })
  },
  /** Open Ask Sonnar (the popup on desktop, the sheet on the phone). */
  open(mode?: AskMode) {
    if (mode) set({ mode })
    if (phone()) nowPlayingStore.setAsk(true)
    else if (nowPlayingStore.get().panel !== 'ask') nowPlayingStore.togglePanel('ask')
  },
  close() {
    if (phone()) nowPlayingStore.setAsk(false)
    else nowPlayingStore.closePanel()
  },
  /** Start DJ / Talk to the DJ: Ask Sonnar on its DJ part */
  openDj() {
    askStore.open()
  },
}

export function useAsk(): AskState {
  return useSyncExternalStore(askStore.subscribe, askStore.get, askStore.get)
}
