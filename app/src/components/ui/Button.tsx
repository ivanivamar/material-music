/**
 * The buttons of the screens that aren't redesigned yet, by their old names. They are drawn by the design's own
 * Chip and Ib (mm/kit.tsx): there is one button in the app. New code uses mm/kit directly.
 */
import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'
import { Icon, type IconName } from '../../design/icons'
import { Chip, Ib, TextButton, cx } from '../../mm/kit'

export type ButtonVariant = 'primary' | 'secondary' | 'outlined' | 'text'
type Size = 'sm' | 'md'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: Size
  icon?: IconName
  children?: ReactNode
  ref?: Ref<HTMLButtonElement>
}

export function Button({ variant = 'primary', size = 'md', icon, children, className, style, ...rest }: ButtonProps) {
  const h = size === 'sm' ? 40 : 48
  const body = (
    <>
      {icon && <Icon name={icon} filled={icon === 'playF' || icon === 'play_arrow'} style={{ fontSize: 22 }} />}
      {children}
    </>
  )
  if (variant === 'text')
    return (
      <TextButton className={cx('ib mm-tb', className)} style={{ height: h, borderRadius: h / 2, ...style }} {...rest}>
        {body}
      </TextButton>
    )
  return (
    <Chip lead={variant === 'primary'} className={className} style={{ minHeight: h, borderRadius: h / 2, padding: icon ? '0 20px 0 14px' : '0 20px', gap: 10, whiteSpace: 'nowrap', flex: 'none', ...(size === 'sm' ? { fontSize: 15 } : null), ...style }} {...rest}>
      {body}
    </Chip>
  )
}

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'title'> {
  icon: IconName
  label: string
  size?: Size
  /** filled / outlined: on a round of its own · play-lg: the page's play button · overlay: over a picture */
  variant?: 'standard' | 'filled' | 'outlined' | 'play' | 'play-lg' | 'overlay'
  bare?: boolean
  pressed?: boolean
  filled?: boolean
  title?: string | null
  more?: boolean
  loading?: boolean
  ref?: Ref<HTMLButtonElement>
}

export function IconButton({ icon, label, size = 'md', variant = 'standard', bare, pressed, filled, title, more, loading, style, ...rest }: IconButtonProps) {
  const play = variant === 'play' || variant === 'play-lg'
  const d = play ? (variant === 'play-lg' ? 64 : 48) : size === 'sm' ? 40 : 48
  const look = play ? { background: 'var(--circle)', color: 'var(--on)' } : variant === 'overlay' ? { background: 'rgba(0,0,0,.5)', color: '#fff' } : variant === 'standard' ? { background: 'none', color: pressed ? 'var(--blue)' : bare ? 'var(--q)' : undefined } : { background: 'var(--pill)', color: pressed ? 'var(--blue)' : undefined }
  return (
    <Ib
      bare
      label={label}
      on={pressed}
      title={title === null ? undefined : (title ?? label)}
      aria-haspopup={more ? 'menu' : undefined}
      data-more={more ? 'true' : undefined}
      aria-busy={loading || undefined}
      style={{ width: d, height: d, padding: 0, borderRadius: d / 2, display: 'grid', placeItems: 'center', flex: 'none', ...look, ...style }}
      {...rest}
    >
      <Icon name={icon} filled={filled ?? (play || pressed || undefined)} style={{ fontSize: play ? d / 2 : size === 'sm' ? 22 : 24 }} />
    </Ib>
  )
}
