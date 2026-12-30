/**
 * A popup menu against a button or a point (the artists of a song), for menus that aren't a row's own ⋯ menu.
 * Desktop: the design's menu, flipped and kept on screen; arrows, Home / End, a letter, Esc. Phone: the bottom sheet.
 */
import { box, px, winH, winW } from '../../design/scale'
import { createPortal } from 'react-dom'
import { createContext, useContext, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { Icon, type IconName } from '../../design/icons'
import { useIsPhone } from '../../state/viewport'
import { cx, sx } from '../../mm/kit'
import { useOutside } from '../../mm/outside'
import { PSheet } from '../../mm/PSheet'
import { Portal, useOverlayKeys, usePresence } from './overlay'

export type MenuAnchor = Element | { x: number; y: number }
export type MenuPlacement = 'bottom-start' | 'bottom-end' | 'top-start' | 'top-end'

const MenuCtx = createContext<{ close: () => void; role: 'menu' | 'listbox' } | null>(null)

export interface MenuProps {
  open: boolean
  onClose: () => void
  anchor: MenuAnchor | null | undefined
  /** accessible name; also the phone sheet's title unless `title` is given */
  label: string
  title?: ReactNode
  /** phone sheet: mono line under the title */
  meta?: ReactNode
  children: ReactNode
  placement?: MenuPlacement
  /** px; default: at least the anchor's width, 200 minimum */
  width?: number
  phone?: 'sheet' | 'popover'
  /** selectable list (role=listbox semantics for pickers) */
  role?: 'menu' | 'listbox'
  className?: string
  /** px between the button and the menu */
  gap?: number
  /** px kept free at the bottom of the window (the player) */
  foot?: number
}

export function Menu({ open, onClose, anchor, label, title, meta, children, placement = 'bottom-start', width, phone = 'sheet', role = 'menu', className, gap: space = 4, foot = 0 }: MenuProps) {
  const isPhone = useIsPhone()
  const asSheet = isPhone && phone === 'sheet'
  const { mounted, shown } = usePresence(open && !asSheet, 200)
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<CSSProperties | null>(null)
  useOverlayKeys(open && !asSheet, ref, onClose)

  // place against the anchor; flip above / clamp sideways when it doesn't fit
  useLayoutEffect(() => {
    if (!mounted || asSheet || !anchor) return
    const place = () => {
      const el = ref.current
      if (!el) return
      const r = anchor instanceof Element ? box(anchor) : { left: px(anchor.x), right: px(anchor.x), top: px(anchor.y), bottom: px(anchor.y), width: 0 }
      const minW = Math.max(width ?? 0, Math.min(r.width, 360), 200)
      el.style.minWidth = `${minW}px`
      if (width) el.style.width = `${width}px`
      const w = el.offsetWidth // content width (max-content, capped at 360 by CSS)
      const h = Math.min(el.scrollHeight, winH() - 16)
      const gap = anchor instanceof Element ? space : 0
      const wantUp = placement.startsWith('top')
      const below = winH() - foot - r.bottom - gap - 8
      const above = r.top - gap - 8
      const up = wantUp ? above >= h || above > below : below < h && above > below
      const alignEnd = placement.endsWith('end')
      let left = alignEnd ? r.right - w : r.left
      left = Math.max(8, Math.min(left, winW() - w - 8))
      const maxH = Math.max(120, up ? above : below)
      setPos({
        left,
        minWidth: minW,
        ...(width ? { width } : null),
        maxHeight: maxH,
        ...(up ? { bottom: winH() - r.top + gap } : { top: r.bottom + gap }),
        '--mn-origin': `${up ? 'bottom' : 'top'} ${alignEnd ? 'right' : 'left'}`,
      } as unknown as CSSProperties)
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [mounted, asSheet, anchor, placement, width, space, foot])

  // the keys work from the start; only once it can be seen, before that it can't take the focus
  const ready = shown && !!pos
  useLayoutEffect(() => {
    if (ready && !ref.current?.contains(document.activeElement)) ref.current?.focus({ preventScroll: true })
  }, [ready])

  // a press outside closes; the anchor is a toggle handled by the owner
  useOutside(open && !asSheet, (el) => !!ref.current?.contains(el) || (anchor instanceof Element && anchor.contains(el)), onClose, true)

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const items = [...(ref.current?.querySelectorAll<HTMLElement>('.nv:not(:disabled)') ?? [])]
    if (!items.length) return
    const i = items.indexOf(document.activeElement as HTMLElement)
    const go = (n: number) => {
      e.preventDefault()
      items[(n + items.length) % items.length].focus()
    }
    if (e.key === 'ArrowDown') go(i + 1)
    else if (e.key === 'ArrowUp') go(i < 0 ? items.length - 1 : i - 1)
    else if (e.key === 'Home') go(0)
    else if (e.key === 'End') go(items.length - 1)
    else if (e.key === 'Tab') onClose()
    else if (e.key.length === 1 && /\S/.test(e.key)) {
      const k = e.key.toLowerCase()
      const from = i + 1
      const hit = [...items.slice(from), ...items.slice(0, from)].find((n) => n.textContent?.trim().toLowerCase().startsWith(k))
      hit?.focus()
    }
  }

  const ctx = { close: onClose, role }
  if (asSheet) {
    const root = document.querySelector('.app.phone')
    if (!open || !root) return null
    return createPortal(
      <MenuCtx.Provider value={ctx}>
        <PSheet label={label} role="menu" onClose={onClose}>
          <div className="pwho">
            <span style={{ minWidth: 0 }}>
              <span className="el">{title ?? label}</span>
              {meta && <span className="el ss">{meta}</span>}
            </span>
          </div>
          <div className="mm-menu-list" onKeyDown={onKey} ref={ref}>
            {children}
          </div>
        </PSheet>
      </MenuCtx.Provider>,
      root,
    )
  }
  if (!mounted) return null
  return (
    <MenuCtx.Provider value={ctx}>
      <Portal>
        <div
          ref={ref}
          className={cx('pill pop mm-menu', className)}
          style={{ position: 'fixed', zIndex: 1000, width: 'max-content', maxWidth: 360, visibility: ready ? undefined : 'hidden', outline: 'none', ...(pos ?? { left: 0, top: 0 }) }}
          role={role}
          aria-label={label}
          tabIndex={-1}
          onKeyDown={onKey}
        >
          {children}
        </div>
      </Portal>
    </MenuCtx.Provider>
  )
}

export interface MenuItemProps {
  children: ReactNode
  onSelect?: () => void
  icon?: IconName
  /** in place of the icon: an avatar, a cover… */
  leading?: ReactNode
  /** second line under the label */
  description?: ReactNode
  /** right-aligned text (count, shortcut, value) */
  trailing?: ReactNode
  /** picked option (tonal row with a check) — for pickers / sort menus */
  selected?: boolean
  danger?: boolean
  disabled?: boolean
  /** don't close the menu after selecting (toggles inside a menu) */
  keepOpen?: boolean
  className?: string
}

export function MenuItem({ children, onSelect, icon, leading, description, trailing, selected, danger, disabled, keepOpen, className }: MenuItemProps) {
  const ctx = useContext(MenuCtx)
  const inPicker = selected !== undefined
  return (
    <button
      type="button"
      className={cx('nv', className)}
      role={ctx?.role === 'listbox' ? 'option' : inPicker ? 'menuitemradio' : 'menuitem'}
      aria-checked={inPicker && ctx?.role !== 'listbox' ? !!selected : undefined}
      aria-selected={ctx?.role === 'listbox' ? !!selected : undefined}
      disabled={disabled}
      style={sx('width: 100%; min-height: 48px; padding: 0 16px 0 14px; border-radius: 24px; font-size: 16px; text-align: left; display: flex; align-items: center; gap: 14px; flex: none', danger ? { color: 'var(--err)' } : description ? { minHeight: 56 } : undefined)}
      onClick={() => {
        onSelect?.()
        if (!keepOpen) ctx?.close()
      }}
    >
      {leading ?? (icon && <Icon name={icon} style={{ fontSize: 24 }} />)}
      <span style={{ flex: 1, minWidth: 0, lineHeight: 1.3 }}>
        <span className="mm-1">{children}</span>
        {description && (
          <span className="mm-1" style={{ color: 'var(--q)', fontSize: 14 }}>
            {description}
          </span>
        )}
      </span>
      {trailing != null && <span style={{ color: 'var(--q)', fontSize: 20, display: 'grid' }}>{trailing}</span>}
      {selected && <Icon name="check" style={{ fontSize: 22, color: 'var(--blue)' }} />}
    </button>
  )
}

export const MenuLabel = ({ children }: { children: ReactNode }) => <div style={{ padding: '8px 14px 4px', color: 'var(--q)', fontSize: 15 }}>{children}</div>
