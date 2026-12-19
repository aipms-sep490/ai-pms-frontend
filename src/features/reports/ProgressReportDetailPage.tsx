import { reportError, reportFieldErrors, reportNeedsAuthoritativeRefresh } from './report-errors'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useBlocker, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useExecutionAccess, type ExecutionAccess } from '../execution/context/ExecutionAccessContext'
import * as api from '../../services/api/progress-reports.api'
import { useAssistantActionDraft } from '../ai/useAssistantActionDraft'
import { ReportEditor, type ReportEditorDraftState } from './ReportEditor'
import {
  canonicalSubmissionFields,
  formatReportDate,
  missingSubmissionFields,
  readingReportFields,
  reportTypeLabels,
  type CreateReport,
  type ProgressReport,
  type ReportDetail,
} from './report-types'
import { ReportBadge, ReportError, ReportLoading, ReportShell } from './report-ui'
import { ReportEvidenceBundlePanel, type ReportFileAnnotationItem } from './ReportEvidenceBundlePanel'
import { WeeklyFocusComparisonCard } from './components/WeeklyFocusComparisonCard'
import { ReportAiSummary } from '../ai/components/ReportAiSummary'
import { HistoryTimeline } from '../../components/ui/HistoryTimeline'
import { IconActionButton } from '../../components/ui/IconActionButton'
import { env } from '../../app/config/env'
import { resolveMajorDisplayName } from '../../shared/major-labels'
import type { PagedResult } from '../../types/backend'

const QUICK_SUPERVISOR_FEEDBACKS: ReadonlyArray<string> = [
  'Tiến độ tuần tốt, nhóm giữ nhịp triển khai theo đúng kế hoạch.',
  'Cần làm rõ phương án xử lý các vướng mắc và phân công người phụ trách cụ thể.',
  'Vui lòng bổ sung minh chứng cho các công việc đã hoàn thành trước kỳ báo cáo tiếp theo.',
]

const READING_SECTION_META: Record<
  string,
  { icon: string; tone: 'primary' | 'success' | 'info' | 'warning' | 'danger' | 'neutral'; shortLabel: string }
> = {
  summary: { icon: 'summarize', tone: 'primary', shortLabel: 'Tóm tắt' },
  completedWork: { icon: 'check_circle', tone: 'success', shortLabel: 'Hoàn thành' },
  inProgressWork: { icon: 'pending_actions', tone: 'info', shortLabel: 'Đang làm' },
  blockers: { icon: 'report_problem', tone: 'warning', shortLabel: 'Vướng mắc' },
  risks: { icon: 'shield', tone: 'danger', shortLabel: 'Rủi ro' },
  nextActions: { icon: 'arrow_forward', tone: 'neutral', shortLabel: 'Tiếp theo' },
}

function isSubstantiveText(value?: string | null): boolean {
  const trimmed = value?.trim()
  if (!trimmed) return false
  return !/^(không có|khong co|chưa có|chua co|none|n\/a|-)\.?$/i.test(trimmed)
}

function ReportFormattedContent({ text }: { text?: string | null }) {
  const value = text?.trim()
  if (!value) {
    return <p className="report-reading-empty">Chưa có nội dung.</p>
  }

  const lines = value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const bulletLines = lines.filter((line) => /^[-•*]\s+/.test(line))

  if (bulletLines.length >= 1 && bulletLines.length === lines.length) {
    return (
      <ul className="report-reading-bullets">
        {lines.map((line, index) => (
          <li key={`${index}-${line.slice(0, 24)}`}>{line.replace(/^[-•*]\s+/, '')}</li>
        ))}
      </ul>
    )
  }

  return <p className="report-reading-text">{value}</p>
}

async function loadAllPages<T>(loadPage: (page: number) => Promise<PagedResult<T>>): Promise<T[]> {
  const first = await loadPage(1)
  const remaining = await Promise.all(Array.from(
    { length: Math.max(0, first.totalPages - 1) },
    (_, index) => loadPage(index + 2),
  ))
  return [first, ...remaining].flatMap((page) => page.items)
}

export function ProgressReportDetailPage({ create = false }: { create?: boolean }) {
  const access = useExecutionAccess()
  const { reportId } = useParams()
  return <ReportDetailView key={`${access.project.id}:${access.currentUserId}:${create ? 'new' : reportId}`} access={access} create={create} id={Number(reportId)} />
}

