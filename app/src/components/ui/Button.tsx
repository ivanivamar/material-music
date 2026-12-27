/**
 * The buttons of the screens that aren't redesigned yet, by their old names. They are drawn by the design's own
 * Chip and Ib (mm/kit.tsx): there is one button in the app. New code uses mm/kit directly.
 */
import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'
import { Icon, type IconName } from '../../design/icons'
import { Chip, TextButton, cx } from '../../mm/kit'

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

