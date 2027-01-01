import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'
import { Icon, type IconName } from './Icon'

export type ButtonKind = 'main' | 'plain' | 'needs' | 'danger'

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> {
  kind: ButtonKind
  icon?: IconName
  iconOnly?: boolean
  type?: 'button' | 'submit' | 'reset'
  children?: ReactNode
  ref?: Ref<HTMLButtonElement>
}

export function Button({
  kind,
  icon,
  iconOnly,
  disabled,
  onClick,
  type = 'button',
  className,
  children,
  ...rest
}: ButtonProps) {
  const classes = className ? `ui-button ${className}` : 'ui-button'
  return (
    <button
      type={type}
      className={classes}
      data-kind={kind}
      data-icon-only={iconOnly ? 'true' : undefined}
      disabled={disabled}
      onClick={onClick}
      {...rest}
    >
      {icon ? <Icon name={icon} /> : null}
      {children}
    </button>
  )
}
