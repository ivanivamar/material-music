/** Old names of the shared switch, group and chip (drawn by mm/kit.tsx), and the clock of a song. */
import type { MouseEvent, ReactNode } from 'react'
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

export function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}
