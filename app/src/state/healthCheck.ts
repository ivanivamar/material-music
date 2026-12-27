/** Library health's "Check again": pulls the library from the cloud, and the scan (state/health.ts) reads what came. */
import { useSyncExternalStore } from 'react'
import { libraryStore } from './library'

let state = { checking: false, checkedAt: Date.now() }
const listeners = new Set<() => void>()
const set = (p: Partial<typeof state>) => {
  state = { ...state, ...p }
  listeners.forEach((l) => l())
}
const get = () => state
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
export const useHealthCheck = () => useSyncExternalStore(subscribe, get, get)

/** False when it was already checking, or the cloud couldn't be reached. */
export async function checkAgain(): Promise<boolean> {
  if (state.checking) return false
  set({ checking: true })
  try {
    await libraryStore.sync({ force: true })
    const failed = !!libraryStore.get().error
    set(failed ? { checking: false } : { checking: false, checkedAt: Date.now() })
    return !failed
  } catch {
    set({ checking: false })
    return false
  }
}
