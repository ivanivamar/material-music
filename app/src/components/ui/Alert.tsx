/**
 * Alert: the one inline banner inside a page for "needs you" / status messages (DS sn-alert, the same look as
 * the Concerts "couldn't update" alert). Not a toast (those float) and not a card (content).
 * tone: warn (amber) · danger (red) · info (neutral).
 */
import type { ReactNode } from 'react'
import { Icon, type IconName } from '../../design/icons'

export type AlertTone = 'warn' | 'danger' | 'info'

export function Alert({ tone = 'warn', icon, title, children, actions, role = 'status', className }: { tone?: AlertTone; icon?: IconName | null; title?: ReactNode; children?: ReactNode; actions?: ReactNode; role?: 'status' | 'alert'; className?: string }) {
  const ic = icon === null ? null : (icon ?? (tone === 'info' ? 'info' : 'error'))
  return (
    <div className={`sn-alert is-${tone} ${className ?? ''}`} role={role}>
      {ic && <Icon name={ic} />}
      <div>
        {title && <b>{title}</b>}
        {children && <span>{children}</span>}
      </div>
      {actions}
    </div>
  )
}
