import { useRef, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'

export interface SubnavTabLinkItem {
  id: string
  label: string
  to: string
  icon?: string
  active?: boolean
  count?: number | null
}

export interface SubnavTabButtonItem<T extends string = string> {
  id: T
  label: string
  icon?: string
  count?: number | null
}

export function SubnavLinkTabs({
  items,
  ariaLabel,
  className = '',
}: {
  items: readonly SubnavTabLinkItem[]
  ariaLabel: string
  className?: string
}) {
  if (items.length === 0) return null
  return (
    <nav aria-label={ariaLabel} className={`ws-subnav-tabs ${className}`.trim()}>
      {items.map((item) => (
        <Link
          key={item.id}
          to={item.to}
          aria-current={item.active ? 'page' : undefined}
          className={`ws-subnav-tab ${item.active ? 'is-active' : ''}`}
        >
          {item.icon && (
            <span className="material-symbols-outlined" aria-hidden="true">
              {item.icon}
            </span>
          )}
          <span>{item.label}</span>
          {item.count != null && <span className="ws-subnav-tab__count">{item.count}</span>}
        </Link>
      ))}
    </nav>
  )
}

export function SubnavButtonTabs<T extends string>({
  items,
  activeId,
  onChange,
  ariaLabel,
  className = '',
}: {
  items: readonly SubnavTabButtonItem<T>[]
  activeId: T
  onChange: (id: T) => void
  ariaLabel: string
  className?: string
}) {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([])
  if (items.length === 0) return null

  const activeIndex = Math.max(0, items.findIndex((item) => item.id === activeId))

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % items.length
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + items.length) % items.length
    else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = items.length - 1
    if (nextIndex === null) return
    event.preventDefault()
    const target = items[nextIndex]
    if (!target) return
    onChange(target.id)
    buttonRefs.current[nextIndex]?.focus()
  }

  return (
    <div role="tablist" aria-label={ariaLabel} className={`ws-subnav-tabs ${className}`.trim()}>
      {items.map((item, index) => {
        const active = item.id === activeId
        return (
          <button
            key={item.id}
            ref={(el) => { buttonRefs.current[index] = el }}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={index === activeIndex ? 0 : -1}
            className={`ws-subnav-tab ${active ? 'is-active' : ''}`}
            onClick={() => onChange(item.id)}
            onKeyDown={(event) => handleKeyDown(event, index)}
          >
            {item.icon && (
              <span className="material-symbols-outlined" aria-hidden="true">
                {item.icon}
              </span>
            )}
            <span>{item.label}</span>
            {item.count != null && <span className="ws-subnav-tab__count">{item.count}</span>}
          </button>
        )
      })}
    </div>
  )
}
