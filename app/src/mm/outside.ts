/**
 * One rule for everything that opens over the page: a press outside closes it.
 * Popups, the player's panels, menus and the search list all register here, so the rule can't differ between them.
 */
import { useEffect, useRef } from 'react'

interface Layer {
  /** is this part of it (its own box, the button that opened it)? */
  inside: (el: Element) => boolean
  /** null: it closes itself (it has a veil); nothing under it reacts meanwhile */
  close: (() => void) | null
  /** opened from what's under it: a press outside closes only this */
  over?: boolean
}
/** open now, the last one on top */
const layers: Layer[] = []

export function addLayer(l: Layer): () => void {
  layers.push(l)
  return () => void layers.splice(layers.indexOf(l), 1)
}

/** messages, and the open list of a dropdown field, never count as outside */
const NEVER = '.mm-toasts, .ddl, .ddb, .gsg'

if (typeof window !== 'undefined')
  window.addEventListener(
    'pointerdown',
    (e) => {
      const el = e.target
      if (!(el instanceof Element) || el.closest(NEVER)) return
      for (const l of [...layers].reverse()) {
        if (l.inside(el)) return
        l.close?.()
        if (l.over || !l.close) return
      }
    },
    true,
  )

/** While `open`: a press that isn't `inside` calls `close`. */
export function useOutside(open: boolean, inside: (el: Element) => boolean, close: () => void, over?: boolean) {
  const live = useRef({ inside, close })
  useEffect(() => {
    live.current = { inside, close }
  })
  useEffect(() => {
    if (!open) return
    return addLayer({ inside: (el) => live.current.inside(el), close: () => live.current.close(), over })
  }, [open, over])
}
