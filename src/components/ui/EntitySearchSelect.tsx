import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { InstantTooltip } from './InstantTooltip'
import {
  resolvePortalContainer,
  supportsPopoverApi,
  usePopoverDismiss,
  usePopoverPosition,
  useTopLayerPopover,
} from './date-picker-utils'
import './entity-search-select.css'

export interface EntitySearchOption {
  id: number | string
  primaryLabel: string
  secondaryLabel?: string | null
  metaLabel?: string | null
  badgeLabel?: string | null
  /** Non-empty conflict reason disables selection and displays an inline red COI/conflict badge. */
  conflictReason?: string | null
  disabled?: boolean
}

export interface EntitySearchSelectProps {
  id?: string
  label?: string
  required?: boolean
  value: number | string | null
  selectedOption?: EntitySearchOption | null
  onChange: (value: number | string | null, option: EntitySearchOption | null) => void
  loadOptions?: (query: string, signal: AbortSignal) => Promise<EntitySearchOption[]>
  options?: EntitySearchOption[]
  debounceMs?: number
  placeholder?: string
  emptyText?: string
  loadingText?: string
  errorText?: string | null
  disabled?: boolean
  allowClear?: boolean
  ariaLabel?: string
  className?: string
}

function isOptionBlocked(option: EntitySearchOption): boolean {
  return Boolean(option.disabled || option.conflictReason?.trim())
}

function matchesQuery(option: EntitySearchOption, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return (
    option.primaryLabel.toLowerCase().includes(q)
    || (option.secondaryLabel ?? '').toLowerCase().includes(q)
    || (option.metaLabel ?? '').toLowerCase().includes(q)
    || (option.badgeLabel ?? '').toLowerCase().includes(q)
    || String(option.id).toLowerCase().includes(q)
  )
}

