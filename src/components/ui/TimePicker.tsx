import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react'
import { createPortal } from 'react-dom'
import {
  formatDisplayTime,
  isTimeOutOfBounds,
  maxIsoString,
  normalizeIsoTime,
  pad2,
  parseFlexibleTimeInput,
  parseIsoTime,
  resolvePortalContainer,
  supportsPopoverApi,
  usePopoverDismiss,
  usePopoverPosition,
  useTopLayerPopover,
  useVietnamClock,
} from './date-picker-utils'
import './date-picker.css'

export interface TimePickerProps {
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
  allowClear?: boolean
  title?: string
  'data-testid'?: string
}

const HOURS = Array.from({ length: 24 }, (_, i) => i)
const MINUTES = Array.from({ length: 60 }, (_, i) => i)
const PAST_TIME_ERROR = 'Không thể chọn giờ trong quá khứ (giờ Việt Nam).'

export function TimePicker({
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
  placeholder = 'Chọn giờ…',
  className = '',
  min,
  max,
  disablePast = false,
  allowClear = true,
  title,
  'data-testid': testId,
}: TimePickerProps) {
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
  const [internalValue, setInternalValue] = useState<string>(() => normalizeIsoTime(defaultValue))
  const currentValue = isControlled ? normalizeIsoTime(value) : internalValue

  const [open, setOpen] = useState(false)
  const [validationError, setValidationError] = useState<string | null>(null)

  const minTime = normalizeIsoTime(min) || null
  const maxTime = normalizeIsoTime(max) || null
  const effectiveMinTime = disablePast ? maxIsoString(clock.nowTimeIso, minTime) : minTime
  const minParsed = parseIsoTime(effectiveMinTime)
  const maxParsed = parseIsoTime(maxTime)
  const parsedCurrent = parseIsoTime(currentValue)

  const activeHour = parsedCurrent?.hour ?? clock.hour
  const activeMinute = parsedCurrent?.minute ?? clock.minute

  useEffect(() => {
    const form = inputRef.current?.form
    if (!form || isControlled) return
    const handleReset = () => {
      setInternalValue(normalizeIsoTime(defaultValue))
      setValidationError(null)
      inputRef.current?.setCustomValidity('')
    }
    form.addEventListener('reset', handleReset)
    return () => form.removeEventListener('reset', handleReset)
  }, [defaultValue, isControlled])

  const closePopover = useCallback(() => setOpen(false), [])
  const openPopover = useCallback(() => {
    if (!disabled) setOpen(true)
  }, [disabled])

  const coords = usePopoverPosition(open, triggerRef, popoverRef, 224, 340)
  useTopLayerPopover(open, popoverRef)
  usePopoverDismiss(open, rootRef, popoverRef, closePopover, inputRef)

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
    setValidationError(PAST_TIME_ERROR)
    inputRef.current?.setCustomValidity(PAST_TIME_ERROR)
  }, [])

  const isHourDisabled = (h: number): boolean => {
    if (minParsed && h < minParsed.hour) return true
    if (maxParsed && h > maxParsed.hour) return true
    return false
  }

  const isMinuteDisabled = (h: number, m: number): boolean => {
    if (isHourDisabled(h)) return true
    if (minParsed && h === minParsed.hour && m < minParsed.minute) return true
    if (maxParsed && h === maxParsed.hour && m > maxParsed.minute) return true
    return false
  }

  const handleSelectHour = (h: number) => {
    if (isHourDisabled(h)) return
    let m = activeMinute
    if (minParsed && h === minParsed.hour && m < minParsed.minute) m = minParsed.minute
    if (maxParsed && h === maxParsed.hour && m > maxParsed.minute) m = maxParsed.minute
    if (isMinuteDisabled(h, m)) return
    commitValue(`${pad2(h)}:${pad2(m)}`)
  }

  const handleSelectMinute = (m: number) => {
    if (isMinuteDisabled(activeHour, m)) return
    commitValue(`${pad2(activeHour)}:${pad2(m)}`)
  }

  const handleNow = () => {
    if (isTimeOutOfBounds(clock.nowTimeIso, effectiveMinTime, maxTime)) return
    commitValue(clock.nowTimeIso)
  }

  const handleClear = () => {
    commitValue('')
    closePopover()
    inputRef.current?.focus()
  }

  const handleDone = () => {
    if (disablePast && currentValue && currentValue < clock.nowTimeIso) {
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
    const parsed = parseFlexibleTimeInput(raw)
    if (parsed === null) return
    if (disablePast && parsed < clock.nowTimeIso) {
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

  const nowDisabled = isTimeOutOfBounds(clock.nowTimeIso, effectiveMinTime, maxTime)
  const displayText = currentValue ? formatDisplayTime(currentValue) : ''
  const hasInvalid = Boolean(validationError || ariaInvalid === true || ariaInvalid === 'true')
  const describedBy = [ariaDescribedBy, validationError ? errorId : undefined].filter(Boolean).join(' ') || undefined

  const hasPopoverApi = supportsPopoverApi()

  const popoverNode = open && !disabled ? createPortal(
    <div
      ref={popoverRef}
      id={popoverId}
      role="dialog"
      aria-label={ariaLabel ? `Chọn giờ — ${ariaLabel}` : 'Chọn giờ'}
      popover={hasPopoverApi ? 'manual' : undefined}
      data-placement={coords.placement}
      className="ui-dp-popover ui-dp-popover--time"
      style={{ top: `${coords.top}px`, left: `${coords.left}px` }}
      onMouseDown={(event) => {
        event.stopPropagation()
      }}
    >
      <div className="ui-dp-time-panel">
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
                const dis = isHourDisabled(h)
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
                const dis = isMinuteDisabled(activeHour, m)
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

      <div className="ui-dp-footer">
        <button
          type="button"
          className="ui-dp-action ui-dp-action--today"
          disabled={nowDisabled}
          onClick={handleNow}
        >
          Bây giờ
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
          data-min={effectiveMinTime ?? undefined}
          data-max={maxTime ?? undefined}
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
          <span className="material-symbols-outlined ui-dp-icon" aria-hidden="true">schedule</span>
          <span className={`ui-dp-display ${displayText ? '' : 'is-placeholder'}`}>
            {displayText || placeholder}
          </span>
        </output>
        {allowClear && !disabled && currentValue && (
          <button
            type="button"
            className="ui-dp-clear-inline"
            aria-label="Xóa giờ"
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
