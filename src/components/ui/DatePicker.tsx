import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react'
import { createPortal } from 'react-dom'
import {
  VI_MONTH_SHORT,
  VI_WEEKDAYS,
  buildCalendarGrid,
  extractDatePart,
  formatDisplayDate,
  formatMonthYearVi,
  isDateOutOfBounds,
  maxIsoString,
  normalizeIsoDate,
  parseFlexibleDateInput,
  parseIsoDate,
  resolvePortalContainer,
  supportsPopoverApi,
  usePopoverDismiss,
  usePopoverPosition,
  useTopLayerPopover,
  useVietnamClock,
} from './date-picker-utils'
import './date-picker.css'

export interface DatePickerProps {
  value?: string
  defaultValue?: string
  onChange?: (value: string) => void
  name?: string
  id?: string
  'aria-label'?: string
  'aria-labelledby'?: string
  'aria-describedby'?: string
  'aria-invalid'?: boolean | 'true' | 'false'
  required?: boolean
  disabled?: boolean
  placeholder?: string
  className?: string
  min?: string
  max?: string
  disablePast?: boolean
  /** Keeps calendar past days disabled, while forwarding manual/programmatic changes so a parent form with its own past-date validator can show its domain alert. */
  delegatePastValidation?: boolean
  allowClear?: boolean
  title?: string
  'data-testid'?: string
}

const PAST_DATE_ERROR = 'Không thể chọn ngày trong quá khứ.'

