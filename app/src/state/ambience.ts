/**
 * Page ambience (DS sn-ambience): pages that belong to one cover (an album, a playlist, the lead of Home,
 * a search's top result) put a blurred, saturated copy of it behind the top of the page. The page sets it with
 * useAmbience(url); the shell draws it as the first layer of the scrolling page. Working views set nothing.
 */
import { useEffect, useSyncExternalStore } from 'react'

let current: string | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function useAmbience(url: string | null | undefined) {
  useEffect(() => {
    current = url ?? null
    emit()
    return () => {
      if (current === (url ?? null)) {
        current = null
        emit()
      }
    }
  }, [url])
}

export function useAmbienceUrl(): string | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => current,
    () => null,
  )
}
