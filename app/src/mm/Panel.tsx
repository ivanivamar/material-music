/** The shell of the popups over the player (mm/panels.tsx, mm/DjPopup.tsx). */
import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { nowPlayingStore } from '../state/nowPlaying'
import { useIsPhone } from '../state/viewport'
import { Ib, cx, sx } from './kit'
import { useOutside } from './outside'

export const close = () => nowPlayingStore.closePanel()

export function Panel({ label, origin, head, title = label, children, className, before }: { label: string; /** drawn behind it all */ before?: ReactNode; origin: string; head?: ReactNode; title?: ReactNode; children: ReactNode; className?: string }) {
  const box = useRef<HTMLElement>(null)
  const phone = useIsPhone()
  // the player's own buttons and progress line work with it open
  useOutside(!phone, (el) => !!box.current?.contains(el) || !!el.closest('.dock :is(button, a, [role="slider"])'), close)
  return (
    <section ref={box} className={cx('pill sheet', className)} role="dialog" aria-label={label} style={{ transformOrigin: `${origin} 100%` }}>
      {before}
      <header style={sx('display: flex; align-items: center; padding: 14px 14px 0 26px; flex: none')}>
        {typeof title === 'string' ? <h2 style={H2}>{title}</h2> : title}
        {head}
        <Ib label="Close" icon="close" onClick={close} />
      </header>
      {children}
    </section>
  )
}
export const H2 = sx('flex: 1; margin: 0; font-size: 22px; font-weight: 400')

/** Runs `then` each time the box changes height. */
export function useResize(box: RefObject<HTMLDivElement | null>, then: (b: HTMLDivElement) => void) {
  const f = useRef(then)
  useEffect(() => {
    f.current = then
  })
  useEffect(() => {
    const b = box.current
    if (!b) return
    const o = new ResizeObserver(() => f.current(b))
    o.observe(b)
    return () => o.disconnect()
  }, [box])
}
