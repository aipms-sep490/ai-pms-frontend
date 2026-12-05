import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { HttpError } from '../../services/http/http-client'
import {
  generateReportingCycles,
  getPeriodReportingCycleTemplate,
  savePeriodReportingCycleTemplate,
  type GenerateReportingCyclesResult,
  type ReportingCycleCadence,
  type ReportingCycleTemplateView,
} from '../../services/api/progress-reports.api'
import {
  describeReportingTemplate,
  formatReportingCadence,
  formatReportingWeekday,
  REPORTING_WEEKDAY_OPTIONS,
} from './reporting-cycle-template-utils'

function formatVnSlotDateTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat('vi-VN', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(date)
}

interface PresetOption {
  id: string
  label: string
  cadence: ReportingCycleCadence
  reportDayOfWeek: number | null
  deadlineTimeVn: string
  deadlineOffsetDays: number
  adjustForHolidayOrWeekend: boolean
}

const PRESETS: ReadonlyArray<PresetOption> = [
  {
    id: 'weekly-sat',
    label: 'Thứ 7 · 23:59 hàng tuần',
    cadence: 'WEEKLY',
    reportDayOfWeek: 6,
    deadlineTimeVn: '23:59',
    deadlineOffsetDays: 0,
    adjustForHolidayOrWeekend: false,
  },
  {
    id: 'weekly-sun',
    label: 'Chủ nhật · 23:59 hàng tuần',
    cadence: 'WEEKLY',
    reportDayOfWeek: 0,
    deadlineTimeVn: '23:59',
    deadlineOffsetDays: 0,
    adjustForHolidayOrWeekend: false,
  },
  {
    id: 'weekly-fri',
    label: 'Thứ 6 · 17:00 hàng tuần',
    cadence: 'WEEKLY',
    reportDayOfWeek: 5,
    deadlineTimeVn: '17:00',
    deadlineOffsetDays: 0,
    adjustForHolidayOrWeekend: false,
  },
  {
    id: 'biweekly-sat',
    label: '2 tuần / lần · Thứ 7 23:59',
    cadence: 'BIWEEKLY',
    reportDayOfWeek: 6,
    deadlineTimeVn: '23:59',
    deadlineOffsetDays: 0,
    adjustForHolidayOrWeekend: false,
  },
  {
    id: 'monthly',
    label: 'Cuối tháng · 23:59 hàng tháng',
    cadence: 'MONTHLY',
    reportDayOfWeek: null,
    deadlineTimeVn: '23:59',
    deadlineOffsetDays: 0,
    adjustForHolidayOrWeekend: false,
  },
]

interface BulkReportingCycleGeneratorModalProps {
  open: boolean
  periodId: number
  periodName: string
  onClose: () => void
  onGenerated?: (result: GenerateReportingCyclesResult) => void
}

