/**
 * The outlined fields of popup forms, the only text inputs besides search. The label sits in the border once
 * there is something in the field. `hideLabel`: no label drawn (a row of controls), it is only read out.
 */
import { useState, type CSSProperties, type InputHTMLAttributes, type ReactNode, type Ref, type TextareaHTMLAttributes } from 'react'
import { cx } from './kit'

interface Base {
  label: string
  hideLabel?: boolean
  bad?: boolean
  flex?: number
  box?: CSSProperties
}

function Outline({ label, hideLabel, bad, flex, box, children }: Base & { children: ReactNode }) {
  return (
    <label className={cx('o tx', bad && 'bad')} style={flex || box ? { flex, ...box } : undefined}>
      <fieldset className="ol" aria-hidden="true">
        {!hideLabel && (
          <legend>
            <span>{label}</span>
          </legend>
        )}
      </fieldset>
      {!hideLabel && <span className="ll">{label}</span>}
      {children}
    </label>
  )
}

export function Field({ label, hideLabel, bad, flex, box, inputRef, ...input }: Base & { inputRef?: Ref<HTMLInputElement> } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Outline {...{ label, hideLabel, bad, flex, box }}>
      <input ref={inputRef} autoComplete="off" aria-label={hideLabel ? label : undefined} placeholder={input.type === 'date' || input.type === 'time' ? undefined : ' '} aria-invalid={bad || undefined} {...input} />
    </Outline>
  )
}

/** Several lines (three by default). */
export function Area({ label, hideLabel, bad, flex, box, ...area }: Base & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <Outline {...{ label, hideLabel, bad, flex }} box={{ height: 112, ...box }}>
      <textarea rows={3} placeholder=" " aria-invalid={bad || undefined} {...area} />
    </Outline>
  )
}

/** Digits only, kept between min and max; left empty it goes back to the last number. */
export function NumField({ value, onChange, min = 0, max = 9999, ...base }: Base & { value: number; onChange: (n: number) => void; min?: number; max?: number }) {
  const [typed, setTyped] = useState<string | null>(null)
  const clamp = (n: number) => Math.max(min, Math.min(max, n))
  return (
    <Field
      {...base}
      inputMode="numeric"
      value={typed ?? String(value)}
      onFocus={() => setTyped(String(value))}
      onBlur={() => {
        if (typed) onChange(clamp(Number(typed)))
        setTyped(null)
      }}
      onChange={(e) => {
        const t = e.target.value.replace(/\D/g, '').slice(0, String(max).length)
        setTyped(t)
        if (t && Number(t) >= min && Number(t) <= max) onChange(Number(t))
      }}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
        e.preventDefault()
        const n = clamp(value + (e.key === 'ArrowUp' ? 1 : -1))
        onChange(n)
        setTyped(String(n))
      }}
    />
  )
}

/** A field that stands in a page's row instead of a popup form (Settings). */
export const PillField = ({ label, ...input }: { label: string } & InputHTMLAttributes<HTMLInputElement>) => <input className="sin" aria-label={label} autoComplete="off" spellCheck={false} {...input} />
