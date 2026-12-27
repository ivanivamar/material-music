/** Old names of the shared switch, group and chip (drawn by mm/kit.tsx), and the slider. */
import { useCallback, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { Icon } from '../../design/icons'
import { Chip as Base, Group, Sw } from '../../mm/kit'

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" className="mm-sw" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}>
      <Sw />
    </button>
  )
}

export interface SegOption<T extends string> {
  value: T
  label: ReactNode
  /** smaller words after it, "74 MB" */
  meta?: ReactNode
  disabled?: boolean
  title?: string
}

export function Segmented<T extends string>({ value, options, onChange, label, size, full, className }: { value: T; options: SegOption<T>[]; onChange: (v: T) => void; label: string; size?: number; full?: boolean; checks?: boolean; className?: string }) {
  return (
    <Group
      label={label}
      value={value}
      height={size}
      fill={full}
      className={className}
      onChange={onChange}
      options={options.map((o) => ({
        ...o,
        label:
          o.meta == null ? (
            o.label
          ) : (
            <>
              {o.label}
              <small>{o.meta}</small>
            </>
          ),
      }))}
    />
  )
}

/** A filter: any number can be on. */
export function Chip({ selected, onClick, children, count, check, role = 'toggle', disabled, title, className }: { selected: boolean; onClick?: (e: MouseEvent<HTMLButtonElement>) => void; children: ReactNode; count?: ReactNode; check?: boolean; role?: 'toggle' | 'radio'; disabled?: boolean; title?: string; className?: string }) {
  return (
    <Base className={className} {...(role === 'radio' ? { role: 'radio', 'aria-checked': selected } : null)} aria-pressed={role === 'radio' ? undefined : selected} data-on={selected || undefined} disabled={disabled} title={title} onClick={onClick} style={{ minHeight: 40, padding: '0 16px', borderRadius: 20, fontSize: 15, gap: 8 }}>
      {selected && check && <Icon name="check" style={{ fontSize: 20 }} />}
      {children}
      {count != null && <span style={{ opacity: 0.7 }}>{count}</span>}
    </Base>
  )
}

/* ── Slider (seek / volume / settings) ───────────────── */

interface SliderProps {
  /** 0..1 */
  value: number
  /** fires continuously while dragging */
  onChange?: (v: number) => void
  /** fires once on release (use for seeking audio) */
  onCommit?: (v: number) => void
  label: string
  /** knob diameter: 7 seek, 5 player bar, 12 settings; 0 = no knob (volume) */
  knob?: number
  /** clickable height */
  height?: number
  variant?: 'seek' | 'volume'
  /** formats aria-valuetext */
  valueText?: (v: number) => string
  step?: number
  className?: string
  /** 0..1 buffered */
  buffer?: number
  /** rounded rail (full players) */
  round?: boolean
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))

export function Slider({
  value,
  onChange,
  onCommit,
  label,
  knob = 7,
  height = 14,
  variant = 'seek',
  valueText,
  step = 0.02,
  className,
  buffer,
  round,
}: SliderProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<number | null>(null)
  const shown = drag ?? value

  const at = useCallback((e: PointerEvent) => {
    const r = ref.current!.getBoundingClientRect()
    return clamp01((e.clientX - r.left) / r.width)
  }, [])

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    const v = at(e)
    setDrag(v)
    onChange?.(v)
  }
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (drag === null) return
    const v = at(e)
    setDrag(v)
    onChange?.(v)
  }
  const onUp = (e: PointerEvent<HTMLDivElement>) => {
    if (drag === null) return
    const v = at(e)
    setDrag(null)
    onCommit?.(v)
  }
  const onKey = (e: KeyboardEvent) => {
    let v: number
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') v = clamp01(value + step)
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') v = clamp01(value - step)
    else if (e.key === 'Home') v = 0
    else if (e.key === 'End') v = 1
    else return
    e.preventDefault()
    onChange?.(v)
    onCommit?.(v)
  }

  const pct = `${shown * 100}%`
  return (
    <div
      ref={ref}
      className={['sn-slider', round && 'sn-slider--round', variant === 'volume' && 'sn-slider--white', drag !== null && 'is-hover', className].filter(Boolean).join(' ')}
      style={{ height, '--value': pct, '--buffer': buffer != null ? `${buffer * 100}%` : '0%' } as CSSProperties}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(shown * 100)}
      aria-valuetext={valueText?.(shown)}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={() => setDrag(null)}
      onKeyDown={onKey}
    >
      <div className="sn-slider-rail" />
      {knob > 0 && <div className="sn-slider-thumb" />}
    </div>
  )
}

export function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}