export function DatePicker({
  value,
  defaultValue,
  onChange,
  name,
  id,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  'aria-describedby': ariaDescribedBy,
  'aria-invalid': ariaInvalid,
  required = false,
  disabled = false,
  placeholder = 'Chọn ngày…',
  className = '',
  min,
  max,
  disablePast = false,
  delegatePastValidation = false,
  allowClear = true,
  title,
  'data-testid': testId,
}: DatePickerProps) {
  const autoId = useId()
  const popoverId = `${autoId}-popover`
  const errorId = `${autoId}-error`

  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)

  const clock = useVietnamClock()
  const isControlled = value !== undefined
  const [internalValue, setInternalValue] = useState<string>(() => normalizeIsoDate(defaultValue))
  const currentValue = isControlled ? normalizeIsoDate(value) : internalValue

  const [open, setOpen] = useState(false)
  const [monthPickerOpen, setMonthPickerOpen] = useState(false)
  const [validationError, setValidationError] = useState<string | null>(null)

  const minDate = extractDatePart(min)
  const maxDate = extractDatePart(max)
  const effectiveMinDate = disablePast ? maxIsoString(clock.todayIso, minDate) : minDate

  const initialAnchor = parseIsoDate(currentValue) ?? parseIsoDate(effectiveMinDate) ?? {
    year: clock.year,
    month: clock.month,
    day: clock.day,
  }
  const [viewYear, setViewYear] = useState<number>(initialAnchor.year)
  const [viewMonth, setViewMonth] = useState<number>(initialAnchor.month)

  // Support native form.reset() for uncontrolled usage
  useEffect(() => {
    const form = inputRef.current?.form
    if (!form || isControlled) return
    const handleReset = () => {
      setInternalValue(normalizeIsoDate(defaultValue))
      setValidationError(null)
      inputRef.current?.setCustomValidity('')
    }
    form.addEventListener('reset', handleReset)
    return () => form.removeEventListener('reset', handleReset)
  }, [defaultValue, isControlled])

  const closePopover = useCallback(() => {
    setOpen(false)
    setMonthPickerOpen(false)
  }, [])

  const openPopover = useCallback(() => {
    if (disabled) return
    const anchor = parseIsoDate(currentValue) ?? parseIsoDate(effectiveMinDate) ?? {
      year: clock.year,
      month: clock.month,
      day: clock.day,
    }
    setViewYear(anchor.year)
    setViewMonth(anchor.month)
    setMonthPickerOpen(false)
    setOpen(true)
  }, [disabled, currentValue, effectiveMinDate, clock.year, clock.month, clock.day])

  const coords = usePopoverPosition(open, triggerRef, popoverRef, 296, 360)
  useTopLayerPopover(open, popoverRef)
  usePopoverDismiss(open, rootRef, popoverRef, closePopover, inputRef)

  const commitValue = useCallback((nextIso: string) => {
    setValidationError(null)
    inputRef.current?.setCustomValidity('')
    if (!isControlled) setInternalValue(nextIso)
    onChange?.(nextIso)
  }, [isControlled, onChange])

  const rejectPast = useCallback(() => {
    setValidationError(PAST_DATE_ERROR)
    inputRef.current?.setCustomValidity(PAST_DATE_ERROR)
  }, [])

  const handleSelectDay = (isoDate: string) => {
    if (isDateOutOfBounds(isoDate, effectiveMinDate, maxDate)) return
    commitValue(isoDate)
    closePopover()
    inputRef.current?.focus()
  }

  const handleToday = () => {
    if (isDateOutOfBounds(clock.todayIso, effectiveMinDate, maxDate)) return
    commitValue(clock.todayIso)
    closePopover()
    inputRef.current?.focus()
  }

  const handleClear = () => {
    commitValue('')
    closePopover()
    inputRef.current?.focus()
  }

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (disabled) return
    const raw = event.target.value
    if (raw.trim() === '') {
      commitValue('')
      return
    }
    const parsed = parseFlexibleDateInput(raw)
    if (parsed === null) return
    if (disablePast && !delegatePastValidation && parsed < clock.todayIso) {
      rejectPast()
      return
    }
    commitValue(parsed)
  }

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return
    if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') {
      event.preventDefault()
      if (open) closePopover()
      else openPopover()
    } else if ((event.key === 'Backspace' || event.key === 'Delete') && allowClear && !required && currentValue) {
      event.preventDefault()
      commitValue('')
    }
  }

  const shiftMonth = (delta: number) => {
    let nextM = viewMonth + delta
    let nextY = viewYear
    while (nextM < 1) {
      nextM += 12
      nextY -= 1
    }
    while (nextM > 12) {
      nextM -= 12
      nextY += 1
    }
    setViewYear(nextY)
    setViewMonth(nextM)
  }

  const cells = useMemo(() => buildCalendarGrid(viewYear, viewMonth), [viewYear, viewMonth])
  const todayDisabled = isDateOutOfBounds(clock.todayIso, effectiveMinDate, maxDate)
  const displayText = currentValue ? formatDisplayDate(currentValue) : ''
  const hasInvalid = Boolean(validationError || ariaInvalid === true || ariaInvalid === 'true')
  const describedBy = [ariaDescribedBy, validationError ? errorId : undefined].filter(Boolean).join(' ') || undefined

  const hasPopoverApi = supportsPopoverApi()

  const popoverNode = open && !disabled ? createPortal(
    <div
      ref={popoverRef}
      id={popoverId}
      role="dialog"
      aria-label={ariaLabel ? `Chọn lịch — ${ariaLabel}` : 'Chọn ngày'}
      popover={hasPopoverApi ? 'manual' : undefined}
      data-placement={coords.placement}
      className="ui-dp-popover ui-dp-popover--date"
      style={{ top: `${coords.top}px`, left: `${coords.left}px` }}
      onMouseDown={(event) => {
        // Prevent losing focus/trigger blur loops while clicking buttons inside popover
        event.stopPropagation()
      }}
    >
      <div className="ui-dp-calendar">
        <div className="ui-dp-nav">
          <div className="ui-dp-nav-group">
            <button
              type="button"
              className="ui-dp-nav-btn"
              aria-label="Năm trước"
              onClick={() => setViewYear((y) => y - 1)}
            >
              <span className="material-symbols-outlined" aria-hidden="true">keyboard_double_arrow_left</span>
            </button>
            <button
              type="button"
              className="ui-dp-nav-btn"
              aria-label="Tháng trước"
              onClick={() => shiftMonth(-1)}
            >
              <span className="material-symbols-outlined" aria-hidden="true">chevron_left</span>
            </button>
          </div>

          <button
            type="button"
            className="ui-dp-month-btn"
            aria-expanded={monthPickerOpen}
            onClick={() => setMonthPickerOpen((prev) => !prev)}
          >
            <span>{formatMonthYearVi(viewYear, viewMonth)}</span>
          </button>

          <div className="ui-dp-nav-group">
            <button
              type="button"
              className="ui-dp-nav-btn"
              aria-label="Tháng sau"
              onClick={() => shiftMonth(1)}
            >
              <span className="material-symbols-outlined" aria-hidden="true">chevron_right</span>
            </button>
            <button
              type="button"
              className="ui-dp-nav-btn"
              aria-label="Năm sau"
              onClick={() => setViewYear((y) => y + 1)}
            >
              <span className="material-symbols-outlined" aria-hidden="true">keyboard_double_arrow_right</span>
            </button>
          </div>
        </div>

        {monthPickerOpen ? (
          <div className="ui-dp-months-grid" role="grid" aria-label="Chọn tháng">
            {VI_MONTH_SHORT.map((label, idx) => {
              const m = idx + 1
              return (
                <button
                  key={label}
                  type="button"
                  className={`ui-dp-month-cell ${m === viewMonth ? 'is-active' : ''}`}
                  onClick={() => {
                    setViewMonth(m)
                    setMonthPickerOpen(false)
                  }}
                >
                  {label}
                </button>
              )
            })}
          </div>
        ) : (
          <>
            <div className="ui-dp-weekdays" aria-hidden="true">
              {VI_WEEKDAYS.map((wd) => (
                <span key={wd} className="ui-dp-weekday">{wd}</span>
              ))}
            </div>
            <div className="ui-dp-days" role="grid" aria-label={formatMonthYearVi(viewYear, viewMonth)}>
              {cells.map((cell) => {
                const isDisabledDay = isDateOutOfBounds(cell.iso, effectiveMinDate, maxDate)
                const isSelected = cell.iso === currentValue
                const isToday = cell.iso === clock.todayIso
                const labelParts = [formatDisplayDate(cell.iso)]
                if (isToday) labelParts.push('hôm nay')
                if (isSelected) labelParts.push('đã chọn')
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    disabled={isDisabledDay}
                    aria-disabled={isDisabledDay || undefined}
                    aria-pressed={isSelected}
                    aria-label={labelParts.join(', ')}
                    data-date={cell.iso}
                    className={[
                      'ui-dp-day',
                      !cell.inCurrentMonth ? 'is-outside' : '',
                      isToday ? 'is-today' : '',
                      isSelected ? 'is-selected' : '',
                    ].filter(Boolean).join(' ')}
                    onClick={() => handleSelectDay(cell.iso)}
                  >
                    {cell.day}
                  </button>
                )
              })}
            </div>
          </>
        )}
      </div>

      <div className="ui-dp-footer">
        <button
          type="button"
          className="ui-dp-action ui-dp-action--today"
          disabled={todayDisabled}
          onClick={handleToday}
        >
          Hôm nay
        </button>
        <div className="ui-dp-footer-right">
          {allowClear && (
            <button
              type="button"
              className="ui-dp-action"
              disabled={!currentValue}
              onClick={handleClear}
            >
              Xóa
            </button>
          )}
        </div>
      </div>
    </div>,
    resolvePortalContainer(triggerRef.current),
  ) : null

  return (
    <div ref={rootRef} className={`ui-dp-root ${className}`.trim()} title={title}>
      <div
        ref={triggerRef}
        className={[
          'ui-dp-trigger',
          open ? 'is-open' : '',
          disabled ? 'is-disabled' : '',
          hasInvalid ? 'is-invalid' : '',
        ].filter(Boolean).join(' ')}
      >
        <input
          ref={inputRef}
          id={id}
          type="text"
          inputMode="none"
          autoComplete="off"
          className="ui-dp-input-overlay"
          value={currentValue}
          required={required}
          disabled={disabled}
          aria-label={ariaLabel}
          aria-labelledby={ariaLabelledBy}
          aria-describedby={describedBy}
          aria-invalid={hasInvalid || undefined}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? popoverId : undefined}
          data-field-name={name}
          data-min={effectiveMinDate ?? undefined}
          data-max={maxDate ?? undefined}
          data-testid={testId}
          onClick={() => {
            if (open) closePopover()
            else openPopover()
          }}
          onChange={handleInputChange}
          onKeyDown={handleTriggerKeyDown}
        />
        {name && <input type="hidden" name={name} value={currentValue} disabled={disabled} />}
        <output aria-hidden="true" className="ui-dp-visual">
          <span className="material-symbols-outlined ui-dp-icon" aria-hidden="true">calendar_today</span>
          <span className={`ui-dp-display ${displayText ? '' : 'is-placeholder'}`}>
            {displayText || placeholder}
          </span>
        </output>
        {allowClear && !disabled && currentValue && (
          <button
            type="button"
            className="ui-dp-clear-inline"
            aria-label="Xóa ngày"
            tabIndex={-1}
            onClick={(event) => {
              event.stopPropagation()
              handleClear()
            }}
          >
            <span className="material-symbols-outlined" aria-hidden="true">close</span>
          </button>
        )}
        <output aria-hidden="true" className="material-symbols-outlined ui-dp-chevron">expand_more</output>
      </div>

      {validationError && (
        <p id={errorId} role="alert" className="ui-dp-error">{validationError}</p>
      )}

      {popoverNode}
    </div>
  )
}
