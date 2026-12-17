import type { ButtonHTMLAttributes, MouseEventHandler } from 'react'
import { Link } from 'react-router-dom'
import { InstantTooltip } from './InstantTooltip'

export type IconActionTone = 'neutral' | 'primary' | 'danger' | 'success' | 'warning'

export interface IconActionButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'title' | 'aria-label'> {
  icon: string
  /** Accessible name & hover tooltip (e.g. "Xem trước", "Tải xuống", "Xóa"). */
  label: string
  tone?: IconActionTone
  /** Optional subtle border for standalone utility buttons outside table rows. */
  bordered?: boolean
  /** Optional compact numeric badge (e.g. open inline comment count). */
  badgeCount?: number
  /** Show spinning progress icon & disable interactions. */
  loading?: boolean
  /** Optional React Router destination; renders as a Link when provided. */
  to?: string
  /** Optional external URL; renders as an anchor opening safely in a new tab. */
  href?: string
  size?: 'sm' | 'md'
}

export function IconActionButton({
  icon,
  label,
  tone = 'neutral',
  bordered = false,
  badgeCount,
  loading = false,
  to,
  href,
  size = 'md',
  className = '',
  disabled,
  onClick,
  type = 'button',
  ...rest
}: IconActionButtonProps) {
  const isDisabled = Boolean(disabled || loading)
  const classes = [
    'ui-icon-action',
    `ui-icon-action--${tone}`,
    `ui-icon-action--${size}`,
    bordered ? 'ui-icon-action--bordered' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  const content = (
    <>
      <span
        className={`material-symbols-outlined ${loading ? 'animate-spin' : ''}`}
        aria-hidden="true"
      >
        {loading ? 'progress_activity' : icon}
      </span>
      {typeof badgeCount === 'number' && badgeCount > 0 && (
        <span className="ui-icon-action__count" aria-hidden="true">
          {badgeCount > 99 ? '99+' : badgeCount}
        </span>
      )}
    </>
  )

  if (to && !isDisabled) {
    return (
      <InstantTooltip content={label}>
        <Link
          to={to}
          className={classes}
          aria-label={label}
          title={label}
          onClick={onClick as unknown as MouseEventHandler<HTMLAnchorElement>}
        >
          {content}
        </Link>
      </InstantTooltip>
    )
  }

  if (href && !isDisabled) {
    return (
      <InstantTooltip content={label}>
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className={classes}
          aria-label={label}
          title={label}
        >
          {content}
        </a>
      </InstantTooltip>
    )
  }

  return (
    <InstantTooltip content={label} disabled={isDisabled}>
      <button
        type={type}
        className={classes}
        aria-label={label}
        title={label}
        disabled={isDisabled}
        onClick={onClick}
        {...rest}
      >
        {content}
      </button>
    </InstantTooltip>
  )
}
