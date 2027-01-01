/**
 * A popup of the design. Desktop: a floating sheet over the page (`scrim`: in the middle, over a veil).
 * Phone: the bottom sheet. Esc, the back button and a press outside close it.
 */
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { registerBack } from '../native/backButton'
import { useIsPhone } from '../state/viewport'
import { cx } from './kit'
import { addLayer } from './outside'
import { PSheet } from './PSheet'

/** open popups, the last one on top */
const stack: object[] = []

export function Popup({ label, scrim, className, style, onClose, onBack, children }: { label: string; scrim?: boolean; className?: string; style: CSSProperties; onClose: () => void; /** Esc and the back button go to the page before, in a popup with pages */ onBack?: () => void; children: ReactNode }) {
  const phone = useIsPhone()
  const box = useRef<HTMLElement>(null)
  const close = useRef(onClose)
  const back = useRef(onBack ?? onClose)
  useEffect(() => {
    close.current = onClose
    back.current = onBack ?? onClose
  })
  useEffect(() => {
    if (phone) return
    const me = {}
    stack.push(me)
    const onTop = () => stack[stack.length - 1] === me
    const opener = document.activeElement as HTMLElement | null
    // (one that shows: a popup with pages keeps the ones before, hidden)
    const first = (q: string) => [...(box.current?.querySelectorAll<HTMLElement>(q) ?? [])].find((e) => e.getClientRects().length)
    ;(first('[data-first]') ?? first('.ib'))?.focus({ preventScroll: true })
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || !onTop()) return
      e.preventDefault()
      back.current()
    }
    // a press outside closes it (the veil takes its own click, so nothing under it reacts); its own button toggles it
    const off = addLayer({ inside: (el) => !!box.current?.contains(el) || !!el.closest(`${scrim ? '.dscrim, ' : ''}[data-popup="${CSS.escape(label)}"]`), close: () => close.current(), over: scrim })
    window.addEventListener('keydown', key)
    const unback = registerBack(() => (back.current(), true), 'top')
    return () => {
      stack.splice(stack.indexOf(me), 1)
      window.removeEventListener('keydown', key)
      off()
      unback()
      if (opener?.isConnected) opener.focus({ preventScroll: true })
    }
  }, [phone, scrim, label])
  const root = document.querySelector(phone ? '.app.phone' : '.app .pane')
  if (!root) return null
  return createPortal(
    phone ? (
      <PSheet label={label} onClose={onClose} onBack={onBack} className={className}>
        {children}
      </PSheet>
    ) : (
      <>
        {scrim && <div className="dscrim" onClick={onClose} />}
        <section ref={box} className={cx('pill sheet', className)} role="dialog" aria-modal={scrim || undefined} aria-label={label} style={style}>
          {children}
        </section>
      </>
    ),
    root,
  )
}
