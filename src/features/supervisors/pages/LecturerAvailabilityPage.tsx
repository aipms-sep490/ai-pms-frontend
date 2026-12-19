import { useCallback, useContext, useEffect, useId, useMemo, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { WorkspacePage } from '../../../components/ui/WorkspacePage'
import { Button } from '../../../components/ui/Button'
import { DatePicker } from '../../../components/ui/DatePicker'
import { DateTimePicker } from '../../../components/ui/DateTimePicker'
import { getVietnamNowParts } from '../../../components/ui/date-picker-utils'
import { EmbeddedWorkspaceProvider } from '../../../components/ui/EmbeddedWorkspaceContext'
import { IconActionButton } from '../../../components/ui/IconActionButton'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { Pagination } from '../../../components/ui/Pagination'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { SubnavButtonTabs } from '../../../components/ui/SubnavTabs'
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../../components/ui/Table'
import { useClientPagination } from '../../../components/ui/useClientPagination'
import { WorkspaceEmptyState, WorkspaceLoadingState } from '../../../components/ui/WorkspaceState'
import { AcademicWorkflowContext } from '../../../app/context'
import { CalendarAttentionPage } from '../../calendar/CalendarAttentionPage'
import {
  addMyAvailabilityBlock,
  deleteMyAvailabilityBlock,
  listMyAvailabilityBlocks,
  type LecturerAvailabilityBlockDto,
} from '../../../services/api/council-proposals.api'
import { getScopedCalendar, type BackendCalendarItem } from '../../../services/api/calendar.api'
import { httpGetBlob } from '../../../services/http/http-client'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'

const WEEKDAYS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 1, label: 'T2' },
  { value: 2, label: 'T3' },
  { value: 3, label: 'T4' },
  { value: 4, label: 'T5' },
  { value: 5, label: 'T6' },
  { value: 6, label: 'T7' },
  { value: 0, label: 'CN' },
]

const MAX_WEEKLY_OCCURRENCES = 30

function toVnOffsetIso(localValue: string): string {
  if (!localValue) return ''
  if (localValue.includes('Z') || /[+-]\d{2}:\d{2}$/.test(localValue)) return localValue
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(localValue)
    ? `${localValue}+07:00`
    : `${localValue}:00+07:00`
}

function formatBlockTime(iso: string): string {
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return iso
  return parsed.toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function parseWallDateTimeToUtcMs(localValue: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(localValue.trim())
  if (!m) return NaN
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? '0'))
}

