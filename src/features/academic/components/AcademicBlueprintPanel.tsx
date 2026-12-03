import { useCallback, useEffect, useMemo, useState } from 'react'
import { ImpactDiffSheet } from '../../../components/ui/WorkspacePrimitives'
import * as api from '../api/academic-blueprints-api'
import { ERROR_CODE_MAP, humanizeHttpError } from '../../../services/http/humanize-http-error'
import { BlueprintDraftModal } from './BlueprintDraftModal'

interface AcademicBlueprintPanelProps {
  semesterId: number
  projectId?: number
  actorDepartmentId?: number
  departments?: ReadonlyArray<{ id: number; code: string; name: string }>
  onApplied?: () => void
  onOpenCalendar?: (periodType?: 'REGISTRATION' | 'EXECUTION') => void
}

const TRACK_LABELS: Record<api.AcademicTrackCode, string> = {
  IT_ONLY: 'Đơn ngành CNTT',
  MKT_ONLY: 'Đơn ngành Marketing',
  IT_MKT: 'Liên ngành CNTT × Marketing',
}

const PERIOD_TYPE_LABELS: Record<string, string> = {
  REGISTRATION: 'Đăng ký',
  PROJECT_REVIEW: 'Thẩm định',
  SUPERVISOR_SELECTION: 'Phân công hướng dẫn',
  EXECUTION: 'Thực hiện',
  FINAL_SUBMISSION: 'Bàn giao cuối kỳ',
  EVALUATION: 'Đánh giá',
}

function translateTracks(raw: string): string {
  const matches = raw.match(/\b(IT_ONLY|MKT_ONLY|IT_MKT)\b/g)
  if (!matches?.length) return raw.trim()
  return Array.from(new Set(matches)).map(code => TRACK_LABELS[code as api.AcademicTrackCode] ?? code).join(', ')
}

function translatePeriodTypes(raw: string): string {
  const matches = raw.match(/\b(REGISTRATION|PROJECT_REVIEW|SUPERVISOR_SELECTION|EXECUTION|FINAL_SUBMISSION|EVALUATION)\b/g)
  if (!matches?.length) return raw.trim()
  return Array.from(new Set(matches)).map(code => PERIOD_TYPE_LABELS[code] ?? code).join(', ')
}

function hasVietnameseChars(text: string): boolean {
  return /[àáảãạăằắẳẵặâầấẩẫậđèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵ]/i.test(text)
}

function localizeReadinessBlocker(blocker: { code?: string | null; message: string; target?: string | null }): string {
  const code = (blocker.code ?? '').trim().toUpperCase()
  const combined = `${blocker.target ?? ''} ${blocker.message}`

  if (code === 'PERIOD_CALENDAR_NOT_CONFIGURED' || /periodcalendar|working[- ]day calendar|calendar/i.test(blocker.message)) {
    const hasReg = /\bREGISTRATION\b/i.test(combined)
    const hasExec = /\bEXECUTION\b/i.test(combined)
    if (hasReg && hasExec) {
      return 'Chưa cấu hình Lịch làm việc & Ngày nghỉ lễ (PeriodCalendar) cho giai đoạn Đăng ký và Thực hiện.'
    }
    if (hasReg) {
      return 'Chưa cấu hình Lịch làm việc & Ngày nghỉ lễ (PeriodCalendar) cho giai đoạn Đăng ký (REGISTRATION).'
    }
    if (hasExec) {
      return 'Chưa cấu hình Lịch làm việc & Ngày nghỉ lễ (PeriodCalendar) cho giai đoạn Thực hiện (EXECUTION).'
    }
    return 'Chưa cấu hình Lịch làm việc & Ngày nghỉ lễ (PeriodCalendar) cho giai đoạn Đăng ký / Thực hiện.'
  }

  if (
    code === 'BLUEPRINT_NOT_PUBLISHED'
    || code === 'TRACK_BLUEPRINT_MISSING'
    || /without a published academicblueprint/i.test(blocker.message)
  ) {
    const tracks = translateTracks(combined)
    if (/\b(IT_ONLY|MKT_ONLY|IT_MKT)\b/.test(combined)) {
      return `Chưa có Khung kế hoạch học vụ (Blueprint) ở trạng thái Đã công bố cho: ${tracks}.`
    }
    return ERROR_CODE_MAP.BLUEPRINT_NOT_PUBLISHED
  }

  if (
    code === 'REQUIRED_PERIOD_MISSING'
    || code === 'MISSING_REQUIRED_PERIOD'
    || /missing required project\s*periods?/i.test(blocker.message)
  ) {
    const periods = translatePeriodTypes(combined)
    if (/\b(REGISTRATION|PROJECT_REVIEW|SUPERVISOR_SELECTION|EXECUTION|FINAL_SUBMISSION|EVALUATION)\b/.test(combined)) {
      return `Học kỳ chưa tạo đủ các giai đoạn bắt buộc: ${periods}.`
    }
    return 'Học kỳ chưa tạo đủ các giai đoạn bắt buộc (Đăng ký, Thực hiện).'
  }

  if (code && Object.hasOwn(ERROR_CODE_MAP, code)) {
    return ERROR_CODE_MAP[code]
  }

  if (hasVietnameseChars(blocker.message)) {
    return blocker.message
  }

  return 'Còn điều kiện tiên quyết học vụ chưa hoàn tất trước khi mở đợt Đăng ký.'
}

