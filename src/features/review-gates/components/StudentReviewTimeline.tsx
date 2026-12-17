import { Table, TableHead } from '../../../components/ui/Table'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { FilterToolbar } from '../../../components/ui/FilterToolbar'
import { listStageReviewSessions, type StageReviewSessionDto } from '../../../services/api/stage-reviews.api'
import { formatSessionRoleShort } from '../api/online-gate-schedule-api'
import type { DefenseReadinessSummary, GateStatus, StudentGateRequirement, StudentReviewTimelineDto } from '../types/review-gates.types'
import { ReviewSubmissionModal, type ReviewSubmissionPayload } from './ReviewSubmissionModal'
import { EvidenceDownloadButton } from './EvidenceDownloadButton'
import { DefenseReadinessChecker } from './DefenseReadinessChecker'
import { ProjectChecklistPanel } from './ProjectChecklistPanel'
import { Modal } from '../../../components/ui/Modal'
import { evidenceArtifactLabel } from '../utils/evidence-link'
import { gateStatusLabels, requirementTypeLabel } from '../utils/review-gate-labels'
import { displayLabel } from '../../../components/ui/display-label'
import { dateTimeLabel } from '../../execution/execution-utils'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import { downloadDepartmentDocument } from '../../department-documents/department-documents-api'

function toSafeExternalUrl(raw?: string | null): string | null {
  const trimmed = raw?.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString()
  } catch {
    return null
  }
  return null
}

function formatWindowMoment(raw?: string | null): string {
  const trimmed = raw?.trim()
  if (!trimmed) return ''
  if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) return dateTimeLabel(trimmed)
  return trimmed
}

function formatGateWindow(start?: string | null, end?: string | null): string {
  const s = formatWindowMoment(start)
  const e = formatWindowMoment(end)
  if (s && e) return `${s} – ${e}`
  if (e) return `Hạn: ${e}`
  if (s) return `Từ ${s}`
  return 'Theo tiến độ học kỳ'
}

function formatRequirementCode(code: string): string {
  if (/^INDIV_\d+$/i.test(code)) return 'Minh chứng cá nhân'
  return code
}

function formatSubmitter(submittedBy?: string | null, submittedByName?: string | null): string {
  if (submittedByName?.trim()) return submittedByName.trim()
  if (!submittedBy?.trim()) return 'Thành viên nhóm'
  if (/^\d+$/.test(submittedBy.trim())) return 'Thành viên nhóm'
  return submittedBy.trim()
}

