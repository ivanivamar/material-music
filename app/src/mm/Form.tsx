/**
 * The popup form, the only one in the app: title and close, a body that scrolls, Cancel and one lead button.
 * Everything you fill in (playlist, rules, show, song, album, tags, remove) opens in this.
 */
import type { CSSProperties, ReactNode } from 'react'
import { useIsPhone } from '../state/viewport'
import { Chip, Ib, sx } from './kit'
import { Popup } from './Popup'

export const FORM_AT: CSSProperties = { zIndex: 5, top: 88, left: 0, right: 0, bottom: 'auto', margin: '0 auto', maxWidth: 'calc(100% - 48px)', height: 'auto', maxHeight: 'min(840px, calc(100% - 216px))', transformOrigin: '50% 40%' }

export const FormHead = ({ title, onClose }: { title: ReactNode; onClose: () => void }) => (
  <header style={sx('flex: none; display: flex; align-items: center; padding: 18px 16px 6px 28px')}>
    <h2 style={sx('flex: 1; min-width: 0; margin: 0; font-size: 26px; font-weight: 400')}>{title}</h2>
    <Ib label="Close" icon="close" onClick={onClose} />
  </header>
)

interface FormProps {
  title: string
  width: number
  /** the lead button */
  submit: string
  onSubmit: () => void
  onClose: () => void
  /** the lead button can't be pressed, and why */
  off?: string | false | null
  danger?: boolean
  /** the children lay out (and scroll) themselves */
  bare?: boolean
  children: ReactNode
}

export function FormShell({ title, width, submit, onSubmit, onClose, off, danger, bare, children }: FormProps) {
  return (
    <Popup label={title} scrim className="dsheet" onClose={onClose} style={{ ...FORM_AT, width }}>
      <form
        className="edform"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          if (!off) onSubmit()
        }}
        style={sx('flex: 1; min-height: 0; display: flex; flex-direction: column')}
      >
        <FormHead title={title} onClose={onClose} />
        {bare ? children : <div style={sx('flex: 1; min-height: 0; overflow-y: auto; padding: 14px 28px 8px')}>{children}</div>}
        <div style={sx('flex: none; display: flex; align-items: center; justify-content: flex-end; gap: 12px; padding: 16px 28px 24px')}>
          {off && <span style={sx('flex: 1; color: var(--q); font-size: 15px')}>{off}</span>}
          <Chip onClick={onClose}>Cancel</Chip>
          <Chip type="submit" lead disabled={!!off} style={danger ? { background: 'var(--err)', color: 'var(--bg)' } : undefined}>
            {submit}
          </Chip>
        </div>
      </form>
    </Popup>
  )
}

/** The same popup with nothing to fill in: the details of a song, album or artist. */
export const InfoPopup = ({ title, sub, onClose, children }: { title: string; sub?: string; onClose: () => void; children: ReactNode }) => (
  <Popup label={title} scrim className="dsheet" onClose={onClose} style={{ ...FORM_AT, width: 560 }}>
    <div className="edform" style={sx('flex: 1; min-height: 0; display: flex; flex-direction: column')}>
      <FormHead title={title} onClose={onClose} />
      <div style={sx('flex: 1; min-height: 0; overflow-y: auto; padding: 0 28px 24px')}>
        {sub && <p style={sx('margin: 0 0 14px; color: var(--q); font-size: 16px')}>{sub}</p>}
        {children}
      </div>
    </div>
  </Popup>
)

/** What is wrong, under its field. */
export const FieldError = ({ children }: { children: ReactNode }) =>
  children ? (
    <p role="alert" style={sx('margin: 8px 0 0 20px; color: var(--err); font-size: 15px')}>
      {children}
    </p>
  ) : null

/** A line that explains a field. */
export const FieldHint = ({ children, style }: { children: ReactNode; style?: CSSProperties }) => <p style={sx('margin: 8px 4px 0 20px; color: var(--q); font-size: 15px; line-height: 1.4', style)}>{children}</p>

/** Cover on the left, fields on the right; on the phone the cover is on top. */
export function FormCover({ cover, children }: { cover: ReactNode; children: ReactNode }) {
  const phone = useIsPhone()
  return (
    <div className={phone ? 'pcol' : undefined} style={phone ? undefined : sx('display: flex; gap: 28px')}>
      <div className="mm-fcov">{cover}</div>
      <div style={sx('flex: 1; min-width: 0')}>{children}</div>
    </div>
  )
}
