import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../../components/ui/Button'
import { Modal } from '../../../components/ui/Modal'
import { StatTileRow } from '../../../components/ui/StatTileRow'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../../components/ui/Table'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import { toMeetingInput, toMeetingUtc } from '../../meetings/meeting-utils'
import {
  applyOnlineGateSchedule,
  cancelOnlineGateSchedule,
  changeOnlineGateSchedule,
  formatOnlineConflictReason,
  formatSessionPeriodLabel,
  formatSessionRoleShort,
  listOnlineGateSchedules,
  previewOnlineGateSchedule,
  type ReviewGateOnlineAllocationDto,
  type ReviewGateOnlinePreviewDto,
  type ReviewGateOnlineScheduleDto,
} from '../api/online-gate-schedule-api'

interface OnlineGateSchedulerPanelProps {
  periodId: number
  periodLabel?: string
  defaultGateSequence?: 1 | 2 | 3
  onPublished?: () => Promise<void> | void
}

function todayVietnamIso(offsetDays = 0): string {
  return new Date(Date.now() + offsetDays * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' })
}

function formatVnDate(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim())
  return m ? `${m[3]}/${m[2]}/${m[1]}` : isoDate
}

function formatVnTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d)
}

function formatVnDateTimeRange(startIso: string, endIso: string): string {
  const d = new Date(startIso)
  if (Number.isNaN(d.getTime())) return `${startIso} – ${endIso}`
  const dateStr = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d)
  return `${dateStr} · ${formatVnTime(startIso)} – ${formatVnTime(endIso)}`
}

