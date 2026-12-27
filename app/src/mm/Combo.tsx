/**
 * A field that suggests as you type (artists, genres): the list opens under it, or over it when there is no room.
 * ↑ ↓ move, Enter picks, Esc closes the list and not the popup. `browse`: the list also opens with nothing typed.
 */
import { box as boxOf } from '../design/scale'
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from 'react'
import { createPortal } from 'react-dom'
import { Field } from './Field'
import { Sym, Thumb, type Pic } from './kit'

export interface ComboItem {
  key: string
  name: string
  sub?: ReactNode
  /** undefined: a line with no picture; null: its initial */
  pic?: Pic | null
  end?: ReactNode
}

interface ComboProps<T extends ComboItem> {
  label: string
  value: string
  onChange: (v: string) => void
  items: T[]
  onPick: (it: T) => void
  browse?: boolean
  bad?: boolean
  first?: boolean
  inputRef?: Ref<HTMLInputElement>
  /** Backspace in the empty field */
  onBack?: () => void
  onBlur?: () => void
}

export function Combo<T extends ComboItem>({ label, value, onChange, items, onPick, browse, bad, first, inputRef, onBack, onBlur }: ComboProps<T>) {
  const box = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [sel, setSel] = useState(0)
  const [pos, setPos] = useState<{ root: HTMLElement; x: number; w: number; top?: number; bottom?: number; max: number } | null>(null)
  const show = open && items.length > 0 && (browse || !!value.trim())
  const at = Math.min(sel, Math.max(0, items.length - 1))

  useLayoutEffect(() => {
    if (!show) return
    const place = () => {
      const o = box.current
      const root = o?.closest<HTMLElement>('.app')
      if (!o || !root) return
      const a = boxOf(o)
      const b = boxOf(root)
      const below = b.bottom - a.bottom - 18
      const above = a.top - b.top - 18
      const up = below < Math.min(320, items.length * 54 + 14) && above > below
      setPos({ root, x: a.left - b.left, w: a.width, ...(up ? { bottom: b.bottom - a.top + 12 } : { top: a.bottom - b.top + 6 }), max: Math.max(132, Math.min(340, up ? above : below)) })
    }
    place()
    window.addEventListener('resize', place)
    document.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      document.removeEventListener('scroll', place, true)
    }
  }, [show, items.length])
  useLayoutEffect(() => {
    list.current?.children[at]?.scrollIntoView({ block: 'nearest' })
  }, [at, show])

  const pick = (it: T) => {
    setSel(0)
    onPick(it)
  }
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Backspace' && !value) onBack?.()
    if (e.key === 'ArrowDown' && !show && items.length) return e.preventDefault(), setOpen(true)
    if (!show) return
    if (e.key === 'Escape') (e.preventDefault(), e.stopPropagation(), setOpen(false))
    else if (e.key === 'ArrowDown') (e.preventDefault(), setSel(Math.min(items.length - 1, at + 1)))
    else if (e.key === 'ArrowUp') (e.preventDefault(), setSel(Math.max(0, at - 1)))
    else if (e.key === 'Enter' && value.trim()) (e.preventDefault(), pick(items[at]))
  }
  return (
    <div ref={box}>
      <Field
        label={label}
        bad={bad}
        inputRef={inputRef}
        data-first={first || undefined}
        value={value}
        role="combobox"
        aria-expanded={show}
        aria-autocomplete="list"
        spellCheck={false}
        onChange={(e) => (setSel(0), setOpen(true), onChange(e.target.value))}
        onClick={() => setOpen(true)}
        onFocus={() => browse && setOpen(true)}
        onBlur={() => (setOpen(false), onBlur?.())}
        onKeyDown={key}
      />
      {show &&
        pos &&
        createPortal(
          <div className="gsg mm-gsg" role="listbox" aria-label={label} ref={list} onMouseDown={(e) => e.preventDefault()} style={{ left: pos.x, width: pos.w, right: 'auto', top: pos.top ?? 'auto', bottom: pos.bottom, maxHeight: pos.max }}>
            {items.map((it, i) => (
              <button key={it.key} type="button" role="option" tabIndex={-1} aria-selected={i === at} className={i === at ? 'on' : undefined} onClick={() => pick(it)}>
                {it.pic ? <Thumb pic={it.pic} /> : it.pic === null && <i>{[...it.name][0]?.toUpperCase()}</i>}
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span className="mm-1">{it.name}</span>
                  {it.sub && <span className="mm-1 ss">{it.sub}</span>}
                </span>
                {it.end ?? <Sym name="add" size={20} />}
              </button>
            ))}
          </div>,
          pos.root,
        )}
    </div>
  )
}

/** What has been picked: press one for `onPress`, × takes it out. */
export function Picked({ items, onPress, pressTitle, onRemove }: { items: { key: string; name: string; pic?: Pic | null; note?: string }[]; onPress?: (i: number) => void; pressTitle?: string; onRemove: (i: number) => void }) {
  if (!items.length) return null
  return (
    <div className="gac">
      {items.map((a, i) => (
        <span className="gch" key={a.key}>
          <button type="button" className={a.pic ? 'pic' : undefined} onClick={() => onPress?.(i)} title={onPress ? pressTitle : undefined} tabIndex={onPress ? undefined : -1}>
            {a.pic && <Thumb pic={a.pic} />}
            {a.name}
            {a.note && <small>{a.note}</small>}
          </button>
          <button type="button" className="gx" onClick={() => onRemove(i)} aria-label={`Remove ${a.name}`} title={`Remove ${a.name}`}>
            <Sym name="close" size={18} />
          </button>
        </span>
      ))}
    </div>
  )
}
