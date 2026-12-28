/**
 * A row that scrolls sideways, the only one in the app: the finger swipes it, and with a mouse it has an arrow at each
 * end that has more to show, level with the middle of the pictures.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Sym, cx } from './kit'

interface Ends {
  left: boolean
  right: boolean
  /** middle of the pictures */
  top: number
}

export function Carousel({ className = 'phs', children }: { className?: string; children: ReactNode }) {
  const row = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<Ends>({ left: false, right: false, top: 0 })
  useEffect(() => {
    const el = row.current!
    const measure = () => {
      const pic = el.querySelector<HTMLElement>('.cov, .otl, img')
      let top = 0
      for (let e: HTMLElement | null = pic; e && e !== el.parentElement; e = e.offsetParent as HTMLElement | null) top += e.offsetTop
      const next = { left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4, top: Math.round(top + (pic ? pic.offsetHeight / 2 : el.offsetHeight / 2)) }
      setAt((v) => (v.left === next.left && v.right === next.right && v.top === next.top ? v : next))
    }
    measure()
    el.addEventListener('scroll', measure, { passive: true })
    const size = new ResizeObserver(measure)
    size.observe(el)
    const more = new MutationObserver(measure)
    more.observe(el, { childList: true })
    return () => {
      el.removeEventListener('scroll', measure)
      size.disconnect()
      more.disconnect()
    }
  }, [])
  // most of what is seen, so the last picture stays as the first
  const move = (d: 1 | -1) => row.current?.scrollBy({ left: d * row.current.clientWidth * 0.8, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  const arrow = (side: 'left' | 'right', d: 1 | -1) => (
    <button type="button" className={cx('ib cara', side, at[side] && 'on')} disabled={!at[side]} style={{ top: at.top }} aria-label={side === 'left' ? 'Show the ones before' : 'Show more'} onClick={() => move(d)}>
      <Sym name={`chevron_${side}`} size={26} />
    </button>
  )
  return (
    <div className="car">
      <div ref={row} className={className}>
        {children}
      </div>
      {arrow('left', -1)}
      {arrow('right', 1)}
    </div>
  )
}