function formatUtcWallDateTime(utcMs: number): string {
  const date = new Date(utcMs)
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}T${pad2(date.getUTCHours())}:${pad2(date.getUTCMinutes())}`
}

function getWallWeekday(localValue: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(localValue.trim())
  if (!m) return null
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay()
}

interface CandidateSlot {
  startLocal: string
  endLocal: string
  startMs: number
  endMs: number
}

function buildCandidateSlots(
  startAt: string,
  endAt: string,
  repeatWeekly: boolean,
  repeatWeekdays: number[],
  repeatUntil: string,
): { slots: CandidateSlot[]; truncated: boolean } {
  if (!startAt || !endAt) return { slots: [], truncated: false }
  const startWallMs = parseWallDateTimeToUtcMs(startAt)
  const endWallMs = parseWallDateTimeToUtcMs(endAt)
  const startEpochMs = Date.parse(toVnOffsetIso(startAt))
  const endEpochMs = Date.parse(toVnOffsetIso(endAt))
  if (
    !Number.isFinite(startWallMs)
    || !Number.isFinite(endWallMs)
    || !Number.isFinite(startEpochMs)
    || !Number.isFinite(endEpochMs)
    || endEpochMs <= startEpochMs
  ) {
    return { slots: [], truncated: false }
  }
  const durationMs = endWallMs - startWallMs
  if (!repeatWeekly) {
    return {
      slots: [{ startLocal: startAt, endLocal: endAt, startMs: startEpochMs, endMs: endEpochMs }],
      truncated: false,
    }
  }
  if (!repeatUntil || repeatWeekdays.length === 0) return { slots: [], truncated: false }
  const untilMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(repeatUntil.trim())
  if (!untilMatch) return { slots: [], truncated: false }
  const untilEndWallMs = Date.UTC(Number(untilMatch[1]), Number(untilMatch[2]) - 1, Number(untilMatch[3]), 23, 59, 59)

  const weekdaySet = new Set(repeatWeekdays)
  const cursor = new Date(startWallMs)
  const slots: CandidateSlot[] = []
  let truncated = false

  while (cursor.getTime() <= untilEndWallMs) {
    if (weekdaySet.has(cursor.getUTCDay()) && cursor.getTime() >= startWallMs) {
      if (slots.length >= MAX_WEEKLY_OCCURRENCES) {
        truncated = true
        break
      }
      const occStartLocal = formatUtcWallDateTime(cursor.getTime())
      const occEndLocal = formatUtcWallDateTime(cursor.getTime() + durationMs)
      slots.push({
        startLocal: occStartLocal,
        endLocal: occEndLocal,
        startMs: Date.parse(toVnOffsetIso(occStartLocal)),
        endMs: Date.parse(toVnOffsetIso(occEndLocal)),
      })
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }

  return { slots, truncated }
}

function findOverlappingSessions(
  startMs: number,
  endMs: number,
  sessions: BackendCalendarItem[],
): BackendCalendarItem[] {
  return sessions.filter((session) => {
    const sStart = Date.parse(session.startAt ?? session.dueAt ?? '')
    const sEnd = Date.parse(session.endAt ?? '') || (Number.isFinite(sStart) ? sStart + 45 * 60 * 1000 : NaN)
    if (!Number.isFinite(sStart) || !Number.isFinite(sEnd)) return false
    return startMs < sEnd && endMs > sStart
  })
}

/**
 * Trang Khai báo Lịch bận cá nhân & Xuất lịch (.ics) cho Giảng viên (V5.2).
 * Dữ liệu được đồng bộ trực tiếp vào bộ xếp lịch Đề xuất Hội đồng bảo vệ của Khoa.
 */
export function LecturerAvailabilityPage() {
  const workflow = useContext(AcademicWorkflowContext)
  const [searchParams, setSearchParams] = useSearchParams()
  const activeTab: 'availability' | 'calendar' = searchParams.get('tab') === 'calendar' ? 'calendar' : 'availability'
  const semesters = workflow?.academic?.currentSemesters ?? []
  const defaultSemesterId = workflow?.academic?.selectedSemester?.id ?? semesters[0]?.id ?? 0

  const handleTabChange = (nextTab: 'availability' | 'calendar') => {
    const next = new URLSearchParams(searchParams)
    if (nextTab === 'availability') next.delete('tab')
    else next.set('tab', nextTab)
    setSearchParams(next, { replace: true })
  }

  const formId = useId()
  const [semesterId, setSemesterId] = useState<number>(defaultSemesterId)
  const [blocks, setBlocks] = useState<LecturerAvailabilityBlockDto[]>([])
  const [publishedSessions, setPublishedSessions] = useState<BackendCalendarItem[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [exportingIcs, setExportingIcs] = useState(false)
  const [startAt, setStartAt] = useState('')
  const [endAt, setEndAt] = useState('')
  const [reason, setReason] = useState('')
  const [repeatWeekly, setRepeatWeekly] = useState(false)
  const [repeatWeekdays, setRepeatWeekdays] = useState<number[]>([])
  const [repeatUntil, setRepeatUntil] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error' | 'warning'; text: string } | null>(null)

  useEffect(() => {
    if (!semesterId && defaultSemesterId) setSemesterId(defaultSemesterId)
  }, [semesterId, defaultSemesterId])

  const loadBlocks = useCallback(async (signal?: AbortSignal) => {
    if (!semesterId) {
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const data = await listMyAvailabilityBlocks(semesterId, signal)
      setBlocks(data ?? [])
    } catch (err) {
      if (signal?.aborted) return
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Chưa tải được danh sách lịch bận.') })
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [semesterId])

  useEffect(() => {
    const controller = new AbortController()
    void loadBlocks(controller.signal)
    return () => controller.abort()
  }, [loadBlocks])

  // Load lecturer's published Stage Review Sessions from scoped calendar for live overlap warnings
  useEffect(() => {
    const controller = new AbortController()
    const now = new Date()
    const from = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString()
    const to = new Date(now.getTime() + 180 * 24 * 60 * 60 * 1000).toISOString()
    void getScopedCalendar({ from, to, pageSize: 100 }, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return
        const sessions = (page.items ?? []).filter((item) => {
          if (item.sourceType !== 'STAGE_REVIEW_SESSION') return false
          const st = (item.status ?? '').toUpperCase()
          return !st || st === 'PUBLISHED' || st === 'SCHEDULED'
        })
        setPublishedSessions(sessions)
      })
      .catch(() => { /* Keep availability page interactive even if calendar lookup is unavailable. */ })
    return () => controller.abort()
  }, [])

  const { slots: candidateSlots, truncated: repeatTruncated } = useMemo(
    () => buildCandidateSlots(startAt, endAt, repeatWeekly, repeatWeekdays, repeatUntil),
    [startAt, endAt, repeatWeekly, repeatWeekdays, repeatUntil],
  )

  const candidateSessionOverlaps = useMemo(() => {
    if (candidateSlots.length === 0 || publishedSessions.length === 0) return []
    const hits = new Map<number, BackendCalendarItem>()
    for (const slot of candidateSlots) {
      for (const session of findOverlappingSessions(slot.startMs, slot.endMs, publishedSessions)) {
        hits.set(session.sourceId, session)
      }
    }
    return [...hits.values()]
  }, [candidateSlots, publishedSessions])

  const blockOverlapsById = useMemo(() => {
    const map = new Map<number, BackendCalendarItem[]>()
    if (publishedSessions.length === 0) return map
    for (const block of blocks) {
      const sMs = Date.parse(block.startAt)
      const eMs = Date.parse(block.endAt)
      if (!Number.isFinite(sMs) || !Number.isFinite(eMs)) continue
      const overlaps = findOverlappingSessions(sMs, eMs, publishedSessions)
      if (overlaps.length > 0) map.set(block.id, overlaps)
    }
    return map
  }, [blocks, publishedSessions])

  function handleStartAtChange(nextStart: string) {
    setStartAt(nextStart)
    setFieldErrors((prev) => ({ ...prev, startAt: '', endAt: '' }))
    if (repeatWeekly && repeatWeekdays.length === 0 && nextStart) {
      const weekday = getWallWeekday(nextStart)
      if (weekday !== null) setRepeatWeekdays([weekday])
    }
  }

  function toggleRepeatWeekly(checked: boolean) {
    setRepeatWeekly(checked)
    setFieldErrors((prev) => ({ ...prev, repeatDays: '', repeatUntil: '' }))
    if (checked && repeatWeekdays.length === 0 && startAt) {
      const weekday = getWallWeekday(startAt)
      if (weekday !== null) setRepeatWeekdays([weekday])
    }
  }

  function toggleWeekday(day: number) {
    setFieldErrors((prev) => ({ ...prev, repeatDays: '' }))
    setRepeatWeekdays((prev) => (prev.includes(day) ? prev.filter((item) => item !== day) : [...prev, day]))
  }

  async function handleAdd(e: FormEvent) {
    e.preventDefault()
    const nextErrors: Record<string, string> = {}
    if (!semesterId) nextErrors.semester = 'Vui lòng chọn học kỳ áp dụng.'
    if (!startAt) nextErrors.startAt = 'Vui lòng chọn thời gian bắt đầu.'
    else if (startAt < getVietnamNowParts().nowDateTimeIso) nextErrors.startAt = 'Không thể đăng ký khung lịch bận trong quá khứ (giờ Việt Nam).'
    if (!endAt) nextErrors.endAt = 'Vui lòng chọn thời gian kết thúc.'
    if (startAt && endAt && Date.parse(toVnOffsetIso(endAt)) <= Date.parse(toVnOffsetIso(startAt))) {
      nextErrors.endAt = 'Thời gian kết thúc phải sau thời gian bắt đầu.'
    }
    if (repeatWeekly) {
      if (repeatWeekdays.length === 0) nextErrors.repeatDays = 'Chọn ít nhất 1 thứ trong tuần để lặp lịch bận.'
      if (!repeatUntil) {
        nextErrors.repeatUntil = 'Vui lòng chọn ngày kết thúc lặp hàng tuần.'
      } else if (startAt && repeatUntil < startAt.slice(0, 10)) {
        nextErrors.repeatUntil = 'Ngày kết thúc lặp phải từ ngày bắt đầu trở về sau.'
      } else if (candidateSlots.length === 0 && !nextErrors.startAt && !nextErrors.endAt && !nextErrors.repeatDays) {
        nextErrors.repeatUntil = 'Không có ngày nào khớp thứ đã chọn trong khoảng lặp này.'
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      setFeedback({ tone: 'error', text: 'Vui lòng kiểm tra các trường được đánh dấu lỗi trước khi lưu.' })
      return
    }

    setFieldErrors({})
    setBusy(true)
    setFeedback(null)
    const slotsToCreate = candidateSlots.length > 0
      ? candidateSlots
      : [{ startLocal: startAt, endLocal: endAt, startMs: Date.parse(toVnOffsetIso(startAt)), endMs: Date.parse(toVnOffsetIso(endAt)) }]

    const createdBlocks: LecturerAvailabilityBlockDto[] = []
    let failedCount = 0
    let firstError: unknown = null

    try {
      for (const slot of slotsToCreate) {
        try {
          const created = await addMyAvailabilityBlock({
            academicSemesterId: semesterId,
            startAt: toVnOffsetIso(slot.startLocal),
            endAt: toVnOffsetIso(slot.endLocal),
            reason: reason.trim() || null,
          })
          createdBlocks.push(created)
        } catch (err) {
          failedCount += 1
          if (!firstError) firstError = err
        }
      }

      if (createdBlocks.length > 0) {
        setBlocks((prev) => [...prev, ...createdBlocks])
        setStartAt('')
        setEndAt('')
        setReason('')
        setRepeatWeekly(false)
        setRepeatWeekdays([])
        setRepeatUntil('')
      }

      if (failedCount === 0) {
        const overlapNote = candidateSessionOverlaps.length > 0
          ? ` Lưu ý: có ${candidateSessionOverlaps.length} Phiên đánh giá Chặng đã công bố bị trùng giờ — hãy báo Khoa nếu cần điều phối lại.`
          : ''
        setFeedback({
          tone: candidateSessionOverlaps.length > 0 ? 'warning' : 'success',
          text: createdBlocks.length > 1
            ? `Đã thêm ${createdBlocks.length} khung giờ bận lặp hàng tuần. Hệ thống xếp lịch Hội đồng sẽ tự động tránh các khung giờ này.${overlapNote}`
            : `Đã thêm khung giờ bận. Hệ thống xếp lịch Hội đồng sẽ tự động tránh khung giờ này.${overlapNote}`,
        })
      } else if (createdBlocks.length > 0) {
        setFeedback({
          tone: 'warning',
          text: `Đã lưu ${createdBlocks.length}/${slotsToCreate.length} khung giờ bận (${failedCount} khung bị từ chối: ${humanizeHttpError(firstError, 'lỗi dữ liệu')}).`,
        })
      } else {
        setFeedback({ tone: 'error', text: humanizeHttpError(firstError, 'Không thể lưu khung giờ bận.') })
      }
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete(blockId: number) {
    setBusy(true)
    setFeedback(null)
    try {
      await deleteMyAvailabilityBlock(blockId)
      setBlocks((prev) => prev.filter((item) => item.id !== blockId))
      setFeedback({ tone: 'success', text: 'Đã xóa khung giờ bận khỏi lịch cá nhân.' })
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể xóa khung giờ bận.') })
    } finally {
      setBusy(false)
    }
  }

  async function handleExportIcs() {
    setExportingIcs(true)
    setFeedback(null)
    try {
      const blob = await httpGetBlob('/calendar/export.ics')
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'lich-ca-nhan-aipms.ics'
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(url)
      setFeedback({ tone: 'success', text: 'Đã tải tệp lịch cá nhân (.ics).' })
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Chưa xuất được tệp lịch (.ics).') })
    } finally {
      setExportingIcs(false)
    }
  }

  const blocksPager = useClientPagination(blocks, 10)

  return (
    <WorkspacePage
      size="wide"
      title="Lịch bận & Lịch .ics"
      description="Khai báo khung giờ bận cho bộ xếp lịch Hội đồng và theo dõi lịch học vụ tổng hợp (.ics)."
      action={
        <>
          <Button variant="secondary" icon="download" disabled={exportingIcs} onClick={() => void handleExportIcs()}>
            {exportingIcs ? 'Đang xuất lịch…' : 'Xuất lịch (.ics)'}
          </Button>
          {activeTab === 'availability' && (
            <IconActionButton
              icon="refresh"
              label="Làm mới"
              bordered
              disabled={loading || busy}
              onClick={() => void loadBlocks()}
            />
          )}
        </>
      }
    >
      <SubnavButtonTabs
        ariaLabel="Chuyển giữa Lịch bận cá nhân và Lịch tổng hợp"
        activeId={activeTab}
        onChange={handleTabChange}
        items={[
          { id: 'availability', label: 'Lịch bận cá nhân', icon: 'event_busy' },
          { id: 'calendar', label: 'Lịch tổng hợp (.ics)', icon: 'calendar_month' },
        ]}
      />

      {feedback && <InlineAlert tone={feedback.tone}>{feedback.text}</InlineAlert>}

      {activeTab === 'calendar' ? (
        <EmbeddedWorkspaceProvider>
          <CalendarAttentionPage />
        </EmbeddedWorkspaceProvider>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(320px,0.95fr)_minmax(0,1.4fr)] items-start">
          <form noValidate onSubmit={(e) => void handleAdd(e)} className="api-form ui-tactile-card p-5 space-y-3.5">
            <h2 className="font-heading text-base font-bold text-ink">Thêm khung giờ bận</h2>
            {semesters.length > 0 && (
              <label htmlFor={`${formId}-semester`}>
                <span>Học kỳ áp dụng <span className="text-status-error-text" aria-hidden="true">*</span></span>
                <select
                  id={`${formId}-semester`}
                  aria-invalid={Boolean(fieldErrors.semester)}
                  aria-describedby={fieldErrors.semester ? `${formId}-semester-err` : undefined}
                  value={semesterId || ''}
                  onChange={(e) => {
                    setSemesterId(Number(e.target.value))
                    setFieldErrors((prev) => ({ ...prev, semester: '' }))
                  }}
                >
                  {semesters.map((sem) => (
                    <option key={sem.id} value={sem.id}>{sem.name}</option>
                  ))}
                </select>
                {fieldErrors.semester && (
                  <span id={`${formId}-semester-err`} role="alert" className="block text-xs font-medium text-status-error-text">
                    {fieldErrors.semester}
                  </span>
                )}
              </label>
            )}
            <label htmlFor={`${formId}-start`}>
              <span>Thời gian bắt đầu <span className="text-status-error-text" aria-hidden="true">*</span></span>
              <DateTimePicker
                id={`${formId}-start`}
                disablePast
                delegatePastValidation
                max={endAt || undefined}
                aria-invalid={Boolean(fieldErrors.startAt)}
                aria-describedby={fieldErrors.startAt ? `${formId}-start-err` : undefined}
                value={startAt}
                onChange={handleStartAtChange}
              />
              {fieldErrors.startAt && (
                <span id={`${formId}-start-err`} role="alert" className="block text-xs font-medium text-status-error-text">
                  {fieldErrors.startAt}
                </span>
              )}
            </label>
            <label htmlFor={`${formId}-end`}>
              <span>Thời gian kết thúc <span className="text-status-error-text" aria-hidden="true">*</span></span>
              <DateTimePicker
                id={`${formId}-end`}
                disablePast
                delegatePastValidation
                min={startAt || undefined}
                aria-invalid={Boolean(fieldErrors.endAt)}
                aria-describedby={fieldErrors.endAt ? `${formId}-end-err` : undefined}
                value={endAt}
                onChange={(val) => {
                  setEndAt(val)
                  setFieldErrors((prev) => ({ ...prev, endAt: '' }))
                }}
              />
              {fieldErrors.endAt && (
                <span id={`${formId}-end-err`} role="alert" className="block text-xs font-medium text-status-error-text">
                  {fieldErrors.endAt}
                </span>
              )}
            </label>

            <div className="rounded-lg border border-hairline bg-canvas/70 p-3 space-y-2.5">
              <label className="!flex !flex-row cursor-pointer items-center gap-2.5 text-xs font-semibold text-ink">
                <input
                  type="checkbox"
                  className="size-4 shrink-0 accent-primary"
                  checked={repeatWeekly}
                  onChange={(e) => toggleRepeatWeekly(e.target.checked)}
                />
                <span>Lặp hàng tuần (theo thứ cố định)</span>
              </label>
              {repeatWeekly && (
                <div className="space-y-2.5 pt-1">
                  <div>
                    <span className="block text-xs font-medium text-ink-soft mb-1.5">
                      Chọn các thứ lặp lại <span className="text-status-error-text" aria-hidden="true">*</span>
                    </span>
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Chọn các thứ lặp lại trong tuần">
                      {WEEKDAYS.map((day) => {
                        const active = repeatWeekdays.includes(day.value)
                        return (
                          <button
                            key={day.value}
                            type="button"
                            aria-pressed={active}
                            onClick={() => toggleWeekday(day.value)}
                            className={`min-h-8 min-w-9 rounded-md border px-2 text-xs font-semibold transition-colors ${
                              active
                                ? 'border-primary bg-primary text-white'
                                : 'border-hairline bg-card text-ink-soft hover:border-primary hover:text-primary'
                            }`}
                          >
                            {day.label}
                          </button>
                        )
                      })}
                    </div>
                    {fieldErrors.repeatDays && (
                      <span role="alert" className="mt-1 block text-xs font-medium text-status-error-text">
                        {fieldErrors.repeatDays}
                      </span>
                    )}
                  </div>
                  <label htmlFor={`${formId}-repeat-until`}>
                    <span>Lặp đến hết ngày <span className="text-status-error-text" aria-hidden="true">*</span></span>
                    <DatePicker
                      id={`${formId}-repeat-until`}
                      disablePast
                      delegatePastValidation
                      min={startAt ? startAt.slice(0, 10) : undefined}
                      aria-invalid={Boolean(fieldErrors.repeatUntil)}
                      aria-describedby={fieldErrors.repeatUntil ? `${formId}-repeat-until-err` : undefined}
                      value={repeatUntil}
                      onChange={(val) => {
                        setRepeatUntil(val)
                        setFieldErrors((prev) => ({ ...prev, repeatUntil: '' }))
                      }}
                    />
                    {fieldErrors.repeatUntil && (
                      <span id={`${formId}-repeat-until-err`} role="alert" className="block text-xs font-medium text-status-error-text">
                        {fieldErrors.repeatUntil}
                      </span>
                    )}
                  </label>
                  {candidateSlots.length > 0 && (
                    <p className="text-xs text-ink-muted">
                      Sẽ tạo <strong className="text-ink">{candidateSlots.length}</strong> khung giờ bận
                      {repeatTruncated ? ` (giới hạn tối đa ${MAX_WEEKLY_OCCURRENCES} buổi mỗi lần tạo)` : ''}.
                    </p>
                  )}
                </div>
              )}
            </div>

            {candidateSessionOverlaps.length > 0 && (
              <div role="alert" className="rounded-lg border border-status-warning-border bg-status-warning-bg p-3 text-xs text-status-warning-text space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">warning</span>
                  <span>Cảnh báo trùng Phiên đánh giá Chặng đã công bố ({candidateSessionOverlaps.length})</span>
                </p>
                <ul className="list-disc pl-5 space-y-0.5">
                  {candidateSessionOverlaps.slice(0, 3).map((session) => (
                    <li key={session.sourceId}>
                      <strong>{session.title}</strong>
                      {session.projectCode ? ` (${session.projectCode})` : ''}
                      {session.startAt ? ` · ${formatBlockTime(session.startAt)}` : ''}
                    </li>
                  ))}
                </ul>
                <p>Bạn vẫn có thể lưu lịch bận, nhưng hãy liên hệ Khoa để đổi lịch Phiên đánh giá Chặng này.</p>
              </div>
            )}

            <label htmlFor={`${formId}-reason`}>
              Lý do (tùy chọn)
              <input
                id={`${formId}-reason`}
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Ví dụ: Lịch giảng môn khác hoặc coi thi"
              />
            </label>
            <Button type="submit" disabled={busy || !semesterId}>
              {busy ? 'Đang lưu…' : repeatWeekly && candidateSlots.length > 1 ? `Thêm ${candidateSlots.length} lịch bận` : 'Thêm lịch bận'}
            </Button>
          </form>

          <section className="ui-tactile-card p-5 space-y-3">
            <h2 className="font-heading text-base font-bold text-ink">Danh sách khung giờ bận đã khai báo</h2>
            {loading ? (
              <WorkspaceLoadingState label="Đang tải danh sách lịch bận…" />
            ) : blocks.length === 0 ? (
              <WorkspaceEmptyState
                title="Chưa có khung giờ bận nào"
                message="Nếu bạn có lịch giảng dạy hoặc công tác trùng tuần bảo vệ, hãy khai báo ở khung bên cạnh."
              />
            ) : (
              <Table>
                <TableHead>
                  <TableRow head>
                    <TableHeaderCell>Bắt đầu</TableHeaderCell>
                    <TableHeaderCell>Kết thúc</TableHeaderCell>
                    <TableHeaderCell>Lý do &amp; Cảnh báo lịch</TableHeaderCell>
                    <TableHeaderCell align="right">Thao tác</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {blocksPager.paginatedItems.map((block) => {
                    const overlaps = blockOverlapsById.get(block.id) ?? []
                    return (
                      <TableRow key={block.id}>
                        <TableCell numeric align="left">{formatBlockTime(block.startAt)}</TableCell>
                        <TableCell numeric align="left">{formatBlockTime(block.endAt)}</TableCell>
                        <TableCell>
                          <div className="space-y-1">
                            <div>{block.reason || '—'}</div>
                            {overlaps.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <StatusBadge tone="warning" label="Trùng Phiên đánh giá Chặng" />
                                <span className="text-xs text-status-warning-text">
                                  {overlaps.map((s) => s.title).join(', ')}
                                </span>
                              </div>
                            )}
                          </div>
                        </TableCell>
                        <TableCell align="right">
                          <IconActionButton
                            icon="delete_outline"
                            label="Xóa khung giờ bận"
                            tone="danger"
                            disabled={busy}
                            onClick={() => void handleDelete(block.id)}
                          />
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            )}
            {!loading && blocksPager.showPagination && (
              <Pagination
                page={blocksPager.page}
                pages={blocksPager.pages}
                total={blocksPager.total}
                pageSize={blocksPager.pageSize}
                onPage={blocksPager.setPage}
                onPageSizeChange={blocksPager.setPageSize}
              />
            )}
          </section>
        </div>
      )}
    </WorkspacePage>
  )
}