function ReportDetailView({ access, create, id }: { access: ExecutionAccess; create: boolean; id: number }) {
  const { project, actor, canManageStructure, executionCapabilities, routeBase } = access
  const readOnly = Boolean(access.readOnly)
  const createReportCap = executionCapabilities?.get('create_progress_report')
  const canCreate = actor === 'student' && createReportCap?.allowed === true
  const canCreateInCreateMode = create && canCreate
  const createReportBlockedMessage = project.status === 'FINAL_SUBMISSION'
    ? 'Đồ án đã khóa bàn giao cuối kỳ nên tạm khóa tạo báo cáo tiến độ mới. Nếu cần tiếp tục thực hiện, Khoa/Bộ môn cần mở lại hồ sơ tại trang Bàn giao cuối kỳ.'
    : project.status === 'COMPLETED' || project.status === 'ARCHIVED'
      ? 'Đồ án đã kết thúc giai đoạn thực hiện nên không thể tạo báo cáo tiến độ mới.'
      : readOnly || project.status !== 'ACTIVE' || createReportCap?.reasons.includes('PROJECT_NOT_ACTIVE')
        ? 'Đồ án hiện chưa ở trạng thái Đang thực hiện nên chưa thể tạo báo cáo tiến độ mới.'
        : 'Bạn chưa thể tạo báo cáo tiến độ cho đồ án này.'
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const assistant = useAssistantActionDraft(project.id, 'WEEKLY_REPORT')
  const [report, setReport] = useState<ReportDetail | null>(null)
  const [cycles, setCycles] = useState<api.ReportingCycle[] | undefined>(undefined)
  const [existingReports, setExistingReports] = useState<ProgressReport[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [serverFieldErrors, setServerFieldErrors] = useState<Record<string, string>>({})
  const [success, setSuccess] = useState('')
  const [busy, setBusy] = useState(false)
  const locked = useRef(false)
  const mounted = useRef(true)
  const feedbackInputRef = useRef<HTMLTextAreaElement>(null)
  const [revision, setRevision] = useState(0)
  const [editorVersion, setEditorVersion] = useState(0)
  const [dirty, setDirty] = useState(false)
  const [confirmSubmit, setConfirmSubmit] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [reviewConclusion, setReviewConclusion] = useState<api.ReportReviewConclusion>('REVIEWED_OK')
  const [draftProgress, setDraftProgress] = useState<ReportEditorDraftState | null>(null)
  const [attachmentCount, setAttachmentCount] = useState<number>(0)
  const [meetingMinutesCount, setMeetingMinutesCount] = useState<number>(0)
  const [docAnnotations, setDocAnnotations] = useState<ReportFileAnnotationItem[]>([])
  const [externalFileOpen, setExternalFileOpen] = useState<{ fileId: number; annotationId?: number | null; seq: number } | null>(() => {
    const rawFileId = Number(searchParams.get('openFile'))
    const rawAnnId = Number(searchParams.get('annotationId'))
    if (Number.isSafeInteger(rawFileId) && rawFileId > 0) {
      return {
        fileId: rawFileId,
        annotationId: Number.isSafeInteger(rawAnnId) && rawAnnId > 0 ? rawAnnId : null,
        seq: 1,
      }
    }
    return null
  })
  const handleAttachmentsCountChange = useCallback((count: number) => {
    setAttachmentCount(count)
  }, [])
  const handleMeetingMinutesCountChange = useCallback((count: number) => {
    setMeetingMinutesCount(count)
  }, [])
  const handleDocumentAnnotationsChange = useCallback((items: ReportFileAnnotationItem[]) => {
    setDocAnnotations(items)
  }, [])
  const openAnnotatedReportFile = useCallback((fileId: number, annotationId: number) => {
    setExternalFileOpen(prev => ({ fileId, annotationId, seq: (prev?.seq ?? 0) + 1 }))
  }, [])
  const handleEditorDirty = useCallback((value: boolean) => {
    setDirty(value)
    setConfirmSubmit(false)
    if (value) setServerFieldErrors({})
  }, [])
  const hasUnsavedChanges = dirty || Boolean(feedback.trim())
  const blocker = useBlocker(hasUnsavedChanges && !busy)

  useEffect(() => {
    if (!hasUnsavedChanges) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [hasUnsavedChanges])

  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])

  // Load existing report or reporting cycles for new report
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setLoadError('')

    if (create && !canCreateInCreateMode) {
      setLoading(false)
      return
    }

    if (create) {
      // Cycles are required to create a valid report, so their failure is fatal here.
      // The existing-report list only greys out cycles already used, so it is best effort.
      Promise.allSettled([
        loadAllPages((page) => api.getReportingCycles(project.id, controller.signal, page)),
        loadAllPages((page) => api.getProgressReports(project.id, { page, pageSize: 50 }, controller.signal)),
      ]).then(([cycleResult, reportResult]) => {
        if (controller.signal.aborted) return
        if (cycleResult.status === 'rejected') {
          setCycles(undefined)
          setLoadError(reportError(cycleResult.reason))
          return
        }
        setCycles(cycleResult.value)
        setExistingReports(reportResult.status === 'fulfilled' ? reportResult.value : [])
      }).finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
      return () => controller.abort()
    }

    if (!Number.isSafeInteger(id) || id <= 0) {
      setLoadError('Đường dẫn báo cáo không hợp lệ.')
      setLoading(false)
      return
    }

    api.getProgressReport(id, controller.signal).then(async (data) => {
      if (controller.signal.aborted) return
      if (data.projectId !== project.id) {
        setLoadError('Báo cáo không thuộc đồ án đang mở.')
        return
      }
      // The report itself is the primary read. The cycle lookup below only feeds the
      // picker offered to a legacy draft, so its failure must not discard the report.
      setReport(data)
      setAttachmentCount(data.attachmentCount ?? 0)
      setDirty(false)
      setConfirmSubmit(false)
      setEditorVersion((value) => value + 1)
      if (actor === 'student' && data.status === 'DRAFT' && !data.progressReportPeriodId) {
        try {
          const [cycleItems, reportItems] = await Promise.all([
            loadAllPages((page) => api.getReportingCycles(project.id, controller.signal, page)),
            loadAllPages((page) => api.getProgressReports(project.id, { page, pageSize: 50 }, controller.signal)),
          ])
          if (controller.signal.aborted) return
          setCycles(cycleItems.filter(cycle => cycle.reportType === data.reportType
            && cycle.periodStart.slice(0, 10) === data.periodStart.slice(0, 10)
            && cycle.periodEnd.slice(0, 10) === data.periodEnd.slice(0, 10)))
          setExistingReports(reportItems.filter(item => item.id !== data.id))
        } catch {
          // Leave `cycles` undefined: the draft stays readable and editable, and the
          // editor keeps its period fields instead of offering an empty picker.
          if (!controller.signal.aborted) setCycles(undefined)
        }
      }
    }).catch((reason: unknown) => {
      if (!controller.signal.aborted) setLoadError(reportError(reason))
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })

    return () => controller.abort()
  }, [actor, canCreateInCreateMode, create, id, project.id, revision])

  async function mutate(action: () => Promise<void>) {
    if (locked.current) return
    locked.current = true
    setBusy(true)
    setError('')
    setServerFieldErrors({})
    setSuccess('')
    try {
      await action()
    } catch (reason) {
      if (mounted.current) {
        setError(reportError(reason))
        setServerFieldErrors(reportFieldErrors(reason))
        if (!create && reportNeedsAuthoritativeRefresh(reason)) {
          try {
            const latest = await api.getProgressReport(id)
            if (mounted.current && latest.projectId === project.id) setReport(latest)
          } catch {
            // Keep the original mutation error and the user's unsaved editor content.
          }
        }
      }
    } finally {
      locked.current = false
      if (mounted.current) setBusy(false)
    }
  }

  async function save(value: CreateReport) {
    if ((create && !canCreate) || actor !== 'student' || (!create && report?.status !== 'DRAFT')) return
    await mutate(async () => {
      if (create) {
        const created = await api.createProgressReport(project.id, value)
        if (mounted.current) navigate(`${routeBase}/reports/${created.id}`, { replace: true })
      } else {
        if (!report?.concurrencyToken) return
        const updatePayload: Parameters<typeof api.updateProgressReport>[1] = {
          summary: value.summary,
          completedWork: value.completedWork ?? null,
          inProgressWork: value.inProgressWork ?? '',
          blockers: value.blockers ?? '',
          risks: value.risks ?? '',
          nextActions: value.nextActions ?? '',
          plannedWork: value.plannedWork ?? null,
          issuesAndRisks: value.issuesAndRisks ?? null,
          progressReportPeriodId: value.progressReportPeriodId ?? null,
          concurrencyToken: report.concurrencyToken,
        }
        const updated = await api.updateProgressReport(id, updatePayload)
        if (!mounted.current) return
        setReport((current) => current && { ...current, ...updated })
        setDirty(false)
        setConfirmSubmit(false)
        setEditorVersion((version) => version + 1)
        setSuccess('Đã lưu thay đổi. Trưởng nhóm có thể nộp khi nội dung đã đầy đủ.')
      }
    })
  }

  async function submit() {
    const token = report?.concurrencyToken
    if (!report || !token || !report.progressReportPeriodId || actor !== 'student' || !canManageStructure || report.status !== 'DRAFT' || dirty || missingSubmissionFields(report).length) return
    await mutate(async () => {
      const updated = await api.submitProgressReport(id, token)
      if (!mounted.current) return
      setReport((current) => current && { ...current, ...updated })
      setConfirmSubmit(false)
      setSuccess('Đã nộp báo cáo. Nội dung đã được khóa và sẵn sàng để GVHD nhận xét.')
    })
  }

  async function sendFeedback(event: FormEvent) {
    event.preventDefault()
    const token = report?.concurrencyToken
    if (readOnly || (actor !== 'supervisor' && actor !== 'mentor') || !report || !token || !['SUBMITTED', 'REVIEWED'].includes(report.status) || !feedback.trim()) return
    const trimmedFeedback = feedback.trim()
    const payloadText = reviewConclusion === 'NEEDS_EVIDENCE' && !/^\[Yêu cầu bổ sung minh chứng\]/i.test(trimmedFeedback)
      ? `[Yêu cầu bổ sung minh chứng] ${trimmedFeedback}`
      : trimmedFeedback
    await mutate(async () => {
      if (reviewConclusion === 'NEEDS_EVIDENCE') {
        await api.addProgressReportFeedback(id, payloadText, token, 'NEEDS_EVIDENCE')
      } else {
        await api.addProgressReportFeedback(id, payloadText, token)
      }
      if (!mounted.current) return
      setFeedback('')
      setReviewConclusion('REVIEWED_OK')
      setSuccess(
        actor === 'mentor'
          ? 'Đã gửi nhận xét tham vấn của Cố vấn chuyên ngành cho nhóm.'
          : reviewConclusion === 'NEEDS_EVIDENCE'
            ? 'Đã gửi yêu cầu bổ sung minh chứng cho nhóm.'
            : 'Đã gửi phản hồi cho nhóm.',
      )
      setRevision((value) => value + 1)
    })
  }

  const editable = actor === 'student' && (create || report?.status === 'DRAFT')
  const missing = report ? missingSubmissionFields(report) : []
  const isLockedReport = Boolean(report && report.status !== 'DRAFT')
  const canGiveFeedback = Boolean(
    !readOnly
    && (actor === 'supervisor' || actor === 'mentor')
    && report
    && ['SUBMITTED', 'REVIEWED'].includes(report.status),
  )

  const summaryField = readingReportFields[0]
  const pairedFields = readingReportFields.slice(1, 5) // completedWork, inProgressWork, blockers, risks
  const nextActionField = readingReportFields[5] // nextActions

  function appendQuickFeedback(snippet: string) {
    setFeedback((current) => {
      const trimmed = current.trim()
      if (!trimmed) return snippet
      if (trimmed.includes(snippet)) return current
      return `${trimmed}\n${snippet}`
    })
    feedbackInputRef.current?.focus()
  }

  function renderFeedbackSection(compact = false) {
    if (!report) return null
    return (
      <section
        id="report-feedback-section"
        className={`ui-tactile-card report-panel report-feedback${compact ? ' report-feedback--dock' : ''}`}
        aria-labelledby="feedback-title"
      >
        <div className="report-section-heading">
          <div className="report-feedback-title-wrap">
            <span className="report-feedback-icon" aria-hidden="true">
              <span className="material-symbols-outlined text-[18px]">rate_review</span>
            </span>
            <div>
              <h2 id="feedback-title">Phản hồi của GVHD</h2>
              {compact && (
                <p className="report-feedback-sub">
                  {report.status === 'DRAFT'
                    ? 'Bản nháp đang được hoàn thiện · Ghi nhận góp ý trên tệp đính kèm (nếu có).'
                    : report.status === 'REVIEWED'
                      ? canGiveFeedback
                        ? 'Đã gửi nhận xét; bạn có thể bổ sung phản hồi mới bên dưới.'
                        : 'Nội dung đã khóa sau khi nộp · GVHD đã gửi nhận xét bên dưới.'
                      : canGiveFeedback
                        ? 'Báo cáo đang chờ rà soát và phản hồi cho nhóm.'
                        : 'Nội dung đã khóa sau khi nộp · Đang chờ GVHD xem xét và phản hồi.'}
                </p>
              )}
            </div>
          </div>
          <span className="report-feedback-count">{report.feedbacks.length + docAnnotations.length}</span>
        </div>

        {canGiveFeedback && (
          <form className="report-feedback-form" onSubmit={(event) => void sendFeedback(event)}>
            <fieldset className="space-y-2 rounded-lg border border-hairline bg-canvas/70 p-3">
              <legend className="px-1 text-xs font-bold text-ink">Kết luận rà soát *</legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Kết luận rà soát báo cáo">
                <label
                  className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-xs transition-colors ${
                    reviewConclusion === 'REVIEWED_OK'
                      ? 'border-status-success-border bg-status-success-bg text-status-success-text font-semibold'
                      : 'border-hairline bg-card text-ink-soft hover:border-primary/40'
                  }`}
                >
                  <input
                    type="radio"
                    name="report-review-conclusion"
                    value="REVIEWED_OK"
                    checked={reviewConclusion === 'REVIEWED_OK'}
                    disabled={busy}
                    onChange={() => setReviewConclusion('REVIEWED_OK')}
                    className="mt-0.5"
                  />
                  <span>
                    <strong className="block">Xác nhận đã rà soát</strong>
                    <span className="font-normal">Ghi nhận tiến độ tuần và phản hồi hướng dẫn tiếp theo.</span>
                  </span>
                </label>
                <label
                  className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-xs transition-colors ${
                    reviewConclusion === 'NEEDS_EVIDENCE'
                      ? 'border-status-warning-border bg-status-warning-bg text-status-warning-text font-semibold'
                      : 'border-hairline bg-card text-ink-soft hover:border-primary/40'
                  }`}
                >
                  <input
                    type="radio"
                    name="report-review-conclusion"
                    value="NEEDS_EVIDENCE"
                    checked={reviewConclusion === 'NEEDS_EVIDENCE'}
                    disabled={busy}
                    onChange={() => setReviewConclusion('NEEDS_EVIDENCE')}
                    className="mt-0.5"
                  />
                  <span>
                    <strong className="block">Yêu cầu bổ sung minh chứng</strong>
                    <span className="font-normal">Đánh dấu rõ mục thiếu minh chứng để nhóm bổ sung kịp thời.</span>
                  </span>
                </label>
              </div>
            </fieldset>
            <label htmlFor="report-feedback">
              {actor === 'mentor' ? 'Nhận xét tham vấn của Cố vấn chuyên ngành' : 'Phản hồi mới'}
            </label>
            {actor === 'supervisor' && (
              <div className="report-quick-chips" aria-label="Gợi ý nhận xét nhanh">
                {QUICK_SUPERVISOR_FEEDBACKS.map((snippet) => (
                  <button
                    key={snippet}
                    type="button"
                    className="report-quick-chip"
                    disabled={busy}
                    onClick={() => appendQuickFeedback(snippet)}
                  >
                    + {snippet}
                  </button>
                ))}
              </div>
            )}
            <textarea
              ref={feedbackInputRef}
              id="report-feedback"
              required
              rows={compact ? 4 : 5}
              value={feedback}
              disabled={busy}
              onChange={(event) => setFeedback(event.target.value)}
              placeholder={actor === 'mentor'
                ? 'Nhập nhận xét chuyên môn tham vấn cho sinh viên thuộc phạm vi phụ trách…'
                : 'Phản hồi về kết quả, vướng mắc và hướng dẫn bước tiếp theo cho nhóm…'}
            />
            <div className="report-feedback-actions">
              <button className="report-button" disabled={busy || !feedback.trim()} type="submit">
                <span className="material-symbols-outlined text-[17px]" aria-hidden="true">send</span>
                <span>{busy ? 'Đang gửi…' : actor === 'mentor' ? 'Gửi nhận xét tham vấn' : 'Gửi phản hồi'}</span>
              </button>
              {feedback.trim() && (
                <button
                  type="button"
                  className="report-button report-button--secondary report-btn-compact"
                  disabled={busy}
                  onClick={() => setFeedback('')}
                >
                  Xóa nháp
                </button>
              )}
            </div>
          </form>
        )}

        {docAnnotations.length > 0 && (
          <div className="mb-4 space-y-2.5 rounded-xl border border-primary/25 bg-primary-subtle/30 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-primary">
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">border_color</span>
                <span>Góp ý bôi đen trực tiếp trên tệp đính kèm ({docAnnotations.length})</span>
              </div>
              <span className="text-xs text-ink-muted">Nhấn vào từng mục để mở đúng vị trí trên tài liệu</span>
            </div>
            <ul className="space-y-2">
              {docAnnotations.map(ann => {
                const sevText = ann.severity === 'MUST_FIX' ? 'Bắt buộc sửa' : ann.severity === 'CLARIFY' ? 'Cần làm rõ' : 'Đề xuất'
                const sevCls = ann.severity === 'MUST_FIX'
                  ? 'border-status-error-border bg-status-error-bg text-status-error-text'
                  : ann.severity === 'CLARIFY'
                    ? 'border-status-warning-border bg-status-warning-bg text-status-warning-text'
                    : 'border-primary/25 bg-primary-subtle text-primary'
                const stText = ann.status === 'VERIFIED'
                  ? 'GV đã xác nhận'
                  : ann.status === 'RESOLVED_BY_STUDENT'
                    ? 'SV báo đã sửa'
                    : ann.status === 'REOPENED'
                      ? 'Mở lại'
                      : 'Cần sửa'
                const stCls = ann.status === 'VERIFIED'
                  ? 'border-status-success-border bg-status-success-bg text-status-success-text'
                  : ann.status === 'RESOLVED_BY_STUDENT'
                    ? 'border-status-warning-border bg-status-warning-bg text-status-warning-text'
                    : 'border-hairline bg-canvas text-ink-soft'
                return (
                  <li key={ann.id} className="rounded-lg border border-hairline bg-card p-3 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <strong className="text-ink">{ann.fileName}</strong>
                        <span className="rounded border border-hairline bg-canvas px-1.5 py-0.5 font-mono text-xs text-ink-soft">
                          Trang {ann.pageNumber}
                        </span>
                        <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${sevCls}`}>
                          {sevText}
                        </span>
                        <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${stCls}`}>
                          {stText}
                        </span>
                      </div>
                      <IconActionButton
                        icon="open_in_new"
                        label="Mở tệp tại vị trí cần sửa"
                        tone="primary"
                        size="sm"
                        onClick={() => openAnnotatedReportFile(ann.targetId, ann.id)}
                      />
                    </div>
                    {ann.quoteText && (
                      <blockquote className="rounded border-l-2 border-hairline bg-canvas/70 px-2 py-1 italic text-ink-muted line-clamp-2">
                        “{ann.quoteText}”
                      </blockquote>
                    )}
                    <p className="text-sm text-ink whitespace-pre-wrap">{ann.commentBody}</p>
                    <p className="text-xs text-ink-muted">
                      {ann.authorName} · {ann.authorRole === 'PRIMARY' ? 'GVHD Chính' : ann.authorRole === 'DISCIPLINE_MENTOR' ? 'Cố vấn chuyên ngành' : 'Thẩm định Chặng'}
                    </p>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        {(report.feedbacks.length > 0 || docAnnotations.length === 0) && (
          <div className="report-feedback-history">
            <HistoryTimeline
              label="Lịch sử phản hồi"
              emptyLabel="Chưa có phản hồi. Phản hồi của giảng viên sẽ xuất hiện tại đây."
              items={report.feedbacks.map((item) => {
                const normalizedRole = item.supervisorRole?.trim().toUpperCase()
                const action = normalizedRole === 'PRIMARY' ? (
                  <span className="inline-flex items-center rounded-full border border-primary/25 bg-primary-subtle px-2 py-0.5 text-xs font-semibold text-primary">
                    GVHD Chính
                  </span>
                ) : normalizedRole === 'DISCIPLINE_MENTOR' || normalizedRole === 'MENTOR' ? (
                  <span className="inline-flex items-center rounded-full border border-status-warning-border bg-status-warning-bg px-2 py-0.5 text-xs font-semibold text-status-warning-text">
                    {resolveMajorDisplayName(item) ? `Cố vấn ${resolveMajorDisplayName(item)}` : 'Cố vấn chuyên ngành'}
                  </span>
                ) : (
                  'Phản hồi giảng viên'
                )
                return {
                  at: item.createdAt,
                  actor: item.supervisorName,
                  action,
                  note: item.feedbackText,
                }
              })}
            />
          </div>
        )}
      </section>
    )
  }

  return (
    <ReportShell
      title={create ? 'Tạo báo cáo tiến độ' : 'Chi tiết báo cáo'}
      projectTitle={project.title}
      backTo={`${routeBase}/reports`}
      backLabel="Danh sách báo cáo"
      description={
        create
          ? 'Lưu bản nháp để cả nhóm cùng hoàn thiện trước khi nộp cho GVHD.'
          : 'Nội dung báo cáo, minh chứng đính kèm và nhận xét của giảng viên hướng dẫn.'
      }
    >
      {blocker.state === 'blocked' && (
        <div className="report-notice report-notice--error" role="alert">
          <p>Bạn có nội dung chưa lưu. Rời trang sẽ bỏ những thay đổi này.</p>
          <div className="flex flex-wrap gap-3">
            <button className="report-button" onClick={() => blocker.reset()}>
              Ở lại soạn tiếp
            </button>
            <button className="report-button report-button--secondary" onClick={() => blocker.proceed()}>
              Bỏ thay đổi và rời trang
            </button>
          </div>
        </div>
      )}

      {success && <p role="status" className="report-notice report-notice--success">{success}</p>}
      {error && <ReportError message={error} />}

      {loading || (create && executionCapabilities?.status === 'loading') ? (
        <ReportLoading />
      ) : loadError ? (
        <ReportError message={loadError} retry={() => setRevision((value) => value + 1)} />
      ) : create && !canCreate ? (
        <ReportError message={createReportBlockedMessage} />
      ) : (
        <>
          {report && (
            <div className="ui-tactile-card report-detail-strip">
              <div className="report-detail-strip__main">
                <div className="report-detail-strip__head">
                  <h2>
                    {formatReportDate(report.periodStart)} – {formatReportDate(report.periodEnd)}
                  </h2>
                  <span className="ui-code-pill">
                    {reportTypeLabels[report.reportType]}
                  </span>
                  <ReportBadge status={report.status} />
                  {report.isLate === true && <span className="report-late-pill">Nộp trễ hạn</span>}
                </div>
                <div className="report-detail-strip__meta">
                  <p>
                    {report.status === 'DRAFT' ? 'Người tạo' : 'Người nộp'}: {report.submittedByName}
                    {report.dueAt ? ` • Hạn nộp: ${formatReportDate(report.dueAt)}` : ''}
                    {report.submittedAt ? ` • Nộp ngày ${formatReportDate(report.submittedAt)}` : ''}
                  </p>
                  {isLockedReport && (
                    <span className="report-lock-note">
                      <span className="material-symbols-outlined text-[14px]" aria-hidden="true">lock</span>
                      <span>Nội dung đã khóa sau khi nộp</span>
                    </span>
                  )}
                </div>
              </div>
              <div className="report-detail-strip__actions">
                <button
                  type="button"
                  className="report-meta-chip"
                  onClick={() => document.getElementById('report-evidence-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                >
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">attach_file</span>
                  <span>{attachmentCount} tệp minh chứng</span>
                </button>
                {meetingMinutesCount > 0 && (
                  <button
                    type="button"
                    className="report-meta-chip"
                    onClick={() => (document.getElementById('report-meeting-minutes-section') ?? document.getElementById('report-evidence-section'))?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                  >
                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">event_note</span>
                    <span>{meetingMinutesCount} biên bản cuộc họp</span>
                  </button>
                )}
                {(isLockedReport || report.feedbacks.length > 0 || docAnnotations.length > 0) && (
                  <button
                    type="button"
                    className="report-meta-chip"
                    onClick={() => document.getElementById('report-feedback-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                  >
                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">chat_bubble_outline</span>
                    <span>{report.feedbacks.length + docAnnotations.length} phản hồi</span>
                  </button>
                )}
                {canGiveFeedback && (
                  <button
                    type="button"
                    className="report-button report-btn-compact"
                    onClick={() => {
                      document.getElementById('report-feedback-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                      feedbackInputRef.current?.focus()
                    }}
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">rate_review</span>
                    <span>Viết nhận xét</span>
                  </button>
                )}
                {!create && (
                  <IconActionButton
                    icon="refresh"
                    label="Tải lại trạng thái"
                    bordered
                    disabled={busy || hasUnsavedChanges}
                    onClick={() => {
                      setError('')
                      setRevision((value) => value + 1)
                    }}
                  />
                )}
              </div>
            </div>
          )}

          <div className={`grid grid-cols-1 xl:grid-cols-12 gap-5 items-start ${isLockedReport ? 'report-review-layout' : ''}`}>
            <div className={`report-main min-w-0 ${isLockedReport ? 'xl:col-span-7' : 'xl:col-span-8'}`}>
              {report && isLockedReport && (
                <ReportEvidenceBundlePanel
                  report={report}
                  actor={actor}
                  editable={false}
                  disabled={busy}
                  routeBase={routeBase}
                  attachmentCount={report.attachmentCount}
                  onAttachmentsCountChange={handleAttachmentsCountChange}
                  onMeetingMinutesCountChange={handleMeetingMinutesCountChange}
                  onDocumentAnnotationsChange={handleDocumentAnnotationsChange}
                  externalOpenRequest={externalFileOpen}
                />
              )}

              {editable ? (
                <ReportEditor
                  key={`${editorVersion}:${create ? assistant.key : 'existing'}`}
                  projectId={project.id}
                  initialDraft={create ? assistant.draft : undefined}
                  report={report ?? undefined}
                  cycles={cycles}
                  existingReports={existingReports}
                  fieldErrors={serverFieldErrors}
                  busy={busy}
                  onSave={save}
                  onDirtyChange={handleEditorDirty}
                  onDraftStateChange={create ? setDraftProgress : undefined}
                />
              ) : (
                report && (
                  <article className="ui-tactile-card report-panel report-reading">
                    <div className="report-reading-head">
                      <div>
                        <h2>Nội dung báo cáo</h2>
                        <p className="report-reading-sub">
                          Bố cục rà soát nhanh theo nhóm mục: tóm tắt, tiến độ thực hiện, vướng mắc &amp; kế hoạch tiếp theo.
                        </p>
                      </div>
                      <nav className="report-reading-nav" aria-label="Đi nhanh tới mục báo cáo">
                        {readingReportFields.map(({ key }) => {
                          const meta = READING_SECTION_META[key]
                          const flagged = (key === 'blockers' || key === 'risks') && isSubstantiveText(report[key])
                          return (
                            <button
                              key={key}
                              type="button"
                              className={`report-reading-pill${flagged ? ' is-flagged' : ''}`}
                              onClick={() => document.getElementById(`report-sec-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                            >
                              {flagged && <span className="report-reading-dot" aria-hidden="true" />}
                              <span>{meta?.shortLabel ?? key}</span>
                            </button>
                          )
                        })}
                      </nav>
                    </div>

                    {report.weeklyFocusComparison && (
                      <div className="mb-4">
                        <WeeklyFocusComparisonCard
                          comparison={report.weeklyFocusComparison}
                          frozen={report.status !== 'DRAFT'}
                        />
                      </div>
                    )}

                    {summaryField && (
                      <section id={`report-sec-${summaryField.key}`} className="report-reading-summary">
                        <h3>
                          <span className="material-symbols-outlined text-[17px] report-sec-icon--primary" aria-hidden="true">
                            {READING_SECTION_META.summary.icon}
                          </span>
                          <span>{summaryField.label}</span>
                        </h3>
                        <ReportFormattedContent text={report[summaryField.key]} />
                      </section>
                    )}

                    <div className="report-reading-grid">
                      {pairedFields.map(({ key, label }) => {
                        const meta = READING_SECTION_META[key]
                        const hasIssue = (key === 'blockers' || key === 'risks') && isSubstantiveText(report[key])
                        return (
                          <section
                            key={key}
                            id={`report-sec-${key}`}
                            className={`report-reading-card report-reading-card--${meta?.tone ?? 'neutral'}${hasIssue ? ' has-attention' : ''}`}
                          >
                            <h3>
                              <span className={`material-symbols-outlined text-[17px] report-sec-icon--${meta?.tone ?? 'neutral'}`} aria-hidden="true">
                                {meta?.icon ?? 'article'}
                              </span>
                              <span>{label}</span>
                            </h3>
                            <ReportFormattedContent text={report[key]} />
                          </section>
                        )
                      })}
                    </div>

                    {nextActionField && (
                      <section id={`report-sec-${nextActionField.key}`} className="report-reading-card report-reading-card--neutral">
                        <h3>
                          <span className="material-symbols-outlined text-[17px] report-sec-icon--neutral" aria-hidden="true">
                            {READING_SECTION_META.nextActions.icon}
                          </span>
                          <span>{nextActionField.label}</span>
                        </h3>
                        <ReportFormattedContent text={report[nextActionField.key]} />
                      </section>
                    )}

                    {report.plannedWork && (
                      <section id="report-sec-plannedWork" className="report-reading-card report-reading-card--neutral">
                        <h3>
                          <span className="material-symbols-outlined text-[17px] report-sec-icon--neutral" aria-hidden="true">event_note</span>
                          <span>Kế hoạch công việc</span>
                        </h3>
                        <ReportFormattedContent text={report.plannedWork} />
                      </section>
                    )}

                    {report.issuesAndRisks && (
                      <section id="report-sec-issuesAndRisks" className="report-reading-card report-reading-card--neutral report-legacy-field">
                        <h3>
                          <span className="material-symbols-outlined text-[17px] report-sec-icon--neutral" aria-hidden="true">history</span>
                          <span>Khó khăn &amp; rủi ro (Trường cũ)</span>
                        </h3>
                        <ReportFormattedContent text={report.issuesAndRisks} />
                        <small className="report-help">Trường cũ, đã thay bằng Vướng mắc và Rủi ro.</small>
                      </section>
                    )}
                  </article>
                )
              )}

              {report && !isLockedReport && (
                <ReportEvidenceBundlePanel
                  report={report}
                  actor={actor}
                  editable={actor === 'student' && report.status === 'DRAFT'}
                  disabled={busy}
                  routeBase={routeBase}
                  attachmentCount={report.attachmentCount}
                  onAttachmentsCountChange={handleAttachmentsCountChange}
                  onMeetingMinutesCountChange={handleMeetingMinutesCountChange}
                  onDocumentAnnotationsChange={handleDocumentAnnotationsChange}
                  externalOpenRequest={externalFileOpen}
                />
              )}
            </div>

            <aside className={`report-aside min-w-0 ${isLockedReport ? 'xl:col-span-5 report-aside--action' : 'xl:col-span-4'}`}>
              {isLockedReport && report ? (
                <>
                  {renderFeedbackSection(true)}
                  {actor !== 'mentor' && env.aiAdvisoryEnabled && (
                    <ReportAiSummary projectId={project.id} reportId={report.id} />
                  )}
                </>
              ) : (
                <>
                  <section className="ui-tactile-card report-panel report-action-panel">
                    <h2>Trước khi nộp</h2>
                    {create ? (
                      <>
                        <p>Chọn kỳ báo cáo và điền tóm tắt để lưu nháp. Trưởng nhóm nộp sau khi các mục bắt buộc đã hoàn thiện.</p>
                        {(() => {
                          const hasCycle = Boolean(draftProgress?.hasCycle)
                          const fieldChecks = canonicalSubmissionFields.map(({ key, label }) => ({
                            key,
                            label,
                            done: Boolean(draftProgress?.values[key]?.trim()),
                          }))
                          const completedCount = (hasCycle ? 1 : 0) + fieldChecks.filter(item => item.done).length
                          const totalCount = 1 + fieldChecks.length
                          const pct = Math.round((completedCount / totalCount) * 100)
                          return (
                            <div className="report-readiness-box">
                              <div className="report-readiness-head">
                                <span>Tiến độ hoàn thiện</span>
                                <strong>{completedCount}/{totalCount} mục ({pct}%)</strong>
                              </div>
                              <div className="report-readiness-bar" aria-hidden="true">
                                <div style={{ width: `${pct}%` }} />
                              </div>
                              <ul className="report-checklist">
                                <li className={hasCycle ? 'is-done' : ''}>
                                  <span aria-hidden="true">{hasCycle ? '✓' : '○'}</span>
                                  <div>
                                    <strong>Kỳ báo cáo</strong>
                                    {draftProgress?.selectedCycleLabel && <small>{draftProgress.selectedCycleLabel}</small>}
                                  </div>
                                </li>
                                {fieldChecks.map(item => (
                                  <li key={item.key} className={item.done ? 'is-done' : ''}>
                                    <span aria-hidden="true">{item.done ? '✓' : '○'}</span>
                                    <span>{item.label}</span>
                                  </li>
                                ))}
                              </ul>
                              <div className="report-workflow-tip">
                                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">info</span>
                                <p>
                                  <strong>Quy trình 3 bước:</strong> Lưu bản nháp → gom các minh chứng tuần thành 1 tệp (.zip) hoặc tải tệp đính kèm → Trưởng nhóm bấm <strong>Nộp cho GVHD</strong>.
                                </p>
                              </div>
                            </div>
                          )
                        })()}
                      </>
                    ) : report?.status === 'DRAFT' ? (
                      <>
                        <p>
                          {actor === 'supervisor'
                            ? 'Nhóm đang soạn nội dung. Bạn có thể nhận xét sau khi trưởng nhóm nộp báo cáo.'
                            : 'Thành viên nhóm có thể sửa bản nháp. Chỉ trưởng nhóm được nộp báo cáo.'}
                        </p>
                        <ul className="report-checklist">
                          {canonicalSubmissionFields.map(({ key, label }) => (
                            <li key={key} className={report[key]?.trim() ? 'is-done' : ''}>
                              <span aria-hidden="true">{report[key]?.trim() ? '✓' : '○'}</span>
                              {label}
                            </li>
                          ))}
                          <li className={attachmentCount > 0 ? 'is-done' : ''}>
                            <span aria-hidden="true">{attachmentCount > 0 ? '✓' : '○'}</span>
                            <span>
                              {attachmentCount > 0
                                ? `Tệp minh chứng đính kèm (${attachmentCount} tệp)`
                                : 'Tệp minh chứng tuần (chưa đính kèm)'}
                            </span>
                          </li>
                          {meetingMinutesCount > 0 && (
                            <li className="is-done">
                              <span aria-hidden="true">✓</span>
                              <span>Biên bản cuộc họp trong kỳ ({meetingMinutesCount} biên bản — tự động gửi kèm GVHD)</span>
                            </li>
                          )}
                        </ul>
                        {actor === 'student' && (
                          <button
                            type="button"
                            className="report-evidence-jump-btn"
                            onClick={() => document.getElementById('report-evidence-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                          >
                            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">folder_zip</span>
                            <span>{attachmentCount > 0 ? 'Xem / cập nhật gói minh chứng' : 'Gom minh chứng tuần thành 1 tệp ↓'}</span>
                          </button>
                        )}
                        {actor === 'student' && !canManageStructure && (
                          <div className="report-workflow-tip">
                            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">person</span>
                            <p>
                              Bạn đang là thành viên nhóm: hãy hoàn thiện nội dung, gom tệp minh chứng tuần và bấm <strong>Lưu thay đổi</strong>; sau đó <strong>Trưởng nhóm</strong> sẽ bấm nộp cho GVHD.
                            </p>
                          </div>
                        )}
                        {actor === 'student' && canManageStructure && (
                          <>
                            {!report.progressReportPeriodId && <p className="report-validation">Bản nháp chưa gắn kỳ báo cáo. Chọn kỳ phù hợp trong biểu mẫu rồi lưu thay đổi trước khi nộp.</p>}
                            {dirty && <p className="report-validation">Lưu thay đổi trước khi nộp.</p>}
                            {!dirty && missing.length > 0 && <p className="report-help">Còn thiếu: {missing.join(', ')}.</p>}
                            {confirmSubmit ? (
                              <div className="report-confirm" role="group" aria-label="Xác nhận nộp báo cáo">
                                <p>
                                  {attachmentCount > 0 && meetingMinutesCount > 0
                                    ? `Báo cáo sẽ được nộp kèm ${attachmentCount} tệp minh chứng và ${meetingMinutesCount} biên bản cuộc họp trong kỳ. Sau khi nộp, cả nhóm không thể sửa nội dung hay tệp đính kèm.`
                                    : attachmentCount > 0
                                      ? `Báo cáo sẽ được nộp kèm ${attachmentCount} tệp minh chứng. Sau khi nộp, cả nhóm không thể sửa nội dung hay tệp đính kèm.`
                                      : meetingMinutesCount > 0
                                        ? `Hệ thống sẽ tự động đính kèm ${meetingMinutesCount} biên bản cuộc họp trong kỳ khi nộp cho GVHD. Sau khi nộp, cả nhóm không thể sửa nội dung hay bổ sung tệp. Bạn xác nhận nộp?`
                                        : 'Lưu ý: Báo cáo chưa có tệp minh chứng đính kèm. Sau khi nộp, cả nhóm không thể sửa nội dung hay bổ sung tệp. Bạn vẫn muốn nộp?'}
                                </p>
                                <button className="report-button" disabled={busy} onClick={() => void submit()}>
                                  {busy ? 'Đang nộp…' : 'Xác nhận nộp'}
                                </button>
                                <button
                                  className="report-button report-button--secondary"
                                  disabled={busy}
                                  onClick={() => setConfirmSubmit(false)}
                                >
                                  Quay lại kiểm tra
                                </button>
                              </div>
                            ) : (
                              <button
                                className="report-button"
                                disabled={busy || dirty || missing.length > 0 || !report.progressReportPeriodId}
                                onClick={() => setConfirmSubmit(true)}
                              >
                                Nộp cho GVHD
                              </button>
                            )}
                          </>
                        )}
                      </>
                    ) : null}
                  </section>
                  {report && (report.feedbacks.length > 0 || docAnnotations.length > 0) && renderFeedbackSection(true)}
                  {report && actor !== 'mentor' && env.aiAdvisoryEnabled && (
                    <ReportAiSummary projectId={project.id} reportId={report.id} />
                  )}
                </>
              )}
            </aside>
          </div>
        </>
      )}
    </ReportShell>
  )
}
