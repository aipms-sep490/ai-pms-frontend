import { useCallback, useEffect, useLayoutEffect, useState, type RefObject } from 'react'
import { VN_TIMEZONE } from './format'

export interface VietnamNowParts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  /** YYYY-MM-DD in Asia/Ho_Chi_Minh */
  todayIso: string
  /** HH:mm in Asia/Ho_Chi_Minh */
  nowTimeIso: string
  /** YYYY-MM-DDTHH:mm in Asia/Ho_Chi_Minh */
  nowDateTimeIso: string
}

export interface CalendarCell {
  iso: string
  day: number
  inCurrentMonth: boolean
}

export const VI_WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const

export const VI_MONTH_SHORT = [
  'Th1', 'Th2', 'Th3', 'Th4', 'Th5', 'Th6',
  'Th7', 'Th8', 'Th9', 'Th10', 'Th11', 'Th12',
] as const

export function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

export function getVietnamNowParts(now: Date = new Date()): VietnamNowParts {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: VN_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  const parts = formatter.formatToParts(now)
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0)

  const year = get('year')
  const month = get('month')
  const day = get('day')
  const rawHour = get('hour')
  const hour = rawHour === 24 ? 0 : rawHour
  const minute = get('minute')

  const todayIso = `${year}-${pad2(month)}-${pad2(day)}`
  const nowTimeIso = `${pad2(hour)}:${pad2(minute)}`
  const nowDateTimeIso = `${todayIso}T${nowTimeIso}`

  return { year, month, day, hour, minute, todayIso, nowTimeIso, nowDateTimeIso }
}

/** Live Vietnam timezone (Asia/Ho_Chi_Minh) clock hook, refreshing every 30s by default. */
export function useVietnamClock(refreshMs = 30_000): VietnamNowParts {
  const [clock, setClock] = useState<VietnamNowParts>(() => getVietnamNowParts())

  useEffect(() => {
    const tick = () => setClock(getVietnamNowParts())
    tick()
    const timer = window.setInterval(tick, refreshMs)
    return () => window.clearInterval(timer)
  }, [refreshMs])

  return clock
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 2199 || month < 1 || month > 12 || day < 1 || day > 31) return false
  const probe = new Date(Date.UTC(year, month - 1, day))
  return (
    probe.getUTCFullYear() === year
    && probe.getUTCMonth() === month - 1
    && probe.getUTCDate() === day
  )
}

export function parseIsoDate(value: string | null | undefined): { year: number; month: number; day: number } | null {
  if (!value) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (!isValidCalendarDate(year, month, day)) return null
  return { year, month, day }
}

export function parseIsoTime(value: string | null | undefined): { hour: number; minute: number } | null {
  if (!value) return null
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(value.trim())
  if (!match) return null
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null
  return { hour, minute }
}

export function parseIsoDateTime(value: string | null | undefined): {
  date: string
  year: number
  month: number
  day: number
  hour: number
  minute: number
} | null {
  if (!value) return null
  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::\d{2})?/.exec(value.trim())
  if (!match) return null
  const datePart = parseIsoDate(match[1])
  const timePart = parseIsoTime(match[2])
  if (!datePart || !timePart) return null
  return {
    date: `${datePart.year}-${pad2(datePart.month)}-${pad2(datePart.day)}`,
    year: datePart.year,
    month: datePart.month,
    day: datePart.day,
    hour: timePart.hour,
    minute: timePart.minute,
  }
}

export function normalizeIsoDate(value: string | null | undefined): string {
  const parsed = parseIsoDate(value)
  if (!parsed) return ''
  return `${parsed.year}-${pad2(parsed.month)}-${pad2(parsed.day)}`
}

export function normalizeIsoDateTime(value: string | null | undefined): string {
  const parsed = parseIsoDateTime(value)
  if (!parsed) return ''
  return `${parsed.date}T${pad2(parsed.hour)}:${pad2(parsed.minute)}`
}

export function normalizeIsoTime(value: string | null | undefined): string {
  const parsed = parseIsoTime(value)
  if (!parsed) return ''
  return `${pad2(parsed.hour)}:${pad2(parsed.minute)}`
}

export function parseFlexibleDateInput(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  const iso = parseIsoDate(trimmed)
  if (iso) return `${iso.year}-${pad2(iso.month)}-${pad2(iso.day)}`
  const vi = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed)
  if (vi) {
    const day = Number(vi[1])
    const month = Number(vi[2])
    const year = Number(vi[3])
    if (isValidCalendarDate(year, month, day)) {
      return `${year}-${pad2(month)}-${pad2(day)}`
    }
  }
  return null
}

