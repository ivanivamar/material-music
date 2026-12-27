/**
 * Material Music buttons (material-music.css: .sn-btn pills, .sn-icon-btn discs). Shapes have jobs: pills are actions,
 * round discs are icon actions, white is the one main action of a view.
 */
import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'
import { Icon, type IconName } from '../../design/icons'

/** Older variant names map onto the four Material Music pills: primary (white), tonal (fill), outlined, text. */
export type ButtonVariant =
  | 'filled'
  | 'primary'
  | 'brand'
  | 'tonal'
  | 'secondary'
  | 'outlined'
  | 'outlined-ink'
  | 'ghost'
  | 'plain'
  | 'text'
  | 'danger'
  | 'danger-outlined'
  | 'error'
  | 'album'
  | 'dj'
  | 'dj-outlined'
  | 'warn'
  | 'warn-outlined'

const PILL: Record<ButtonVariant, string> = {
  filled: 'sn-btn--primary',
  primary: 'sn-btn--primary',
  brand: 'sn-btn--primary',
  album: 'sn-btn--primary',
  dj: 'sn-btn--primary',
  warn: 'sn-btn--primary',
  tonal: '',
  secondary: '',
  outlined: 'sn-btn--outlined',
  'outlined-ink': 'sn-btn--outlined',
  'dj-outlined': 'sn-btn--outlined',
  'warn-outlined': 'sn-btn--outlined',
  'danger-outlined': 'sn-btn--outlined sn-btn--danger',
  ghost: 'sn-btn--text',
  plain: 'sn-btn--text',
  text: 'sn-btn--text',
  danger: 'sn-btn--danger',
  error: 'sn-btn--danger',
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  /** sm 28 · md 36 · lg / xl 44 */
  size?: 'sm' | 'md' | 'lg' | 'xl'
  icon?: IconName
  /** trailing icon (a dropdown chevron) */
  endIcon?: IconName
  children?: ReactNode
  ref?: Ref<HTMLButtonElement>
}

export function Button({ variant = 'primary', size = 'md', icon, endIcon, children, className, type = 'button', ...rest }: ButtonProps) {
  const cls = ['sn-btn', PILL[variant], size === 'sm' && 'sn-btn--sm', (size === 'lg' || size === 'xl') && 'sn-btn--lg', className].filter(Boolean).join(' ')
  return (
    <button type={type} className={cls} {...rest}>
      {icon && <Icon name={icon} filled={icon === 'playF' || icon === 'play_arrow' || icon === 'pause'} />}
      {children}
      {endIcon && <Icon name={endIcon} className="sn-btn-end" />}
    </button>
  )
}

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'title'> {
  icon: IconName
  /** accessible name (required: icon-only) */
  label: string
  /** sm 32 · md 40 (lg / xl kept for older call sites: 40) */
  size?: 'sm' | 'md' | 'lg' | 'xl'
  /**
   * standard: bare · strong: bare, white · soft / tonal / filled: round fill · outlined: ring ·
   * transport: the bar's big play glyph · play / play-lg: the white disc · overlay: the glass disc on art
   */
  variant?: 'standard' | 'strong' | 'soft' | 'tonal' | 'filled' | 'outlined' | 'transport' | 'play' | 'play-lg' | 'overlay'
  shape?: 'round' | 'square'
  /** grey at rest (bars, rows) */
  bare?: boolean
  /** toggle state: the glyph turns lavender and fills */
  pressed?: boolean
  /** filled glyph */
  filled?: boolean
  /** tooltip; defaults to `label`, pass null for none */
  title?: string | null
  /** this button opens a menu */
  more?: boolean
  /** busy (a song buffering): a turning ring around the button */
  loading?: boolean
  ref?: Ref<HTMLButtonElement>
}

const IB: Record<NonNullable<IconButtonProps['variant']>, string> = {
  standard: '',
  strong: '',
  soft: 'sn-icon-btn--filled',
  tonal: 'sn-icon-btn--filled',
  filled: 'sn-icon-btn--filled',
  outlined: 'sn-icon-btn--outlined',
  transport: 'sn-icon-btn--transport',
  play: 'sn-icon-btn--play',
  'play-lg': 'sn-icon-btn--play sn-icon-btn--play-lg',
  overlay: 'sn-icon-btn--overlay',
}

/** Round icon-only button. The one definition for close, back, more and toolbar icons. */
export function IconButton({ icon, label, size = 'md', variant = 'standard', bare, pressed, filled, title, more, loading, className, type = 'button', ...rest }: IconButtonProps) {
  const solid = variant === 'transport' || variant === 'play' || variant === 'play-lg' || variant === 'overlay'
  const cls = ['sn-icon-btn', IB[variant], size === 'sm' && 'sn-icon-btn--sm', pressed && 'sn-icon-btn--on', bare && !pressed && 'sn-icon-btn--muted', loading && 'is-buffering', className].filter(Boolean).join(' ')
  return (
    <button
      type={type}
      className={cls}
      aria-label={label}
      title={title === null ? undefined : (title ?? label)}
      aria-pressed={pressed}
      aria-haspopup={more ? 'menu' : undefined}
      data-more={more ? 'true' : undefined}
      aria-busy={loading || undefined}
      {...rest}
    >
      <Icon name={icon} filled={filled ?? (solid || pressed || undefined)} />
      {loading && <span className="sn-busy-ring" aria-hidden />}
    </button>
  )
}

export type PlayState = 'playing' | 'paused' | 'buffering'

interface PlayButtonProps {
  state: PlayState
  onClick?: () => void
  /** 72 = the large disc (full player), 56 = header disc, under 48 = the bar's transport glyph */
  size?: number
  className?: string
}

/** Play / pause: the white disc (headers, full player) or the bare transport glyph (bars). */
export function PlayButton({ state, onClick, size = 56, className }: PlayButtonProps) {
  const label = state === 'paused' ? 'Play' : 'Pause'
  const variant = size >= 64 ? 'play-lg' : size >= 48 ? 'play' : 'transport'
  return (
    <IconButton
      icon={state === 'paused' ? 'play_arrow' : 'pause'}
      label={label}
      variant={variant}
      loading={state === 'buffering'}
      className={className}
      onClick={onClick}
    />
  )
}
