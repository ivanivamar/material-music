/** The outlined text field of popup forms. Its label sits in the border once there is something in it. */
import type { InputHTMLAttributes, Ref } from 'react'
import { cx } from './kit'

export function Field({ label, bad, flex, inputRef, ...input }: { label: string; bad?: boolean; flex?: number; inputRef?: Ref<HTMLInputElement> } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={cx('o tx', bad && 'bad')} style={flex ? { flex } : undefined}>
      <fieldset className="ol" aria-hidden="true">
        <legend>
          <span>{label}</span>
        </legend>
      </fieldset>
      <span className="ll">{label}</span>
      <input ref={inputRef} autoComplete="off" placeholder={input.type === 'date' || input.type === 'time' ? undefined : ' '} aria-invalid={bad || undefined} {...input} />
    </label>
  )
}
