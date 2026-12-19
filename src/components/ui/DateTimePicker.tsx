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
  formatDisplayDateTime,
  formatMonthYearVi,
  isDateOutOfBounds,
  maxIsoString,
  normalizeIsoDateTime,
  pad2,
  parseFlexibleDateTimeInput,
  parseIsoDate,
  parseIsoDateTime,
  resolvePortalContainer,
  supportsPopoverApi,
  usePopoverDismiss,
  usePopoverPosition,
  useTopLayerPopover,
  useVietnamClock,
} from './date-picker-utils'
import './date-picker.css'

export interface DateTimePickerProps {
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
  /** Keeps popover past days/hours/minutes disabled, while forwarding manual/programmatic changes so a parent form with its own past-date validator can show its domain alert. */
  delegatePastValidation?: boolean
  allowClear?: boolean
  title?: string
  'data-testid'?: string
}

const HOURS = Array.from({ length: 24 }, (_, i) => i)
const MINUTES = Array.from({ length: 60 }, (_, i) => i)
const PAST_DATETIME_ERROR = 'Không thể chọn thời điểm trong quá khứ (giờ Việt Nam).'

export function DateTimePicker({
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
  placeholder = 'Chọn ngày & giờ…',
  className = '',
  min,
  max,
  disablePast = false,
  delegatePastValidation = false,
  allowClear = true,
  title,
  'data-testid': testId,
}: DateTimePickerProps) {
  const autoId = useId()
  const popoverId = `${autoId}-popover`
  const errorId = `${autoId}-error`

  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const hourListRef = useRef<HTMLDivElement>(null)
  const minuteListRef = useRef<HTMLDivElement>(null)

  const clock = useVietnamClock()
  const isControlled = value !== undefined
  const [internalValue, setInternalValue] = useState<string>(() => normalizeIsoDateTime(defaultValue))
  const currentValue = isControlled ? normalizeIsoDateTime(value) : internalValue

  const [open, setOpen] = useState(false)
  const [monthPickerOpen, setMonthPickerOpen] = useState(false)
  const [validationError, setValidationError] = useState<string | null>(null)

  const minDateTime = normalizeIsoDateTime(min) || (extractDatePart(min) ? `${extractDatePart(min)}T00:00` : null)
  const maxDateTime = normalizeIsoDateTime(max) || (extractDatePart(max) ? `${extractDatePart(max)}T23:59` : null)
  const effectiveMinDateTime = disablePast ? maxIsoString(clock.nowDateTimeIso, minDateTime) : minDateTime
  const effectiveMinDate = extractDatePart(effectiveMinDateTime)
  const maxDate = extractDatePart(maxDateTime)

  const parsedCurrent = parseIsoDateTime(currentValue)
  const initialAnchor = parsedCurrent ?? parseIsoDate(effectiveMinDate) ?? {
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
      setInternalValue(normalizeIsoDateTime(defaultValue))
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
    const anchor = parseIsoDateTime(currentValue) ?? parseIsoDate(effectiveMinDate) ?? {
      year: clock.year,
      month: clock.month,
      day: clock.day,
    }
    setViewYear(anchor.year)
    setViewMonth(anchor.month)
    setMonthPickerOpen(false)
    setOpen(true)
  }, [disabled, currentValue, effectiveMinDate, clock.year, clock.month, clock.day])

  const coords = usePopoverPosition(open, triggerRef, popoverRef, 452, 396)
  useTopLayerPopover(open, popoverRef)
  usePopoverDismiss(open, rootRef, popoverRef, closePopover, inputRef)

  // Auto-scroll selected hour & minute into view when popover opens
  useEffect(() => {
    if (!open) return
    const raf = window.requestAnimationFrame(() => {
      const selH = hourListRef.current?.querySelector('.is-selected')
      const selM = minuteListRef.current?.querySelector('.is-selected')
      if (selH && typeof selH.scrollIntoView === 'function') selH.scrollIntoView({ block: 'nearest' })
      if (selM && typeof selM.scrollIntoView === 'function') selM.scrollIntoView({ block: 'nearest' })
    })
    return () => window.cancelAnimationFrame(raf)
  }, [open])

  const commitValue = useCallback((nextIso: string) => {
    setValidationError(null)
    inputRef.current?.setCustomValidity('')
    if (!isControlled) setInternalValue(nextIso)
    onChange?.(nextIso)
  }, [isControlled, onChange])

  const rejectPast = useCallback(() => {
    setValidationError(PAST_DATETIME_ERROR)
    inputRef.current?.setCustomValidity(PAST_DATETIME_ERROR)
  }, [])

  // Active date & time used by the time column
  const activeDate = parsedCurrent?.date ?? (
    effectiveMinDate && effectiveMinDate > clock.todayIso ? effectiveMinDate : clock.todayIso
  )
  const activeHour = parsedCurrent?.hour ?? clock.hour
  const activeMinute = parsedCurrent?.minute ?? clock.minute

  const effectiveMinParsed = parseIsoDateTime(effectiveMinDateTime)
  const maxParsed = parseIsoDateTime(maxDateTime)

  const isHourDisabled = useCallback((targetDate: string, h: number): boolean => {
    if (effectiveMinParsed && targetDate === effectiveMinParsed.date && h < effectiveMinParsed.hour) {
      return true
    }
    if (effectiveMinParsed && targetDate < effectiveMinParsed.date) return true
    if (maxParsed && targetDate === maxParsed.date && h > maxParsed.hour) return true
    if (maxParsed && targetDate > maxParsed.date) return true
    return false
  }, [effectiveMinParsed, maxParsed])

  const isMinuteDisabled = useCallback((targetDate: string, h: number, m: number): boolean => {
    if (isHourDisabled(targetDate, h)) return true
    if (effectiveMinParsed && targetDate === effectiveMinParsed.date && h === effectiveMinParsed.hour && m < effectiveMinParsed.minute) {
      return true
    }
    if (maxParsed && targetDate === maxParsed.date && h === maxParsed.hour && m > maxParsed.minute) {
      return true
    }
    return false
  }, [effectiveMinParsed, maxParsed, isHourDisabled])

  const clampTimeForDate = useCallback((targetDate: string, h: number, m: number): { hour: number; minute: number } | null => {
    let nextH = h
    let nextM = m
    if (effectiveMinParsed && targetDate === effectiveMinParsed.date) {
      if (nextH < effectiveMinParsed.hour || (nextH === effectiveMinParsed.hour && nextM < effectiveMinParsed.minute)) {
        nextH = effectiveMinParsed.hour
        nextM = effectiveMinParsed.minute
      }
    }
    if (maxParsed && targetDate === maxParsed.date) {
      if (nextH > maxParsed.hour || (nextH === maxParsed.hour && nextM > maxParsed.minute)) {
        nextH = maxParsed.hour
        nextM = maxParsed.minute
      }
    }
    if (isMinuteDisabled(targetDate, nextH, nextM)) return null
    return { hour: nextH, minute: nextM }
  }, [effectiveMinParsed, maxParsed, isMinuteDisabled])

  const handleSelectDay = (isoDate: string) => {
    if (isDateOutOfBounds(isoDate, effectiveMinDate, maxDate)) return
    const clamped = clampTimeForDate(isoDate, activeHour, activeMinute)
    if (!clamped) return
    commitValue(`${isoDate}T${pad2(clamped.hour)}:${pad2(clamped.minute)}`)
  }

  const handleSelectHour = (h: number) => {
    if (isDateOutOfBounds(activeDate, effectiveMinDate, maxDate)) return
    if (isHourDisabled(activeDate, h)) return
    const clamped = clampTimeForDate(activeDate, h, activeMinute)
    if (!clamped) return
    commitValue(`${activeDate}T${pad2(clamped.hour)}:${pad2(clamped.minute)}`)
  }

  const handleSelectMinute = (m: number) => {
    if (isDateOutOfBounds(activeDate, effectiveMinDate, maxDate)) return
    if (isMinuteDisabled(activeDate, activeHour, m)) return
    commitValue(`${activeDate}T${pad2(activeHour)}:${pad2(m)}`)
  }

  const handleToday = () => {
    if (isDateOutOfBounds(clock.todayIso, effectiveMinDate, maxDate)) return
    const clamped = clampTimeForDate(clock.todayIso, clock.hour, clock.minute)
    if (!clamped) return
    setViewYear(clock.year)
    setViewMonth(clock.month)
    commitValue(`${clock.todayIso}T${pad2(clamped.hour)}:${pad2(clamped.minute)}`)
  }

  const handleClear = () => {
    commitValue('')
    closePopover()
    inputRef.current?.focus()
  }

  const handleDone = () => {
    if (disablePast && currentValue && currentValue < clock.nowDateTimeIso) {
      rejectPast()
      return
    }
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
    const parsed = parseFlexibleDateTimeInput(raw)
    if (parsed === null) return
    if (disablePast && !delegatePastValidation && parsed < clock.nowDateTimeIso) {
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
    || clampTimeForDate(clock.todayIso, clock.hour, clock.minute) === null
  const displayText = currentValue ? formatDisplayDateTime(currentValue) : ''
  const hasInvalid = Boolean(validationError || ariaInvalid === true || ariaInvalid === 'true')
  const describedBy = [ariaDescribedBy, validationError ? errorId : undefined].filter(Boolean).join(' ') || undefined

  const hasPopoverApi = supportsPopoverApi()

  const popoverNode = open && !disabled ? createPortal(
    <div
      ref={popoverRef}
      id={popoverId}
      role="dialog"
      aria-label={ariaLabel ? `Chọn ngày và giờ — ${ariaLabel}` : 'Chọn ngày và giờ'}
      popover={hasPopoverApi ? 'manual' : undefined}
      data-placement={coords.placement}
      className="ui-dp-popover ui-dp-popover--datetime"
      style={{ top: `${coords.top}px`, left: `${coords.left}px` }}
      onMouseDown={(event) => {
        event.stopPropagation()
      }}
    >
      <div className="ui-dp-body">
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
                  const isSelected = parsedCurrent?.date === cell.iso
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

        <div className="ui-dp-time-panel" aria-label="Chọn giờ và phút">
          <div className="ui-dp-time-header">
            <span className="ui-dp-time-title">Giờ VN</span>
            <span className="ui-dp-time-readout">
              {pad2(activeHour)}:{pad2(activeMinute)}
            </span>
          </div>
          <div className="ui-dp-time-cols">
            <div className="ui-dp-time-col">
              <span className="ui-dp-time-col-label">Giờ</span>
              <div ref={hourListRef} className="ui-dp-time-list" role="listbox" aria-label="Chọn giờ">
                {HOURS.map((h) => {
                  const dis = isHourDisabled(activeDate, h)
                  const sel = parsedCurrent ? parsedCurrent.hour === h : activeHour === h
                  return (
                    <button
                      key={h}
                      type="button"
                      role="option"
                      aria-selected={sel}
                      disabled={dis}
                      aria-disabled={dis || undefined}
                      data-hour={pad2(h)}
                      className={`ui-dp-time-opt ${sel ? 'is-selected' : ''}`}
                      onClick={() => handleSelectHour(h)}
                    >
                      {pad2(h)}
                    </button>
                  )
                })}
              </div>
            </div>
            <div className="ui-dp-time-col">
              <span className="ui-dp-time-col-label">Phút</span>
              <div ref={minuteListRef} className="ui-dp-time-list" role="listbox" aria-label="Chọn phút">
                {MINUTES.map((m) => {
                  const dis = isMinuteDisabled(activeDate, activeHour, m)
                  const sel = parsedCurrent ? parsedCurrent.minute === m : activeMinute === m
                  return (
                    <button
                      key={m}
                      type="button"
                      role="option"
                      aria-selected={sel}
                      disabled={dis}
                      aria-disabled={dis || undefined}
                      data-minute={pad2(m)}
                      className={`ui-dp-time-opt ${sel ? 'is-selected' : ''}`}
                      onClick={() => handleSelectMinute(m)}
                    >
                      {pad2(m)}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {disablePast && (
        <div className="ui-dp-vn-hint">
          <span className="material-symbols-outlined" aria-hidden="true">schedule</span>
          <span>Giờ Việt Nam hiện tại: {clock.nowTimeIso} · {formatDisplayDate(clock.todayIso)}</span>
        </div>
      )}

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
          <button
            type="button"
            className="ui-dp-action ui-dp-action--done"
            onClick={handleDone}
          >
            Xong
          </button>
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
          data-min={effectiveMinDateTime ?? undefined}
          data-max={maxDateTime ?? undefined}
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
          <span className="material-symbols-outlined ui-dp-icon" aria-hidden="true">event</span>
          <span className={`ui-dp-display ${displayText ? '' : 'is-placeholder'}`}>
            {displayText || placeholder}
          </span>
        </output>
        {allowClear && !disabled && currentValue && (
          <button
            type="button"
            className="ui-dp-clear-inline"
            aria-label="Xóa ngày giờ"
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
