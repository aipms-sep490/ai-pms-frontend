import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { DatePicker } from '../../components/ui/DatePicker'
import { getProgressReportPrefill } from '../../services/api/progress-reports.api'
import type { ReportingCycle } from '../../services/api/progress-reports.api'
import type { WeeklyFocusComparisonDto } from '../../services/api/weekly-focus.api'
import { WeeklyFocusComparisonCard } from './components/WeeklyFocusComparisonCard'
import type { AssistantDraft } from '../ai/academic-ai-api'
import { ProgressReportAiDraftBar } from '../ai-suite/ProgressReportAiDraftBar'
import { utcTimestamp } from '../execution/execution-utils'
import {
  formatReportDate,
  formSections,
  missingSubmissionFields,
  type CreateReport,
  type ProgressReport,
  type ReportDetail,
  type ReportType,
} from './report-types'

export interface ReportEditorDraftState {
  hasCycle: boolean
  selectedCycleLabel: string | null
  values: CreateReport
  aiApplied: boolean
}

const SUGGESTED_FIELD_KEYS = ['summary', 'completedWork', 'inProgressWork', 'blockers', 'risks', 'nextActions'] as const
type SuggestedFieldKey = typeof SUGGESTED_FIELD_KEYS[number]

interface PendingPrefillSnapshot {
  suggested: Partial<Record<SuggestedFieldKey, string>>
  evidence: Array<{ type: string; id: number; title: string; status: string; disciplineCode?: string | null; majorCode?: string | null }>
}

function localizePrefillText(text: string): string {
  return text
    .replace(/(^|\n)\s*-\s*CRITICAL\s*:/gi, '$1- Khẩn cấp:')
    .replace(/(^|\n)\s*-\s*HIGH\s*:/gi, '$1- Cao:')
    .replace(/(^|\n)\s*-\s*MEDIUM\s*:/gi, '$1- Trung bình:')
    .replace(/(^|\n)\s*-\s*LOW\s*:/gi, '$1- Thấp:')
    .replace(/\bCRITICAL\b/g, 'Khẩn cấp')
    .replace(/\bBLOCKED\b/g, 'Đang vướng mắc')
    .replace(/\bOVERDUE\b/gi, 'Quá hạn')
    .replace(/\bHIGH RISK\b/gi, 'Rủi ro cao')
}

function detectDisciplineBadge(item: { title: string; disciplineCode?: string | null; majorCode?: string | null }): 'IT' | 'MKT' | 'INT' | null {
  const explicit = (item.disciplineCode ?? item.majorCode ?? '').trim().toUpperCase()
  if (explicit === 'INT' || explicit === 'INTEGRATION' || explicit === 'IT_MKT') return 'INT'
  if (explicit === 'MKT' || explicit === 'MARKETING' || explicit === 'DM' || explicit === 'MC') return 'MKT'
  if (explicit === 'IT' || explicit === 'SE' || explicit === 'AI' || explicit === 'IA' || explicit === 'IS') return 'IT'
  const title = item.title.toUpperCase()
  if (/\bINT[-_\s]?\d*\b|\[INT\]|LIÊN NGÀNH|IT\s*[×x↔]\s*MKT/.test(title)) return 'INT'
  if (/\[MKT\]|\bMKT[-_\s]\d|\bMARKETING\b/.test(title)) return 'MKT'
  if (/\[IT\]|\[SE\]|\bSE[-_\s]\d|\bBACKEND\b|\bFRONTEND\b|\bAPI\b/.test(title)) return 'IT'
  return null
}

function disciplineBadgeClass(code: 'IT' | 'MKT' | 'INT'): string {
  if (code === 'MKT') return 'border-hairline bg-tag-mkt-bg text-tag-mkt'
  if (code === 'INT') return 'border-status-warning-border bg-status-warning-bg text-status-warning-text'
  return 'border-hairline bg-tag-se-bg text-tag-se'
}