export function parseFlexibleDateTimeInput(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  const iso = parseIsoDateTime(trimmed)
  if (iso) return `${iso.date}T${pad2(iso.hour)}:${pad2(iso.minute)}`
  // Accept "HH:mm · dd/MM/yyyy" or "HH:mm dd/MM/yyyy"
  const viTimeFirst = /^(\d{1,2}:\d{2})\s*[·•\s]\s*(\d{1,2}\/\d{1,2}\/\d{4})$/.exec(trimmed)
  if (viTimeFirst) {
    const t = parseIsoTime(viTimeFirst[1])
    const d = parseFlexibleDateInput(viTimeFirst[2])
    if (t && d) return `${d}T${pad2(t.hour)}:${pad2(t.minute)}`
  }
  // Accept "dd/MM/yyyy HH:mm" or "dd/MM/yyyy · HH:mm"
  const viDateFirst = /^(\d{1,2}\/\d{1,2}\/\d{4})\s*[·•\s]\s*(\d{1,2}:\d{2})$/.exec(trimmed)
  if (viDateFirst) {
    const d = parseFlexibleDateInput(viDateFirst[1])
    const t = parseIsoTime(viDateFirst[2])
    if (t && d) return `${d}T${pad2(t.hour)}:${pad2(t.minute)}`
  }
  return null
}

export function parseFlexibleTimeInput(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  const parsed = parseIsoTime(trimmed)
  if (!parsed) return null
  return `${pad2(parsed.hour)}:${pad2(parsed.minute)}`
}

export function formatDisplayDate(iso: string): string {
  const parsed = parseIsoDate(iso)
  if (!parsed) return ''
  return `${pad2(parsed.day)}/${pad2(parsed.month)}/${parsed.year}`
}

export function formatDisplayDateTime(iso: string): string {
  const parsed = parseIsoDateTime(iso)
  if (!parsed) return ''
  return `${pad2(parsed.hour)}:${pad2(parsed.minute)} · ${pad2(parsed.day)}/${pad2(parsed.month)}/${parsed.year}`
}

export function formatDisplayTime(iso: string): string {
  const parsed = parseIsoTime(iso)
  if (!parsed) return ''
  return `${pad2(parsed.hour)}:${pad2(parsed.minute)}`
}

export function formatMonthYearVi(year: number, month: number): string {
  return `Tháng ${month}, ${year}`
}

/** Builds a 6-row x 7-col Monday-first calendar grid for (year, month 1..12). */
export function buildCalendarGrid(year: number, month: number): CalendarCell[] {
  const firstDayUtc = new Date(Date.UTC(year, month - 1, 1))
  // JS getUTCDay: 0=Sun..6=Sat -> Monday-first offset: 0=Mon..6=Sun
  const startOffset = (firstDayUtc.getUTCDay() + 6) % 7
  const cells: CalendarCell[] = []
  const startDateUtc = Date.UTC(year, month - 1, 1 - startOffset)

  for (let i = 0; i < 42; i += 1) {
    const d = new Date(startDateUtc + i * 86_400_000)
    const y = d.getUTCFullYear()
    const m = d.getUTCMonth() + 1
    const day = d.getUTCDate()
    cells.push({
      iso: `${y}-${pad2(m)}-${pad2(day)}`,
      day,
      inCurrentMonth: y === year && m === month,
    })
  }
  return cells
}

export function extractDatePart(value: string | null | undefined): string | null {
  if (!value) return null
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim())
  if (!match) return null
  return parseIsoDate(match[1]) ? match[1] : null
}

export function maxIsoString(a: string | null | undefined, b: string | null | undefined): string | null {
  if (a && b) return a >= b ? a : b
  return a || b || null
}

export function isDateOutOfBounds(isoDate: string, minDate: string | null, maxDate: string | null): boolean {
  if (minDate && isoDate < minDate) return true
  if (maxDate && isoDate > maxDate) return true
  return false
}

export function isDateTimeOutOfBounds(
  isoDateTime: string,
  minDateTime: string | null,
  maxDateTime: string | null,
): boolean {
  if (minDateTime && isoDateTime < minDateTime) return true
  if (maxDateTime && isoDateTime > maxDateTime) return true
  return false
}

export function isTimeOutOfBounds(
  isoTime: string,
  minTime: string | null,
  maxTime: string | null,
): boolean {
  if (minTime && isoTime < minTime) return true
  if (maxTime && isoTime > maxTime) return true
  return false
}

export interface PopoverCoords {
  top: number
  left: number
  placement: 'bottom' | 'top'
}

