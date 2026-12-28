/** What the screens before the app share: the page with its glow, the big logo, and a message with its buttons. */
import { useId, type ReactNode } from 'react'
import { useIsPhone } from '../state/viewport'
import { cx } from './kit'
import { useTheme } from './theme'

export function StartPage({ children, rise, tint, back }: { children?: ReactNode; /** the background, on the page where it is chosen */ back?: ReactNode; /** the blue light comes up, as when the DJ talks */ rise?: boolean; /** a cover's colour over the page */ tint?: string | null }) {
  const theme = useTheme()
  const phone = useIsPhone()
  return (
    <div className={cx(theme, 'app mst', phone && 'mstp')}>
      <div className={cx('fau', tint && 'on')} style={{ color: tint ?? undefined }} />
      <div className="glow" />
      {back}
      <div className={cx('voice', rise && 'on')} aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      {children}
    </div>
  )
}

const BARS = [85, 259, 427, 259, 85]

/** The logo as five bars that can play. */
export function Logo({ size, run, className }: { size: number; run?: boolean; className?: string }) {
  const id = useId()
  return (
    <svg className={cx('lgo', className, run && 'run')} aria-hidden="true" width={size} height={size} viewBox="-39 0 854 854">
      <defs>
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="60" y1="120" x2="730" y2="720">
          <stop offset="0" stopColor="#5b8dff" />
          <stop offset=".36" stopColor="#8f8bff" />
          <stop offset=".7" stopColor="#ff8fb8" />
          <stop offset="1" stopColor="#ffc27a" />
        </linearGradient>
      </defs>
      {BARS.map((h, i) => (
        <rect key={i} x={i * 173} y={427 - h} width="84" height={2 * h} rx="42" fill={`url(#${id})`} />
      ))}
    </svg>
  )
}
