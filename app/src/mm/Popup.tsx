/**
 * A popup of the design. Desktop: a floating sheet over the page (`scrim`: in the middle, over a veil).
 * Phone: the bottom sheet. Esc, the back button and a press outside close it.
 */
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { registerBack } from '../native/backButton'
import { useIsPhone } from '../state/viewport'
import { cx } from './kit'
import { PSheet } from './PSheet'

/** open popups, the last one on top */
const stack: object[] = []

export function Popup({ label, scrim, className, style, onClose, children }: { label: string; scrim?: boolean; className?: string; style: CSSProperties; onClose: () => void; children: ReactNode }) {
  const phone = useIsPhone()
  const box = useRef<HTMLElement>(null)
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })
  useEffect(() => {
    if (phone) return
    const me = {}
    stack.push(me)
    const onTop = () => stack[stack.length - 1] === me
    const opener = document.activeElement as HTMLElement | null
    (box.current?.querySelector<HTMLElement>('[data-first]') ?? box.current?.querySelector<HTMLElement>('.ib'))?.focus({ preventScroll: true })
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || !onTop()) return
      e.preventDefault()
      close.current()
    }
    // a press on the page behind closes it; messages, the player and what the popup itself opens don't
    const down = (e: PointerEvent) => {
      const el = e.target as Element
      if (onTop() && !box.current?.contains(el) && !el.closest?.('.sn-toast, .dock, [data-popup], .ddl, .ddb')) close.current()
    }
    window.addEventListener('keydown', key)
    if (!scrim) window.addEventListener('pointerdown', down)
    const back = registerBack(() => (close.current(), true), 'top')
    return () => {
      stack.splice(stack.indexOf(me), 1)
      window.removeEventListener('keydown', key)
      window.removeEventListener('pointerdown', down)
      back()
      if (opener?.isConnected) opener.focus({ preventScroll: true })
    }
  }, [phone, scrim])
  const root = document.querySelector(phone ? '.app.phone' : '.app .pane')
  if (!root) return null
  return createPortal(
    phone ? (
      <PSheet label={label} onClose={onClose} className={className}>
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