export function BulkReportingCycleGeneratorModal({
  open,
  periodId,
  periodName,
  onClose,
  onGenerated,
}: BulkReportingCycleGeneratorModalProps) {
  const [cadence, setCadence] = useState<ReportingCycleCadence>('WEEKLY')
  const [reportDayOfWeek, setReportDayOfWeek] = useState<number | null>(6)
  const [deadlineTimeVn, setDeadlineTimeVn] = useState('23:59')
  const [latePolicy, setLatePolicy] = useState<'FLAG' | 'BLOCK'>('FLAG')
  const [deadlineOffsetDays, setDeadlineOffsetDays] = useState(0)
  const [adjustForHolidayOrWeekend, setAdjustForHolidayOrWeekend] = useState(false)
  const [autoApplyOnActivation, setAutoApplyOnActivation] = useState(true)
  const [templateView, setTemplateView] = useState<ReportingCycleTemplateView | null>(null)
  const [loadingTemplate, setLoadingTemplate] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<GenerateReportingCyclesResult | null>(null)
  const [committedMessage, setCommittedMessage] = useState('')

  useEffect(() => {
    if (!open || !periodId) return
    const controller = new AbortController()
    setLoadingTemplate(true)
    setError('')
    setPreview(null)
    setCommittedMessage('')

    const loader = typeof getPeriodReportingCycleTemplate === 'function'
      ? getPeriodReportingCycleTemplate(periodId, controller.signal)
      : Promise.resolve(null)

    void loader
      .then((view) => {
        if (controller.signal.aborted || !view) return
        setTemplateView(view)
        if (view.template) {
          setCadence(view.template.cadence)
          setReportDayOfWeek(view.template.reportDayOfWeek)
          setDeadlineTimeVn(view.template.deadlineTimeVn || '23:59')
          setLatePolicy(view.template.latePolicy)
          setDeadlineOffsetDays(view.template.deadlineOffsetDays)
          setAdjustForHolidayOrWeekend(view.template.adjustForHolidayOrWeekend)
          setAutoApplyOnActivation(view.template.autoApplyOnActivation)
        }
      })
      .catch(() => {
        // Fallback silently to default Saturday 23:59 template if template lookup is unavailable.
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingTemplate(false)
      })

    return () => controller.abort()
  }, [open, periodId])

  if (!open) return null

  function clearResultState() {
    setPreview(null)
    setCommittedMessage('')
    setError('')
  }

  function applyPreset(preset: PresetOption) {
    setCadence(preset.cadence)
    setReportDayOfWeek(preset.reportDayOfWeek)
    setDeadlineTimeVn(preset.deadlineTimeVn)
    setDeadlineOffsetDays(preset.deadlineOffsetDays)
    setAdjustForHolidayOrWeekend(preset.adjustForHolidayOrWeekend)
    clearResultState()
  }

  async function runPreview() {
    setBusy(true)
    setError('')
    setCommittedMessage('')
    try {
      const result = await generateReportingCycles(periodId, {
        cadence,
        latePolicy,
        deadlineOffsetDays,
        dryRun: true,
        reportDayOfWeek: cadence === 'MONTHLY' ? null : reportDayOfWeek,
        deadlineTimeVn,
        adjustForHolidayOrWeekend,
      })
      setPreview(result)
    } catch (reason) {
      if (reason instanceof HttpError) {
        setError(reason.problem?.detail ?? 'Không thể tính lịch báo cáo dự kiến. Vui lòng kiểm tra quyền và cấu hình đợt.')
      } else {
        setError('Không thể tính lịch báo cáo dự kiến. Vui lòng thử lại.')
      }
    } finally {
      setBusy(false)
    }
  }

  async function runSaveAndApply(applyToActiveProjects: boolean) {
    setBusy(true)
    setError('')
    setCommittedMessage('')
    try {
      const result = await savePeriodReportingCycleTemplate(periodId, {
        cadence,
        reportDayOfWeek: cadence === 'MONTHLY' ? null : reportDayOfWeek,
        deadlineTimeVn,
        latePolicy,
        deadlineOffsetDays,
        adjustForHolidayOrWeekend,
        autoApplyOnActivation,
        isActive: true,
        applyToActiveProjects,
      })

      if (result.appliedResult) {
        setPreview(result.appliedResult)
        onGenerated?.(result.appliedResult)
        const { projectsProcessed, cyclesCreated, cyclesSkipped } = result.appliedResult
        if (projectsProcessed === 0) {
          setCommittedMessage(
            `Đã lưu mẫu lịch báo cáo chung (${describeReportingTemplate(result.template)}). Hiện chưa có nhóm ACTIVE; hệ thống sẽ tự động tạo lịch ngay khi nhóm được kích hoạt.`,
          )
        } else {
          setCommittedMessage(
            `Đã lưu mẫu chung và áp dụng cho ${projectsProcessed} đồ án đang hoạt động: tạo mới ${cyclesCreated} kỳ báo cáo (${cyclesSkipped} kỳ trùng lịch được giữ nguyên an toàn).`,
          )
        }
      } else {
        setCommittedMessage(
          `Đã lưu mẫu lịch báo cáo chung (${describeReportingTemplate(result.template)}). ${autoApplyOnActivation ? 'Các nhóm mới kích hoạt sẽ tự động nhận lịch theo mẫu này.' : ''}`,
        )
      }

      if (typeof getPeriodReportingCycleTemplate === 'function') {
        const refreshed = await getPeriodReportingCycleTemplate(periodId).catch(() => null)
        if (refreshed) setTemplateView(refreshed)
      }
    } catch (reason) {
      if (reason instanceof HttpError) {
        setError(reason.problem?.detail ?? 'Không thể lưu hoặc áp dụng mẫu lịch báo cáo chung.')
      } else {
        setError('Không thể lưu hoặc áp dụng mẫu lịch báo cáo chung. Vui lòng thử lại.')
      }
    } finally {
      setBusy(false)
    }
  }

  function handlePreviewSubmit(event: FormEvent) {
    event.preventDefault()
    void runPreview()
  }

  const ruleSummary = cadence === 'MONTHLY'
    ? `Hàng tháng · Cuối tháng lúc ${deadlineTimeVn} (giờ VN)`
    : `${formatReportingCadence(cadence)} · ${formatReportingWeekday(reportDayOfWeek)} lúc ${deadlineTimeVn} (giờ VN)`

  return (
    <Modal
      open={open}
      title="Mẫu lịch báo cáo chung toàn Khoa"
      description={`Cấu hình 1 lần cho đợt "${periodName}" để áp dụng đồng loạt cho mọi đồ án thuộc Khoa (không cần vào từng nhóm tạo thủ công).`}
      busy={busy}
      onClose={onClose}
      className="max-w-3xl"
    >
      <form className="space-y-4" onSubmit={handlePreviewSubmit}>
        <div className="rounded-xl border border-hairline bg-canvas p-3.5 text-sm">
          {loadingTemplate ? (
            <p className="text-xs text-ink-muted">Đang tải mẫu hiện tại của Khoa…</p>
          ) : templateView?.configured && templateView.template ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p className="font-semibold text-ink">
                  Mẫu đang lưu: {describeReportingTemplate(templateView.template)}
                </p>
                <p className="text-xs text-ink-muted">
                  {templateView.template.autoApplyOnActivation
                    ? 'Tự động tạo lịch khi nhóm mới kích hoạt (ACTIVE).'
                    : 'Chỉ áp dụng khi bấm sinh hàng loạt thủ công.'}
                </p>
              </div>
              <span className="rounded-full border border-status-success-border bg-status-success-bg px-3 py-1 text-xs font-semibold text-status-success-text">
                Đã phủ {templateView.projectsWithCyclesCount} / {templateView.activeProjectCount} nhóm ACTIVE
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-ink-muted">
                Chưa có mẫu lịch báo cáo chung cho đợt này. Chọn mẫu nhanh bên dưới (ví dụ: <strong>Thứ 7 hàng tuần lúc 23:59</strong>) rồi bấm lưu và áp dụng.
              </p>
              {templateView && (
                <span className="rounded-full border border-hairline bg-card px-3 py-1 text-xs font-semibold text-ink-soft">
                  {templateView.activeProjectCount} nhóm đang hoạt động
                </span>
              )}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Chọn nhanh mẫu phổ biến</p>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((preset) => {
              const active =
                cadence === preset.cadence
                && reportDayOfWeek === preset.reportDayOfWeek
                && deadlineTimeVn === preset.deadlineTimeVn
                && deadlineOffsetDays === preset.deadlineOffsetDays
              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={busy}
                  onClick={() => applyPreset(preset)}
                  className={
                    active
                      ? 'min-h-9 rounded-lg border border-primary bg-primary-subtle px-3 py-1.5 text-xs font-semibold text-primary'
                      : 'min-h-9 rounded-lg border border-hairline bg-card px-3 py-1.5 text-xs font-medium text-ink hover:bg-canvas'
                  }
                >
                  {preset.label}
                </button>
              )
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="block text-sm font-medium text-ink">
            Tần suất báo cáo
            <select
              aria-label="Tần suất báo cáo"
              className="mt-1 block min-h-10 w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm text-ink"
              value={cadence}
              disabled={busy}
              onChange={(event) => {
                const next = event.target.value as ReportingCycleCadence
                setCadence(next)
                if (next === 'MONTHLY') setReportDayOfWeek(null)
                else if (reportDayOfWeek === null) setReportDayOfWeek(6)
                clearResultState()
              }}
            >
              <option value="WEEKLY">Hàng tuần (7 ngày)</option>
              <option value="BIWEEKLY">2 tuần / lần (14 ngày)</option>
              <option value="MONTHLY">Hàng tháng (cuối tháng)</option>
            </select>
          </label>

          {cadence !== 'MONTHLY' && (
            <label className="block text-sm font-medium text-ink">
              Thứ chốt kỳ &amp; nộp báo cáo
              <select
                aria-label="Thứ chốt kỳ và nộp báo cáo"
                className="mt-1 block min-h-10 w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm text-ink"
                value={reportDayOfWeek === null ? '' : String(reportDayOfWeek)}
                disabled={busy}
                onChange={(event) => {
                  const raw = event.target.value
                  setReportDayOfWeek(raw === '' ? null : Number(raw))
                  clearResultState()
                }}
              >
                {REPORTING_WEEKDAY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={String(opt.value)}>
                    Mỗi {opt.label}
                  </option>
                ))}
                <option value="">Theo ngày bắt đầu đợt (không cố định thứ)</option>
              </select>
            </label>
          )}

          <label className="block text-sm font-medium text-ink">
            Giờ hạn nộp (giờ VN)
            <input
              aria-label="Giờ hạn nộp theo giờ Việt Nam"
              type="time"
              value={deadlineTimeVn}
              disabled={busy}
              onChange={(event) => {
                setDeadlineTimeVn(event.target.value || '23:59')
                clearResultState()
              }}
              className="mt-1 block min-h-10 w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm text-ink"
            />
          </label>

          <label className="block text-sm font-medium text-ink">
            Chính sách nộp trễ
            <select
              aria-label="Chính sách nộp trễ"
              className="mt-1 block min-h-10 w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm text-ink"
              value={latePolicy}
              disabled={busy}
              onChange={(event) => {
                setLatePolicy(event.target.value as 'FLAG' | 'BLOCK')
                clearResultState()
              }}
            >
              <option value="FLAG">Đánh dấu nộp muộn (FLAG)</option>
              <option value="BLOCK">Chặn nộp sau hạn (BLOCK)</option>
            </select>
          </label>

          <label className="block text-sm font-medium text-ink">
            Cộng thêm ngày gia hạn (0–7)
            <input
              aria-label="Cộng thêm ngày hạn nộp"
              type="number"
              min={0}
              max={7}
              value={deadlineOffsetDays}
              disabled={busy}
              onChange={(event) => {
                const parsed = Number(event.target.value)
                setDeadlineOffsetDays(Number.isFinite(parsed) ? Math.max(0, Math.min(7, parsed)) : 0)
                clearResultState()
              }}
              className="mt-1 block min-h-10 w-full rounded-lg border border-hairline bg-card px-3 py-2 text-sm text-ink"
            />
          </label>
        </div>

        <div className="space-y-2 rounded-xl border border-hairline bg-card p-3.5 text-sm">
          <label className="flex items-start gap-2.5 text-ink">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 shrink-0"
              checked={autoApplyOnActivation}
              disabled={busy}
              onChange={(event) => {
                setAutoApplyOnActivation(event.target.checked)
                setCommittedMessage('')
              }}
            />
            <span>
              <strong>Tự động áp dụng cho nhóm mới kích hoạt (ACTIVE)</strong>
              <span className="block text-xs text-ink-muted">
                Nhóm mới hoàn tất Cam kết nhóm / được kích hoạt sau này sẽ tự động nhận đủ lịch báo cáo theo mẫu ({ruleSummary}).
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2.5 text-ink">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 shrink-0"
              checked={adjustForHolidayOrWeekend}
              disabled={busy}
              onChange={(event) => {
                setAdjustForHolidayOrWeekend(event.target.checked)
                clearResultState()
              }}
            />
            <span>
              <strong>Tự dời hạn nộp nếu trùng ngày nghỉ / cuối tuần</strong>
              <span className="block text-xs text-ink-muted">
                Bỏ chọn nếu muốn giữ cố định hạn nộp vào đúng Thứ 7 hoặc Chủ nhật đã chọn.
              </span>
            </span>
          </label>
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-status-error-border bg-status-error-bg px-3 py-2 text-sm text-status-error-text">
            {error}
          </p>
        )}

        {committedMessage && (
          <div role="status" className="rounded-lg border border-status-success-border bg-status-success-bg px-4 py-3 text-sm text-status-success-text">
            {committedMessage}
          </div>
        )}

        {preview && (
          <div className="space-y-3 rounded-xl border border-hairline bg-canvas p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <strong className="text-ink">
                {preview.dryRun ? 'Xem trước lịch dự kiến (Chưa ghi DB)' : 'Kết quả đã áp dụng toàn Khoa'}
              </strong>
              <span className="text-xs text-ink-muted">
                {preview.projectsProcessed} đồ án · {preview.slots.length} khung kỳ · +{preview.cyclesCreated} mới · {preview.cyclesSkipped} trùng lịch bỏ qua
              </span>
            </div>
            {preview.slots.length > 0 ? (
              <ul className="max-h-56 divide-y divide-hairline overflow-y-auto rounded-lg border border-hairline bg-card text-xs">
                {preview.slots.map((slot, index) => (
                  <li key={`${slot.periodStart}-${index}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <span className="font-medium text-ink">
                      Kỳ {index + 1}: {formatVnSlotDateTime(slot.periodStart)} → {formatVnSlotDateTime(slot.periodEnd)}
                    </span>
                    <span className="text-ink-muted">
                      Hạn nộp: <strong className="text-ink">{formatVnSlotDateTime(slot.deadline)}</strong>
                      {slot.adjustedForHolidayOrWeekend && (
                        <span className="ml-2 rounded-full bg-status-warning-bg px-2 py-0.5 text-xs font-semibold text-status-warning-text">
                          Đã dời tránh ngày nghỉ
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-muted">Không tìm thấy khoảng thời gian hợp lệ trong đợt thực thi này.</p>
            )}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>
            Đóng
          </Button>
          <Button type="submit" variant="secondary" disabled={busy}>
            {busy ? 'Đang tính toán…' : 'Xem trước lịch (Dry-run)'}
          </Button>
          <Button
            type="button"
            disabled={busy}
            onClick={() => void runSaveAndApply(true)}
          >
            {busy ? 'Đang lưu & áp dụng…' : 'Lưu mẫu & áp dụng toàn Khoa'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
