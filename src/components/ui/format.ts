/**
 * Shared number formatters for scores, percentages and plain counts. Centralizes the
 * `value == null → '—'` convention that evaluation/result screens each re-implemented
 * on their own (e.g. `const fmt = (v) => v == null ? '—' : String(v)`), and gives every
 * screen the same locale-aware rendering instead of raw `String(value)`.
 *
 * A missing score must never render as `0` or be silently dropped — it means "not graded
 * yet", not "zero". Every formatter here renders `null`/`undefined`/`NaN` as `'—'`.
 */

export function formatNumber(value: number | null | undefined, options?: Intl.NumberFormatOptions): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  return new Intl.NumberFormat('vi-VN', options).format(value)
}

/** A score on the project's grading scale (e.g. 0–10). Up to 2 decimals, no trailing zero padding. */
export function formatScore(value: number | null | undefined): string {
  return formatNumber(value, { maximumFractionDigits: 2 })
}

/** `value` is already a percentage number (e.g. 50 for "50%"), not a 0–1 fraction. */
export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  return `${formatNumber(value, { maximumFractionDigits: 1 })}%`
}

/** A plain integer count (tasks, members, criteria…). */
export function formatCount(value: number | null | undefined): string {
  return formatNumber(value, { maximumFractionDigits: 0 })
}

export const VN_TIMEZONE = 'Asia/Ho_Chi_Minh'

/** Returns YYYY-MM-DD in Vietnam time (GMT+7), optionally shifted by `offsetDays`. */
export function todayVnIso(offsetDays = 0): string {
  const base = new Date(Date.now() + offsetDays * 86_400_000)
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: VN_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(base)
}

/** Shifts a YYYY-MM-DD calendar date by `deltaDays` without UTC midnight rollover bugs. */
export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim())
  if (!match) return todayVnIso(deltaDays)
  const utcNoon = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0)
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: VN_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(utcNoon + deltaDays * 86_400_000))
}

/** Formats an ISO date or timestamp in dd/MM/yyyy Vietnam time. */
export function formatVnDate(value: string | Date | null | undefined, fallback = '—'): string {
  if (!value) return fallback
  const raw = typeof value === 'string' ? value.trim() : value
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split('-')
    return `${d}/${m}/${y}`
  }
  const parsed = raw instanceof Date ? raw : new Date(raw)
  if (Number.isNaN(parsed.getTime())) return typeof value === 'string' ? value : fallback
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: VN_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(parsed)
}

/** Formats an ISO timestamp in dd/MM/yyyy HH:mm Vietnam time. */
export function formatVnDateTime(value: string | Date | null | undefined, fallback = '—'): string {
  if (!value) return fallback
  const parsed = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(parsed.getTime())) return typeof value === 'string' ? value : fallback
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: VN_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed)
}