/**
 * Resolves the safe portal container:
 * - Inside an open native `<dialog>`, portals into that `<dialog>` so the popover is NOT inert!
 * - Otherwise portals into `document.body`.
 */
export function resolvePortalContainer(triggerEl: HTMLElement | null): HTMLElement {
  if (typeof document === 'undefined') {
    throw new Error('Portal container unavailable outside DOM')
  }
  const openDialog = triggerEl?.closest('dialog[open]')
  return (openDialog as HTMLElement | null) ?? document.body
}

/**
 * Smart fixed viewport positioning for date/time popovers:
 * flips upward when space below is insufficient and clamps horizontally inside viewport.
 */
export function usePopoverPosition(
  open: boolean,
  triggerRef: RefObject<HTMLElement | null>,
  popoverRef: RefObject<HTMLElement | null>,
  estimatedWidth: number,
  estimatedHeight: number,
): PopoverCoords {
  const [coords, setCoords] = useState<PopoverCoords>({ top: 0, left: 0, placement: 'bottom' })

  const recalculate = useCallback(() => {
    const trigger = triggerRef.current
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    const popRect = popoverRef.current?.getBoundingClientRect()
    const popW = popRect && popRect.width > 0 ? popRect.width : estimatedWidth
    const popH = popRect && popRect.height > 0 ? popRect.height : estimatedHeight

    const viewportW = window.innerWidth || 1280
    const viewportH = window.innerHeight || 800
    const gap = 6
    const margin = 8

    const spaceBelow = viewportH - rect.bottom
    const spaceAbove = rect.top
    const shouldFlipTop = spaceBelow < popH + gap + margin && spaceAbove > spaceBelow

    const rawTop = shouldFlipTop ? rect.top - popH - gap : rect.bottom + gap
    const top = Math.max(margin, Math.min(rawTop, viewportH - popH - margin))
    const left = Math.max(margin, Math.min(rect.left, viewportW - popW - margin))

    setCoords({ top, left, placement: shouldFlipTop ? 'top' : 'bottom' })
  }, [triggerRef, popoverRef, estimatedWidth, estimatedHeight])

  useLayoutEffect(() => {
    if (!open) return
    recalculate()
    // Re-measure one frame later once portal content settles
    const raf = window.requestAnimationFrame(recalculate)
    window.addEventListener('resize', recalculate)
    window.addEventListener('scroll', recalculate, true)
    return () => {
      window.cancelAnimationFrame(raf)
      window.removeEventListener('resize', recalculate)
      window.removeEventListener('scroll', recalculate, true)
    }
  }, [open, recalculate])

  return coords
}

/** True only when the runtime supports HTML Popover API (`showPopover`). False in jsdom/legacy engines. */
export function supportsPopoverApi(): boolean {
  return typeof HTMLElement !== 'undefined' && typeof (HTMLElement.prototype as { showPopover?: unknown }).showPopover === 'function'
}

/**
 * Promotes a mounted popover element to the browser top layer via Popover API when supported,
 * guaranteeing zero clipping even inside `<dialog style="overflow: hidden">` or transformed parents.
 */
export function useTopLayerPopover(open: boolean, popoverRef: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    if (!open || !supportsPopoverApi()) return
    const el = popoverRef.current as (HTMLElement & { showPopover?: () => void; hidePopover?: () => void }) | null
    if (!el || typeof el.showPopover !== 'function') return
    try {
      if (!el.matches(':popover-open')) el.showPopover()
    } catch {
      // Fallback to fixed z-index positioning when Popover API is unavailable or blocked
    }
    return () => {
      try {
        if (el.isConnected && typeof el.hidePopover === 'function' && el.matches(':popover-open')) {
          el.hidePopover()
        }
      } catch {
        // Ignore teardown errors
      }
    }
  }, [open, popoverRef])
}

/** Closes popover on outside pointerdown or Escape (stopping Escape before closing parent Modal). */
export function usePopoverDismiss(
  open: boolean,
  rootRef: RefObject<HTMLElement | null>,
  popoverRef: RefObject<HTMLElement | null>,
  onClose: () => void,
  returnFocusRef?: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    if (!open) return

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null
      if (!target) return
      if (rootRef.current?.contains(target)) return
      if (popoverRef.current?.contains(target)) return
      onClose()
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onClose()
        returnFocusRef?.current?.focus()
      }
    }

    document.addEventListener('mousedown', handlePointerDown, true)
    window.addEventListener('keydown', handleKeyDown, true)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown, true)
      window.removeEventListener('keydown', handleKeyDown, true)
    }
  }, [open, rootRef, popoverRef, onClose, returnFocusRef])
}