export function EntitySearchSelect({
  id,
  label,
  required = false,
  value,
  selectedOption = null,
  onChange,
  loadOptions,
  options,
  debounceMs = 250,
  placeholder = 'Tìm kiếm theo tên, mã hoặc email…',
  emptyText = 'Không tìm thấy mục phù hợp.',
  loadingText = 'Đang tìm kiếm…',
  errorText = null,
  disabled = false,
  allowClear = true,
  ariaLabel,
  className = '',
}: EntitySearchSelectProps) {
  const autoId = useId()
  const inputId = id ?? `${autoId}-input`
  const listboxId = `${autoId}-listbox`

  const rootRef = useRef<HTMLDivElement>(null)
  const controlRef = useRef<HTMLDivElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const requestGen = useRef(0)
  const [triggerWidth, setTriggerWidth] = useState<number | undefined>(undefined)

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [asyncItems, setAsyncItems] = useState<EntitySearchOption[]>([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1)
  const [lastSelected, setLastSelected] = useState<EntitySearchOption | null>(selectedOption)

  useEffect(() => {
    if (selectedOption) {
      setLastSelected(selectedOption)
    } else if (value === null || value === '') {
      setLastSelected(null)
    }
  }, [selectedOption, value])

  const resolvedSelected = useMemo(() => {
    if (value === null || value === '') return null
    if (selectedOption && String(selectedOption.id) === String(value)) return selectedOption
    const fromStatic = options?.find((item) => String(item.id) === String(value))
    if (fromStatic) return fromStatic
    const fromAsync = asyncItems.find((item) => String(item.id) === String(value))
    if (fromAsync) return fromAsync
    if (lastSelected && String(lastSelected.id) === String(value)) return lastSelected
    return null
  }, [value, selectedOption, options, asyncItems, lastSelected])

  const visibleItems = useMemo(() => {
    if (loadOptions) return asyncItems
    const source = options ?? []
    return source.filter((item) => matchesQuery(item, query))
  }, [loadOptions, asyncItems, options, query])

  // Async debounced loader with AbortController + generation guard
  useEffect(() => {
    if (!loadOptions || !open || disabled) return
    const gen = ++requestGen.current
    const controller = new AbortController()
    setLoading(true)
    setLoadError(null)

    const timer = window.setTimeout(() => {
      void loadOptions(query.trim(), controller.signal)
        .then((items) => {
          if (controller.signal.aborted || gen !== requestGen.current) return
          setAsyncItems(Array.isArray(items) ? items : [])
          setLoadError(null)
        })
        .catch(() => {
          if (controller.signal.aborted || gen !== requestGen.current) return
          setLoadError('Không thể tải danh sách lựa chọn. Vui lòng thử lại.')
        })
        .finally(() => {
          if (!controller.signal.aborted && gen === requestGen.current) {
            setLoading(false)
          }
        })
    }, debounceMs)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [loadOptions, open, query, debounceMs, disabled])

  const closeDropdown = useCallback(() => {
    setOpen(false)
    setQuery('')
  }, [])

  useLayoutEffect(() => {
    if (!open) return
    const syncWidth = () => {
      const w = controlRef.current?.getBoundingClientRect().width
      if (w && w > 0) setTriggerWidth(Math.round(w))
    }
    syncWidth()
    window.addEventListener('resize', syncWidth)
    return () => window.removeEventListener('resize', syncWidth)
  }, [open])

  const coords = usePopoverPosition(open, controlRef, popoverRef, triggerWidth ?? 320, 280)
  useTopLayerPopover(open, popoverRef)
  usePopoverDismiss(open, rootRef, popoverRef, closeDropdown)

  // Reset highlighted index whenever items change
  useEffect(() => {
    if (!open) {
      setHighlightedIndex(-1)
      return
    }
    const firstSelectable = visibleItems.findIndex((item) => !isOptionBlocked(item))
    setHighlightedIndex(firstSelectable)
  }, [open, visibleItems])

  const selectOption = (option: EntitySearchOption) => {
    if (isOptionBlocked(option)) return
    setLastSelected(option)
    onChange(option.id, option)
    setOpen(false)
    setQuery('')
  }

  const clearSelection = () => {
    setLastSelected(null)
    setQuery('')
    onChange(null, null)
  }

  const moveHighlight = (step: 1 | -1) => {
    if (visibleItems.length === 0) return
    const total = visibleItems.length
    let cursor = highlightedIndex
    for (let tried = 0; tried < total; tried += 1) {
      cursor = cursor < 0 ? (step === 1 ? 0 : total - 1) : (cursor + step + total) % total
      if (!isOptionBlocked(visibleItems[cursor])) {
        setHighlightedIndex(cursor)
        return
      }
    }
    // If every item is blocked, still allow focus indication without selection
    setHighlightedIndex(0)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (!open) {
        setOpen(true)
      } else {
        moveHighlight(1)
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) {
        setOpen(true)
      } else {
        moveHighlight(-1)
      }
    } else if (event.key === 'Enter' && open) {
      event.preventDefault()
      const current = highlightedIndex >= 0 ? visibleItems[highlightedIndex] : null
      if (current && !isOptionBlocked(current)) {
        selectOption(current)
      }
    } else if (event.key === 'Escape' && open) {
      event.preventDefault()
      setOpen(false)
      setQuery('')
    }
  }

  const inputValue = open
    ? query
    : resolvedSelected
      ? `${resolvedSelected.primaryLabel}${resolvedSelected.secondaryLabel ? ` (${resolvedSelected.secondaryLabel})` : ''}`
      : value !== null && value !== ''
        ? String(value)
        : ''

  const activeDescendantId = open && highlightedIndex >= 0 && visibleItems[highlightedIndex]
    ? `${autoId}-opt-${highlightedIndex}`
    : undefined

  return (
    <div ref={rootRef} className={`ess-root ${className}`.trim()}>
      {label && (
        <label htmlFor={inputId} className="ess-label">
          <span>{label}</span>
          {required && <span className="ess-required" aria-hidden="true">*</span>}
        </label>
      )}

      <div ref={controlRef} className={`ess-control${disabled ? ' is-disabled' : ''}${errorText ? ' has-error' : ''}`}>
        <span className="material-symbols-outlined ess-leading-icon" aria-hidden="true">
          search
        </span>
        <input
          id={inputId}
          type="text"
          role="combobox"
          autoComplete="off"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={activeDescendantId}
          aria-label={!label ? (ariaLabel ?? placeholder) : undefined}
          aria-required={required || undefined}
          aria-invalid={Boolean(errorText) || undefined}
          disabled={disabled}
          value={inputValue}
          placeholder={placeholder}
          onFocus={() => {
            if (!disabled) setOpen(true)
          }}
          onChange={(event) => {
            setQuery(event.target.value)
            if (!open) setOpen(true)
          }}
          onKeyDown={handleKeyDown}
          className="ess-input"
        />
        {allowClear && !disabled && (value !== null && value !== '' || query.length > 0) && (
          <InstantTooltip content="Xóa lựa chọn">
            <button
              type="button"
              className="ess-clear-btn"
              aria-label="Xóa lựa chọn"
              onClick={clearSelection}
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">close</span>
            </button>
          </InstantTooltip>
        )}
      </div>

      {resolvedSelected && !open && resolvedSelected.metaLabel && (
        <div className="ess-selected-hint">
          <strong>Đã chọn:</strong>
          <span>{resolvedSelected.metaLabel}</span>
        </div>
      )}

      {errorText && (
        <p role="alert" className="ess-error">{errorText}</p>
      )}

      {open && !disabled && createPortal(
        <div
          ref={popoverRef}
          popover={supportsPopoverApi() ? 'manual' : undefined}
          data-placement={coords.placement}
          className="ess-popover ess-popover--portal"
          style={{
            top: `${coords.top}px`,
            left: `${coords.left}px`,
            width: triggerWidth ? `${triggerWidth}px` : undefined,
          }}
        >
          {loading ? (
            <div role="status" className="ess-status-row">{loadingText}</div>
          ) : loadError ? (
            <div role="alert" className="ess-status-row ess-status-row--error">{loadError}</div>
          ) : visibleItems.length === 0 ? (
            <div className="ess-status-row">{emptyText}</div>
          ) : (
            <ul id={listboxId} role="listbox" className="ess-listbox">
              {visibleItems.map((option, index) => {
                const blocked = isOptionBlocked(option)
                const selected = value !== null && value !== '' && String(option.id) === String(value)
                const highlighted = index === highlightedIndex
                return (
                  <li
                    key={String(option.id)}
                    id={`${autoId}-opt-${index}`}
                    role="option"
                    aria-selected={selected}
                    aria-disabled={blocked || undefined}
                    className={`ess-option${selected ? ' is-selected' : ''}${highlighted ? ' is-highlighted' : ''}${blocked ? ' is-disabled' : ''}`}
                    onMouseEnter={() => {
                      if (!blocked) setHighlightedIndex(index)
                    }}
                    onMouseDown={(event) => {
                      // Prevent input blur before click selection runs
                      event.preventDefault()
                    }}
                    onClick={() => {
                      if (!blocked) selectOption(option)
                    }}
                  >
                    <div className="ess-option__body">
                      <div className="ess-option__line1">
                        <span className="ess-option__primary">{option.primaryLabel}</span>
                        {option.badgeLabel && (
                          <span className="ess-option__badge">{option.badgeLabel}</span>
                        )}
                      </div>
                      {(option.secondaryLabel || option.metaLabel) && (
                        <span className="ess-option__secondary">
                          {[option.secondaryLabel, option.metaLabel].filter(Boolean).join(' · ')}
                        </span>
                      )}
                    </div>
                    {option.conflictReason && (
                      <span className="ess-option__conflict" title={option.conflictReason}>
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">block</span>
                        <span>{option.conflictReason}</span>
                      </span>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>,
        resolvePortalContainer(controlRef.current),
      )}
    </div>
  )
}
