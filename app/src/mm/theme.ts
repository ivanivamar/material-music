/** Dark or light: the setting, or the system's. On <html> as a class (the design) and data-theme (older screens). */
import { useEffect, useSyncExternalStore } from 'react'
import { settingsStore, useSettings } from '../state/settings'

const mq = window.matchMedia('(prefers-color-scheme: light)')
const sub = (l: () => void) => {
  mq.addEventListener('change', l)
  return () => mq.removeEventListener('change', l)
}

export function useTheme(): 'dark' | 'light' {
  const { theme } = useSettings()
  const light = useSyncExternalStore(sub, () => mq.matches, () => false)
  return theme === 'system' ? (light ? 'light' : 'dark') : theme
}

export function useThemeOnRoot() {
  const theme = useTheme()
  useEffect(() => {
    const el = document.documentElement
    el.classList.remove('dark', 'light')
    el.classList.add(theme)
    el.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0d0d0f' : '#f5f4f9')
    document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', theme)
  }, [theme])
}

export const flipTheme = (now: 'dark' | 'light') => settingsStore.set('theme', now === 'dark' ? 'light' : 'dark')