export function OnlineGateSchedulerPanel({
  periodId,
  periodLabel,
  defaultGateSequence = 1,
  onPublished,
}: OnlineGateSchedulerPanelProps) {
  const [gateSequence, setGateSequence] = useState<1 | 2 | 3>(defaultGateSequence)
  const [startDate, setStartDate] = useState<string>(() => todayVietnamIso(0))
  const [endDate, setEndDate] = useState<string>(() => todayVietnamIso(2))
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [singleDuration, setSingleDuration] = useState(30)
  const [interDuration, setInterDuration] = useState(45)
  const [bufferMinutes, setBufferMinutes] = useState(10)
  const [maxPerReviewerDay, setMaxPerReviewerDay] = useState(6)
  const [maxConcurrent, setMaxConcurrent] = useState(10)
  const [includeEveningSlots, setIncludeEveningSlots] = useState(false)
  const [includeNonWorkingDays, setIncludeNonWorkingDays] = useState(false)
  const [onlySubmittedPackages, setOnlySubmittedPackages] = useState(false)
  const [respectGateWindow, setRespectGateWindow] = useState(true)
  const [invitePrimarySupervisor, setInvitePrimarySupervisor] = useState(false)

  const [preview, setPreview] = useState<ReviewGateOnlinePreviewDto | null>(null)
  const [editableAllocations, setEditableAllocations] = useState<ReviewGateOnlineAllocationDto[]>([])
  const [confirmPartial, setConfirmPartial] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [published, setPublished] = useState<ReviewGateOnlineScheduleDto[]>([])
  const [publishedLoading, setPublishedLoading] = useState(true)
  const [publishedError, setPublishedError] = useState<string | null>(null)
  const [publishedGateFilter, setPublishedGateFilter] = useState<'ALL' | '1' | '2' | '3'>('ALL')
  const [publishedSearch, setPublishedSearch] = useState('')

  // Reschedule modal state
  const [editingSession, setEditingSession] = useState<ReviewGateOnlineScheduleDto | null>(null)
  const [editStartInput, setEditStartInput] = useState('')
  const [editEndInput, setEditEndInput] = useState('')
  const [editReason, setEditReason] = useState('')
  const [editBusy, setEditBusy] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)

  // Cancel modal state
  const [cancellingSession, setCancellingSession] = useState<ReviewGateOnlineScheduleDto | null>(null)
  const [cancelReason, setCancelReason] = useState('')
  const [cancelBusy, setCancelBusy] = useState(false)
  const [cancelError, setCancelError] = useState<string | null>(null)

  const requestVersion = useRef(0)

  const loadPublished = useCallback(async (signal?: AbortSignal) => {
    if (!Number.isSafeInteger(periodId) || periodId < 1) return
    setPublishedLoading(true)
    setPublishedError(null)
    try {
      const rows = await listOnlineGateSchedules(periodId, undefined, signal)
      if (!signal?.aborted) setPublished(Array.isArray(rows) ? rows : [])
    } catch (err) {
      if (!signal?.aborted) {
        setPublished([])
        setPublishedError(humanizeHttpError(err, 'Không thể tải danh sách lịch họp Online đã công bố.'))
      }
    } finally {
      if (!signal?.aborted) setPublishedLoading(false)
    }
  }, [periodId])

  useEffect(() => {
    const controller = new AbortController()
    void loadPublished(controller.signal)
    return () => controller.abort()
  }, [loadPublished])

  const earliestDate = todayVietnamIso(0)
  const validRange = Boolean(
    startDate
    && endDate
    && endDate >= earliestDate
    && startDate <= endDate
    && Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`) <= 31 * 86_400_000,
  )

  const handlePreview = async () => {
    if (!validRange || busy) return
    const req = ++requestVersion.current
    setBusy(true)
    setError(null)
    setNotice(null)
    setPreview(null)
    setEditableAllocations([])
    setConfirmPartial(false)
    try {
      const res = await previewOnlineGateSchedule(periodId, {
        gateSequence,
        startDate,
        endDate,
        singleMajorDurationMinutes: singleDuration,
        interdisciplinaryDurationMinutes: interDuration,
        bufferMinutes,
        maxSessionsPerReviewerPerDay: maxPerReviewerDay,
        maxConcurrentSessions: maxConcurrent,
        includeEveningSlots,
        includeNonWorkingDays,
        onlySubmittedPackages,
        respectGateWindow,
        invitePrimarySupervisor,
      })
      if (req !== requestVersion.current) return
      setPreview(res)
      setEditableAllocations(res.allocations)
    } catch (err) {
      if (req === requestVersion.current) {
        setError(humanizeHttpError(err, `Không tạo được bản xem trước lịch họp Online Gate ${gateSequence}.`))
      }
    } finally {
      if (req === requestVersion.current) setBusy(false)
    }
  }

  const handleUpdatePreviewRowTime = (gateInstanceId: number, newStartLocal: string) => {
    if (!newStartLocal) return
    const newStartUtc = toMeetingUtc(newStartLocal)
    setEditableAllocations(prev =>
      prev.map(item => {
        if (item.gateInstanceId !== gateInstanceId) return item
        const endMs = Date.parse(newStartUtc) + item.durationMinutes * 60_000
        const newEndUtc = new Date(endMs).toISOString()
        const datePart = newStartLocal.slice(0, 10)
        return { ...item, date: datePart, startAt: newStartUtc, endAt: newEndUtc }
      }),
    )
  }

  const handleApply = async () => {
    if (!preview || editableAllocations.length === 0 || busy) return
    if (preview.unscheduledCount > 0 && !confirmPartial) return
    const req = ++requestVersion.current
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const created = await applyOnlineGateSchedule(periodId, {
        gateSequence,
        allocations: editableAllocations.map(a => ({
          projectId: a.projectId,
          gateInstanceId: a.gateInstanceId,
          date: a.date,
          slotNumber: a.slotNumber,
          startAt: a.startAt,
          endAt: a.endAt,
        })),
        concurrencyToken: preview.concurrencyToken,
        invitePrimarySupervisor,
        respectGateWindow,
        maxSessionsPerReviewerPerDay: maxPerReviewerDay,
        maxConcurrentSessions: maxConcurrent,
        includeEveningSlots,
        includeNonWorkingDays,
      })
      if (req !== requestVersion.current) return
      setPreview(null)
      setEditableAllocations([])
      setConfirmPartial(false)
      setNotice(
        `Đã công bố thành công ${created.length} phiên họp Online LiveKit cho Gate ${gateSequence} và gửi lịch + email tới sinh viên, 2 giảng viên phản biện và GVHD.`,
      )
      await loadPublished()
      if (onPublished) await onPublished()
    } catch (err) {
      if (req === requestVersion.current) {
        setError(humanizeHttpError(err, 'Không thể áp dụng lịch họp Online. Vui lòng bấm Xem trước lại.'))
      }
    } finally {
      if (req === requestVersion.current) setBusy(false)
    }
  }

  const openEditModal = (session: ReviewGateOnlineScheduleDto) => {
    setEditingSession(session)
    setEditStartInput(toMeetingInput(session.startAt))
    setEditEndInput(toMeetingInput(session.endAt))
    setEditReason('')
    setEditError(null)
  }

  const handleSaveEdit = async () => {
    if (!editingSession) return
    if (!editStartInput || !editEndInput || editReason.trim().length < 5) {
      setEditError('Vui lòng chọn giờ bắt đầu, giờ kết thúc hợp lệ và nhập lý do tối thiểu 5 ký tự.')
      return
    }
    setEditBusy(true)
    setEditError(null)
    try {
      await changeOnlineGateSchedule(periodId, editingSession.gateInstanceId, {
        startAt: toMeetingUtc(editStartInput),
        endAt: toMeetingUtc(editEndInput),
        reason: editReason.trim(),
        concurrencyToken: editingSession.concurrencyToken,
        respectGateWindow,
        includeEveningSlots,
        includeNonWorkingDays,
      })
      setEditingSession(null)
      setNotice(`Đã cập nhật khung giờ họp Online cho đồ án ${editingSession.projectCode} (${editingSession.gateCode}) và gửi thông báo mới.`)
      await loadPublished()
    } catch (err) {
      setEditError(humanizeHttpError(err, 'Không thể đổi giờ họp Online. Kiểm tra trùng lịch giảng viên hoặc cửa sổ cổng.'))
    } finally {
      setEditBusy(false)
    }
  }

  const openCancelModal = (session: ReviewGateOnlineScheduleDto) => {
    setCancellingSession(session)
    setCancelReason('')
    setCancelError(null)
  }

  const handleConfirmCancel = async () => {
    if (!cancellingSession) return
    if (cancelReason.trim().length < 5) {
      setCancelError('Vui lòng nhập lý do hủy lịch tối thiểu 5 ký tự.')
      return
    }
    setCancelBusy(true)
    setCancelError(null)
    try {
      await cancelOnlineGateSchedule(periodId, cancellingSession.gateInstanceId, {
        reason: cancelReason.trim(),
        concurrencyToken: cancellingSession.concurrencyToken,
      })
      setCancellingSession(null)
      setNotice(`Đã hủy lịch họp Online của đồ án ${cancellingSession.projectCode} (${cancellingSession.gateCode}). Nhóm này đã sẵn sàng để tự động xếp lại.`)
      await loadPublished()
    } catch (err) {
      setCancelError(humanizeHttpError(err, 'Không thể hủy lịch họp Online.'))
    } finally {
      setCancelBusy(false)
    }
  }

  const filteredPublished = useMemo(() => {
    const q = publishedSearch.trim().toLowerCase()
    return published.filter(item => {
      if (publishedGateFilter !== 'ALL' && String(item.gateSequence) !== publishedGateFilter) return false
      if (!q) return true
      const reviewersText = item.reviewers.map(r => r.fullName).join(' ')
      return `${item.projectCode} ${item.projectTitle} ${item.teamName ?? ''} ${item.gateCode} ${reviewersText}`
        .toLowerCase()
        .includes(q)
    })
  }, [published, publishedGateFilter, publishedSearch])

  const gateCounts = useMemo(() => ({
    total: published.length,
    g1: published.filter(p => p.gateSequence === 1).length,
    g2: published.filter(p => p.gateSequence === 2).length,
    g3: published.filter(p => p.gateSequence === 3).length,
  }), [published])

  return (
    <div className="space-y-5">
      <StatTileRow
        tiles={[
          { icon: 'videocam', label: 'Phiên họp Online đã công bố', value: publishedLoading ? null : gateCounts.total, hero: true, caption: periodLabel ? `Kỳ ${periodLabel}` : 'Tự động gắn phòng LiveKit & mời 2 phản biện.' },
          { icon: 'looks_one', label: 'Gate 1 (G1)', value: publishedLoading ? null : gateCounts.g1, tone: 'info', caption: 'Phiên thẩm định trực tuyến G1.' },
          { icon: 'looks_two', label: 'Gate 2 (G2)', value: publishedLoading ? null : gateCounts.g2, tone: 'warning', caption: 'Phiên thẩm định trực tuyến G2.' },
          { icon: 'looks_3', label: 'Gate 3 (G3)', value: publishedLoading ? null : gateCounts.g3, tone: 'success', caption: 'Phiên thẩm định trực tuyến G3.' },
        ]}
      />

      {/* Smart Rule Banner */}
      <div className="rounded-xl border border-primary/20 bg-primary-subtle/50 p-4 text-xs text-ink-soft space-y-1">
        <div className="flex items-center gap-2 font-bold text-primary">
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">auto_awesome</span>
          <span>Cơ chế tự động xếp lịch họp trực tuyến LiveKit (Gate 1 – Gate 3)</span>
        </div>
        <p>
          Hệ thống tự động <strong>gom cụm các nhóm có chung cặp 2 giảng viên phản biện vào cùng 1 buổi</strong> (cách nhau {bufferMinutes} phút nghỉ chuyển ca),
          cho phép <strong>nhiều nhóm khác phản biện họp song song cùng giờ</strong>, tự chống trùng lịch Bảo vệ / Họp đồ án và tạo sẵn phòng Video Call LiveKit mời đủ Sinh viên nhóm + 2 Giảng viên phản biện.
        </p>
      </div>

      {notice && (
        <div role="status" className="flex items-center justify-between gap-3 rounded-xl border border-hairline border-l-4 border-l-status-success-text bg-card p-3.5 text-xs font-semibold text-ink shadow-xs">
          <span className="inline-flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-status-success-text" aria-hidden="true">check_circle</span>
            <span>{notice}</span>
          </span>
          <button type="button" aria-label="Đóng thông báo" onClick={() => setNotice(null)} className="text-ink-muted hover:text-ink">✕</button>
        </div>
      )}

      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-status-error-border bg-status-error-bg p-3.5 text-xs font-semibold text-status-error-text">
          <span>{error}</span>
          <button type="button" aria-label="Đóng lỗi" onClick={() => setError(null)} className="text-status-error-text hover:text-ink">✕</button>
        </div>
      )}

      {/* Control Panel */}
      <section aria-label="Cấu hình tự động xếp lịch họp Online" className="rounded-2xl border border-hairline bg-card p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-ink">1. Chọn cổng &amp; khoảng ngày xếp lịch tự động</h2>
            <p className="text-xs text-ink-muted">Trưởng bộ môn chỉ cần chọn cổng và ngày (có thể chọn cùng 1 ngày), hệ thống lo toàn bộ việc chia ca hợp lý.</p>
          </div>
          <div className="inline-flex rounded-lg border border-hairline bg-canvas p-1 text-xs" role="group" aria-label="Chọn Chặng đánh giá">
            {([1, 2, 3] as const).map(seq => (
              <button
                key={seq}
                type="button"
                aria-pressed={gateSequence === seq}
                onClick={() => {
                  setGateSequence(seq)
                  setPreview(null)
                  setEditableAllocations([])
                  setConfirmPartial(false)
                  setError(null)
                }}
                className={`min-h-9 rounded-md px-3.5 font-bold transition-colors ${
                  gateSequence === seq ? 'bg-primary text-white shadow-2xs' : 'text-ink-soft hover:text-ink'
                }`}
              >
                Gate {seq} (G{seq})
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
            <span>Từ ngày</span>
            <input
              type="date"
              aria-label="Từ ngày xếp lịch Online"
              min={earliestDate}
              value={startDate}
              onChange={e => {
                const next = e.target.value
                setStartDate(next)
                if (endDate < next) setEndDate(next)
                setPreview(null)
              }}
              className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-xs font-normal text-ink"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
            <span>Đến ngày</span>
            <input
              type="date"
              aria-label="Đến ngày xếp lịch Online"
              min={startDate >= earliestDate ? startDate : earliestDate}
              value={endDate}
              onChange={e => { setEndDate(e.target.value); setPreview(null) }}
              className="min-h-10 rounded-lg border border-hairline bg-canvas px-3 text-xs font-normal text-ink"
            />
          </label>

          <button
            type="button"
            onClick={() => setShowAdvanced(v => !v)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-hairline bg-canvas px-3 text-xs font-semibold text-ink-soft hover:border-primary/40 hover:text-primary"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">tune</span>
            <span>{showAdvanced ? 'Ẩn tùy chỉnh nâng cao' : 'Tùy chỉnh nâng cao'}</span>
          </button>

          <Button
            variant="primary"
            className="min-h-10"
            icon="auto_fix_high"
            disabled={busy || !validRange}
            onClick={() => void handlePreview()}
          >
            {busy ? 'Đang tính toán lịch tối ưu…' : `Tự động xếp lịch Online G${gateSequence} · Xem trước`}
          </Button>
        </div>

        {!validRange && (
          <p role="alert" className="text-xs font-semibold text-status-error-text">
            Khoảng ngày không hợp lệ: ngày kết thúc phải từ hôm nay trở đi, không trước ngày bắt đầu và tối đa 32 ngày.
          </p>
        )}

        {showAdvanced && (
          <div className="rounded-xl border border-hairline bg-canvas/70 p-4 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                <span>Đơn ngành (phút/nhóm)</span>
                <input
                  type="number"
                  min={15}
                  max={120}
                  step={5}
                  value={singleDuration}
                  onChange={e => setSingleDuration(Number(e.target.value) || 30)}
                  className="min-h-9 rounded-lg border border-hairline bg-card px-2.5 text-xs text-ink"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                <span>Liên ngành (phút/nhóm)</span>
                <input
                  type="number"
                  min={15}
                  max={120}
                  step={5}
                  value={interDuration}
                  onChange={e => setInterDuration(Number(e.target.value) || 45)}
                  className="min-h-9 rounded-lg border border-hairline bg-card px-2.5 text-xs text-ink"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                <span>Nghỉ chuyển ca (phút)</span>
                <input
                  type="number"
                  min={0}
                  max={30}
                  step={5}
                  value={bufferMinutes}
                  onChange={e => setBufferMinutes(Math.max(0, Number(e.target.value) || 0))}
                  className="min-h-9 rounded-lg border border-hairline bg-card px-2.5 text-xs text-ink"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                <span>Tối đa ca/ngày/GV</span>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={maxPerReviewerDay}
                  onChange={e => setMaxPerReviewerDay(Number(e.target.value) || 6)}
                  className="min-h-9 rounded-lg border border-hairline bg-card px-2.5 text-xs text-ink"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                <span>Phiên song song tối đa</span>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={maxConcurrent}
                  onChange={e => setMaxConcurrent(Number(e.target.value) || 10)}
                  className="min-h-9 rounded-lg border border-hairline bg-card px-2.5 text-xs text-ink"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-x-5 gap-y-2 pt-1 text-xs text-ink-soft">
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" checked={respectGateWindow} onChange={e => setRespectGateWindow(e.target.checked)} />
                <span>Ràng buộc trong cửa sổ thời gian cổng</span>
              </label>
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" checked={includeEveningSlots} onChange={e => setIncludeEveningSlots(e.target.checked)} />
                <span>Mở thêm ca tối (18:30 – 21:00)</span>
              </label>
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" checked={includeNonWorkingDays} onChange={e => setIncludeNonWorkingDays(e.target.checked)} />
                <span>Cho phép xếp ngày nghỉ (Chủ nhật/Lễ)</span>
              </label>
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" checked={onlySubmittedPackages} onChange={e => setOnlySubmittedPackages(e.target.checked)} />
                <span>Chỉ xếp nhóm đã bấm Gửi hồ sơ (IN_REVIEW)</span>
              </label>
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" checked={invitePrimarySupervisor} onChange={e => setInvitePrimarySupervisor(e.target.checked)} />
                <span>Mời thêm GVHD chính dự thính phòng họp</span>
              </label>
            </div>
          </div>
        )}
      </section>

      {/* Preview Results */}
      {preview && (
        <section aria-label="Kết quả xem trước lịch họp Online" className="rounded-2xl border border-primary/30 bg-card p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
            <div>
              <h3 className="text-base font-bold text-ink">2. Kết quả xem trước lịch họp Online ({preview.gateCode})</h3>
              <p className="text-xs text-ink-muted">
                Xếp được: <strong className="text-status-success-text">{editableAllocations.length}</strong> · Chưa xếp được: <strong className="text-status-warning-text">{preview.unscheduledCount}</strong>
                {preview.alreadyScheduledCount > 0 ? ` · Đã có lịch trước đó: ${preview.alreadyScheduledCount}` : ''}
              </p>
            </div>
            <span className="rounded-full border border-primary/20 bg-primary-subtle px-2.5 py-1 text-xs font-semibold text-primary">
              Họp Online · LiveKit
            </span>
          </div>

          {preview.conflicts.length > 0 && (
            <div className="rounded-xl border border-status-warning-border bg-status-warning-bg p-3.5 text-xs text-status-warning-text space-y-1.5">
              <div className="font-bold">Các nhóm chưa đủ điều kiện hoặc chưa xếp được ({preview.conflicts.length}):</div>
              <ul className="list-disc pl-5 space-y-1">
                {preview.conflicts.map(c => (
                  <li key={`${c.projectId}-${c.reason}`}>
                    <strong>{c.projectCode ? `${c.projectCode} · ${c.projectTitle ?? ''}` : `Đồ án #${c.projectId}`}</strong>:{' '}
                    {formatOnlineConflictReason(c.reason)}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {editableAllocations.length > 0 && (
            <>
              <div className="max-h-96 overflow-auto rounded-xl border border-hairline">
                <Table aria-label="Bảng phân bổ lịch họp Online dự kiến">
                  <TableHead>
                    <TableRow head>
                      <TableHeaderCell>Đồ án / Nhóm</TableHeaderCell>
                      <TableHeaderCell>Buổi &amp; Ngày</TableHeaderCell>
                      <TableHeaderCell>Khung giờ (có thể sửa nhanh)</TableHeaderCell>
                      <TableHeaderCell>Thời lượng</TableHeaderCell>
                      <TableHeaderCell>2 Giảng viên phản biện</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {editableAllocations.map(item => (
                      <TableRow key={item.gateInstanceId}>
                        <TableCell>
                          <div className="font-semibold text-ink">{item.projectCode} · {item.projectTitle}</div>
                          <div className="text-xs text-ink-muted">
                            {item.teamName ? `Nhóm ${item.teamName}` : `Đồ án #${item.projectId}`}
                            {item.isInterdisciplinary ? ' · Liên ngành' : ' · Đơn ngành'}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="font-semibold text-ink">{formatVnDate(item.date)}</div>
                          <div className="text-xs text-ink-muted">{formatSessionPeriodLabel(item.sessionPeriod)} · Ca {item.slotNumber}</div>
                        </TableCell>
                        <TableCell>
                          <input
                            type="datetime-local"
                            aria-label={`Điều chỉnh giờ bắt đầu ${item.projectCode}`}
                            value={toMeetingInput(item.startAt)}
                            onChange={e => handleUpdatePreviewRowTime(item.gateInstanceId, e.target.value)}
                            className="min-h-9 rounded-md border border-hairline bg-canvas px-2 text-xs text-ink"
                          />
                          <div className="mt-1 text-xs text-ink-muted">
                            → Kết thúc: <strong>{formatVnTime(item.endAt)}</strong>
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap font-semibold text-ink">
                          {item.durationMinutes} phút
                        </TableCell>
                        <TableCell>
                          <ul className="space-y-0.5 text-xs">
                            {item.reviewers.map(r => (
                              <li key={r.userId}>
                                <strong className="text-ink">{r.fullName}</strong>{' '}
                                <span className="text-ink-muted">({formatSessionRoleShort(r.sessionRole)})</span>
                              </li>
                            ))}
                          </ul>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {preview.reviewerWorkloads.length > 0 && (
                <div className="rounded-xl border border-hairline bg-canvas/60 p-3.5 space-y-2">
                  <div className="text-xs font-bold text-ink">Phân bổ tải theo giảng viên phản biện ({preview.reviewerWorkloads.length} giảng viên):</div>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {preview.reviewerWorkloads.map(w => (
                      <div key={w.reviewerId} className="rounded-lg border border-hairline bg-card p-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <strong className="text-ink">{w.fullName}</strong>
                          <span className="rounded-full bg-primary-subtle px-2 py-0.5 font-bold text-primary">{w.totalSessions} ca</span>
                        </div>
                        <div className="mt-1.5 space-y-0.5 text-ink-muted">
                          {w.byDate.map(d => (
                            <div key={d.date}>
                              {formatVnDate(d.date)}: <strong>{d.sessionCount} ca</strong>
                              {' '}({[
                                d.morningCount > 0 ? `${d.morningCount} sáng` : null,
                                d.afternoonCount > 0 ? `${d.afternoonCount} chiều` : null,
                                d.eveningCount > 0 ? `${d.eveningCount} tối` : null,
                              ].filter(Boolean).join(', ')})
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button
                  variant="primary"
                  className="min-h-11"
                  icon="publish"
                  disabled={busy || (preview.unscheduledCount > 0 && !confirmPartial)}
                  onClick={() => void handleApply()}
                >
                  {busy ? 'Đang công bố & tạo phòng LiveKit…' : `Duyệt & Công bố ${editableAllocations.length} phiên họp Online`}
                </Button>
                {preview.unscheduledCount > 0 && (
                  <label className="flex items-center gap-2 text-xs font-medium text-status-warning-text">
                    <input type="checkbox" checked={confirmPartial} onChange={e => setConfirmPartial(e.target.checked)} />
                    <span>Tôi xác nhận công bố {editableAllocations.length} nhóm đã xếp ({preview.unscheduledCount} nhóm còn lại chưa xếp).</span>
                  </label>
                )}
              </div>
            </>
          )}
        </section>
      )}

      {/* Published Online Gate Schedules */}
      <section aria-label="Danh sách lịch họp Online đã công bố" className="rounded-2xl border border-hairline bg-card p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-ink">Lịch họp Online (G1–G3) đã công bố</h2>
            <p className="text-xs text-ink-muted">Mỗi phiên đã tự động tạo phòng họp LiveKit và gửi lời mời cho nhóm sinh viên + 2 giảng viên phản biện.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Lọc theo cổng đã công bố"
              value={publishedGateFilter}
              onChange={e => setPublishedGateFilter(e.target.value as 'ALL' | '1' | '2' | '3')}
              className="min-h-9 rounded-lg border border-hairline bg-canvas px-2.5 text-xs text-ink"
            >
              <option value="ALL">Tất cả cổng ({gateCounts.total})</option>
              <option value="1">Gate 1 ({gateCounts.g1})</option>
              <option value="2">Gate 2 ({gateCounts.g2})</option>
              <option value="3">Gate 3 ({gateCounts.g3})</option>
            </select>
            <input
              type="search"
              aria-label="Tìm lịch họp Online"
              placeholder="Tìm mã đồ án, tên hoặc giảng viên…"
              value={publishedSearch}
              onChange={e => setPublishedSearch(e.target.value)}
              className="min-h-9 rounded-lg border border-hairline bg-canvas px-3 text-xs text-ink"
            />
            <Button variant="secondary" size="sm" icon="refresh" aria-label="Tải lại lịch Online" onClick={() => void loadPublished()} />
          </div>
        </div>

        {publishedLoading && <p role="status" className="text-xs text-ink-muted">Đang tải danh sách lịch họp Online…</p>}
        {publishedError && <p role="alert" className="text-xs font-semibold text-status-error-text">{publishedError}</p>}

        {!publishedLoading && !publishedError && filteredPublished.length === 0 && (
          <p className="rounded-xl border border-hairline bg-canvas p-6 text-center text-xs text-ink-muted">
            {published.length === 0
              ? 'Chưa có phiên họp trực tuyến đánh giá Chặng nào được công bố trong kỳ này. Hãy bấm "Tự động xếp lịch Online · Xem trước" ở trên.'
              : 'Không tìm thấy phiên họp nào khớp bộ lọc.'}
          </p>
        )}

        {!publishedLoading && !publishedError && filteredPublished.length > 0 && (
          <div className="max-h-[440px] overflow-auto rounded-xl border border-hairline">
            <Table aria-label="Bảng lịch họp Online đã công bố">
              <TableHead>
                <TableRow head>
                  <TableHeaderCell>Cổng</TableHeaderCell>
                  <TableHeaderCell>Đồ án / Nhóm</TableHeaderCell>
                  <TableHeaderCell>Thời gian (UTC+7)</TableHeaderCell>
                  <TableHeaderCell>2 Giảng viên phản biện</TableHeaderCell>
                  <TableHeaderCell>Trạng thái</TableHeaderCell>
                  <TableHeaderCell>Thao tác</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredPublished.map(item => (
                  <TableRow key={item.scriptId}>
                    <TableCell>
                      <span className="rounded-md border border-primary/25 bg-primary-subtle px-2 py-0.5 text-xs font-bold text-primary">
                        {item.gateCode}
                      </span>
                    </TableCell>
                    <TableCell>
                      <div className="font-semibold text-ink">{item.projectCode} · {item.projectTitle}</div>
                      {item.teamName && <div className="text-xs text-ink-muted">Nhóm {item.teamName}</div>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs font-medium text-ink">
                      {formatVnDateTimeRange(item.startAt, item.endAt)}
                    </TableCell>
                    <TableCell>
                      <ul className="space-y-0.5 text-xs">
                        {item.reviewers.map(r => (
                          <li key={r.userId}>
                            <strong className="text-ink">{r.fullName}</strong>{' '}
                            <span className="text-ink-muted">({formatSessionRoleShort(r.sessionRole)})</span>
                          </li>
                        ))}
                      </ul>
                    </TableCell>
                    <TableCell>
                      <StatusBadge
                        tone={item.meetingStatus === 'COMPLETED' ? 'success' : item.meetingStatus === 'CANCELLED' ? 'danger' : 'info'}
                        label={item.meetingStatus === 'COMPLETED' ? 'Đã hoàn tất' : item.meetingStatus === 'CANCELLED' ? 'Đã hủy' : 'Đã lên lịch LiveKit'}
                      />
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {item.meetingId && (
                          <Link
                            to={`/review/projects/${item.projectId}/meetings/${item.meetingId}`}
                            className="font-semibold text-primary hover:underline"
                          >
                            Phòng họp
                          </Link>
                        )}
                        {item.canReschedule && (
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="font-semibold text-ink-soft hover:text-primary hover:underline"
                          >
                            Đổi giờ
                          </button>
                        )}
                        {item.canCancel && (
                          <button
                            type="button"
                            onClick={() => openCancelModal(item)}
                            className="font-semibold text-status-error-text hover:underline"
                          >
                            Hủy lịch
                          </button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      {/* Reschedule Modal */}
      <Modal
        open={Boolean(editingSession)}
        title={editingSession ? `Đổi giờ họp Online · ${editingSession.gateCode} (${editingSession.projectCode})` : 'Đổi giờ họp Online'}
        description="Cập nhật khung giờ mới (giờ Việt Nam UTC+7). Hệ thống sẽ tự kiểm tra trùng lịch giảng viên/nhóm và gửi thông báo mới."
        onClose={() => { if (!editBusy) setEditingSession(null) }}
      >
        <div className="space-y-3 text-xs">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 font-semibold text-ink">
              <span>Giờ bắt đầu mới</span>
              <input
                type="datetime-local"
                value={editStartInput}
                onChange={e => setEditStartInput(e.target.value)}
                className="min-h-10 rounded-lg border border-hairline bg-canvas px-2.5 text-xs text-ink"
              />
            </label>
            <label className="flex flex-col gap-1 font-semibold text-ink">
              <span>Giờ kết thúc mới</span>
              <input
                type="datetime-local"
                value={editEndInput}
                onChange={e => setEditEndInput(e.target.value)}
                className="min-h-10 rounded-lg border border-hairline bg-canvas px-2.5 text-xs text-ink"
              />
            </label>
          </div>
          <label className="flex flex-col gap-1 font-semibold text-ink">
            <span>Lý do thay đổi (≥ 5 ký tự) *</span>
            <textarea
              rows={2}
              value={editReason}
              onChange={e => setEditReason(e.target.value)}
              placeholder="VD: Giảng viên phản biện có lịch dạy đột xuất cần chuyển sang buổi chiều..."
              className="rounded-lg border border-hairline bg-canvas p-2.5 text-xs text-ink"
            />
          </label>
          {editError && <p role="alert" className="font-semibold text-status-error-text">{editError}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" size="sm" disabled={editBusy} onClick={() => setEditingSession(null)}>Hủy</Button>
            <Button variant="primary" size="sm" disabled={editBusy} onClick={() => void handleSaveEdit()}>
              {editBusy ? 'Đang lưu…' : 'Lưu khung giờ mới'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Cancel Modal */}
      <Modal
        open={Boolean(cancellingSession)}
        title={cancellingSession ? `Hủy lịch họp Online · ${cancellingSession.gateCode} (${cancellingSession.projectCode})` : 'Hủy lịch họp Online'}
        description="Cuộc họp LiveKit sẽ chuyển sang trạng thái Đã hủy và nhóm này có thể được tự động xếp lịch lại."
        onClose={() => { if (!cancelBusy) setCancellingSession(null) }}
      >
        <div className="space-y-3 text-xs">
          <label className="flex flex-col gap-1 font-semibold text-ink">
            <span>Lý do hủy lịch (≥ 5 ký tự) *</span>
            <textarea
              rows={2}
              value={cancelReason}
              onChange={e => setCancelReason(e.target.value)}
              placeholder="VD: Điều phối lại lịch chung toàn bộ môn..."
              className="rounded-lg border border-hairline bg-canvas p-2.5 text-xs text-ink"
            />
          </label>
          {cancelError && <p role="alert" className="font-semibold text-status-error-text">{cancelError}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" size="sm" disabled={cancelBusy} onClick={() => setCancellingSession(null)}>Đóng</Button>
            <Button variant="danger" size="sm" disabled={cancelBusy} onClick={() => void handleConfirmCancel()}>
              {cancelBusy ? 'Đang hủy…' : 'Xác nhận hủy lịch'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
