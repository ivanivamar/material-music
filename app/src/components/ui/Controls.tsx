import { useCallback, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { Icon, type IconName } from '../../design/icons'

/* ── Toggle ─────────────────────────────────────────── */

interface ToggleProps {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
  disabled?: boolean
}

export function Toggle({ checked, onChange, label, disabled }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      className={`sn-switch ${checked ? '' : 'is-off'}`}
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    />
  )
}

/* ── Segmented control ──────────────────────────────── */

export interface SegOption<T extends string> {
  value: T
  label: ReactNode
  /** mono suffix, e.g. "74 MB" */
  meta?: ReactNode
  disabled?: boolean
  /** tooltip / accessible name, for icon-only options */
  title?: string
}

interface SegmentedProps<T extends string> {
  value: T
  options: SegOption<T>[]
  onChange: (v: T) => void
  label: string
  /** button height in px (default 40); the outer / picked corners follow it */
  size?: number
  /** stretch to the container width, options share it equally */
  full?: boolean
  /** show the check on the picked option (default true) */
  checks?: boolean
  /** keep clicks from reaching a clickable parent (e.g. a card) */
  isolate?: boolean
  /** page-specific look on top of the shared one */
  className?: string
}

/** M3 connected button group (radio semantics: arrow keys move the pick). */
export function Segmented<T extends string>({ value, options, onChange, label, size, full, checks = true, isolate, className }: SegmentedProps<T>) {
  const onKey = (e: KeyboardEvent) => {
    const on = options.filter((o) => !o.disabled)
    const i = on.findIndex((o) => o.value === value)
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') onChange(on[Math.min(on.length - 1, i + 1)].value)
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') onChange(on[Math.max(0, i - 1)].value)
    else return
    e.preventDefault()
  }
  return (
    <div
      className={`sn-segment ${full ? 'is-full' : ''} ${checks ? '' : 'no-checks'} ${className ?? ''}`}
      style={size ? ({ '--seg-h': `${size}px` } as CSSProperties) : undefined}
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKey}
    >
      {options.map((o) => {
        const on = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            className="sn-seg-opt"
            disabled={o.disabled}
            title={o.title}
            aria-label={o.title}
            onPointerDown={(e) => {
              if (e.button === 0 && e.pointerType === 'mouse') onChange(o.value)
            }}
            onClick={(e) => {
              if (isolate) e.stopPropagation()
              onChange(o.value)
            }}
          >
            {o.label}
            {o.meta != null && <span className="sn-seg-meta">{o.meta}</span>}
          </button>
        )
      })}
    </div>
  )
}

/* ── Chips ──────────────────────────────────────────── */

interface ChipProps {
  selected: boolean
  onClick?: (e: MouseEvent<HTMLButtonElement>) => void
  children: ReactNode
  /** md 36 · sm 32 (phone) */
  size?: 'md' | 'sm'
  /** trailing count, e.g. "Albums 18" */
  count?: ReactNode
  /** show the check when selected (default true) */
  check?: boolean
  /** a11y role: toggle (aria-pressed, default) · tab (aria-selected) · radio (aria-checked) */
  role?: 'toggle' | 'tab' | 'radio'
  disabled?: boolean
  title?: string
  className?: string
  /** trailing icon, e.g. arrowDrop for a chip that opens a menu */
  trailingIcon?: IconName
  /** the chip opens a popup (menu / listbox): sets aria-haspopup / aria-expanded */
  popup?: 'menu' | 'listbox'
  expanded?: boolean
}

/** M3 filter chip: outlined surface, coral tonal with a check when picked. */
export function Chip({ selected, onClick, children, size = 'md', count, check = false, role = 'toggle', disabled, title, className, trailingIcon, popup, expanded }: ChipProps) {
  const a11y = role === 'tab' ? { role: 'tab', 'aria-selected': selected } : role === 'radio' ? { role: 'radio', 'aria-checked': selected } : { 'aria-pressed': selected }
  return (
    <button
      type="button"
      className={['sn-chip', size === 'sm' && 'sn-chip--sm', selected && 'is-selected', selected && check && 'has-check', className].filter(Boolean).join(' ')}
      {...a11y}
      aria-haspopup={popup}
      aria-expanded={popup ? !!expanded : undefined}
      disabled={disabled}
      title={title}
      onClick={onClick}
    >
      {selected && check && <Icon name="check" />}
      {children}
      {count != null && <span className="sn-chip-n">{count}</span>}
      {trailingIcon && <Icon name={trailingIcon} className="sn-chip-trail" />}
    </button>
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

/** "01:36 ───●──── 04:11" */
export function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

interface SeekBarProps {
  position: number
  duration: number
  onSeek: (sec: number) => void
  compact?: boolean
}

/** Waterline seek with times. compact = player bar (5px knob, 10px mono). */
export function SeekBar({ position, duration, onSeek, compact }: SeekBarProps) {
  const [preview, setPreview] = useState<number | null>(null)
  const frac = duration > 0 ? position / duration : 0
  return (
    <div className={`sn-seek ${compact ? 'is-compact' : ''}`}>
      <Slider
        round={!compact}
        label="Seek"
        value={preview !== null && duration > 0 ? preview / duration : frac}
        knob={compact ? 5 : 7}
        height={compact ? 9 : 14}
        onChange={(v) => setPreview(v * duration)}
        onCommit={(v) => {
          setPreview(null)
          onSeek(v * duration)
        }}
        valueText={(v) => `${formatTime(v * duration)} of ${formatTime(duration)}`}
        step={duration > 0 ? 5 / duration : 0.02}
      />
      <div className="sn-times">
        <span>{formatTime(preview ?? position)}</span>
        <span>{formatTime(duration)}</span>
      </div>
    </div>
  )
}
