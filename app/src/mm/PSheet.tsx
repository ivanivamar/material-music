/** A phone sheet of the design: its scrim, then the sheet. mm/sheets.ts makes it follow the finger. */
import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react'
import { registerBack } from '../native/backButton'
import { cx } from './kit'

export function PSheet({ label, role = 'dialog', onClose, onBack, className, children }: { label: string; role?: 'dialog' | 'menu'; onClose: () => void; onBack?: () => void; className?: string; children: ReactNode }) {
  useEffect(() => registerBack(() => ((onBack ?? onClose)(), true), 'top'))
  // the finger that held a row to open this must not press what appears under it
  const armed = useRef(false)
  const guard = {
    onPointerDownCapture: () => void (armed.current = true),
    onClickCapture: (e: MouseEvent) => void (!armed.current && e.detail > 0 && (e.preventDefault(), e.stopPropagation())),
  }
  return (
    <>
      <div className="dscrim" onClick={onClose} {...guard} />
      <section className={cx('pill sheet', className)} role={role} aria-label={label} {...guard}>
        {children}
      </section>
    </>
  )
}
