/**
 * Shared text fields and dropdowns.
 *
 * TextField: a compact dark field with a persistent label above it. Optional supporting text below;
 * `error` highlights the label, field, and supporting text. `multiline` gives a textarea.
 *
 * Dropdown: the same field treatment (or a compact trigger inside rows), with an exposed menu.
 * Keyboard: ↑/↓, Home/End, Enter / Space, Esc, type-ahead.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type InputHTMLAttributes, type KeyboardEvent, type ReactNode, type TextareaHTMLAttributes } from 'react'
import { createPortal } from 'react-dom'
import { Icon, type IconName } from '../../design/icons'

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value' | 'size'>
type AreaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange' | 'value'>

export function TextField({
  label,
  value,
  onChange,
  supporting,
  error,
  multiline,
  rows = 3,
  className,
  trailing,
  inputProps,
  areaProps,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  supporting?: ReactNode
  error?: boolean
  multiline?: boolean
  rows?: number
  className?: string
  /** an icon / button inside the right edge */
  trailing?: ReactNode
  inputProps?: InputProps
  areaProps?: AreaProps
}) {
  const id = useId()
  return (
    <div className={['sn-tf', error && 'is-error', multiline && 'is-multi', trailing && 'has-trailing', className].filter(Boolean).join(' ')}>
      <label className="sn-tf-label" htmlFor={id}>{label}</label>
      <div className="sn-tf-box">
        {multiline ? (
          <textarea id={id} className="sn-tf-input" value={value} rows={rows} onChange={(e) => onChange(e.target.value)} {...areaProps} />
        ) : (
          <input id={id} className="sn-tf-input" value={value} onChange={(e) => onChange(e.target.value)} {...inputProps} />
        )}
        {trailing && <span className="sn-tf-trailing">{trailing}</span>}
      </div>
      {supporting != null && <div className="sn-tf-sup">{supporting}</div>}
    </div>
  )
}

/** A 40px input for rows (rule values, search-in-list): no floating label, so it needs an aria-label. */
export function InputBox({ value, onChange, label, className, inputProps }: { value: string; onChange: (v: string) => void; label: string; className?: string; inputProps?: InputProps }) {
  return <input className={['sn-input', className].filter(Boolean).join(' ')} value={value} aria-label={label} onChange={(e) => onChange(e.target.value)} {...inputProps} />
}

/**
 * A 40px number input without the browser's spinner: digits only while typing, clamped to min..max when
 * it loses focus (an empty field goes back to the last good value).
 */
export function NumberBox({ value, onChange, label, min = 0, max = 9999, disabled, className }: { value: number; onChange: (n: number) => void; label: string; min?: number; max?: number; disabled?: boolean; className?: string }) {
  const [text, setText] = useState(String(value))
  const [focused, setFocused] = useState(false)
  const shown = focused ? text : String(value)
  const commit = (t: string) => {
    const n = Number(t)
    if (t !== '' && Number.isFinite(n)) onChange(Math.max(min, Math.min(max, Math.round(n))))
  }
  return (
    <input
      className={['sn-input is-num', className].filter(Boolean).join(' ')}
      inputMode="numeric"
      aria-label={label}
      disabled={disabled}
      value={shown}
      onFocus={() => {
        setText(String(value))
        setFocused(true)
      }}
      onChange={(e) => {
        const t = e.target.value.replace(/\D/g, '').slice(0, String(max).length)
        setText(t)
        const n = Number(t)
        if (t !== '' && n >= min && n <= max) onChange(n)
      }}
      onBlur={() => {
        commit(text)
        setFocused(false)
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault()
          const n = Math.max(min, Math.min(max, value + (e.key === 'ArrowUp' ? 1 : -1)))
          onChange(n)
          setText(String(n))
        }
      }}
    />
  )
}

export interface DropOption<T> {
  value: T
  label: string
  /** smaller text on the right (counts, sizes) */
  meta?: string
}

