/** What the open page puts around itself: its colour behind the top, and its name and play button in the top bar once its own have scrolled away. */
import { useEffect, useSyncExternalStore } from 'react'

export interface PageHead {
  title: string
  /** the colour of the page's cover */
  col: string
  playing?: boolean
  icon?: string
  onPlay?: () => void
}
let head: PageHead | null = null
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())

export function usePageHead(h: PageHead | null) {
  useEffect(() => {
    head = h
    emit()
  })
  useEffect(
    () => () => {
      head = null
      emit()
    },
    [],
  )
}
const get = () => head
const same = { cur: null as PageHead | null }
/** Stable while nothing visible changed, so the shell doesn't re-render with every page render. */
function snap() {
  const a = same.cur
  const b = get()
  if (a && b && a.title === b.title && a.col === b.col && a.playing === b.playing && a.icon === b.icon && !!a.onPlay === !!b.onPlay) return a
  return (same.cur = b)
}
export const headPlay = () => head?.onPlay?.()
export const useHead = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    snap,
    snap,
  )
