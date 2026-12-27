/** The dropdown of popup forms: a field that opens into its own list, down or up, whichever fits. */
import { box as boxOf } from '../design/scale'
import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { Sym, cx } from './kit'

export function Select<T extends string | number>({ label, hideLabel, value, options, onChange, style }: { label: string; hideLabel?: boolean; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; style?: CSSProperties }) {
  const box = useRef<HTMLSpanElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<{ x: number; y: number; w: number; h: number; up: boolean; max: number; root: HTMLElement } | null>(null)
  const text = options.find((o) => o.value === value)?.label ?? ''

  const open = () => {
    const o = box.current
    const root = o?.closest<HTMLElement>('.app')
    if (!o || !root) return
    const a = boxOf(o)
    const b = boxOf(root)
    const h = o.offsetHeight
    const y = a.top - b.top
    const need = h + 20 + options.length * 44
    const room = root.offsetHeight - y - 16
    const up = need > room && y + h - 16 > room
    setAt({ x: a.left - b.left, y, w: o.offsetWidth, h, up, max: Math.max(132, Math.min(need, up ? y + h - 16 : room) - h + 1), root })
  }
  const close = () => {
    setAt(null)
    box.current?.querySelector('button')?.focus({ preventScroll: true })
  }
  useLayoutEffect(() => {
    if (at) (list.current?.querySelector<HTMLElement>('.ddo.on') ?? list.current?.querySelector<HTMLElement>('.ddo'))?.focus()
  }, [at])
  const key = (e: KeyboardEvent) => {
    const all = [...(list.current?.querySelectorAll<HTMLElement>('.ddo') ?? [])]
    const i = all.indexOf(document.activeElement as HTMLElement)
    const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: all.length - 1 }[e.key]
    if (to !== undefined) {
      e.preventDefault()
      all[Math.max(0, Math.min(all.length - 1, to))]?.focus()
    } else if (e.key === 'Tab' || e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      close()
    } else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey) {
      const k = e.key.toLowerCase()
      ;[...all.slice(i + 1), ...all].find((x) => x.textContent?.trim().toLowerCase().startsWith(k))?.focus()
    }
  }
  return (
    <span className="o sel" ref={box} style={style}>
      <fieldset className="ol" aria-hidden="true">
        {!hideLabel && (
          <legend>
            <span>{label}</span>
          </legend>
        )}
      </fieldset>
      {!hideLabel && <span className="ll">{label}</span>}
      <button type="button" aria-haspopup="listbox" aria-expanded={!!at} aria-label={`${label}, ${text}`} onClick={open}>
        <span className="mm-1" style={{ flex: 1, minWidth: 0 }}>
          {text}
        </span>
        <Sym name="expand_more" />
      </button>
      {at &&
        createPortal(
          <>
            <div className="ddb" onClick={close} />
            <div className={cx('ddl', at.up && 'up')} ref={list} onKeyDown={key} style={{ left: at.x, width: at.w, ...(at.up ? { bottom: at.root.offsetHeight - at.y - at.h } : { top: at.y }), ['--fh' as string]: `${at.h}px` }}>
              {!hideLabel && <span className="ddn">{label}</span>}
              <button type="button" className="ddh" tabIndex={-1} onClick={close} aria-label={`Close ${label}`}>
                <span className="mm-1" style={{ flex: 1, minWidth: 0 }}>
                  {text}
                </span>
                <Sym name="expand_more" />
              </button>
              <div className="ddi" role="listbox" aria-label={label} style={{ maxHeight: at.max }}>
                {options.map((o) => (
                  <button key={o.value} type="button" className={cx('ddo', o.value === value && 'on')} role="option" aria-selected={o.value === value} onClick={() => (onChange(o.value), close())}>
                    <span className="mm-1" style={{ flex: 1, minWidth: 0 }}>
                      {o.label}
                    </span>
                    <Sym name="check" size={22} />
                  </button>
                ))}
              </div>
            </div>
          </>,
          at.root,
        )}
    </span>
  )
}