export function Dropdown<T extends string | number>({
  value,
  options,
  onChange,
  label,
  compact,
  box,
  className,
  disabled,
  icon,
  title,
}: {
  value: T
  options: DropOption<T>[]
  onChange: (v: T) => void
  /** floating label (full size) or aria-label (compact) */
  label: string
  /** a text button (sort, row menus): the glyph, the value and a chevron */
  compact?: boolean
  /** a 40px filled box for rows (rule fields): no floating label, the label is the aria-label */
  box?: boolean
  className?: string
  disabled?: boolean
  /** compact: the glyph before the value (sort) */
  icon?: IconName
  /** a label over the options ("Sort by") */
  title?: string
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [pos, setPos] = useState<{ left: number; top: number; width: number; up: boolean; max: number } | null>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const typed = useRef({ s: '', t: 0 })
  const id = useId()
  const cur = options.findIndex((o) => o.value === value)
  const curOpt = options[cur]

  const place = () => {
    const r = btn.current?.getBoundingClientRect()
    if (!r) return
    const below = window.innerHeight - r.bottom - 12
    const above = r.top - 12
    const want = Math.min(options.length * 48 + 16, 320)
    const up = below < Math.min(want, 200) && above > below
    setPos((p) => ({ left: p?.left ?? r.left, top: up ? r.top - 4 : r.bottom + 4, width: Math.max(r.width, 160), up, max: Math.max(120, Math.min(320, up ? above : below)) }))
  }
  const show = () => {
    if (disabled) return
    place()
    setActive(Math.max(0, cur))
    setOpen(true)
  }
  const pick = (i: number) => {
    const o = options[i]
    if (o) onChange(o.value)
    setOpen(false)
    btn.current?.focus()
  }

  useLayoutEffect(() => {
    if (!open) return
    menu.current?.querySelector<HTMLElement>('.sn-dd-item.is-hover')?.scrollIntoView({ block: 'nearest' })
  }, [open, active])
  // keep the menu on screen: once it has its width, line it up with the button's left edge, or its right
  // edge when that would run off the right side, then keep a margin from both sides of the window
  useLayoutEffect(() => {
    if (!open || !pos || !menu.current || !btn.current) return
    const M = 12
    const w = menu.current.offsetWidth
    const r = btn.current.getBoundingClientRect()
    const vw = document.documentElement.clientWidth
    let left = r.left + w > vw - M ? r.right - w : r.left
    left = Math.round(Math.max(M, Math.min(left, vw - w - M)))
    if (left !== pos.left) setPos({ ...pos, left })
  }, [open, pos])
  useEffect(() => {
    if (!open) return
    const close = (e: Event) => {
      const t = e.target as Node
      if (menu.current?.contains(t) || btn.current?.contains(t)) return
      setOpen(false)
    }
    const re = () => place()
    document.addEventListener('pointerdown', close, true)
    window.addEventListener('resize', re)
    window.addEventListener('scroll', re, true)
    return () => {
      document.removeEventListener('pointerdown', close, true)
      window.removeEventListener('resize', re)
      window.removeEventListener('scroll', re, true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const onKey = (e: KeyboardEvent) => {
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault()
        show()
      }
      return
    }
    if (e.key === 'Escape' || e.key === 'Tab') {
      if (e.key === 'Escape') e.preventDefault()
      setOpen(false)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => Math.min(options.length - 1, a + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(0, a - 1))
    } else if (e.key === 'Home') {
      e.preventDefault()
      setActive(0)
    } else if (e.key === 'End') {
      e.preventDefault()
      setActive(options.length - 1)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      pick(active)
    } else if (e.key.length === 1) {
      const now = Date.now()
      typed.current = { s: (now - typed.current.t < 700 ? typed.current.s : '') + e.key.toLowerCase(), t: now }
      const hit = options.findIndex((o) => o.label.toLowerCase().startsWith(typed.current.s))
      if (hit >= 0) setActive(hit)
    }
  }

  return (
    <div className={['sn-dd', compact ? '' : box ? 'sn-dd--box is-row' : 'sn-dd--box sn-tf', open && 'is-open', disabled && 'is-disabled', className].filter(Boolean).join(' ')}>
      {!compact && !box && <span className="sn-tf-label" id={`${id}-label`}>{label}</span>}
      <button
        ref={btn}
        type="button"
        className="sn-btn sn-btn--text sn-dd-btn"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-label={compact || box ? label : undefined}
        aria-labelledby={compact || box ? undefined : `${id}-label`}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKey}
      >
        {compact && icon && <Icon name={icon} />}
        <span className="sn-dd-label">{curOpt?.label ?? ''}</span>
        <Icon name="expand_more" className="sn-btn-end sn-dd-chev" />
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            ref={menu}
            id={`${id}-list`}
            className={`sn-menu sn-dd-pop ${pos.up ? 'is-up' : ''}`}
            role="listbox"
            style={{ left: pos.left, minWidth: pos.width, maxHeight: pos.max, ...(pos.up ? { bottom: window.innerHeight - pos.top } : { top: pos.top }) }}
          >
            <div className="sn-dd-scroll">
              {title && <div className="sn-menu-label">{title}</div>}
              {options.map((o, i) => (
                <div
                  key={String(o.value)}
                  role="option"
                  aria-selected={i === cur}
                  className={`sn-menu-item sn-dd-item ${i === cur ? 'is-checked' : ''} ${i === active ? 'is-hover' : ''}`}
                  onPointerEnter={() => setActive(i)}
                  onClick={() => pick(i)}
                >
                  <span className="sn-dd-check">{i === cur && <Icon name="check" />}</span>
                  <span className="tx">{o.label}</span>
                  {o.meta && <span className="end">{o.meta}</span>}
                </div>
              ))}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