const STATUS_META: Record<api.AcademicBlueprintDto['status'], { label: string; className: string }> = {
  DRAFT: { label: 'Bản nháp', className: 'bg-slate-100 text-slate-700' },
  IN_REVIEW: { label: 'Chờ đồng duyệt', className: 'bg-amber-50 text-amber-800 border border-amber-200' },
  PUBLISHED: { label: 'Đang hiệu lực', className: 'bg-emerald-50 text-emerald-700 border border-emerald-200' },
  RETIRED: { label: 'Đã thay thế', className: 'bg-slate-100 text-slate-500' },
}

const APPROVAL_LABELS: Record<string, string> = {
  APPROVED: 'Đã duyệt',
  PENDING: 'Chờ duyệt',
  REJECTED: 'Từ chối',
}

export function AcademicBlueprintPanel({
  semesterId,
  projectId,
  actorDepartmentId,
  departments = [],
  onApplied,
  onOpenCalendar,
}: AcademicBlueprintPanelProps) {
  const [blueprints, setBlueprints] = useState<api.AcademicBlueprintDto[]>([])
  const [readiness, setReadiness] = useState<api.SemesterReadinessDto | null>(null)
  const [dryRun, setDryRun] = useState<api.BlueprintDryRunDiffDto | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingBlueprint, setEditingBlueprint] = useState<api.AcademicBlueprintDto | null>(null)
  const [rejectingId, setRejectingId] = useState<number | null>(null)
  const [rejectNotes, setRejectNotes] = useState('')
  const [publishConfirmTarget, setPublishConfirmTarget] = useState<api.AcademicBlueprintDto | null>(null)
  const [showGuide, setShowGuide] = useState(false)

  const deptNameById = useMemo(
    () => new Map(departments.map(d => [d.id, `${d.name} (${d.code})`])),
    [departments],
  )

  const load = useCallback(async () => {
    try {
      const [bps, ready] = await Promise.all([
        api.listAcademicBlueprints({ semesterId }),
        api.getSemesterBlueprintReadiness(semesterId),
      ])
      setBlueprints(bps)
      setReadiness(ready)
      setError(null)
    } catch (reason) {
      setError(humanizeHttpError(reason, 'Không thể tải danh sách Khung kế hoạch học vụ.'))
    }
  }, [semesterId])

  useEffect(() => {
    void load()
  }, [load])

  const handleAction = async (id: number, fn: () => Promise<unknown>, okMsg: string) => {
    setBusyId(id)
    setError(null)
    setNotice(null)
    try {
      await fn()
      await load()
      setNotice(okMsg)
    } catch (reason) {
      setError(humanizeHttpError(reason, 'Không thể hoàn tất thao tác.'))
    } finally {
      setBusyId(null)
    }
  }

  const handleDryRun = async (bpId: number) => {
    if (!projectId) return
    setBusyId(bpId)
    setError(null)
    try {
      const diff = await api.dryRunBlueprintPlan(projectId, bpId)
      setDryRun(diff)
    } catch (reason) {
      setError(humanizeHttpError(reason, 'Không thể chạy mô phỏng xem trước (Dry-Run Diff).'))
    } finally {
      setBusyId(null)
    }
  }

  const handleApplyToProject = async (bpId: number) => {
    if (!projectId) return
    setBusyId(bpId)
    setError(null)
    setNotice(null)
    try {
      await api.applyBlueprintPlan(projectId, bpId)
      setDryRun(null)
      setNotice('Đã áp dụng Khung kế hoạch học vụ vào đồ án và gửi thông báo lộ trình tới sinh viên & giảng viên hướng dẫn.')
      onApplied?.()
    } catch (reason) {
      setError(humanizeHttpError(reason, 'Không thể áp dụng Khung kế hoạch học vụ vào đồ án này.'))
    } finally {
      setBusyId(null)
    }
  }

  const readinessSummary = useMemo(() => {
    if (!readiness) return null
    const structured = readiness.blockingRequirements ?? []
    const items = structured.length > 0
      ? structured.map(req => localizeReadinessBlocker(req))
      : readiness.blockingIssues.map(issue => localizeReadinessBlocker({ message: issue }))
    const dedupedItems = Array.from(new Set(items))

    const hasCalendarBlocker =
      structured.some(r => r.code.toUpperCase() === 'PERIOD_CALENDAR_NOT_CONFIGURED')
      || readiness.blockingIssues.some(issue => /periodcalendar|working[- ]day calendar|calendar|lịch làm việc/i.test(issue))
    const hasBlueprintBlocker =
      readiness.missingOrUnpublishedTracks.length > 0
      || structured.some(r => {
        const c = r.code.toUpperCase()
        return c === 'BLUEPRINT_NOT_PUBLISHED' || c === 'TRACK_BLUEPRINT_MISSING'
      })
      || readiness.blockingIssues.some(issue => /blueprint|published/i.test(issue))
    const hasPeriodBlocker =
      readiness.missingPeriodTypes.length > 0
      || structured.some(r => {
        const c = r.code.toUpperCase()
        return c === 'REQUIRED_PERIOD_MISSING' || c === 'MISSING_REQUIRED_PERIOD' || c === 'EXECUTION_WINDOW_REQUIRED'
      })

    const calendarTargets = [
      ...structured
        .filter(r => r.code.toUpperCase() === 'PERIOD_CALENDAR_NOT_CONFIGURED')
        .map(r => `${r.target ?? ''} ${r.message}`),
      ...readiness.blockingIssues.filter(issue => /calendar|periodcalendar/i.test(issue)),
    ].join(' ')
    const preferredCalendarPeriodType: 'REGISTRATION' | 'EXECUTION' | undefined =
      /\bREGISTRATION\b/i.test(calendarTargets) && !/\bEXECUTION\b/i.test(calendarTargets)
        ? 'REGISTRATION'
        : /\bEXECUTION\b/i.test(calendarTargets)
          ? 'EXECUTION'
          : /\bREGISTRATION\b/i.test(calendarTargets)
            ? 'REGISTRATION'
            : undefined

    let badgeLabel = 'Sẵn sàng mở Đăng ký'
    if (!readiness.isReadyForRegistration) {
      if (hasCalendarBlocker && !hasBlueprintBlocker && !hasPeriodBlocker) {
        badgeLabel = 'Chưa cấu hình Lịch làm việc'
      } else if (hasCalendarBlocker && hasBlueprintBlocker) {
        badgeLabel = 'Thiếu Blueprint & Lịch làm việc'
      } else if (hasPeriodBlocker && !hasBlueprintBlocker && !hasCalendarBlocker) {
        badgeLabel = 'Thiếu giai đoạn học kỳ'
      } else if (hasBlueprintBlocker) {
        badgeLabel = 'Chưa đủ Blueprint đã công bố'
      } else {
        badgeLabel = 'Chưa sẵn sàng mở Đăng ký'
      }
    }

    return {
      items: dedupedItems,
      hasCalendarBlocker,
      preferredCalendarPeriodType,
      badgeLabel,
    }
  }, [readiness])

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4" aria-label="Academic Blueprint & Readiness">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-slate-900">AcademicBlueprint &amp; Sẵn sàng Mở đợt Học kỳ</h2>
            <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
              Nguồn chuẩn học vụ
            </span>
          </div>
          <p className="text-xs text-slate-600">
            Khung lộ trình 4 tháng dùng chung cho mọi đồ án trong cùng đường chạy. Công bố xong sẽ gửi thông báo tới sinh viên và tự động sinh lịch kiểm tra, Sprint &amp; công việc lõi ngay khi đồ án bắt đầu chạy.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowGuide(v => !v)}
            className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {showGuide ? 'Ẩn hướng dẫn' : 'Cách hoạt động?'}
          </button>
          {actorDepartmentId && semesterId > 0 && (
            <button
              type="button"
              onClick={() => { setEditingBlueprint(null); setModalOpen(true) }}
              className="rounded-md bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800"
            >
              Tạo Blueprint
            </button>
          )}
          {readiness && readinessSummary && (
            <span
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                readiness.isReadyForRegistration
                  ? 'border border-status-success-border bg-status-success-bg text-status-success-text'
                  : 'border border-status-warning-border bg-status-warning-bg text-status-warning-text'
              }`}
            >
              {readinessSummary.badgeLabel}
            </span>
          )}
        </div>
      </div>

      {showGuide && (
        <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3.5 text-xs text-slate-700 space-y-2">
          <div className="font-semibold text-blue-950">Quy trình 3 bước dễ hiểu khi dùng AcademicBlueprint</div>
          <ol className="list-decimal pl-4 space-y-1">
            <li>
              <strong>Soạn &amp; Đồng duyệt:</strong> Khoa chủ trì tạo bản nháp cho từng đường chạy (Đơn ngành hoặc Liên ngành IT × MKT) rồi bấm <strong>Trình duyệt</strong>. Với Liên ngành, hệ thống tự gửi thông báo mời Khoa phối hợp vào bấm <strong>Duyệt Khoa</strong> (hoặc <strong>Từ chối Khoa</strong> kèm lý do nếu cần điều chỉnh) — đủ cả 2 Khoa đồng ý mới được công bố.
            </li>
            <li>
              <strong>Công bố &amp; Thông báo sinh viên:</strong> Khi Khoa chủ trì bấm <strong>Công bố</strong>, bản Blueprint được khóa bất biến (bản cũ tự chuyển sang <em>Đã thay thế</em>), mở điều kiện cho kỳ Đăng ký và tự động gửi thông báo tới sinh viên thuộc phạm vi Khoa để nắm lịch G1–G3 và đầu ra bắt buộc.
            </li>
            <li>
              <strong>Tự động áp dụng khi đồ án chạy (ACTIVE):</strong> Khi sinh viên lập nhóm sẽ được tự điền sẵn cấu hình ngành; ngay lúc đồ án được duyệt &amp; chuyển sang Đang thực hiện, hệ thống tự tạo đủ 3 cổng kiểm duyệt (tính ngày làm việc bỏ T7/CN &amp; lễ), Sprint mẫu, công việc lõi (khóa xóa) và gửi thông báo kèm email cho cả nhóm lẫn GVHD.
            </li>
          </ol>
        </div>
      )}

      {readiness && readinessSummary && readinessSummary.items.length > 0 && (
        <div role="alert" className="rounded-lg border border-status-warning-border bg-status-warning-bg px-3.5 py-3 text-xs text-status-warning-text space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-semibold">Các hạng mục cần hoàn tất trước khi mở đợt Đăng ký:</div>
            {readinessSummary.hasCalendarBlocker && onOpenCalendar && (
              <button
                type="button"
                onClick={() => onOpenCalendar(readinessSummary.preferredCalendarPeriodType)}
                className="inline-flex min-h-9 items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-primary-hover"
              >
                Cấu hình Lịch làm việc &amp; Nạp ngày nghỉ lễ VN
              </button>
            )}
          </div>
          <ul className="list-disc pl-4 space-y-0.5">
            {readinessSummary.items.map(issue => <li key={issue}>{issue}</li>)}
          </ul>
        </div>
      )}

      {error && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</div>}
      {notice && (
        <div className="flex items-center gap-2 rounded-lg border border-hairline border-l-4 border-l-status-success-text bg-card px-3 py-2 text-xs text-ink">
          <span className="material-symbols-outlined shrink-0 text-[16px] text-status-success-text" aria-hidden="true">check_circle</span>
          <span role="status">{notice}</span>
        </div>
      )}

      {blueprints.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 p-4 text-xs text-slate-600">
          Chưa có Khung kế hoạch học vụ nào trong học kỳ này. Hãy bấm <strong>Tạo Blueprint</strong> để thiết lập lộ trình chuẩn cho từng đường chạy (Đơn ngành CNTT, Đơn ngành Marketing hoặc Liên ngành IT × MKT).
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {blueprints.map(bp => {
            const statusMeta = STATUS_META[bp.status] ?? { label: bp.status, className: 'bg-blue-50 text-blue-700' }
            const gateRules = bp.config.gateRules ?? []
            const sprintRules = bp.config.sprintRules ?? []
            const coreTaskCount = (bp.config.milestoneRules ?? []).reduce((sum, m) => sum + (m.coreTasks?.length ?? 0), 0)
            const intCodes = (bp.config.integrationDeliverables ?? []).map(d => d.code).filter(Boolean)

            return (
              <div key={bp.id} className="py-3.5 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-sm text-slate-900">{bp.name}</span>
                      <span className="text-xs font-mono text-slate-500">{bp.code} v{bp.version}</span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{TRACK_LABELS[bp.trackCode]}</span>
                      <span className={`rounded px-2 py-0.5 text-xs font-medium ${statusMeta.className}`}>
                        {statusMeta.label} ({bp.status})
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                      {bp.approvals.map(a => {
                        const deptLabel = deptNameById.get(a.departmentId)
                        const roleLabel = a.scopeRole === 'LEAD' ? 'Khoa chủ trì' : 'Khoa phối hợp'
                        return (
                          <span key={a.departmentId} title={a.notes || deptLabel}>
                            {a.scopeRole} ({roleLabel}{deptLabel ? ` · ${deptLabel}` : ''}):{' '}
                            <strong className={a.decision === 'APPROVED' ? 'text-emerald-700' : a.decision === 'REJECTED' ? 'text-rose-700' : 'text-amber-700'}>
                              {APPROVAL_LABELS[a.decision] ?? a.decision} ({a.decision})
                            </strong>
                            {a.notes ? ` — "${a.notes}"` : ''}
                          </span>
                        )
                      })}
                      {bp.status === 'PUBLISHED' && (
                        <span className="text-amber-700 font-medium">· Bản đã công bố bất biến</span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                      {gateRules.length > 0 && (
                        <span>
                          Cổng kiểm duyệt ({gateRules.length}):{' '}
                          {gateRules
                            .slice()
                            .sort((a, b) => a.sequence - b.sequence)
                            .map(g => `${g.code} (ngày LV ${g.submissionOffsetWorkingDays})`)
                            .join(' · ')}
                        </span>
                      )}
                      {sprintRules.length > 0 && <span>· {sprintRules.length} Sprint mẫu</span>}
                      {coreTaskCount > 0 && <span>· {coreTaskCount} công việc lõi khóa xóa</span>}
                      {intCodes.length > 0 && (
                        <span className="font-medium text-blue-700">· Tích hợp: {intCodes.join(', ')}</span>
                      )}
                      {bp.gateTemplateId && <span>· Mẫu Gate #{bp.gateTemplateId}</span>}
                      {bp.rubricId && <span>· Rubric #{bp.rubricId}</span>}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {(bp.status === 'DRAFT' || bp.status === 'IN_REVIEW') && actorDepartmentId && (
                      <button
                        type="button"
                        disabled={busyId === bp.id}
                        onClick={() => { setEditingBlueprint(bp); setModalOpen(true) }}
                        className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Chỉnh sửa
                      </button>
                    )}
                    {bp.status === 'DRAFT' && (
                      <button
                        type="button"
                        disabled={busyId === bp.id}
                        onClick={() => void handleAction(
                          bp.id,
                          () => api.submitAcademicBlueprintForReview(bp.id),
                          bp.trackCode === 'IT_MKT'
                            ? 'Đã trình duyệt Khung kế hoạch và gửi thông báo đồng duyệt tới Khoa phối hợp.'
                            : 'Đã trình duyệt Khung kế hoạch học vụ.',
                        )}
                        className="rounded-md border border-indigo-300 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-50"
                      >
                        Trình duyệt
                      </button>
                    )}
                    {bp.status !== 'PUBLISHED' && bp.status !== 'RETIRED' && actorDepartmentId && (
                      <>
                        <button
                          type="button"
                          disabled={busyId === bp.id}
                          onClick={() => void handleAction(
                            bp.id,
                            () => api.recordBlueprintApproval(bp.id, { departmentId: actorDepartmentId, decision: 'APPROVED' }),
                            'Đã ghi nhận đồng duyệt Khoa và thông báo cho Khoa liên quan.',
                          )}
                          className="rounded-md border border-hairline px-2.5 py-1 text-xs font-medium text-ink hover:bg-canvas"
                        >
                          Duyệt Khoa
                        </button>
                        <button
                          type="button"
                          disabled={busyId === bp.id}
                          onClick={() => { setRejectingId(rejectingId === bp.id ? null : bp.id); setRejectNotes('') }}
                          className="rounded-md border border-status-error-border px-2.5 py-1 text-xs font-medium text-status-error-text hover:bg-status-error-bg"
                        >
                          Từ chối Khoa
                        </button>
                      </>
                    )}
                    {bp.status !== 'PUBLISHED' && bp.status !== 'RETIRED' && actorDepartmentId === bp.leadDepartmentId && (
                      <button
                        type="button"
                        disabled={busyId === bp.id}
                        onClick={() => setPublishConfirmTarget(bp)}
                        className="rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-white hover:bg-primary-hover"
                      >
                        Công bố
                      </button>
                    )}
                    {bp.status === 'PUBLISHED' && actorDepartmentId === bp.leadDepartmentId && (
                      <button
                        type="button"
                        disabled={busyId === bp.id}
                        onClick={() => void handleAction(bp.id, () => api.cloneAcademicBlueprint(bp.id), 'Đã nhân bản sang phiên bản nháp mới.')}
                        className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Nhân bản v{bp.version + 1}
                      </button>
                    )}
                    {bp.status === 'PUBLISHED' && projectId && (
                      <>
                        <button
                          type="button"
                          disabled={busyId === bp.id}
                          onClick={() => void handleDryRun(bp.id)}
                          className="rounded-md border border-teal-600 px-2.5 py-1 text-xs font-medium text-teal-700 hover:bg-teal-50"
                        >
                          Xem trước Dry-Run Diff
                        </button>
                        <button
                          type="button"
                          disabled={busyId === bp.id}
                          onClick={() => void handleApplyToProject(bp.id)}
                          className="rounded-md bg-teal-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-teal-800"
                        >
                          Áp dụng vào đồ án
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {rejectingId === bp.id && actorDepartmentId && (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-status-error-border bg-status-error-bg p-2.5 text-xs">
                    <input
                      value={rejectNotes}
                      disabled={busyId === bp.id}
                      onChange={e => setRejectNotes(e.target.value)}
                      placeholder="Nhập lý do từ chối / yêu cầu điều chỉnh Blueprint…"
                      className="min-h-9 flex-1 rounded border border-hairline bg-card px-2.5 text-xs text-ink"
                    />
                    <button
                      type="button"
                      disabled={busyId === bp.id || !rejectNotes.trim()}
                      onClick={() => void handleAction(
                        bp.id,
                        async () => {
                          await api.recordBlueprintApproval(bp.id, { departmentId: actorDepartmentId, decision: 'REJECTED', notes: rejectNotes.trim() })
                          setRejectingId(null)
                          setRejectNotes('')
                        },
                        'Đã ghi nhận từ chối đồng duyệt Khoa và thông báo cho Khoa liên quan.',
                      )}
                      className="min-h-9 rounded bg-status-error-text px-3 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      Xác nhận từ chối
                    </button>
                    <button
                      type="button"
                      disabled={busyId === bp.id}
                      onClick={() => { setRejectingId(null); setRejectNotes('') }}
                      className="min-h-9 rounded border border-hairline bg-card px-2.5 text-xs text-ink-soft"
                    >
                      Hủy
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {dryRun && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs" data-testid="blueprint-dry-run-diff">
          <div className="font-semibold text-slate-900">
            Kết quả Dry-Run Diff (Không ghi DB) — Blueprint v{dryRun.blueprintVersion} · {dryRun.gates.length} Gate · {dryRun.sprints.length} Sprint · {dryRun.coreTasks.length} Core Task
          </div>
          {dryRun.preservedCustomizedItems.length > 0 && (
            <div className="text-emerald-700">
              Bảo toàn mục đã tùy chỉnh ({dryRun.preservedCustomizedItems.length}): {dryRun.preservedCustomizedItems.join(', ')}
            </div>
          )}
          <div className="grid items-stretch gap-2 md:grid-cols-3">
            {dryRun.gates.map(g => (
              <div key={g.code} className="flex h-full flex-col justify-between rounded border border-slate-200 bg-white p-2">
                <div className="font-medium text-slate-900">{g.code} — {g.title} ({g.action})</div>
                <div className="text-slate-600">Nộp: {g.submissionDueAt.slice(0, 10)} · Chấm: {g.reviewWindowEndAt.slice(0, 10)} · Sửa: {g.revisionDueAt.slice(0, 10)}</div>
              </div>
            ))}
          </div>
        </div>
      )}
      {modalOpen && actorDepartmentId && (
        <BlueprintDraftModal
          semesterId={semesterId}
          leadDepartmentId={editingBlueprint?.leadDepartmentId ?? actorDepartmentId}
          departments={departments}
          editing={editingBlueprint}
          onClose={() => { setModalOpen(false); setEditingBlueprint(null) }}
          onSaved={() => {
            setModalOpen(false)
            setEditingBlueprint(null)
            setNotice(editingBlueprint ? 'Đã cập nhật bản nháp Khung kế hoạch học vụ.' : 'Đã tạo bản nháp Khung kế hoạch học vụ mới.')
            void load()
          }}
        />
      )}
      <ImpactDiffSheet
        open={publishConfirmTarget !== null}
        title="Xác nhận công bố Khung kế hoạch học vụ (Blueprint)?"
        summary="Sau khi công bố (PUBLISHED), Blueprint trở thành bất biến và sẽ tự động áp dụng lộ trình Sprint, Cổng kiểm duyệt và Bảng kiểm cho mọi đồ án kích hoạt trong đường chạy này."
        confirmLabel="Xác nhận công bố Blueprint"
        busy={publishConfirmTarget !== null && busyId === publishConfirmTarget.id}
        rows={publishConfirmTarget ? [
          { label: 'Khung kế hoạch', before: `v${publishConfirmTarget.version}`, after: publishConfirmTarget.name, highlight: 'neutral' },
          { label: 'Trạng thái', before: publishConfirmTarget.status, after: 'PUBLISHED (Bất biến)', highlight: 'warning' },
          { label: 'Đường chạy áp dụng', before: 'Nháp nội bộ', after: publishConfirmTarget.trackCode, highlight: 'neutral' },
          { label: 'Tác động học vụ', before: 'Chưa mở khóa Đăng ký', after: 'Mở điều kiện sẵn sàng & phát thông báo', highlight: 'warning' },
        ] : []}
        onClose={() => setPublishConfirmTarget(null)}
        onConfirm={async () => {
          const target = publishConfirmTarget
          if (!target) return
          setPublishConfirmTarget(null)
          await handleAction(
            target.id,
            () => api.publishAcademicBlueprint(target.id),
            'Đã công bố Khung kế hoạch học vụ và gửi thông báo lộ trình tới sinh viên thuộc phạm vi Khoa.',
          )
        }}
      />
    </section>
  )
}