const SECTION_META: Record<string, { badge: string; icon: string; subtitle: string }> = {
  'Tổng quan': {
    badge: '01',
    icon: 'summarize',
    subtitle: 'Tóm lược kết quả chính để GVHD nắm nhanh tiến độ trong kỳ.',
  },
  'Công việc đã làm và đang làm': {
    badge: '02',
    icon: 'task_alt',
    subtitle: 'Liệt kê đầu việc hoàn tất và phần đang triển khai của nhóm.',
  },
  'Vướng mắc và rủi ro': {
    badge: '03',
    icon: 'warning_amber',
    subtitle: 'Ghi nhận trở ngại cần GVHD hỗ trợ hoặc nguy cơ ảnh hưởng mốc.',
  },
  'Kế hoạch kỳ tiếp theo': {
    badge: '04',
    icon: 'event_upcoming',
    subtitle: 'Chốt các hành động ưu tiên và phân công cho chu kỳ kế tiếp.',
  },
}

export function ReportEditor({
  projectId,
  report,
  initialDraft,
  cycles,
  existingReports = [],
  fieldErrors,
  busy,
  onSave,
  onDirtyChange,
  onDraftStateChange,
}: {
  projectId: number
  initialDraft?: AssistantDraft
  report?: ReportDetail
  cycles?: ReportingCycle[]
  existingReports?: ProgressReport[]
  fieldErrors?: Record<string, string>
  busy: boolean
  onSave: (value: CreateReport) => Promise<void>
  onDirtyChange: (dirty: boolean) => void
  onDraftStateChange?: (state: ReportEditorDraftState) => void
}) {
  const matches = !report && initialDraft?.report?.periodStart && initialDraft.report.periodEnd ? cycles?.filter(c => c.reportType === 'WEEKLY' && c.periodStart.slice(0, 10) === initialDraft.report!.periodStart && c.periodEnd.slice(0, 10) === initialDraft.report!.periodEnd && !existingReports.some(r => r.progressReportPeriodId === c.id || (r.reportType === c.reportType && r.periodStart.slice(0, 10) === c.periodStart.slice(0, 10) && r.periodEnd.slice(0, 10) === c.periodEnd.slice(0, 10)))) ?? [] : []
  const initialCycle = matches.length === 1 ? matches[0] : undefined
  const initialCycleId = initialCycle?.id
  const [selectedCycleId, setSelectedCycleId] = useState<number | ''>(report?.progressReportPeriodId ?? initialCycle?.id ?? '')
  const [values, setValues] = useState<CreateReport>(() => ({
    reportType: report?.reportType ?? 'WEEKLY',
    periodStart: report?.periodStart ?? initialCycle?.periodStart.slice(0, 10) ?? initialDraft?.report?.periodStart ?? '',
    periodEnd: report?.periodEnd ?? initialCycle?.periodEnd.slice(0, 10) ?? initialDraft?.report?.periodEnd ?? '',
    progressReportPeriodId: report?.progressReportPeriodId ?? initialCycle?.id ?? null,
    summary: report?.summary ?? initialDraft?.description ?? '',
    completedWork: report?.completedWork ?? initialDraft?.report?.completedWork ?? '',
    inProgressWork: report?.inProgressWork ?? initialDraft?.report?.inProgressWork ?? '',
    blockers: report?.blockers ?? initialDraft?.report?.blockers ?? '',
    risks: report?.risks ?? initialDraft?.report?.risks ?? '',
    nextActions: report?.nextActions ?? initialDraft?.report?.nextActions ?? '',
    plannedWork: report?.plannedWork ?? initialDraft?.report?.plannedWork ?? '',
    issuesAndRisks: report?.issuesAndRisks ?? '',
  }))
  const [dirty, setDirty] = useState(false)
  const [validation, setValidation] = useState('')
  const [renderedAt] = useState(Date.now)
  const [prefillLoading, setPrefillLoading] = useState(false)
  const [pendingPrefill, setPendingPrefill] = useState<PendingPrefillSnapshot | null>(null)
  const [suggestedKeys, setSuggestedKeys] = useState<Array<SuggestedFieldKey>>([])
  const [preservedAcrossPeriod, setPreservedAcrossPeriod] = useState(false)
  const [aiDraftApplied, setAiDraftApplied] = useState(Boolean(initialDraft && !report))
  const [prefillComparison, setPrefillComparison] = useState<WeeklyFocusComparisonDto | null>(report?.weeklyFocusComparison ?? null)
  const suggestedKeysRef = useRef<Array<SuggestedFieldKey>>([])
  const touchedKeys = useRef(new Set<SuggestedFieldKey>(
    SUGGESTED_FIELD_KEYS.filter(key => Boolean(key === 'summary' ? initialDraft?.description : initialDraft?.report?.[key])),
  ))
  const prefillController = useRef<AbortController | null>(null)
  const prefillTimer = useRef<number | null>(null)
  const dismissedSuggestions = useRef(false)

  const requestPrefill = useCallback((periodId?: number) => {
    prefillController.current?.abort()
    if (prefillTimer.current !== null) window.clearTimeout(prefillTimer.current)
    if (dismissedSuggestions.current) return
    const controller = new AbortController()
    prefillController.current = controller
    setPrefillLoading(true)
    prefillTimer.current = window.setTimeout(() => {
      controller.abort()
      setPrefillLoading(false)
    }, 2000)
    void getProgressReportPrefill(projectId, periodId, controller.signal).then(prefill => {
      if (controller.signal.aborted) return
      setPrefillComparison(prefill.weeklyFocusComparison ?? null)
      const localizedSuggested: Partial<Record<SuggestedFieldKey, string>> = {}
      const availableKeys = SUGGESTED_FIELD_KEYS.filter((key) => {
        const raw = prefill.suggested[key]
        if (!raw || !raw.trim()) return false
        localizedSuggested[key] = localizePrefillText(raw)
        return true
      })
      if (availableKeys.length > 0) {
        // Keep prefill suggestions staged until the user explicitly clicks "Áp dụng gợi ý"
        // so opening a new report never falsely marks the form dirty or inflates completion %.
        setPendingPrefill({
          suggested: localizedSuggested,
          evidence: prefill.evidence ?? [],
        })
        setPreservedAcrossPeriod(false)
      } else if (periodId !== undefined && suggestedKeysRef.current.length > 0) {
        setPreservedAcrossPeriod(true)
      } else {
        setPendingPrefill(null)
      }
    }).catch(() => {
      // Suggestions are optional. The editor remains available without an error banner.
    }).finally(() => {
      if (prefillController.current !== controller) return
      if (prefillTimer.current !== null) window.clearTimeout(prefillTimer.current)
      prefillTimer.current = null
      if (!controller.signal.aborted) setPrefillLoading(false)
    })
  }, [projectId])

  function applyPendingPrefill() {
    if (!pendingPrefill) return
    const nextKeys = SUGGESTED_FIELD_KEYS.filter(
      key => !touchedKeys.current.has(key) && Boolean(pendingPrefill.suggested[key]),
    )
    if (nextKeys.length === 0) return
    const oldKeys = suggestedKeysRef.current
    setValues(current => {
      const next = { ...current }
      oldKeys.forEach(key => {
        if (!touchedKeys.current.has(key) && !nextKeys.includes(key)) {
          next[key] = ''
        }
      })
      nextKeys.forEach(key => { next[key] = pendingPrefill.suggested[key] ?? '' })
      return next
    })
    setSuggestedKeys(nextKeys)
    suggestedKeysRef.current = nextKeys
    setPreservedAcrossPeriod(false)
    setDirty(true)
    onDirtyChange(true)
    setValidation('')
  }

  useEffect(() => {
    if (!report) requestPrefill(initialCycleId)
    return () => {
      prefillController.current?.abort()
      if (prefillTimer.current !== null) window.clearTimeout(prefillTimer.current)
    }
  }, [report, requestPrefill, initialCycleId])

  const selectedCycle = cycles?.find((c) => c.id === Number(selectedCycleId))
  useEffect(() => {
    onDraftStateChange?.({
      hasCycle: Boolean(values.progressReportPeriodId || (!cycles?.length && values.periodStart && values.periodEnd)),
      selectedCycleLabel: selectedCycle
        ? `${selectedCycle.reportType === 'WEEKLY' ? 'Báo cáo tuần' : 'Báo cáo tháng'} (${formatReportDate(selectedCycle.periodStart)} – ${formatReportDate(selectedCycle.periodEnd)})`
        : null,
      values,
      aiApplied: aiDraftApplied,
    })
  }, [onDraftStateChange, selectedCycle, values, cycles?.length, aiDraftApplied])

  function update(key: keyof CreateReport, value: string) {
    if (SUGGESTED_FIELD_KEYS.includes(key as SuggestedFieldKey)) {
      const suggestedKey = key as SuggestedFieldKey
      touchedKeys.current.add(suggestedKey)
      setSuggestedKeys(current => current.filter(item => item !== suggestedKey))
      suggestedKeysRef.current = suggestedKeysRef.current.filter(item => item !== suggestedKey)
    }
    setValues((current) => ({ ...current, [key]: value }))
    setDirty(true)
    onDirtyChange(true)
    setValidation('')
  }

  function handleSelectCycle(cycleId: number | '') {
    setSelectedCycleId(cycleId)
    setValidation('')
    if (!cycleId) {
      setValues((current) => ({
        ...current,
        progressReportPeriodId: null,
      }))
      return
    }
    const cycle = cycles?.find((c) => c.id === cycleId)
    if (cycle) {
      if (!report) requestPrefill(cycle.id)
      setValues((current) => ({
        ...current,
        reportType: cycle.reportType as ReportType,
        periodStart: cycle.periodStart.slice(0, 10),
        periodEnd: cycle.periodEnd.slice(0, 10),
        progressReportPeriodId: cycle.id,
      }))
      setDirty(true)
      onDirtyChange(true)
    }
  }

  function clearSuggestions() {
    dismissedSuggestions.current = true
    prefillController.current?.abort()
    if (prefillTimer.current !== null) window.clearTimeout(prefillTimer.current)
    setPrefillLoading(false)
    setPendingPrefill(null)
    setPreservedAcrossPeriod(false)
    setValues(current => {
      const next = { ...current }
      suggestedKeys.forEach(key => { next[key] = '' })
      return next
    })
    setSuggestedKeys([])
    suggestedKeysRef.current = []
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (!values.summary.trim()) {
      setValidation('Vui lòng nhập tóm tắt tiến độ.')
      return
    }
    if (cycles && cycles.length > 0 && !values.progressReportPeriodId && !report) {
      setValidation('Vui lòng chọn kỳ báo cáo trước khi lưu.')
      return
    }
    if (!values.periodStart || !values.periodEnd || values.periodEnd < values.periodStart) {
      setValidation('Ngày kết thúc phải bằng hoặc sau ngày bắt đầu.')
      return
    }
    const payload: CreateReport = {
      reportType: values.reportType,
      periodStart: values.periodStart,
      periodEnd: values.periodEnd,
      progressReportPeriodId: values.progressReportPeriodId ?? null,
      summary: values.summary.trim(),
      completedWork: values.completedWork?.trim() || null,
      inProgressWork: values.inProgressWork?.trim() || null,
      blockers: values.blockers?.trim() || null,
      risks: values.risks?.trim() || null,
      nextActions: values.nextActions?.trim() || null,
      plannedWork: values.plannedWork?.trim() || null,
      issuesAndRisks: report?.issuesAndRisks !== undefined ? values.issuesAndRisks?.trim() || null : undefined,
    }
    await onSave(payload)
  }

  const isSelectedCycleOverdue = selectedCycle ? renderedAt > utcTimestamp(selectedCycle.deadline) : false
  const missing = missingSubmissionFields(values)
  const canChooseCycle = !report || !report.progressReportPeriodId

  // Empty state when there are explicitly no cycles available for new report creation
  if (!report && cycles && cycles.length === 0) {
    return (
      <div className="ui-tactile-card report-panel report-empty" role="status">
        <span className="material-symbols-outlined" aria-hidden="true">event_busy</span>
        <h3>Chưa có kỳ báo cáo</h3>
        <p>Đồ án chưa có kỳ báo cáo. Bộ môn cần tạo lịch báo cáo cho đợt thực thi trước.</p>
      </div>
    )
  }

  return (
    <form className="ui-tactile-card report-panel report-editor" onSubmit={(event) => void save(event)}>
      <div className="report-section-heading report-editor-head">
        <div>
          <h2>{report ? 'Nội dung bản nháp' : 'Soạn báo cáo mới'}</h2>
          <p className="report-editor-subtitle">
            {report
              ? 'Cập nhật nội dung bản nháp trước khi trưởng nhóm gửi cho GVHD.'
              : 'Chọn kỳ báo cáo, dùng AI soạn nháp nếu cần rồi kiểm tra lại các mục trước khi lưu.'}
          </p>
        </div>
        <span className={`report-draft-pill ${dirty ? 'is-dirty' : ''}`}>
          {dirty ? 'Có thay đổi chưa lưu' : 'Bản nháp'}
        </span>
      </div>

      <fieldset disabled={busy}>
        {/* STEP 1: Reporting cycle / period selection */}
        <section className="report-step-card report-step-card--cycle" aria-labelledby="report-step-cycle-heading">
          <div className="report-step-header">
            <span className="report-step-badge">Bước 1</span>
            <div>
              <h3 id="report-step-cycle-heading">Kỳ báo cáo</h3>
              <p>Chọn kỳ báo cáo trước để hệ thống gắn đúng khoảng thời gian và hạn nộp.</p>
            </div>
          </div>

          {canChooseCycle && cycles && cycles.length > 0 ? (
            <div className="report-cycle-selection">
              <label htmlFor="report-cycle-select" className="report-cycle-label">
                <span>
                  <b>Chọn kỳ báo cáo</b>
                  <span aria-hidden="true" className="text-status-error-text"> *</span>
                </span>
                <small>Mỗi kỳ báo cáo chỉ tạo một bản báo cáo. Thông tin kỳ sẽ được điền tự động.</small>
                <select
                  id="report-cycle-select"
                  required
                  value={selectedCycleId}
                  aria-invalid={fieldErrors?.progressReportPeriodId ? true : undefined}
                  aria-describedby={fieldErrors?.progressReportPeriodId ? 'report-cycle-error' : undefined}
                  onChange={(event) => handleSelectCycle(event.target.value ? Number(event.target.value) : '')}
                >
                  <option value="">-- Chọn một kỳ báo cáo --</option>
                  {cycles.map((cycle) => {
                    const existing = existingReports.find(
                      (r) =>
                        r.progressReportPeriodId === cycle.id ||
                        (r.reportType === cycle.reportType &&
                          r.periodStart.slice(0, 10) === cycle.periodStart.slice(0, 10) &&
                          r.periodEnd.slice(0, 10) === cycle.periodEnd.slice(0, 10))
                    )
                    const label = `[${cycle.reportType === 'WEEKLY' ? 'Tuần' : 'Tháng'}] ${formatReportDate(cycle.periodStart)} – ${formatReportDate(cycle.periodEnd)} (Hạn: ${formatReportDate(cycle.deadline)})${existing ? ' — Đã có báo cáo' : ''}`
                    return (
                      <option key={cycle.id} value={cycle.id} disabled={Boolean(existing)}>
                        {label}
                      </option>
                    )
                  })}
                </select>
                {fieldErrors?.progressReportPeriodId && <small id="report-cycle-error" role="alert" className="report-validation">{fieldErrors.progressReportPeriodId}</small>}
              </label>

              {selectedCycle && (
                <div className="report-cycle-summary">
                  <div className="report-cycle-chips">
                    <span className="report-cycle-chip">
                      <span className="material-symbols-outlined text-[15px]" aria-hidden="true">calendar_month</span>
                      <span>
                        <strong>Kỳ đã chọn:</strong> {selectedCycle.reportType === 'WEEKLY' ? 'Báo cáo tuần' : 'Báo cáo tháng'} (
                        {formatReportDate(selectedCycle.periodStart)} – {formatReportDate(selectedCycle.periodEnd)})
                      </span>
                    </span>
                    <span className={`report-cycle-chip ${isSelectedCycleOverdue ? 'is-overdue' : ''}`}>
                      <span className="material-symbols-outlined text-[15px]" aria-hidden="true">schedule</span>
                      <span>Hạn nộp: {formatReportDate(selectedCycle.deadline)}</span>
                    </span>
                  </div>
                  {isSelectedCycleOverdue && selectedCycle.latePolicy === 'BLOCK' && (
                    <p role="alert" className="report-validation text-status-error-text">
                      Kỳ này đã qua hạn nộp ({formatReportDate(selectedCycle.deadline)}) và áp dụng chính sách chặn nộp muộn.
                    </p>
                  )}
                  {isSelectedCycleOverdue && selectedCycle.latePolicy === 'FLAG' && (
                    <p role="status" className="report-help text-status-warning-text">
                      Kỳ này đã qua hạn nộp ({formatReportDate(selectedCycle.deadline)}). Báo cáo nộp sau hạn sẽ được ghi nhận là nộp muộn.
                    </p>
                  )}
                </div>
              )}
            </div>
          ) : (
            /* Fallback period fields for existing reports or tests without cycle mock */
            <div className="report-period-fields">
              <label className="report-field-normal">
                <span>Loại báo cáo</span>
                <select
                  value={values.reportType}
                  disabled={Boolean(report)}
                  onChange={(event) => update('reportType', event.target.value as ReportType)}
                >
                  <option value="WEEKLY">Báo cáo tuần</option>
                  <option value="MONTHLY">Báo cáo tháng</option>
                </select>
              </label>
              <label className="report-field-normal">
                <span>Từ ngày</span>
                <DatePicker
                  required
                  value={values.periodStart}
                  max={values.periodEnd || undefined}
                  aria-invalid={fieldErrors?.periodStart ? true : undefined}
                  aria-describedby={fieldErrors?.periodStart ? 'report-period-start-error' : undefined}
                  disabled={Boolean(report)}
                  onChange={(val) => update('periodStart', val)}
                />
                {fieldErrors?.periodStart && <small id="report-period-start-error" role="alert" className="report-validation">{fieldErrors.periodStart}</small>}
              </label>
              <label className="report-field-normal">
                <span>Đến ngày</span>
                <DatePicker
                  required
                  min={values.periodStart || undefined}
                  value={values.periodEnd}
                  aria-invalid={fieldErrors?.periodEnd ? true : undefined}
                  aria-describedby={fieldErrors?.periodEnd ? 'report-period-end-error' : undefined}
                  disabled={Boolean(report)}
                  onChange={(val) => update('periodEnd', val)}
                />
                {fieldErrors?.periodEnd && <small id="report-period-end-error" role="alert" className="report-validation">{fieldErrors.periodEnd}</small>}
              </label>
            </div>
          )}

          {report && <p className="report-help">Loại và kỳ báo cáo được cố định sau khi tạo.</p>}
          {report && !report.progressReportPeriodId && cycles?.length === 0 && <p role="status" className="report-help">Chưa có kỳ báo cáo khớp loại và thời gian của bản nháp. Bộ môn cần bổ sung lịch tương ứng trước khi bạn có thể gắn kỳ và nộp.</p>}
        </section>

        {/* STEP 2: AI Auto-Draft & Project Prefill Suggestions */}
        <div className="report-assist-stack">
          <ProgressReportAiDraftBar
            projectId={projectId}
            reportType={values.reportType}
            periodStart={values.periodStart}
            periodEnd={values.periodEnd}
            disabled={busy}
            onApplyDraft={(aiDraft) => {
              dismissedSuggestions.current = true
              prefillController.current?.abort()
              setPendingPrefill(null)
              setSuggestedKeys([])
              suggestedKeysRef.current = []
              setPreservedAcrossPeriod(false)
              setAiDraftApplied(true)
              if (aiDraft.summary) touchedKeys.current.add('summary')
              if (aiDraft.completedWork) touchedKeys.current.add('completedWork')
              if (aiDraft.inProgressWork) touchedKeys.current.add('inProgressWork')
              if (aiDraft.plannedWork) touchedKeys.current.add('nextActions')
              if (aiDraft.issuesAndRisks) touchedKeys.current.add('blockers')
              setValues((current) => ({
                ...current,
                periodStart: current.periodStart || aiDraft.periodStart,
                periodEnd: current.periodEnd || aiDraft.periodEnd,
                summary: aiDraft.summary || current.summary,
                completedWork: aiDraft.completedWork || current.completedWork,
                inProgressWork: aiDraft.inProgressWork || current.inProgressWork,
                plannedWork: aiDraft.plannedWork || current.plannedWork,
                nextActions: aiDraft.plannedWork || current.nextActions || '',
                blockers: aiDraft.issuesAndRisks || current.blockers,
              }))
              setDirty(true)
              onDirtyChange(true)
              setValidation('')
            }}
          />

          {!report && prefillLoading && <p role="status" className="report-help">Đang lấy gợi ý từ dữ liệu dự án…</p>}
          {!report && pendingPrefill && suggestedKeys.length === 0 && (
            <div className="report-prefill-note" role="note">
              <div className="report-prefill-note-copy space-y-1.5">
                <p>
                  Có gợi ý dữ liệu dự án ({Object.keys(pendingPrefill.suggested).length} mục) — chưa tự điền vào biểu mẫu. Nhấn <strong>Áp dụng gợi ý</strong> để điền nhanh, sau đó kiểm tra và sửa trước khi nộp.
                </p>
                {pendingPrefill.evidence.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {pendingPrefill.evidence.slice(0, 8).map((ev) => {
                      const badge = detectDisciplineBadge(ev)
                      return (
                        <span
                          key={`${ev.type}-${ev.id}`}
                          className="inline-flex items-center gap-1 rounded-full border border-hairline bg-card px-2 py-0.5 text-xs text-ink-soft"
                        >
                          {badge && (
                            <span className={`rounded px-1 py-0.2 font-mono text-xs font-bold border ${disciplineBadgeClass(badge)}`}>
                              {badge}
                            </span>
                          )}
                          <span className="truncate max-w-52">{ev.title}</span>
                        </span>
                      )
                    })}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button className="report-button" type="button" onClick={applyPendingPrefill}>
                  Áp dụng gợi ý
                </button>
                <button className="report-button report-button--secondary" type="button" onClick={clearSuggestions}>
                  Bỏ qua
                </button>
              </div>
            </div>
          )}
          {!report && suggestedKeys.length > 0 && (
            <div className="report-prefill-note" role="note">
              <div className="report-prefill-note-copy space-y-1.5">
                <p>Gợi ý từ dữ liệu dự án — hãy kiểm tra và sửa trước khi nộp.</p>
                {preservedAcrossPeriod && (
                  <small>Kỳ vừa chọn chưa có dữ liệu mới phát sinh — hệ thống vẫn giữ nguyên gợi ý hiện có để không mất nội dung của bạn.</small>
                )}
                {pendingPrefill && pendingPrefill.evidence.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {pendingPrefill.evidence.slice(0, 8).map((ev) => {
                      const badge = detectDisciplineBadge(ev)
                      return (
                        <span
                          key={`${ev.type}-${ev.id}`}
                          className="inline-flex items-center gap-1 rounded-full border border-hairline bg-card px-2 py-0.5 text-xs text-ink-soft"
                        >
                          {badge && (
                            <span className={`rounded px-1 font-mono text-xs font-bold border ${disciplineBadgeClass(badge)}`}>
                              {badge}
                            </span>
                          )}
                          <span className="truncate max-w-52">{ev.title}</span>
                        </span>
                      )
                    })}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {pendingPrefill && SUGGESTED_FIELD_KEYS.some(
                  key => !touchedKeys.current.has(key) && Boolean(pendingPrefill.suggested[key]) && values[key] !== pendingPrefill.suggested[key],
                ) && (
                  <button className="report-button" type="button" onClick={applyPendingPrefill}>
                    Cập nhật gợi ý kỳ mới
                  </button>
                )}
                <button className="report-button report-button--secondary" type="button" onClick={clearSuggestions}>
                  Bỏ gợi ý, nhập lại từ đầu
                </button>
              </div>
            </div>
          )}
          {!report && aiDraftApplied && (
            <p role="status" className="report-ai-applied-note">
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">check_circle</span>
              <span>
                {initialDraft
                  ? 'Đã điền bản nháp AI. Kiểm tra nội dung và kỳ báo cáo trước khi lưu; báo cáo chưa được nộp.'
                  : 'Đã áp dụng bản nháp AI vào biểu mẫu. Đổi kỳ báo cáo sẽ không làm mất nội dung đã điền.'}
              </span>
            </p>
          )}
        </div>

        {(prefillComparison ?? report?.weeklyFocusComparison) && (
          <WeeklyFocusComparisonCard
            comparison={(prefillComparison ?? report?.weeklyFocusComparison)!}
            frozen={Boolean(report && report.status !== 'DRAFT')}
            onApplyCarryOverToBlockers={(text) => {
              const current = (values.blockers ?? '').trim()
              update('blockers', current ? `${current}\n${text}` : text)
            }}
          />
        )}

        {/* STEP 3: 7 form input fields organized in 4 clean section cards (DECISIONS.md Q4) */}
        <div className="report-sections-stack">
          {formSections.map((section) => {
            const meta = SECTION_META[section.group] ?? { badge: '•', icon: 'notes', subtitle: '' }
            return (
              <section key={section.group} className="report-form-group">
                <div className="report-form-group-head">
                  <span className="report-form-group-badge" aria-hidden="true">{meta.badge}</span>
                  <div>
                    <h3 className="report-form-group-title">{section.group}</h3>
                    {meta.subtitle && <p className="report-form-group-subtitle">{meta.subtitle}</p>}
                  </div>
                </div>
                <div className="report-form-group-fields">
                  {section.fields.map(({ key, label, hint, required, rows }) => {
                    const isFilled = Boolean(values[key]?.trim())
                    const isSuggested = suggestedKeys.includes(key as SuggestedFieldKey)
                    return (
                      <label className="report-content-field" key={key} htmlFor={`report-${key}`}>
                        <span className="report-field-label-row">
                          <span className="report-field-label-main">
                            <b>{label}</b>
                            {required && <span aria-hidden="true" className="text-status-error-text"> *</span>}
                          </span>
                          <span className="report-field-badges">
                            {isSuggested && <span className="report-field-chip report-field-chip--suggested">Gợi ý dự án</span>}
                            {isFilled ? (
                              <span className="report-field-chip report-field-chip--done">✓ Đã điền</span>
                            ) : (
                              <span className={`report-field-chip ${required ? 'report-field-chip--required' : ''}`}>
                                {required ? 'Bắt buộc' : 'Tùy chọn'}
                              </span>
                            )}
                          </span>
                        </span>
                        <small id={`hint-${key}`}>{hint}</small>
                        <textarea
                          id={`report-${key}`}
                          required={required}
                          rows={rows}
                          aria-invalid={fieldErrors?.[key] ? true : undefined}
                          aria-describedby={`hint-${key}${fieldErrors?.[key] ? ` error-${key}` : ''}`}
                          className={isSuggested ? 'report-suggested-field' : undefined}
                          value={values[key] ?? ''}
                          onChange={(event) => update(key, event.target.value)}
                        />
                        {fieldErrors?.[key] && <small id={`error-${key}`} role="alert" className="report-validation">{fieldErrors[key]}</small>}
                      </label>
                    )
                  })}
                </div>
              </section>
            )
          })}
        </div>

        {/* Preserve legacy content while editing the seven current fields. */}
        {report?.issuesAndRisks && (
          <section className="report-form-group">
            <label className="report-content-field" htmlFor="report-issuesAndRisks">
              <span className="report-field-label-row">
                <span className="report-field-label-main">
                  <b>Khó khăn &amp; rủi ro</b> (Trường cũ, đã thay bằng Vướng mắc và Rủi ro)
                </span>
              </span>
              <small id="hint-issuesAndRisks">Trường cũ, đã thay bằng Vướng mắc và Rủi ro.</small>
              <textarea
                id="report-issuesAndRisks"
                rows={3}
                aria-describedby="hint-issuesAndRisks"
                value={values.issuesAndRisks ?? ''}
                readOnly
              />
            </label>
          </section>
        )}

        {validation && <p role="alert" className="report-validation">{validation}</p>}

        <div className="report-editor-footer">
          <div className="report-editor-footer-status">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              {missing.length ? 'edit_note' : 'verified'}
            </span>
            <p>
              {missing.length
                ? `Cần hoàn thiện ${missing.length} mục trước khi nộp. Bạn vẫn có thể lưu nháp.`
                : 'Đã có đủ các mục nội dung để trưởng nhóm nộp.'}
            </p>
          </div>
          <button className="report-button" type="submit">
            {busy ? 'Đang lưu…' : report ? 'Lưu thay đổi' : 'Lưu bản nháp'}
          </button>
        </div>
      </fieldset>
    </form>
  )
}
