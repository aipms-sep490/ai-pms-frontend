import React, { useEffect, useState } from 'react'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import { applyAutoSchedule, previewAutoSchedule, type AutoSchedulePreviewDto } from '../defense-api'
import { formatScheduleConflictReason } from '../room-planner-api'
import type { RoomInfo } from './DefenseTimetableGrid'

export interface AutoScheduleModalProps {
  isOpen: boolean
  periodId?: number | null
  rooms: RoomInfo[]
  onClose: () => void
  onApplySchedule: (proposedCount: number) => void
}

const nextDayIso = () => new Date(Date.now() + 86400_000).toISOString().slice(0, 10)
const plusDaysIso = (days: number) => new Date(Date.now() + days * 86400_000).toISOString().slice(0, 10)

export const AutoScheduleModal: React.FC<AutoScheduleModalProps> = ({
  isOpen,
  periodId = null,
  rooms,
  onClose,
  onApplySchedule,
}) => {
  const [step, setStep] = useState<'CONFIG' | 'RUNNING' | 'PREVIEW'>('CONFIG')
  const [startDate, setStartDate] = useState(nextDayIso)
  const [endDate, setEndDate] = useState(() => plusDaysIso(5))
  const [selectedRoomIds, setSelectedRoomIds] = useState<number[]>(() => rooms.map((r) => r.id))
  const [preview, setPreview] = useState<AutoSchedulePreviewDto | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [applying, setApplying] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    setSelectedRoomIds((prev) => (prev.length > 0 ? prev : rooms.map((r) => r.id)))
    setError(null)
  }, [isOpen, rooms])

  if (!isOpen) return null

  const handleToggleRoom = (id: number) => {
    setSelectedRoomIds((prev) =>
      prev.includes(id) ? prev.filter((r) => r !== id) : [...prev, id],
    )
  }

  const handleRunAlgorithm = async () => {
    if (!periodId || periodId < 1) {
      setError('Thiếu mã đợt đồ án (periodId) để chạy thuật toán xếp lịch thật từ máy chủ.')
      return
    }
    if (!startDate || !endDate || endDate < startDate) {
      setError('Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.')
      return
    }
    if (selectedRoomIds.length === 0) {
      setError('Vui lòng chọn ít nhất một phòng bảo vệ khả dụng.')
      return
    }
    setStep('RUNNING')
    setError(null)
    try {
      const result = await previewAutoSchedule(periodId, {
        startDate,
        endDate,
        roomIds: selectedRoomIds,
      })
      setPreview(result)
      setStep('PREVIEW')
    } catch (reason) {
      setError(humanizeHttpError(reason, 'Không thể chạy xem trước xếp lịch tự động từ máy chủ.'))
      setStep('CONFIG')
    }
  }

  const handleApply = async () => {
    if (!periodId || !preview || preview.allocations.length === 0) return
    setApplying(true)
    setError(null)
    try {
      const res = await applyAutoSchedule(periodId, {
        allocations: preview.allocations,
        concurrencyToken: preview.concurrencyToken,
      })
      onApplySchedule(res.createdSessionsCount)
      setStep('CONFIG')
      setPreview(null)
      onClose()
    } catch (reason) {
      setError(humanizeHttpError(reason, 'Không thể áp dụng lịch bảo vệ. Hãy chạy lại xem trước.'))
    } finally {
      setApplying(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[var(--z-index-modal)] flex items-center justify-center bg-brand-navy/40 p-4 backdrop-blur-xs">
      <div className="w-full max-w-xl rounded-2xl border border-hairline bg-card p-6 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-hairline pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <span className="material-symbols-outlined text-[22px]" aria-hidden="true">bolt</span>
            </div>
            <div>
              <h3 className="text-base font-bold text-ink">Tự động phân chia phòng &amp; ca bảo vệ (V4)</h3>
              <p className="text-xs text-ink-muted">Xếp lịch trực tiếp theo dữ liệu thật từ máy chủ &amp; lịch nghỉ lễ kỳ học</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Đóng"
            disabled={applying}
            onClick={onClose}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-sm text-ink-muted hover:bg-canvas hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            ✕
          </button>
        </div>

        {error && (
          <div role="alert" className="mt-4 rounded-xl border border-status-error-border bg-status-error-bg px-3.5 py-2.5 text-xs text-status-error-text">
            {error}
          </div>
        )}

        {/* Body */}
        {step === 'CONFIG' && (
          <div className="mt-5 space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-ink">Ngày bắt đầu đợt bảo vệ</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="mt-1 block min-h-11 w-full rounded-lg border border-hairline bg-card px-3 py-2 text-xs text-ink"
                />
              </div>
              <div>
                <label className="font-semibold text-ink">Ngày kết thúc</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="mt-1 block min-h-11 w-full rounded-lg border border-hairline bg-card px-3 py-2 text-xs text-ink"
                />
              </div>
            </div>

            <div className="rounded-xl border border-primary/20 bg-primary-subtle/30 p-3 text-xs leading-relaxed text-primary">
              <span className="inline-flex items-center gap-1.5 font-bold">
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">schedule</span>
                <span>Chuẩn khung ca bảo vệ V4 (POL-06):</span>
              </span>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-ink-soft">
                <li><strong>Đơn ngành (45 phút / ca):</strong> 8 ca/ngày (nghỉ 15 phút giữa mỗi cặp ca Sáng/Chiều).</li>
                <li><strong>Liên ngành IT–MKT (60 phút / ca):</strong> 6 ca/ngày (nghỉ 15 phút giữa các cụm ca).</li>
                <li>Tự động loại trừ ngày nghỉ lễ theo <code>ProjectPeriodCalendar</code> và kiểm tra trùng hội đồng / xung đột COI.</li>
              </ul>
            </div>

            <div>
              <label className="mb-1.5 block font-semibold text-ink">
                Chọn các phòng bảo vệ khả dụng ({selectedRoomIds.length}/{rooms.length} phòng)
              </label>
              <div className="grid max-h-36 grid-cols-2 gap-2 overflow-y-auto rounded-xl border border-hairline bg-canvas p-2 sm:grid-cols-3">
                {rooms.map((r) => (
                  <label key={r.id} className="flex cursor-pointer items-center gap-2 rounded p-1.5 hover:bg-card">
                    <input
                      type="checkbox"
                      checked={selectedRoomIds.includes(r.id)}
                      onChange={() => handleToggleRoom(r.id)}
                      className="rounded border-hairline text-primary focus:ring-primary"
                    />
                    <span className="font-bold text-ink">{r.code}</span>
                    <span className="text-xs text-ink-muted">({r.capacity} chỗ)</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-hairline pt-3">
              <button
                type="button"
                onClick={onClose}
                className="min-h-11 rounded-lg border border-hairline px-4 py-2 font-medium text-ink hover:bg-canvas"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={selectedRoomIds.length === 0 || !periodId}
                onClick={() => void handleRunAlgorithm()}
                className="min-h-11 rounded-lg bg-primary px-4 py-2 font-semibold text-white shadow-xs hover:bg-primary-hover disabled:opacity-50"
              >
                Chạy xem trước xếp lịch
              </button>
            </div>
          </div>
        )}

        {step === 'RUNNING' && (
          <div className="mt-8 mb-6 flex flex-col items-center justify-center space-y-4 text-center">
            <div className="h-12 w-12 rounded-full border-4 border-primary border-t-transparent motion-safe:animate-spin" />
            <p className="text-xs font-semibold text-ink">
              Đang tính toán phân bổ phòng &amp; kiểm tra ràng buộc hội đồng từ máy chủ…
            </p>
          </div>
        )}

        {step === 'PREVIEW' && preview && (
          <div className="mt-5 space-y-4 text-xs">
            <div className="flex items-start gap-3 rounded-xl border border-hairline border-l-4 border-l-status-success-text bg-card p-4 text-ink shadow-xs">
              <span className="material-symbols-outlined mt-0.5 text-[20px] text-status-success-text" aria-hidden="true">check_circle</span>
              <div>
                <h4 className="text-sm font-bold text-ink">
                  Kết quả xem trước: {preview.scheduledCount} / {preview.scheduledCount + preview.unscheduledCount} đồ án được phân bổ
                </h4>
                <p className="mt-0.5 text-xs text-ink-soft">
                  Tất cả ca đề xuất đã được máy chủ kiểm tra không trùng phòng, không trùng giám khảo và nằm trong khung giờ làm việc.
                </p>
              </div>
            </div>

            {preview.conflicts.length > 0 && (
              <div className="flex items-start gap-2.5 rounded-xl border border-status-warning-border bg-status-warning-bg p-3 text-status-warning-text">
                <span className="material-symbols-outlined mt-0.5 shrink-0 text-[18px]" aria-hidden="true">warning</span>
                <div className="min-w-0">
                  <p className="font-bold">Có {preview.conflicts.length} đồ án chưa xếp được ca phù hợp:</p>
                  <ul className="mt-1 max-h-40 list-disc space-y-0.5 overflow-y-auto pl-4 text-xs text-status-warning-text">
                    {preview.conflicts.map((conflict) => (
                      <li key={`${conflict.projectId}-${conflict.reason}`}>
                        <strong>{conflict.projectCode || `Đồ án #${conflict.projectId}`}:</strong>{' '}
                        {formatScheduleConflictReason(conflict.reason)}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between border-t border-hairline pt-3">
              <button
                type="button"
                disabled={applying}
                onClick={() => setStep('CONFIG')}
                className="inline-flex min-h-11 items-center gap-1 px-2 text-xs font-semibold text-ink-muted hover:text-ink"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_back</span>
                <span>Cấu hình lại</span>
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={applying}
                  onClick={onClose}
                  className="min-h-11 rounded-lg border border-hairline px-4 py-2 font-medium text-ink hover:bg-canvas"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  disabled={applying || preview.allocations.length === 0}
                  onClick={() => void handleApply()}
                  className="min-h-11 rounded-lg bg-primary px-4 py-2 font-semibold text-white shadow-xs hover:bg-primary-hover disabled:opacity-50"
                >
                  {applying ? 'Đang áp dụng…' : `Phê duyệt & Áp dụng lịch (${preview.scheduledCount} đồ án)`}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