function formatPct(value: number): string {
  return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(value)}%`
}

function defenseReadinessLabel(status?: string | null, isReady?: boolean | null): string {
  if (isReady === false) return 'Chưa đủ điều kiện'
  if (isReady === true) return 'Đủ điều kiện (dự kiến)'
  const normalized = status?.trim().toUpperCase()
  if (normalized === 'READY' || normalized === 'ELIGIBLE' || normalized === 'PASSED') return 'Đủ điều kiện (dự kiến)'
  if (normalized === 'BLOCKED' || normalized === 'NOT_READY' || normalized === 'INELIGIBLE') return 'Chưa đủ điều kiện'
  return 'Chưa đánh giá'
}

export function canUploadGateRequirement(
  req: StudentGateRequirement,
  ctx: {
    isAuthenticated: boolean
    isLeader: boolean
    currentUserId?: number | null
    currentUserMajorId?: number | null
    gateStatus?: GateStatus
    isCurrentGate?: boolean
  },
): { allowed: boolean; reason: string | null } {
  if (!ctx.isAuthenticated) {
    return { allowed: false, reason: 'Chưa đăng nhập' }
  }
  if (ctx.gateStatus === 'PASSED' || ctx.gateStatus === 'FAILED') {
    return { allowed: false, reason: 'Chặng đã khóa bất biến' }
  }
  if (ctx.gateStatus === 'LOCKED' || ctx.isCurrentGate === false) {
    return { allowed: false, reason: 'Chặng chưa mở hoặc đã qua đợt' }
  }
  if (req.scope === 'INDIVIDUAL') {
    if (ctx.isLeader) return { allowed: true, reason: null }
    if (ctx.currentUserId != null && req.targetStudentId != null && Number(req.targetStudentId) === Number(ctx.currentUserId)) {
      return { allowed: true, reason: null }
    }
    return { allowed: false, reason: 'Do sinh viên đích hoặc Trưởng nhóm tải lên' }
  }
  if (req.scope === 'MAJOR_SPECIFIC') {
    if (ctx.isLeader) return { allowed: true, reason: null }
    if (req.majorId != null && ctx.currentUserMajorId != null && Number(req.majorId) === Number(ctx.currentUserMajorId)) {
      return { allowed: true, reason: null }
    }
    return { allowed: false, reason: 'Chỉ SV cùng chuyên ngành hoặc Trưởng nhóm' }
  }
  if (ctx.isLeader) return { allowed: true, reason: null }
  return { allowed: false, reason: 'Chỉ Trưởng nhóm' }
}

interface StudentReviewTimelineProps {
  timeline: StudentReviewTimelineDto
  isLeader: boolean
  isAuthenticated?: boolean
  viewerRole?: 'student' | 'lecturer' | 'staff'
  currentUserId?: number | null
  currentUserMajorId?: number | null
  onToggleRole?: () => void
  onSubmitRevision: (gateCode: string, requirementId: string, payload: ReviewSubmissionPayload) => Promise<void>
  onSubmitForReview?: (gateCode: string) => Promise<void>
  readiness?: DefenseReadinessSummary | null
  onReload?: () => Promise<void>
  selectedGateCode?: string
  onSelectedGateChange?: (gateCode: string) => void
  flmUrl?: string | null
  aside?: ReactNode
}

export function StudentReviewTimeline({
  timeline,
  isLeader,
  isAuthenticated = true,
  viewerRole = 'student',
  currentUserId = null,
  currentUserMajorId = null,
  onToggleRole,
  onSubmitRevision,
  onSubmitForReview,
  readiness,
  onReload,
  selectedGateCode: controlledGateCode,
  onSelectedGateChange,
  flmUrl,
  aside,
}: StudentReviewTimelineProps) {
  const isOversightViewer = viewerRole === 'staff' || viewerRole === 'lecturer'
  const [uncontrolledGateCode, setUncontrolledGateCode] = useState(timeline.currentGateCode || timeline.gates[0]?.code)
  const selectedGateCode = controlledGateCode && timeline.gates.some(g => g.code === controlledGateCode)
    ? controlledGateCode
    : (uncontrolledGateCode && timeline.gates.some(g => g.code === uncontrolledGateCode)
      ? uncontrolledGateCode
      : (timeline.currentGateCode || timeline.gates[0]?.code))
  const selectGate = (code: string) => {
    setUncontrolledGateCode(code)
    onSelectedGateChange?.(code)
  }
  const [activeReqForSubmission, setActiveReqForSubmission] = useState<StudentGateRequirement | null>(null)
  const [showDefenseModal, setShowDefenseModal] = useState(false)
  const [submittingGate, setSubmittingGate] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'requirements' | 'feedback' | 'revisions'>('requirements')
  const [reqSearch, setReqSearch] = useState('')
  const [reqFilter, setReqFilter] = useState<'ALL' | 'MANDATORY' | 'ACTION_NEEDED' | 'ACCEPTED'>('ALL')
  const [downloadingTemplateId, setDownloadingTemplateId] = useState<number | null>(null)
  const [templateDownloadError, setTemplateDownloadError] = useState<string | null>(null)
  const [stageReviewSessions, setStageReviewSessions] = useState<StageReviewSessionDto[]>([])
  const [stageScheduleError, setStageScheduleError] = useState<string | null>(null)
  const [stageScheduleRetryKey, setStageScheduleRetryKey] = useState(0)
  const numericProjectId = Number(timeline.projectId)

  useEffect(() => {
    if (!Number.isInteger(numericProjectId) || numericProjectId <= 0 || typeof listStageReviewSessions !== 'function') {
      setStageReviewSessions([])
      setStageScheduleError(null)
      return
    }
    const controller = new AbortController()
    setStageScheduleError(null)
    void Promise.resolve(listStageReviewSessions(numericProjectId, controller.signal))
      .then((sessions) => {
        if (!controller.signal.aborted && Array.isArray(sessions)) {
          setStageReviewSessions(sessions)
        }
      })
      .catch((reason) => {
        if (!controller.signal.aborted) {
          setStageReviewSessions([])
          setStageScheduleError(
            humanizeHttpError(reason, 'Chưa tải được lịch phiên đánh giá Chặng đã công bố. Vui lòng thử tải lại.'),
          )
        }
      })
    return () => controller.abort()
  }, [numericProjectId, stageScheduleRetryKey])

  const handleDownloadTemplateDoc = async (docId: number, fallbackFileName?: string | null) => {
    setDownloadingTemplateId(docId)
    setTemplateDownloadError(null)
    try {
      const blob = await downloadDepartmentDocument(docId)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = fallbackFileName || `bieu-mau-${docId}`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (reason) {
      setTemplateDownloadError(humanizeHttpError(reason, 'Không thể tải biểu mẫu chuẩn của Khoa.'))
    } finally {
      setDownloadingTemplateId(null)
    }
  }

  const selectedGate = timeline.gates.find((g) => g.code === selectedGateCode) || timeline.gates[0]
  const publishedStageSessions = useMemo(() => {
    if (!selectedGate) return []
    const targetCode = selectedGate.code.trim().toUpperCase()
    const targetGateInstanceId = Number(selectedGate.gateInstanceId)
    return stageReviewSessions.filter((session) => {
      const normalizedStatus = session.status?.trim().toUpperCase() ?? ''
      const isActivePublished = normalizedStatus
        ? (normalizedStatus === 'PUBLISHED' || normalizedStatus === 'COMPLETED')
        : Boolean(session.publishedAt)
      if (!isActivePublished) return false
      if (Number.isInteger(targetGateInstanceId) && targetGateInstanceId > 0 && session.gateInstanceId === targetGateInstanceId) {
        return true
      }
      return session.gateCode?.trim().toUpperCase() === targetCode
    })
  }, [stageReviewSessions, selectedGate])

  const filteredRequirements = useMemo(() => {
    const list = selectedGate?.requirements ?? []
    const needle = reqSearch.trim().toLowerCase()
    return list.filter((req) => {
      if (reqFilter === 'MANDATORY' && !req.isMandatory) return false
      if (reqFilter === 'ACTION_NEEDED' && !['PENDING', 'REJECTED', 'QUARANTINED'].includes(req.verificationStatus)) return false
      if (reqFilter === 'ACCEPTED' && req.verificationStatus !== 'ACCEPTED') return false
      if (!needle) return true
      return (
        req.title.toLowerCase().includes(needle) ||
        req.code.toLowerCase().includes(needle) ||
        (req.latestArtifact?.filename ?? '').toLowerCase().includes(needle)
      )
    })
  }, [selectedGate, reqFilter, reqSearch])

  const submissionRequirement = selectedGate?.requirements.find(req => req.id === activeReqForSubmission?.id) ?? null
  const completedGatesCount = timeline.gates.filter((g) => g.status === 'PASSED').length
  const totalGatesCount = timeline.gates.length
  const gateFeedbacks = (timeline.supervisorFeedbacks ?? []).filter(item => item.gateCode === selectedGate?.code)
  const revisionItems = (selectedGate?.requirements ?? []).filter(
    req => req.verificationStatus === 'REJECTED'
      || req.verificationStatus === 'QUARANTINED'
      || (req.verificationStatus !== 'ACCEPTED' && Boolean(req.reviewerFeedback)),
  )

  const gateGridCols = totalGatesCount <= 1
    ? 'grid-cols-1'
    : totalGatesCount === 2
      ? 'grid-cols-1 sm:grid-cols-2'
      : totalGatesCount === 3
        ? 'grid-cols-1 sm:grid-cols-3'
        : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'

  const academicProgress = timeline.academicProgress
  const isDefenseReady = readiness?.isReady ?? timeline.isDefenseReady
  const isGateLocked = selectedGate?.status === 'PASSED' || selectedGate?.status === 'FAILED'
  const isCurrentGate = Boolean(selectedGate && selectedGate.code === timeline.currentGateCode)
  const isGateFrozenInReview = Boolean(
    selectedGate?.status === 'IN_REVIEW' && (
      Boolean(selectedGate.latestPackageId)
      || (selectedGate.latestRoundNumber ?? 0) > 0
      || !timeline.capabilities.canSubmitPackage
    ),
  )
  const submittedRound = selectedGate?.latestRoundNumber ?? (selectedGate?.latestPackageId ? 1 : null)
  const mandatoryReqs = (selectedGate?.requirements ?? []).filter(req => req.isMandatory)
  const acceptedMandatoryCount = mandatoryReqs.filter(req => req.verificationStatus === 'ACCEPTED').length

  const visibleBlockingReasons = useMemo(() => {
    if (!selectedGate) return []
    const statusByCode = new Map<string, string>()
    for (const req of selectedGate.requirements) {
      statusByCode.set(req.code, req.verificationStatus)
    }
    return selectedGate.blockingReasons.filter((br) => {
      if (
        selectedGate.status === 'IN_REVIEW'
        && br.code === 'EVIDENCE_REQUIRED'
        && br.requirementCode
        && statusByCode.get(br.requirementCode) === 'SUBMITTED'
      ) {
        return false
      }
      return true
    })
  }, [selectedGate])

  const isOnlyMissingDraftChecklist = Boolean(
    selectedGate?.status === 'PLANNED'
    && visibleBlockingReasons.length > 0
    && visibleBlockingReasons.every((br) => br.code === 'EVIDENCE_MISSING'),
  )
  const canSubmitSelectedGate = Boolean(
    isAuthenticated && isLeader && selectedGate
    && isCurrentGate && selectedGate.status !== 'LOCKED' && !isGateLocked && !isGateFrozenInReview
    && (selectedGate.status === 'REVISION_REQUIRED' ? timeline.capabilities.canSubmitRevision : timeline.capabilities.canSubmitPackage),
  )

  const safeFlmUrl = toSafeExternalUrl(flmUrl)

  const getStatusBadge = (status: GateStatus) => {
    switch (status) {
      case 'PASSED':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-status-success-bg px-2 py-0.5 text-xs font-bold text-status-success-text border border-status-success-border">
            <span className="material-symbols-outlined text-[13px]" aria-hidden="true">check_circle</span>
            Đã đạt
          </span>
        )
      case 'FAILED':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-status-error-bg px-2 py-0.5 text-xs font-bold text-status-error-text border border-status-error-border">
            <span className="material-symbols-outlined text-[13px]" aria-hidden="true">cancel</span>
            Không đạt
          </span>
        )
      case 'REVISION_REQUIRED':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-status-error-bg px-2 py-0.5 text-xs font-bold text-status-error-text border border-status-error-border">
            <span className="material-symbols-outlined text-[13px]" aria-hidden="true">priority_high</span>
            Cần chỉnh sửa
          </span>
        )
      case 'IN_REVIEW':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-primary-subtle px-2 py-0.5 text-xs font-bold text-primary border border-primary/20">
            <span className="material-symbols-outlined text-[13px]" aria-hidden="true">schedule</span>
            Đang thẩm định
          </span>
        )
      case 'PLANNED':
        return <span className="rounded-full bg-canvas px-2 py-0.5 text-xs font-semibold text-ink-muted border border-hairline">Kế hoạch</span>
      default:
        return <span className="rounded-full bg-canvas px-2 py-0.5 text-xs font-semibold text-ink-muted border border-hairline">{gateStatusLabels[status] ?? 'Chưa xác định'}</span>
    }
  }

  const getVerificationBadge = (status: string, gateStatus?: GateStatus) => {
    switch (status) {
      case 'ACCEPTED':
        return <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-status-success-bg px-2 py-0.5 text-xs font-semibold text-status-success-text border border-status-success-border">Chấp thuận</span>
      case 'REJECTED':
        return <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-status-error-bg px-2 py-0.5 text-xs font-semibold text-status-error-text border border-status-error-border">Cần nộp lại</span>
      case 'QUARANTINED':
        return <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-status-error-bg px-2 py-0.5 text-xs font-semibold text-status-error-text border border-status-error-border">Cách ly bảo mật</span>
      case 'WAIVED_WITHDRAWN':
        return <span className="inline-flex items-center whitespace-nowrap rounded-md bg-canvas px-2 py-0.5 text-xs font-medium text-ink-muted border border-hairline">Miễn nộp (SV đã rút)</span>
      case 'SUBMITTED':
        if (gateStatus === 'PLANNED') {
          return <span className="inline-flex items-center whitespace-nowrap rounded-md bg-status-warning-bg px-2 py-0.5 text-xs font-semibold text-status-warning-text border border-status-warning-border">Bản nháp (chưa gửi)</span>
        }
        return <span className="inline-flex items-center whitespace-nowrap rounded-md bg-primary-subtle px-2 py-0.5 text-xs font-semibold text-primary border border-primary/20">Đã nộp (chờ duyệt)</span>
      default:
        return <span className="inline-flex items-center whitespace-nowrap rounded-md bg-canvas px-2 py-0.5 text-xs font-medium text-ink-muted border border-hairline">Chưa nộp</span>
    }
  }

  const roleLabel = viewerRole === 'staff'
    ? 'Khoa / Bộ môn'
    : viewerRole === 'lecturer'
      ? 'Giảng viên hướng dẫn'
      : isLeader
        ? 'Trưởng nhóm'
        : isAuthenticated
          ? 'Thành viên nhóm'
          : 'Chưa xác thực'

  return (
    <div className="review-gates-surface min-w-0 space-y-3.5">
      {/* ONE Compact ~48px Single-Line Context Strip replacing 5 stacked cards */}
      <div className="ws-stage-context">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <h2 className="ws-h2 truncate">{timeline.projectName}</h2>
          {timeline.effectivePolicyVersion && (
            <span className="ws-page-header__pill border-status-success-border bg-status-success-bg text-status-success-text">
              Chính sách: v{timeline.effectivePolicyVersion} (Đã ban hành)
            </span>
          )}
          <span className="ws-page-header__pill">
            {timeline.projectMode === 'SINGLE_MAJOR' ? 'Đơn ngành' : 'Liên ngành'}
          </span>
          <span className="ws-page-header__pill">
            Vai trò: <strong className={isLeader || viewerRole === 'staff' ? 'text-primary' : 'text-ink'}>{roleLabel}</strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs tabular-nums">
          <span className="ws-page-header__pill" title="Tiến độ học vụ (chặng đã đạt)">
            Học vụ: <strong className="text-ink">{academicProgress != null ? formatPct(academicProgress) : '—'}</strong> ({completedGatesCount}/{totalGatesCount})
          </span>
          {timeline.taskProgress != null && (
            <span className="ws-page-header__pill" title="Tiến độ công việc (khác với học vụ)">
              Công việc: <strong className="text-ink">{formatPct(timeline.taskProgress)}</strong>
            </span>
          )}
          <button
            type="button"
            onClick={() => setShowDefenseModal(true)}
            className={`inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
              isDefenseReady === true
                ? 'border-status-success-border bg-status-success-bg text-status-success-text'
                : isDefenseReady === false
                  ? 'border-status-warning-border bg-status-warning-bg text-status-warning-text'
                  : 'border-hairline bg-canvas text-ink-soft hover:border-primary hover:text-primary'
            }`}
            title="Xem chi tiết điều kiện bảo vệ"
          >
            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">gavel</span>
            <span>{defenseReadinessLabel(timeline.defenseReadinessStatus, isDefenseReady)}</span>
          </button>
          {safeFlmUrl && (
            <a
              href={safeFlmUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-hairline bg-card px-2.5 text-xs font-semibold text-primary hover:border-primary hover:bg-primary-subtle"
              title="Mở tài liệu hướng dẫn trên cổng FLM"
            >
              <span>Mở FLM</span>
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">open_in_new</span>
            </a>
          )}
          {onToggleRole && (
            <button
              type="button"
              onClick={onToggleRole}
              className="ws-icon-btn ws-icon-btn--bordered"
              aria-label="Đổi vai trò kiểm thử"
              title="Đổi vai trò kiểm thử (Trưởng nhóm / Thành viên)"
            >
              <span className="material-symbols-outlined" aria-hidden="true">swap_horiz</span>
            </button>
          )}
        </div>
      </div>

      {/* Compact single-line permission notice only when restricted */}
      {!isAuthenticated ? (
        <p className="ws-inline-notice border border-hairline bg-canvas text-ink-soft">
          <span>
            <strong className="text-ink">Thông báo phân quyền:</strong> Chưa phát hiện phiên làm việc sinh viên hợp lệ. Quyền nộp hồ sơ chỉ dành cho sinh viên thuộc nhóm đồ án.
          </span>
        </p>
      ) : viewerRole === 'student' && !isLeader ? (
        <p className="ws-inline-notice border border-status-warning-border bg-status-warning-bg text-status-warning-text">
          <span className="inline-flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">info</span>
            <span>Thành viên nhóm có thể xem tiến trình và nộp minh chứng cá nhân/ngành. Trưởng nhóm phụ trách gửi hồ sơ Chặng chính thức.</span>
          </span>
        </p>
      ) : null}

      {/* G1 / G2 / G3 Selector Cards — IMMEDIATELY ABOVE THE FOLD */}
      <div className={`grid items-stretch gap-2.5 ${gateGridCols}`} aria-label="Danh sách các Chặng đánh giá">
        {timeline.gates.map((gate) => {
          const isSelected = gate.code === selectedGateCode
          return (
            <button
              key={gate.gateInstanceId}
              type="button"
              aria-pressed={isSelected}
              onClick={() => selectGate(gate.code)}
              className={`flex h-full flex-col rounded-xl border p-3.5 text-left transition-colors duration-150 ${
                isSelected
                  ? 'border-primary bg-primary-subtle/50'
                  : 'border-hairline bg-card hover:bg-canvas/70'
              }`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-ink-muted font-mono">
                  <span>{gate.code}</span>
                  {gate.code === timeline.currentGateCode && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-primary-subtle px-2 py-0.5 font-sans text-xs font-semibold text-primary">
                      <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
                      <span>Mốc hiện tại</span>
                    </span>
                  )}
                </span>
                {getStatusBadge(gate.status)}
              </div>
              <h3 className="mt-1.5 text-sm font-bold text-ink line-clamp-1">{gate.title}</h3>
              <div className="mt-auto flex w-full items-center justify-between gap-2 pt-2 text-xs text-ink-muted tabular-nums">
                <span className="truncate">{formatGateWindow(gate.windowStart, gate.windowEnd)}</span>
                {gate.reviewEligibility === 'BLOCKED' && (
                  <span className="shrink-0 font-semibold text-status-error-text">
                    {gate.status === 'REVISION_REQUIRED' ? 'Chờ bản sửa' : 'Bị chặn'}
                  </span>
                )}
              </div>
            </button>
          )
        })}
      </div>

      {/* Compact inline interdisciplinary branch strip (zero V4 weight %) */}
      {timeline.projectMode === 'INTERDISCIPLINARY' && timeline.disciplineProgress && timeline.disciplineProgress.length > 0 && (
        <div className="ws-inline-notice border border-hairline bg-card">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-semibold text-ink">Phân nhánh liên ngành:</span>
            {timeline.disciplineProgress.map((branch) => (
              <span key={branch.scope} className="ws-page-header__pill">
                <span>{branch.name}:</span>
                <strong className="text-ink">{branch.progress != null ? `${branch.progress}%` : 'Đang cập nhật'}</strong>
              </span>
            ))}
          </div>
          <span className="text-xs text-ink-muted">Chặng liên ngành chỉ đạt khi các chuyên ngành bắt buộc đều đạt.</span>
        </div>
      )}

      {/* Master-Detail Workspace: Left = Evidence + Sessions + Checklist · Right = Pinned Feedback + Aside (AI Preflight + Blueprint) */}
      <div className={aside || (selectedGate && (gateFeedbacks.length > 0 || (selectedGate.reviewerFeedbacks?.length ?? 0) > 0)) ? 'ws-stage-master-detail' : 'min-w-0'}>
        <div className="min-w-0 space-y-3.5">
          {selectedGate && (
            <section className="ws-section-flat" aria-label={`Chi tiết ${selectedGate.code}`}>
              <div className="ws-section-flat__head">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="ws-page-header__pill font-mono border-primary/25 bg-primary-subtle text-primary">
                    {selectedGate.code}
                  </span>
                  <h3 className="ws-section-flat__title truncate">{selectedGate.title}</h3>
                  {getStatusBadge(selectedGate.status)}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted tabular-nums">
                  <span>{formatGateWindow(selectedGate.windowStart, selectedGate.windowEnd)}</span>
                  <span aria-hidden="true">·</span>
                  <strong
                    className={
                      selectedGate.status === 'PASSED' || isGateFrozenInReview
                        ? 'text-status-success-text'
                        : selectedGate.status === 'REVISION_REQUIRED' && canSubmitSelectedGate
                          ? 'text-status-warning-text'
                          : selectedGate.reviewEligibility === 'BLOCKED'
                            ? 'text-status-error-text'
                            : 'text-status-success-text'
                    }
                  >
                    {selectedGate.status === 'PASSED'
                      ? 'Đã hoàn tất'
                      : isGateFrozenInReview
                        ? 'Đã nộp · Chờ thẩm định'
                        : selectedGate.status === 'REVISION_REQUIRED' && canSubmitSelectedGate
                          ? 'Được nộp bản sửa'
                          : selectedGate.reviewEligibility === 'BLOCKED'
                            ? 'Đang bị chặn'
                            : 'Sẵn sàng'}
                  </strong>
                </div>
              </div>

              <div className="ws-section-flat__body space-y-3.5">
                {selectedGate.objective && (
                  <p className="m-0 text-xs text-ink-muted">{selectedGate.objective}</p>
                )}

                {/* Stage Review Session load failure with independent retry */}
                {stageScheduleError && (
                  <div
                    role="status"
                    className="ws-inline-notice border border-status-warning-border bg-status-warning-bg text-status-warning-text"
                  >
                    <span>{stageScheduleError}</span>
                    <button
                      type="button"
                      onClick={() => setStageScheduleRetryKey((v) => v + 1)}
                      className="min-h-8 shrink-0 rounded-lg border border-status-warning-border bg-card px-3 py-1 font-semibold text-ink hover:bg-canvas"
                    >
                      Thử tải lại lịch
                    </button>
                  </div>
                )}

                {/* Published Stage Review Sessions (T08 schedule + external meetingUrl) */}
                {publishedStageSessions.length > 0 && (
                  <div className="space-y-2" aria-label="Lịch phiên đánh giá Chặng đã công bố">
                    {publishedStageSessions.map((session) => {
                      const isOnline = session.mode?.trim().toUpperCase() === 'ONLINE'
                      const safeMeetingUrl = toSafeExternalUrl(session.meetingUrl)
                      return (
                        <div
                          key={session.id}
                          className="rounded-lg border border-primary/25 bg-primary-subtle/50 p-3 text-xs space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 font-bold text-primary">
                              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                                {isOnline ? 'videocam' : 'meeting_room'}
                              </span>
                              <span>
                                {isOnline
                                  ? `Lịch đánh giá Chặng trực tuyến · ${session.gateCode}`
                                  : `Lịch đánh giá Chặng trực tiếp · ${session.gateCode}`}
                                {session.roomCode ? ` (Phòng ${session.roomCode})` : ''}
                              </span>
                            </div>
                            <span className="ws-page-header__pill border-primary/20 bg-card text-primary">
                              {dateTimeLabel(session.scheduledStartAt)} → {dateTimeLabel(session.scheduledEndAt)}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-ink-soft">
                              Hình thức: <strong className="text-ink">{isOnline ? 'Trực tuyến (Online)' : 'Trực tiếp (Offline)'}</strong>
                              {session.roomCode ? <> · Phòng: <strong className="text-ink">{session.roomCode}</strong></> : null}
                            </span>
                            {safeMeetingUrl && (
                              <a
                                href={safeMeetingUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-white transition-colors hover:bg-primary-hover"
                              >
                                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">open_in_new</span>
                                <span>Mở liên kết họp trực tuyến</span>
                              </a>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}

                {/* Scheduled Online / Offline Review Gate Session Card */}
                {selectedGate.scheduledSession && (
                  <div className="rounded-lg border border-primary/25 bg-primary-subtle/50 p-3 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-bold text-primary">
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                          {selectedGate.scheduledSession.mode === 'ONLINE' ? 'videocam' : 'meeting_room'}
                        </span>
                        <span>
                          {selectedGate.scheduledSession.mode === 'ONLINE'
                            ? `Lịch họp thẩm định trực tuyến · ${selectedGate.code}`
                            : `Lịch thẩm định trực tiếp · ${selectedGate.code}${selectedGate.scheduledSession.roomCode ? ` (Phòng ${selectedGate.scheduledSession.roomCode})` : ''}`}
                        </span>
                      </div>
                      <span className="ws-page-header__pill border-primary/20 bg-card text-primary">
                        {dateTimeLabel(selectedGate.scheduledSession.scheduledStartAt)} → {dateTimeLabel(selectedGate.scheduledSession.scheduledEndAt)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-ink-soft">
                        {selectedGate.scheduledSession.reviewers.length > 0 && (
                          <span>
                            Hội đồng phản biện:{' '}
                            <strong className="text-ink">
                              {selectedGate.scheduledSession.reviewers
                                .map(r => `${r.fullName} (${formatSessionRoleShort(r.sessionRole)})`)
                                .join(' · ')}
                            </strong>
                          </span>
                        )}
                      </div>
                      {selectedGate.scheduledSession.mode === 'ONLINE' && selectedGate.scheduledSession.meetingId && (() => {
                        const mid = selectedGate.scheduledSession.meetingId
                        const meetingBase = viewerRole === 'student'
                          ? `/project/meetings/${mid}`
                          : viewerRole === 'lecturer'
                            ? `/supervisor/projects/${timeline.projectId}/meetings/${mid}`
                            : `/review/projects/${timeline.projectId}/meetings/${mid}`
                        return (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Link
                              to={`${meetingBase}/video`}
                              className="inline-flex h-8 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-semibold text-white hover:bg-primary-hover"
                            >
                              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">videocam</span>
                              <span>Vào phòng họp Online</span>
                            </Link>
                            <Link
                              to={meetingBase}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-hairline bg-card px-2.5 text-xs font-semibold text-ink hover:bg-canvas"
                            >
                              Chi tiết
                            </Link>
                          </div>
                        )
                      })()}
                    </div>
                  </div>
                )}

                {/* Green confirmation banner once package is submitted and waiting for reviewers */}
                {selectedGate.status === 'IN_REVIEW' && (
                  <div
                    role="status"
                    className="ws-inline-notice border border-status-success-border bg-status-success-bg text-status-success-text"
                  >
                    <span className="inline-flex items-center gap-2 font-semibold">
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">task_alt</span>
                      Đã gửi gói hồ sơ thẩm định{submittedRound ? ` Vòng ${submittedRound}` : ''} — đang chờ Hội đồng Phản biện duyệt.
                    </span>
                    {mandatoryReqs.length > 0 && (
                      <span className="ws-page-header__pill border-status-success-border bg-card text-status-success-text">
                        {acceptedMandatoryCount}/{mandatoryReqs.length} bắt buộc đạt
                      </span>
                    )}
                  </div>
                )}

                {/* Readiness hint in PLANNED once all mandatory drafts are uploaded */}
                {selectedGate.status === 'PLANNED'
                  && visibleBlockingReasons.length === 0
                  && mandatoryReqs.length > 0
                  && mandatoryReqs.every(req => Boolean(req.latestArtifact)) && (
                  <div
                    role="status"
                    className="ws-inline-notice border border-primary/25 bg-primary-subtle/70 text-ink"
                  >
                    <span className="inline-flex items-center gap-2">
                      <span className="material-symbols-outlined text-[16px] text-primary" aria-hidden="true">info</span>
                      <span>
                        Đã tải đủ <strong>{mandatoryReqs.length}/{mandatoryReqs.length}</strong> bản nháp bắt buộc — Trưởng nhóm bấm <strong>Gửi hồ sơ thẩm định</strong> để chốt gửi.
                      </span>
                    </span>
                  </div>
                )}

                {/* Blocker / missing-draft checklist if any */}
                {visibleBlockingReasons.length > 0 && (
                  <div
                    className={
                      isOnlyMissingDraftChecklist
                        ? 'rounded-lg border border-status-warning-border bg-status-warning-bg p-3 text-xs text-status-warning-text'
                        : 'rounded-lg border border-status-error-border bg-status-error-bg p-3 text-xs text-status-error-text'
                    }
                  >
                    <h4 className="font-bold">
                      {isOnlyMissingDraftChecklist
                        ? 'Minh chứng bắt buộc cần tải lên trước khi gửi thẩm định:'
                        : 'Lý do bị chặn / Yêu cầu khắc phục:'}
                    </h4>
                    <ul className="mt-1 list-disc pl-5 space-y-0.5">
                      {visibleBlockingReasons.map((br, idx) => (
                        <li key={idx}>
                          {br.requirementCode && <strong>[{br.requirementCode}]: </strong>}
                          {br.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Gate Inner Tabs */}
                <div role="tablist" aria-label="Nội dung Chặng đánh giá" className="ws-toolbar__segments">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'requirements'}
                    aria-pressed={activeTab === 'requirements'}
                    onClick={() => setActiveTab('requirements')}
                    className="ws-toolbar__segment"
                  >
                    Yêu cầu &amp; Minh chứng ({selectedGate.requirements.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'feedback'}
                    aria-pressed={activeTab === 'feedback'}
                    onClick={() => setActiveTab('feedback')}
                    className="ws-toolbar__segment"
                  >
                    Phản hồi ({gateFeedbacks.length + (selectedGate.reviewerFeedbacks?.length ?? 0)})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'revisions'}
                    aria-pressed={activeTab === 'revisions'}
                    onClick={() => setActiveTab('revisions')}
                    className="ws-toolbar__segment"
                  >
                    <span>Cần chỉnh sửa</span>
                    {revisionItems.length > 0 && (
                      <span className="rounded-full bg-status-error-bg px-1.5 text-xs text-status-error-text border border-status-error-border">
                        {revisionItems.length}
                      </span>
                    )}
                  </button>
                </div>

                {/* TAB 1: YÊU CẦU & MINH CHỨNG */}
                {activeTab === 'requirements' && (
                  <div className="space-y-3">
                    <h4 className="sr-only">
                      Danh mục Minh chứng Học thuật ({selectedGate.requirements.length} yêu cầu)
                    </h4>
                    {selectedGate.requirements.length > 1 && (
                      <FilterToolbar
                        embedded
                        className="rounded-lg border border-hairline"
                        tabs={[
                          { value: 'ALL', label: 'Tất cả', count: selectedGate.requirements.length },
                          { value: 'MANDATORY', label: 'Bắt buộc', count: selectedGate.requirements.filter(r => r.isMandatory).length },
                          { value: 'ACTION_NEEDED', label: 'Cần nộp / sửa', count: selectedGate.requirements.filter(r => ['PENDING', 'REJECTED'].includes(r.verificationStatus)).length },
                          { value: 'ACCEPTED', label: 'Đã chấp thuận', count: selectedGate.requirements.filter(r => r.verificationStatus === 'ACCEPTED').length },
                        ]}
                        activeTab={reqFilter}
                        onTabChange={(v) => setReqFilter(v as typeof reqFilter)}
                        search={reqSearch}
                        onSearchChange={setReqSearch}
                        searchPlaceholder="Tìm tên yêu cầu minh chứng…"
                        hasActiveFilters={reqFilter !== 'ALL' || Boolean(reqSearch.trim())}
                        onClearAll={() => { setReqFilter('ALL'); setReqSearch('') }}
                        resultSummary={`Hiển thị ${filteredRequirements.length} / ${selectedGate.requirements.length} yêu cầu`}
                      />
                    )}
                    <div role="region" aria-label="Danh mục minh chứng, có thể cuộn ngang" tabIndex={0} className="overflow-x-auto rounded-lg border border-hairline">
                      <Table className="w-full min-w-[680px] text-left text-xs">
                        <TableHead className="font-semibold text-ink-muted">
                          <tr>
                            <th className="px-3 py-2">Yêu cầu minh chứng</th>
                            <th className="px-2.5 py-2">Phạm vi</th>
                            <th className="px-2.5 py-2">Trạng thái</th>
                            <th className="px-3 py-2">Phiên bản đã nộp</th>
                            <th className="px-3 py-2 text-right">Thao tác</th>
                          </tr>
                        </TableHead>
                        <tbody className="divide-y divide-hairline">
                          {filteredRequirements.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="px-4 py-6 text-center text-xs text-ink-muted">
                                Không có yêu cầu minh chứng khớp bộ lọc.
                              </td>
                            </tr>
                          ) : filteredRequirements.map((req) => {
                            const verifications = req.verifications ?? []
                            const acceptedCount = verifications.filter(v => v.decision === 'ACCEPTED').length
                            const rejectedCount = verifications.filter(v => v.decision === 'REJECTED').length
                            const requiredCount = req.requiredReviewerCount ?? ((req.scope === 'COMMON' || req.scope === 'INTEGRATION') && timeline.projectMode === 'INTERDISCIPLINARY' ? 2 : 1)
                            const isPartialApproval = requiredCount > 1 && req.verificationStatus === 'SUBMITTED' && acceptedCount > 0 && acceptedCount < requiredCount
                            return (
                              <tr key={req.id} className="hover:bg-canvas/70">
                                <td className="max-w-[300px] px-3 py-2.5 align-top">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <strong className="font-semibold text-ink">{req.title}</strong>
                                    {req.isMandatory && (
                                      <span className="rounded bg-primary-subtle px-1.5 py-0.5 text-xs font-semibold text-primary">
                                        Bắt buộc
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-ink-muted font-mono">{formatRequirementCode(req.code)}</span>
                                  {req.templateDocumentId && (
                                    <div className="mt-1">
                                      <button
                                        type="button"
                                        disabled={downloadingTemplateId === req.templateDocumentId}
                                        onClick={() => void handleDownloadTemplateDoc(req.templateDocumentId!, req.templateDocumentFileName)}
                                        className="inline-flex h-7 items-center gap-1 rounded-md border border-primary/30 bg-primary-subtle px-2 text-xs font-semibold text-primary hover:bg-primary hover:text-white transition-colors disabled:opacity-50"
                                      >
                                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">description</span>
                                        <span>
                                          {downloadingTemplateId === req.templateDocumentId
                                            ? 'Đang tải…'
                                            : `Tải mẫu tham khảo${req.templateDocumentTitle ? `: ${req.templateDocumentTitle}` : ''}`}
                                        </span>
                                      </button>
                                    </div>
                                  )}
                                  {templateDownloadError && downloadingTemplateId === null && req.templateDocumentId && (
                                    <p role="alert" className="mt-1 text-xs text-status-error-text">{templateDownloadError}</p>
                                  )}
                                  {verifications.length > 0 ? (
                                    <ul className="mt-1.5 space-y-1" aria-label="Nhận xét của từng phản biện">
                                      {verifications.map((ver) => {
                                        const accepted = ver.decision === 'ACCEPTED'
                                        const rejected = ver.decision === 'REJECTED'
                                        return (
                                          <li
                                            key={`${ver.assignmentId}-${ver.reviewerId}`}
                                            className={`rounded-md border px-2 py-1.5 text-xs ${
                                              accepted
                                                ? 'border-status-success-border bg-status-success-bg/60 text-status-success-text'
                                                : rejected
                                                  ? 'border-status-error-border bg-status-error-bg/70 text-status-error-text'
                                                  : 'border-hairline bg-canvas text-ink-soft'
                                            }`}
                                          >
                                            <div className="flex flex-wrap items-center justify-between gap-1">
                                              <strong className="font-semibold">[{ver.reviewerName}]</strong>
                                              <span>{accepted ? 'Chấp thuận' : rejected ? 'Yêu cầu sửa' : ver.decision}</span>
                                            </div>
                                            {ver.feedback && <p className="mt-0.5">{ver.feedback}</p>}
                                          </li>
                                        )
                                      })}
                                    </ul>
                                  ) : req.reviewerFeedback ? (
                                    <p
                                      className={`mt-1.5 rounded-md border px-2 py-1.5 text-xs ${
                                        req.verificationStatus === 'ACCEPTED'
                                          ? 'border-status-success-border bg-status-success-bg/60 text-status-success-text'
                                          : req.verificationStatus === 'REJECTED'
                                            ? 'border-status-error-border bg-status-error-bg/70 text-status-error-text'
                                            : 'border-hairline bg-canvas text-ink-soft'
                                      }`}
                                    >
                                      <strong>Nhận xét:</strong> {req.reviewerFeedback}
                                    </p>
                                  ) : null}
                                </td>
                                <td className="px-2.5 py-2.5 align-top whitespace-nowrap">
                                  <span className="inline-flex items-center rounded bg-canvas px-1.5 py-0.5 font-medium text-ink-soft">
                                    {requirementTypeLabel(req.type)}
                                  </span>
                                  <span className="block mt-0.5 text-ink-muted">{displayLabel(req.scope)}</span>
                                </td>
                                <td className="px-2.5 py-2.5 align-top">
                                  {isPartialApproval ? (
                                    <div className="space-y-0.5">
                                      <span className="inline-flex items-center whitespace-nowrap rounded-full border border-status-warning-border bg-status-warning-bg px-2 py-0.5 text-xs font-semibold text-status-warning-text">
                                        {acceptedCount}/{requiredCount} đã duyệt
                                      </span>
                                      <span className="block text-xs text-ink-muted">Chờ phản biện còn lại</span>
                                    </div>
                                  ) : requiredCount > 1 && req.verificationStatus === 'ACCEPTED' ? (
                                    <span className="inline-flex items-center whitespace-nowrap rounded-full border border-status-success-border bg-status-success-bg px-2 py-0.5 text-xs font-semibold text-status-success-text">
                                      Chấp thuận ({acceptedCount}/{requiredCount})
                                    </span>
                                  ) : requiredCount > 1 && req.verificationStatus === 'REJECTED' ? (
                                    <div className="space-y-0.5">
                                      {getVerificationBadge(req.verificationStatus, selectedGate.status)}
                                      <span className="block text-xs text-ink-muted">
                                        {acceptedCount} đạt · {rejectedCount} sửa
                                      </span>
                                    </div>
                                  ) : (
                                    getVerificationBadge(req.verificationStatus, selectedGate.status)
                                  )}
                                </td>
                                <td className="max-w-[260px] px-3 py-2.5 align-top">
                                  {req.latestArtifact ? (
                                    <div className="space-y-0.5">
                                      <strong className="block break-words text-ink" title={req.latestArtifact.linkUrl ?? req.latestArtifact.filename}>
                                        v{req.latestArtifact.version}: {evidenceArtifactLabel(req.latestArtifact)}
                                      </strong>
                                      <div className="text-ink-muted tabular-nums">
                                        {dateTimeLabel(req.latestArtifact.submittedAt)} · {formatSubmitter(req.latestArtifact.submittedBy, req.latestArtifact.submittedByName)}
                                      </div>
                                      {req.latestArtifact.notes && <div className="text-ink-muted italic line-clamp-2">&ldquo;{req.latestArtifact.notes}&rdquo;</div>}
                                      {req.latestArtifact.scanStatus && req.latestArtifact.scanStatus !== 'READY' && (
                                        <div className="rounded border border-status-error-border bg-status-error-bg px-2 py-0.5 text-xs font-medium text-status-error-text">
                                          Bảo mật: {displayLabel(req.latestArtifact.scanStatus)}
                                        </div>
                                      )}
                                      {req.latestArtifact.scanStatus !== 'QUARANTINED' && (
                                        <EvidenceDownloadButton projectId={timeline.projectId} gateCode={selectedGate.code} requirement={req} />
                                      )}
                                    </div>
                                  ) : (
                                    <span className="text-ink-muted">Chưa có tệp</span>
                                  )}
                                </td>
                                <td className="px-3 py-2.5 align-top text-right whitespace-nowrap">
                                  {req.verificationStatus === 'ACCEPTED' && selectedGate.status !== 'REVISION_REQUIRED' ? (
                                    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-status-success-bg px-2 py-1 text-xs font-semibold text-status-success-text border border-status-success-border">
                                      <span className="material-symbols-outlined text-[14px]" aria-hidden="true">check</span>
                                      Đã duyệt
                                    </span>
                                  ) : (() => {
                                    const isRevision = selectedGate.status === 'REVISION_REQUIRED' || req.verificationStatus === 'REJECTED'
                                    const uploadCheck = canUploadGateRequirement(req, {
                                      isAuthenticated,
                                      isLeader,
                                      currentUserId,
                                      currentUserMajorId,
                                      gateStatus: selectedGate.status,
                                      isCurrentGate,
                                    })
                                    const capabilityAllowed = isGateFrozenInReview
                                      ? false
                                      : req.scope === 'COMMON'
                                        ? canSubmitSelectedGate
                                        : uploadCheck.allowed && !isGateLocked && selectedGate.status !== 'LOCKED'
                                    const canUploadThis = uploadCheck.allowed && capabilityAllowed
                                    const reasonLabel = isGateFrozenInReview
                                      ? `Đã đóng băng Vòng ${submittedRound ?? 1}`
                                      : (uploadCheck.reason || timeline.capabilities?.blockingReasons?.[0])

                                    if (!canUploadThis) {
                                      if (isOversightViewer) {
                                        return <span className="text-xs font-medium text-ink-muted">Chỉ xem</span>
                                      }
                                      return (
                                        <div className="flex flex-col items-end gap-0.5">
                                          <button
                                            type="button"
                                            disabled
                                            aria-disabled="true"
                                            aria-describedby={`member-only-notice-${req.id}`}
                                            title={reasonLabel || 'Hồ sơ hiện bị khóa nộp'}
                                            className="cursor-not-allowed rounded-lg bg-canvas px-2.5 py-1.5 text-xs font-semibold text-ink-muted"
                                          >
                                            {isRevision ? 'Nộp bản sửa' : req.latestArtifact ? 'Nộp lại' : 'Nộp tài liệu'}
                                          </button>
                                          <span id={`member-only-notice-${req.id}`} className="max-w-[170px] truncate text-right text-xs text-ink-muted" title={reasonLabel || undefined}>
                                            {reasonLabel || 'Bị chặn nộp'}
                                          </span>
                                        </div>
                                      )
                                    }

                                    return (
                                      <button
                                        type="button"
                                        onClick={() => setActiveReqForSubmission(req)}
                                        className={`h-8 rounded-lg px-3 text-xs font-semibold transition-colors ${
                                          isRevision
                                            ? 'bg-danger-strong text-white hover:bg-danger-strong-hover'
                                            : 'bg-primary text-white hover:bg-primary-hover'
                                        }`}
                                      >
                                        {req.scope === 'INDIVIDUAL'
                                          ? (isRevision ? 'Tải bản sửa' : 'Tải bản nháp')
                                          : (isRevision ? 'Nộp bản sửa' : req.latestArtifact ? 'Nộp lại' : 'Nộp tài liệu')}
                                      </button>
                                    )
                                  })()}
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </Table>
                    </div>

                    {onSubmitForReview && !isGateLocked && (!isOversightViewer || isGateFrozenInReview) && (
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3">
                        {isGateFrozenInReview ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-status-success-text">
                            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">lock</span>
                            Đã gửi hồ sơ thẩm định{submittedRound ? ` Vòng ${submittedRound}` : ''} — chờ Hội đồng duyệt.
                          </span>
                        ) : (
                          <>
                            <span className="text-xs text-ink-muted">
                              Kiểm tra đủ tệp bắt buộc trước khi gửi thẩm định.
                            </span>
                            <div className="flex items-center gap-2">
                              {submitError && <p role="alert" className="text-xs text-status-error-text">{submitError}</p>}
                              <button
                                type="button"
                                disabled={!canSubmitSelectedGate || submittingGate || selectedGate.requirements.some(req => req.isMandatory && !req.latestArtifact)}
                                className="h-9 rounded-lg bg-primary px-4 text-xs font-semibold text-white hover:bg-primary-hover disabled:bg-hairline disabled:text-ink-muted cursor-pointer disabled:cursor-not-allowed"
                                onClick={async () => {
                                  setSubmittingGate(true); setSubmitError(null)
                                  try { await onSubmitForReview(selectedGate.code) }
                                  catch (err) { setSubmitError(humanizeHttpError(err, 'Không thể gửi hồ sơ thẩm định.')) }
                                  finally { setSubmittingGate(false) }
                                }}
                              >
                                {submittingGate
                                  ? 'Đang gửi...'
                                  : selectedGate.status === 'REVISION_REQUIRED'
                                    ? `Gửi lại hồ sơ thẩm định (Vòng ${(selectedGate.latestRoundNumber ?? 1) + 1})`
                                    : 'Gửi hồ sơ thẩm định'}
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 2: PHẢN HỒI ĐÃ NHẬN */}
                {activeTab === 'feedback' && (
                  <div className="space-y-4">
                    {(selectedGate.reviewerFeedbacks?.length ?? 0) > 0 && (
                      <div className="space-y-2">
                        <h4 className="text-xs font-bold text-ink-muted">
                          Kết luận Hội đồng Phản biện · {selectedGate.code}
                        </h4>
                        <ul className="divide-y divide-hairline rounded-lg border border-hairline">
                          {selectedGate.reviewerFeedbacks!.map((item, index) => (
                            <li key={`${item.reviewerId}-${item.decidedAt ?? index}-${index}`} className="p-3 text-xs">
                              <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-ink-muted">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-semibold text-ink">{item.reviewerName}</span>
                                  {item.roundNumber != null && <span className="ws-page-header__pill">Vòng {item.roundNumber}</span>}
                                  {item.decision && (
                                    <span className="ws-page-header__pill">
                                      {gateStatusLabels[item.decision as GateStatus] ?? displayLabel(item.decision)}
                                    </span>
                                  )}
                                </div>
                                {item.decidedAt && <time dateTime={item.decidedAt}>{dateTimeLabel(item.decidedAt)}</time>}
                              </div>
                              <p className="whitespace-pre-wrap text-xs text-ink">{item.notes || 'Không có nhận xét bổ sung.'}</p>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="space-y-2">
                      <h4 className="text-xs font-bold text-ink-muted">
                        Nhận xét hướng dẫn · {selectedGate.code}
                      </h4>
                      {gateFeedbacks.length > 0 ? (
                        <ul className="divide-y divide-hairline rounded-lg border border-hairline">
                          {gateFeedbacks.map((item, index) => (
                            <li key={`${item.submittedAt}-${index}`} className="p-3 text-xs">
                              <div className="flex items-center justify-between text-ink-muted mb-1">
                                <span className="font-semibold text-primary">{item.supervisorName ?? 'Giảng viên hướng dẫn'}</span>
                                <time dateTime={item.submittedAt}>{dateTimeLabel(item.submittedAt)}</time>
                              </div>
                              <p className="whitespace-pre-wrap text-xs text-ink">{item.feedback}</p>
                            </li>
                          ))}
                        </ul>
                      ) : (selectedGate.reviewerFeedbacks?.length ?? 0) === 0 ? (
                        <p className="py-4 text-center text-xs text-ink-muted">Chưa có nhận xét cho Chặng này.</p>
                      ) : (
                        <p className="text-xs text-ink-muted">Chưa có nhận xét riêng từ giảng viên hướng dẫn.</p>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 3: YÊU CẦU CHỈNH SỬA */}
                {activeTab === 'revisions' && (
                  <div className="space-y-3">
                    {revisionItems.length > 0 ? (
                      <ul className="divide-y divide-hairline rounded-lg border border-status-error-border">
                        {revisionItems.map((req) => (
                          <li key={req.id} className="p-3 text-xs space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <strong className="text-sm font-bold text-status-error-text">{req.title}</strong>
                                <span className="ml-2 text-ink-muted font-mono">({formatRequirementCode(req.code)})</span>
                              </div>
                              <span className="rounded bg-status-error-bg px-2 py-0.5 font-semibold text-status-error-text border border-status-error-border">
                                {req.verificationStatus === 'REJECTED' ? 'Cần nộp lại' : 'Cần chỉnh sửa'}
                              </span>
                            </div>
                            {req.reviewerFeedback && (
                              <p className="text-ink leading-relaxed">
                                <strong>Góp ý:</strong> {req.reviewerFeedback}
                              </p>
                            )}
                            {req.verifications && req.verifications.length > 0 && (
                              <ul className="space-y-1">
                                {req.verifications.map((ver) => (
                                  <li key={`${ver.assignmentId}-${ver.reviewerId}`} className="text-xs text-ink-soft">
                                    <strong>[{ver.reviewerName}]</strong> · {ver.decision === 'ACCEPTED' ? 'Chấp thuận' : ver.decision === 'REJECTED' ? 'Yêu cầu sửa' : ver.decision}
                                    {ver.feedback ? `: ${ver.feedback}` : ''}
                                  </li>
                                ))}
                              </ul>
                            )}
                            <div className="flex justify-end">
                              {(() => {
                                const revUploadCheck = canUploadGateRequirement(req, {
                                  isAuthenticated,
                                  isLeader,
                                  currentUserId,
                                  currentUserMajorId,
                                  gateStatus: selectedGate.status,
                                  isCurrentGate,
                                })
                                const canRevUpload = req.scope === 'COMMON'
                                  ? canSubmitSelectedGate
                                  : revUploadCheck.allowed && !isGateLocked && selectedGate.status !== 'LOCKED'
                                if (canRevUpload) {
                                  return (
                                    <button
                                      type="button"
                                      onClick={() => setActiveReqForSubmission(req)}
                                      className="h-8 rounded-lg bg-danger-strong px-3 text-xs font-semibold text-white hover:bg-danger-strong-hover cursor-pointer"
                                    >
                                      Nộp bản sửa đổi ngay
                                    </button>
                                  )
                                }
                                return (
                                  <span className="text-ink-muted">
                                    {revUploadCheck.reason || (isLeader
                                      ? (timeline.capabilities?.blockingReasons?.[0] || 'Chặng hiện đang đóng')
                                      : 'Trưởng nhóm hoặc thành viên đúng phạm vi nộp bản sửa')}
                                  </span>
                                )
                              })()}
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="py-4 text-center text-xs text-ink-muted">Không có yêu cầu chỉnh sửa tồn đọng.</p>
                    )}
                  </div>
                )}

                {Number.isInteger(numericProjectId) && numericProjectId > 0 && (
                  viewerRole === 'student' && selectedGate.hasPublishedChecklist === false ? (
                    <section
                      className="rounded-lg border border-hairline bg-canvas p-3 text-xs text-ink-muted"
                      aria-label={`Bảng kiểm Chặng ${selectedGate.code}`}
                    >
                      <p className="font-semibold text-ink">Bảng kiểm Chặng {selectedGate.code} chưa được phát hành</p>
                      <p className="mt-0.5">Khi giảng viên phát hành, các tiêu chí sẽ hiển thị tại đây.</p>
                    </section>
                  ) : (
                    <ProjectChecklistPanel
                      key={`${timeline.projectId}-${selectedGate.code}`}
                      projectId={numericProjectId}
                      gateCode={selectedGate.code}
                      isStudent={viewerRole === 'student'}
                    />
                  )
                )}
              </div>
            </section>
          )}
        </div>

        {/* Right Column of Master-Detail: Pinned Feedback + Qualitative AI Preflight + Collapsible Blueprint */}
        {(aside || (selectedGate && (gateFeedbacks.length > 0 || (selectedGate.reviewerFeedbacks?.length ?? 0) > 0))) && (
          <aside className="min-w-0 space-y-3.5">
            {selectedGate && activeTab !== 'feedback' && (gateFeedbacks.length > 0 || (selectedGate.reviewerFeedbacks?.length ?? 0) > 0) && (
              <section className="ws-section-flat" aria-label={`Phản hồi ghim ${selectedGate.code}`}>
                <div className="ws-section-flat__head">
                  <h4 className="ws-section-flat__title">Phản hồi ghim · {selectedGate.code}</h4>
                  <span className="ws-page-header__pill">
                    {gateFeedbacks.length + (selectedGate.reviewerFeedbacks?.length ?? 0)} mục
                  </span>
                </div>
                <div className="ws-section-flat__body space-y-3">
                  {(selectedGate.reviewerFeedbacks?.length ?? 0) > 0 && (
                    <ul className="ws-flat-list">
                      {selectedGate.reviewerFeedbacks!.map((item, index) => (
                        <li key={`pin-rev-${item.reviewerId}-${item.decidedAt ?? index}-${index}`} className="py-2 first:pt-0 last:pb-0 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-1 text-ink-muted mb-1">
                            <span className="font-semibold text-ink">{item.reviewerName}</span>
                            {item.decidedAt && <time dateTime={item.decidedAt}>{dateTimeLabel(item.decidedAt)}</time>}
                          </div>
                          <p className="whitespace-pre-wrap text-ink-soft">{item.notes || 'Không có nhận xét bổ sung.'}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                  {gateFeedbacks.length > 0 && (
                    <ul className="ws-flat-list">
                      {gateFeedbacks.map((item, index) => (
                        <li key={`pin-sup-${item.submittedAt}-${index}`} className="py-2 first:pt-0 last:pb-0 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-1 text-ink-muted mb-1">
                            <span className="font-semibold text-primary">{item.supervisorName ?? 'Giảng viên hướng dẫn'}</span>
                            <time dateTime={item.submittedAt}>{dateTimeLabel(item.submittedAt)}</time>
                          </div>
                          <p className="whitespace-pre-wrap text-ink">{item.feedback}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>
            )}
            {aside}
          </aside>
        )}
      </div>

      <ReviewSubmissionModal
        key={activeReqForSubmission?.id || 'closed'}
        open={Boolean(activeReqForSubmission)}
        onClose={() => setActiveReqForSubmission(null)}
        requirement={submissionRequirement}
        gateCode={selectedGate?.code || ''}
        isLeader={isLeader}
        canSubmit={submissionRequirement
          ? canUploadGateRequirement(submissionRequirement, {
              isAuthenticated,
              isLeader,
              currentUserId,
              currentUserMajorId,
              gateStatus: selectedGate?.status,
              isCurrentGate,
            }).allowed
          : canSubmitSelectedGate}
        blockingMessage={timeline.capabilities?.blockingReasons?.[0]}
        revisionRequired={selectedGate?.status === 'REVISION_REQUIRED'}
        onReload={onReload}
        onSubmit={async (payload) => {
          if (!activeReqForSubmission || !selectedGate) return
          await onSubmitRevision(selectedGate.code, activeReqForSubmission.id, payload)
        }}
      />

      {showDefenseModal && readiness ? (
        <Modal open onClose={() => setShowDefenseModal(false)} title="Điều kiện bảo vệ từ hệ thống" className="app-modal--large">
          <DefenseReadinessChecker summary={readiness} />
        </Modal>
      ) : showDefenseModal && (
        <Modal open onClose={() => setShowDefenseModal(false)} title="Điều kiện bảo vệ từ hệ thống">
          <p className="text-sm text-ink-muted">Chưa tải được kết luận điều kiện bảo vệ từ hệ thống. Vui lòng tải lại tiến trình.</p>
        </Modal>
      )}
    </div>
  )
}
