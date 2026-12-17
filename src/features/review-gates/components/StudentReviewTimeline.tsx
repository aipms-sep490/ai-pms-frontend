import { Table, TableHead } from '../../../components/ui/Table'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { FilterToolbar } from '../../../components/ui/FilterToolbar'
import { IconActionButton } from '../../../components/ui/IconActionButton'
import { listStageReviewSessions, type StageReviewSessionDto } from '../../../services/api/stage-reviews.api'
import { formatSessionRoleShort } from '../api/online-gate-schedule-api'
import type { DefenseReadinessSummary, GateStatus, StudentGateRequirement, StudentReviewTimelineDto } from '../types/review-gates.types'
import { ReviewSubmissionModal, type ReviewSubmissionPayload } from './ReviewSubmissionModal'
import { EvidenceDownloadButton } from './EvidenceDownloadButton'
import { DefenseReadinessChecker } from './DefenseReadinessChecker'
import { ProjectChecklistPanel } from './ProjectChecklistPanel'
import { Modal } from '../../../components/ui/Modal'
import { evidenceArtifactLabel, isLinkArtifact, safeEvidenceLink } from '../utils/evidence-link'
import { gateStatusLabels, requirementTypeLabel } from '../utils/review-gate-labels'
import { displayLabel } from '../../../components/ui/display-label'
import { dateTimeLabel } from '../../execution/execution-utils'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import { downloadDepartmentDocument } from '../../department-documents/department-documents-api'
import './student-review-timeline.css'

export function toSafeExternalUrl(raw?: string | null): string | null {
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

export function formatStagePct(value: number): string {
  return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(value)}%`
}

export function defenseReadinessLabel(status?: string | null, isReady?: boolean | null): string {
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
  /** Suppresses the standalone inline context header when parent page renders the canvas header. */
  hideContextHeader?: boolean
  /** Optional external trigger counter to open the Defense Readiness modal from the parent header. */
  defenseModalOpen?: boolean
  onDefenseModalOpenChange?: (open: boolean) => void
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
  hideContextHeader = false,
  defenseModalOpen,
  onDefenseModalOpenChange,
}: StudentReviewTimelineProps) {
  const isOversightViewer = viewerRole === 'staff' || viewerRole === 'lecturer'
  const [uncontrolledGateCode, setUncontrolledGateCode] = useState(timeline.currentGateCode || timeline.gates[0]?.code)
  const selectedGateCode = controlledGateCode && timeline.gates.some((g) => g.code === controlledGateCode)
    ? controlledGateCode
    : (uncontrolledGateCode && timeline.gates.some((g) => g.code === uncontrolledGateCode)
      ? uncontrolledGateCode
      : (timeline.currentGateCode || timeline.gates[0]?.code))
  const selectGate = (code: string) => {
    setUncontrolledGateCode(code)
    onSelectedGateChange?.(code)
  }
  const [activeReqForSubmission, setActiveReqForSubmission] = useState<StudentGateRequirement | null>(null)
  const [uncontrolledDefenseModal, setUncontrolledDefenseModal] = useState(false)
  const showDefenseModal = defenseModalOpen !== undefined ? defenseModalOpen : uncontrolledDefenseModal
  const setShowDefenseModal = (open: boolean) => {
    setUncontrolledDefenseModal(open)
    onDefenseModalOpenChange?.(open)
  }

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
        req.title.toLowerCase().includes(needle)
        || req.code.toLowerCase().includes(needle)
        || (req.latestArtifact?.filename ?? '').toLowerCase().includes(needle)
      )
    })
  }, [selectedGate, reqFilter, reqSearch])

  const submissionRequirement = selectedGate?.requirements.find((req) => req.id === activeReqForSubmission?.id) ?? null
  const completedGatesCount = timeline.gates.filter((g) => g.status === 'PASSED').length
  const totalGatesCount = timeline.gates.length
  const gateFeedbacks = (timeline.supervisorFeedbacks ?? []).filter((item) => item.gateCode === selectedGate?.code)
  const revisionItems = (selectedGate?.requirements ?? []).filter(
    (req) => req.verificationStatus === 'REJECTED'
      || req.verificationStatus === 'QUARANTINED'
      || (req.verificationStatus !== 'ACCEPTED' && Boolean(req.reviewerFeedback)),
  )

  const stageSelectorModifier = totalGatesCount <= 1
    ? 'srt-stage-selector--1'
    : totalGatesCount === 2
      ? 'srt-stage-selector--2'
      : totalGatesCount >= 4
        ? 'srt-stage-selector--4'
        : ''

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
  const mandatoryReqs = (selectedGate?.requirements ?? []).filter((req) => req.isMandatory)
  const acceptedMandatoryCount = mandatoryReqs.filter((req) => req.verificationStatus === 'ACCEPTED').length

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
          <span className="srt-pill srt-pill--success">
            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">check_circle</span>
            Đã đạt
          </span>
        )
      case 'FAILED':
        return (
          <span className="srt-pill srt-pill--danger">
            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">cancel</span>
            Không đạt
          </span>
        )
      case 'REVISION_REQUIRED':
        return (
          <span className="srt-pill srt-pill--danger">
            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">priority_high</span>
            Cần chỉnh sửa
          </span>
        )
      case 'IN_REVIEW':
        return (
          <span className="srt-pill srt-pill--primary">
            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">schedule</span>
            Đang thẩm định
          </span>
        )
      case 'PLANNED':
        return <span className="srt-pill">Kế hoạch</span>
      default:
        return <span className="srt-pill">{gateStatusLabels[status] ?? 'Chưa xác định'}</span>
    }
  }

  const getVerificationBadge = (status: string, gateStatus?: GateStatus) => {
    switch (status) {
      case 'ACCEPTED':
        return <span className="srt-pill srt-pill--success">Chấp thuận</span>
      case 'REJECTED':
        return <span className="srt-pill srt-pill--danger">Cần nộp lại</span>
      case 'QUARANTINED':
        return <span className="srt-pill srt-pill--danger">Cách ly bảo mật</span>
      case 'WAIVED_WITHDRAWN':
        return <span className="srt-pill">Miễn nộp (SV đã rút)</span>
      case 'SUBMITTED':
        if (gateStatus === 'PLANNED') {
          return <span className="srt-pill srt-pill--warning">Bản nháp (chưa gửi)</span>
        }
        return <span className="srt-pill srt-pill--primary">Đã nộp (chờ duyệt)</span>
      default:
        return <span className="srt-pill">Chưa nộp</span>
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

  const hasPinnedFeedback = Boolean(
    selectedGate && activeTab !== 'feedback' && (gateFeedbacks.length > 0 || (selectedGate.reviewerFeedbacks?.length ?? 0) > 0),
  )
  const hasRightColumn = Boolean(aside || hasPinnedFeedback)

  return (
    <div className="review-gates-surface min-w-0 space-y-5">
      {/* Standalone lightweight context strip (rendered ONLY when used outside StudentReviewTimelinePage) */}
      {!hideContextHeader && (
        <div className="srt-standalone-strip">
          <ul className="srt-meta-list" aria-label="Thông tin định danh">
            <li><span className="srt-project-name">{timeline.projectName}</span></li>
            {timeline.effectivePolicyVersion && (
              <li>
                <span className="srt-pill srt-pill--success">
                  Chính sách: v{timeline.effectivePolicyVersion} (Đã ban hành)
                </span>
              </li>
            )}
            <li>
              <span className="srt-pill">
                {timeline.projectMode === 'SINGLE_MAJOR' ? 'Đơn ngành' : 'Liên ngành'}
              </span>
            </li>
            <li>
              <span className="srt-pill">
                Vai trò: <strong className={isLeader || viewerRole === 'staff' ? 'text-primary' : 'text-ink'}>{roleLabel}</strong>
              </span>
            </li>
            <li>
              <span className="srt-pill" title="Tiến độ học vụ (chặng đã đạt)">
                Học vụ: <strong className="text-ink">{academicProgress != null ? formatStagePct(academicProgress) : '—'}</strong> ({completedGatesCount}/{totalGatesCount})
              </span>
            </li>
            {timeline.taskProgress != null && (
              <li>
                <span className="srt-pill" title="Tiến độ công việc">
                  Công việc: <strong className="text-ink">{formatStagePct(timeline.taskProgress)}</strong>
                </span>
              </li>
            )}
          </ul>

          <div className="ui-icon-group">
            <button
              type="button"
              onClick={() => setShowDefenseModal(true)}
              className={`srt-pill-btn ${
                isDefenseReady === true
                  ? 'srt-pill-btn--success'
                  : isDefenseReady === false
                    ? 'srt-pill-btn--warning'
                    : ''
              }`}
              title="Xem chi tiết điều kiện bảo vệ"
            >
              <span className="material-symbols-outlined" aria-hidden="true">gavel</span>
              <span>{defenseReadinessLabel(timeline.defenseReadinessStatus, isDefenseReady)}</span>
            </button>
            {safeFlmUrl && (
              <a
                href={safeFlmUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="srt-flm-btn"
                title="Mở tài liệu hướng dẫn trên cổng FLM"
              >
                <span>Mở FLM</span>
                <span className="material-symbols-outlined" aria-hidden="true">open_in_new</span>
              </a>
            )}
            {onToggleRole && (
              <IconActionButton
                bordered
                icon="swap_horiz"
                label="Đổi vai trò kiểm thử"
                onClick={onToggleRole}
              />
            )}
          </div>
        </div>
      )}

      {/* Calm single-line permission notice ONLY when restricted */}
      {!isAuthenticated ? (
        <p className="srt-notice border border-hairline bg-card text-ink-soft">
          <span>
            <strong className="text-ink">Thông báo phân quyền:</strong> Chưa phát hiện phiên làm việc sinh viên hợp lệ. Quyền nộp hồ sơ chỉ dành cho sinh viên thuộc nhóm đồ án.
          </span>
        </p>
      ) : viewerRole === 'student' && !isLeader ? (
        <p className="srt-notice border border-status-warning-border bg-status-warning-bg text-status-warning-text">
          <span className="inline-flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">info</span>
            <span>Thành viên có thể nộp minh chứng cá nhân/ngành. Trưởng nhóm phụ trách gửi hồ sơ Chặng chính thức.</span>
          </span>
        </p>
      ) : null}

      {/* Sleek 3-Segment Horizontal Stage Selector inside ONE Unified .ui-sheet */}
      <section className="ui-sheet" aria-label="Danh sách các Chặng đánh giá">
        <div className={`srt-stage-selector ${stageSelectorModifier}`}>
          {timeline.gates.map((gate) => {
            const isSelected = gate.code === selectedGateCode
            return (
              <button
                key={gate.gateInstanceId}
                type="button"
                aria-pressed={isSelected}
                data-status={gate.status}
                onClick={() => selectGate(gate.code)}
                className="srt-stage-tab"
              >
                <span className="srt-stage-tab__bar" aria-hidden="true" />
                <div className="srt-stage-tab__top">
                  <span className="srt-stage-tab__code">
                    <span>{gate.code}</span>
                    {gate.code === timeline.currentGateCode && (
                      <span className="srt-pill srt-pill--primary font-sans">
                        Mốc hiện tại
                      </span>
                    )}
                  </span>
                  {getStatusBadge(gate.status)}
                </div>
                <h3 className="srt-stage-tab__title">{gate.title}</h3>
                <div className="srt-stage-tab__foot">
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

        {/* Inline interdisciplinary branch strip (zero V4 weight %) */}
        {timeline.projectMode === 'INTERDISCIPLINARY' && timeline.disciplineProgress && timeline.disciplineProgress.length > 0 && (
          <div className="srt-branch-bar">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-semibold text-ink">Phân nhánh liên ngành:</span>
              {timeline.disciplineProgress.map((branch) => (
                <span key={branch.scope} className="srt-pill">
                  <span>{branch.name}:</span>
                  <strong className="text-ink">{branch.progress != null ? `${branch.progress}%` : 'Đang cập nhật'}</strong>
                </span>
              ))}
            </div>
            <span className="text-ink-muted">Chặng liên ngành đạt khi các chuyên ngành bắt buộc đều đạt.</span>
          </div>
        )}
      </section>

      {/* Spacious Master-Detail Workbench (65/35, 20px gap) */}
      <div className={hasRightColumn ? 'ui-workbench-grid' : 'min-w-0'}>
        {/* Left 65%: Stage Session Banner + Evidence Table + Checklist */}
        <div className="srt-main-col">
          {selectedGate && (
            <section className="ui-sheet" aria-label={`Chi tiết ${selectedGate.code}`}>
              <div className="ui-sheet__bar">
                <div className="ui-sheet__bar-group">
                  <span className="srt-pill srt-pill--mono srt-pill--primary">
                    {selectedGate.code}
                  </span>
                  <h2 className="ui-sheet__title truncate">{selectedGate.title}</h2>
                  {getStatusBadge(selectedGate.status)}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-sm text-ink-muted tabular-nums">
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

              {/* Contextual Session & Status Banners (only rendered when present) */}
              {(selectedGate.objective
                || stageScheduleError
                || publishedStageSessions.length > 0
                || selectedGate.scheduledSession
                || selectedGate.status === 'IN_REVIEW'
                || (selectedGate.status === 'PLANNED' && visibleBlockingReasons.length === 0 && mandatoryReqs.length > 0 && mandatoryReqs.every((req) => Boolean(req.latestArtifact)))
                || visibleBlockingReasons.length > 0) && (
                <div className="srt-banner-stack">
                  {selectedGate.objective && (
                    <p className="m-0 text-sm text-ink-soft leading-relaxed">{selectedGate.objective}</p>
                  )}

                  {stageScheduleError && (
                    <div
                      role="status"
                      className="srt-notice border border-status-warning-border bg-status-warning-bg text-status-warning-text"
                    >
                      <span>{stageScheduleError}</span>
                      <button
                        type="button"
                        onClick={() => setStageScheduleRetryKey((v) => v + 1)}
                        className="srt-action-btn border border-status-warning-border bg-card text-ink hover:bg-canvas"
                      >
                        Thử tải lại lịch
                      </button>
                    </div>
                  )}

                  {publishedStageSessions.length > 0 && (
                    <div className="space-y-2.5" aria-label="Lịch phiên đánh giá Chặng đã công bố">
                      {publishedStageSessions.map((session) => {
                        const isOnline = session.mode?.trim().toUpperCase() === 'ONLINE'
                        const safeMeetingUrl = toSafeExternalUrl(session.meetingUrl)
                        return (
                          <div key={session.id} className="srt-session-banner">
                            <div className="srt-session-banner__main">
                              <div className="srt-session-banner__title">
                                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                                  {isOnline ? 'videocam' : 'meeting_room'}
                                </span>
                                <span>
                                  {isOnline
                                    ? `Lịch đánh giá Chặng trực tuyến · ${session.gateCode}`
                                    : `Lịch đánh giá Chặng trực tiếp · ${session.gateCode}`}
                                  {session.roomCode ? ` (Phòng ${session.roomCode})` : ''}
                                </span>
                              </div>
                              <div className="srt-session-banner__meta">
                                <span>{dateTimeLabel(session.scheduledStartAt)} → {dateTimeLabel(session.scheduledEndAt)}</span>
                                <span>·</span>
                                <span>{isOnline ? 'Trực tuyến (Online)' : 'Trực tiếp (Offline)'}</span>
                                {session.roomCode && (
                                  <>
                                    <span>·</span>
                                    <span>Phòng <strong className="text-ink">{session.roomCode}</strong></span>
                                  </>
                                )}
                              </div>
                            </div>
                            {safeMeetingUrl && (
                              <a
                                href={safeMeetingUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-semibold text-white transition-colors hover:bg-primary-hover"
                              >
                                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">open_in_new</span>
                                <span>Mở liên kết họp trực tuyến</span>
                              </a>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}

                  {selectedGate.scheduledSession && (
                    <div className="srt-session-banner">
                      <div className="srt-session-banner__main">
                        <div className="srt-session-banner__title">
                          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                            {selectedGate.scheduledSession.mode === 'ONLINE' ? 'videocam' : 'meeting_room'}
                          </span>
                          <span>
                            {selectedGate.scheduledSession.mode === 'ONLINE'
                              ? `Lịch họp thẩm định trực tuyến · ${selectedGate.code}`
                              : `Lịch thẩm định trực tiếp · ${selectedGate.code}${selectedGate.scheduledSession.roomCode ? ` (Phòng ${selectedGate.scheduledSession.roomCode})` : ''}`}
                          </span>
                        </div>
                        <div className="srt-session-banner__meta">
                          <span>
                            {dateTimeLabel(selectedGate.scheduledSession.scheduledStartAt)} → {dateTimeLabel(selectedGate.scheduledSession.scheduledEndAt)}
                          </span>
                          {selectedGate.scheduledSession.reviewers.length > 0 && (
                            <span>
                              · Hội đồng:{' '}
                              <strong className="text-ink">
                                {selectedGate.scheduledSession.reviewers
                                  .map((r) => `${r.fullName} (${formatSessionRoleShort(r.sessionRole)})`)
                                  .join(' · ')}
                              </strong>
                            </span>
                          )}
                        </div>
                      </div>

                      {selectedGate.scheduledSession.mode === 'ONLINE' && selectedGate.scheduledSession.meetingId && (() => {
                        const mid = selectedGate.scheduledSession.meetingId
                        const meetingBase = viewerRole === 'student'
                          ? `/project/meetings/${mid}`
                          : viewerRole === 'lecturer'
                            ? `/supervisor/projects/${timeline.projectId}/meetings/${mid}`
                            : `/review/projects/${timeline.projectId}/meetings/${mid}`
                        return (
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <Link
                              to={`${meetingBase}/video`}
                              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-semibold text-white hover:bg-primary-hover"
                            >
                              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">videocam</span>
                              <span>Vào phòng họp Online</span>
                            </Link>
                            <IconActionButton
                              bordered
                              icon="open_in_new"
                              label="Chi tiết phòng họp"
                              to={meetingBase}
                            />
                          </div>
                        )
                      })()}
                    </div>
                  )}

                  {selectedGate.status === 'IN_REVIEW' && (
                    <div
                      role="status"
                      className="srt-notice border border-status-success-border bg-status-success-bg text-status-success-text"
                    >
                      <span className="inline-flex items-center gap-2 font-semibold">
                        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">task_alt</span>
                        Đã gửi gói hồ sơ thẩm định{submittedRound ? ` Vòng ${submittedRound}` : ''} — đang chờ Hội đồng Phản biện duyệt.
                      </span>
                      {mandatoryReqs.length > 0 && (
                        <span className="srt-pill srt-pill--success">
                          {acceptedMandatoryCount}/{mandatoryReqs.length} bắt buộc đạt
                        </span>
                      )}
                    </div>
                  )}

                  {selectedGate.status === 'PLANNED'
                    && visibleBlockingReasons.length === 0
                    && mandatoryReqs.length > 0
                    && mandatoryReqs.every((req) => Boolean(req.latestArtifact)) && (
                    <div
                      role="status"
                      className="srt-notice border border-assistant-border bg-primary-subtle text-ink"
                    >
                      <span className="inline-flex items-center gap-2">
                        <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">info</span>
                        <span>
                          Đã tải đủ <strong>{mandatoryReqs.length}/{mandatoryReqs.length}</strong> bản nháp bắt buộc — Trưởng nhóm bấm <strong>Gửi hồ sơ thẩm định</strong> để chốt gửi.
                        </span>
                      </span>
                    </div>
                  )}

                  {visibleBlockingReasons.length > 0 && (
                    <div
                      className={
                        isOnlyMissingDraftChecklist
                          ? 'rounded-xl border border-status-warning-border bg-status-warning-bg p-3.5 text-sm text-status-warning-text'
                          : 'rounded-xl border border-status-error-border bg-status-error-bg p-3.5 text-sm text-status-error-text'
                      }
                    >
                      <h4 className="font-semibold">
                        {isOnlyMissingDraftChecklist
                          ? 'Minh chứng bắt buộc cần tải lên trước khi gửi thẩm định:'
                          : 'Lý do bị chặn / Yêu cầu khắc phục:'}
                      </h4>
                      <ul className="mt-1.5 list-disc pl-5 space-y-1">
                        {visibleBlockingReasons.map((br, idx) => (
                          <li key={idx}>
                            {br.requirementCode && <strong>[{br.requirementCode}]: </strong>}
                            {br.message}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {/* Clean Segmented Inner Tabs */}
              <div className="srt-subtabs-bar mt-3">
                <div role="tablist" aria-label="Nội dung Chặng đánh giá" className="srt-segments">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'requirements'}
                    onClick={() => setActiveTab('requirements')}
                    className="srt-segment"
                  >
                    Yêu cầu &amp; Minh chứng ({selectedGate.requirements.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'feedback'}
                    onClick={() => setActiveTab('feedback')}
                    className="srt-segment"
                  >
                    Phản hồi ({gateFeedbacks.length + (selectedGate.reviewerFeedbacks?.length ?? 0)})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'revisions'}
                    onClick={() => setActiveTab('revisions')}
                    className="srt-segment"
                  >
                    <span>Cần chỉnh sửa</span>
                    {revisionItems.length > 0 && (
                      <span className="rounded-full bg-status-error-bg px-1.5 text-xs font-bold text-status-error-text border border-status-error-border">
                        {revisionItems.length}
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {/* TAB 1: YÊU CẦU & MINH CHỨNG */}
              {activeTab === 'requirements' && (
                <div>
                  <h4 className="sr-only">
                    Danh mục Minh chứng Học thuật ({selectedGate.requirements.length} yêu cầu)
                  </h4>

                  {selectedGate.requirements.length > 1 && (
                    <div className="border-b border-hairline px-5 py-3">
                      <FilterToolbar
                        embedded
                        tabs={[
                          { value: 'ALL', label: 'Tất cả', count: selectedGate.requirements.length },
                          { value: 'MANDATORY', label: 'Bắt buộc', count: selectedGate.requirements.filter((r) => r.isMandatory).length },
                          { value: 'ACTION_NEEDED', label: 'Cần nộp / sửa', count: selectedGate.requirements.filter((r) => ['PENDING', 'REJECTED'].includes(r.verificationStatus)).length },
                          { value: 'ACCEPTED', label: 'Đã chấp thuận', count: selectedGate.requirements.filter((r) => r.verificationStatus === 'ACCEPTED').length },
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
                    </div>
                  )}

                  <div role="region" aria-label="Danh mục minh chứng, có thể cuộn ngang" tabIndex={0} className="ui-table-wrap">
                    <Table className="ui-table srt-evidence-table">
                      <TableHead>
                        <tr>
                          <th>Yêu cầu minh chứng</th>
                          <th>Phạm vi</th>
                          <th>Trạng thái</th>
                          <th>Phiên bản đã nộp</th>
                          <th className="ui-table__actions-col">Thao tác</th>
                        </tr>
                      </TableHead>
                      <tbody>
                        {filteredRequirements.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-10 text-center text-sm text-ink-muted">
                              Không có yêu cầu minh chứng khớp bộ lọc.
                            </td>
                          </tr>
                        ) : filteredRequirements.map((req) => {
                          const verifications = req.verifications ?? []
                          const acceptedCount = verifications.filter((v) => v.decision === 'ACCEPTED').length
                          const rejectedCount = verifications.filter((v) => v.decision === 'REJECTED').length
                          const requiredCount = req.requiredReviewerCount ?? ((req.scope === 'COMMON' || req.scope === 'INTEGRATION') && timeline.projectMode === 'INTERDISCIPLINARY' ? 2 : 1)
                          const isPartialApproval = requiredCount > 1 && req.verificationStatus === 'SUBMITTED' && acceptedCount > 0 && acceptedCount < requiredCount
                          const artifact = req.latestArtifact
                          const requiresLink = req.type === 'LINK' || req.type === 'EXTERNAL_LINK'
                          const isLegacyFileOnLinkReq = Boolean(artifact && !isLinkArtifact(artifact) && requiresLink && artifact.downloadUrl && (artifact.sizeBytes ?? 0) > 0)
                          const isBrokenLinkArtifact = Boolean(
                            artifact
                            && (isLinkArtifact(artifact) || (requiresLink && !isLegacyFileOnLinkReq))
                            && !safeEvidenceLink(artifact.linkUrl ?? artifact.filename),
                          )

                          return (
                            <tr key={req.id}>
                              <td className="max-w-[320px]">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="srt-req-title">{req.title}</span>
                                  {req.isMandatory && (
                                    <span className="srt-pill srt-pill--primary">Bắt buộc</span>
                                  )}
                                </div>
                                <span className="srt-req-code">{formatRequirementCode(req.code)}</span>

                                {req.templateDocumentId && (
                                  <button
                                    type="button"
                                    disabled={downloadingTemplateId === req.templateDocumentId}
                                    onClick={() => void handleDownloadTemplateDoc(req.templateDocumentId!, req.templateDocumentFileName)}
                                    className="srt-template-btn"
                                  >
                                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">description</span>
                                    <span>
                                      {downloadingTemplateId === req.templateDocumentId
                                        ? 'Đang tải…'
                                        : `Tải mẫu${req.templateDocumentTitle ? `: ${req.templateDocumentTitle}` : ''}`}
                                    </span>
                                  </button>
                                )}
                                {templateDownloadError && downloadingTemplateId === null && req.templateDocumentId && (
                                  <p role="alert" className="mt-1 text-xs text-status-error-text">{templateDownloadError}</p>
                                )}

                                {verifications.length > 0 ? (
                                  <ul className="mt-2 space-y-1.5" aria-label="Nhận xét của từng phản biện">
                                    {verifications.map((ver) => {
                                      const accepted = ver.decision === 'ACCEPTED'
                                      const rejected = ver.decision === 'REJECTED'
                                      return (
                                        <li
                                          key={`${ver.assignmentId}-${ver.reviewerId}`}
                                          className={`rounded-lg border px-2.5 py-1.5 text-xs ${
                                            accepted
                                              ? 'border-status-success-border bg-status-success-bg text-status-success-text'
                                              : rejected
                                                ? 'border-status-error-border bg-status-error-bg text-status-error-text'
                                                : 'border-hairline bg-canvas text-ink-soft'
                                          }`}
                                        >
                                          <div className="flex flex-wrap items-center justify-between gap-1">
                                            <strong className="font-semibold">[{ver.reviewerName}]</strong>
                                            <span>{accepted ? 'Chấp thuận' : rejected ? 'Yêu cầu sửa' : ver.decision}</span>
                                          </div>
                                          {ver.feedback && <p className="mt-0.5 text-sm leading-snug">{ver.feedback}</p>}
                                        </li>
                                      )
                                    })}
                                  </ul>
                                ) : req.reviewerFeedback ? (
                                  <p
                                    className={`mt-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                                      req.verificationStatus === 'ACCEPTED'
                                        ? 'border-status-success-border bg-status-success-bg text-status-success-text'
                                        : req.verificationStatus === 'REJECTED'
                                          ? 'border-status-error-border bg-status-error-bg text-status-error-text'
                                          : 'border-hairline bg-canvas text-ink-soft'
                                    }`}
                                  >
                                    <strong>Nhận xét:</strong> {req.reviewerFeedback}
                                  </p>
                                ) : null}
                              </td>

                              <td className="whitespace-nowrap">
                                <span className="srt-pill">{requirementTypeLabel(req.type)}</span>
                                <span className="block mt-1 text-xs text-ink-muted">{displayLabel(req.scope)}</span>
                              </td>

                              <td>
                                {isPartialApproval ? (
                                  <div className="space-y-1">
                                    <span className="srt-pill srt-pill--warning">
                                      {acceptedCount}/{requiredCount} đã duyệt
                                    </span>
                                    <span className="block text-xs text-ink-muted">Chờ phản biện còn lại</span>
                                  </div>
                                ) : requiredCount > 1 && req.verificationStatus === 'ACCEPTED' ? (
                                  <span className="srt-pill srt-pill--success">
                                    Chấp thuận ({acceptedCount}/{requiredCount})
                                  </span>
                                ) : requiredCount > 1 && req.verificationStatus === 'REJECTED' ? (
                                  <div className="space-y-1">
                                    {getVerificationBadge(req.verificationStatus, selectedGate.status)}
                                    <span className="block text-xs text-ink-muted">
                                      {acceptedCount} đạt · {rejectedCount} sửa
                                    </span>
                                  </div>
                                ) : (
                                  getVerificationBadge(req.verificationStatus, selectedGate.status)
                                )}
                              </td>

                              <td className="max-w-[260px]">
                                {artifact ? (
                                  <div className="space-y-1">
                                    <strong className="block break-words text-sm font-medium text-ink" title={artifact.linkUrl ?? artifact.filename}>
                                      v{artifact.version}: {evidenceArtifactLabel(artifact)}
                                    </strong>
                                    <div className="text-xs text-ink-muted tabular-nums">
                                      {dateTimeLabel(artifact.submittedAt)} · {formatSubmitter(artifact.submittedBy, artifact.submittedByName)}
                                    </div>
                                    {artifact.notes && (
                                      <div className="text-xs text-ink-muted italic line-clamp-2">&ldquo;{artifact.notes}&rdquo;</div>
                                    )}
                                    {artifact.scanStatus && artifact.scanStatus !== 'READY' && (
                                      <div
                                        role={artifact.scanStatus === 'QUARANTINED' ? 'alert' : 'status'}
                                        className={`rounded-md border px-2 py-1 text-xs font-medium ${
                                          artifact.scanStatus === 'QUARANTINED'
                                            ? 'border-status-error-border bg-status-error-bg text-status-error-text'
                                            : 'border-status-warning-border bg-status-warning-bg text-status-warning-text'
                                        }`}
                                      >
                                        Bảo mật: {displayLabel(artifact.scanStatus)}
                                        {artifact.scanDetails ? ` — ${artifact.scanDetails}` : ''}
                                      </div>
                                    )}
                                    {!artifact.downloadUrl && !isLinkArtifact(artifact) && !requiresLink && (
                                      <p className="text-xs text-ink-muted">Chưa có tệp được lưu để tải.</p>
                                    )}
                                    {isLegacyFileOnLinkReq && (
                                      <p className="text-xs font-medium text-status-warning-text">
                                        Cần nộp phiên bản mới bằng đường dẫn HTTPS hợp lệ.
                                      </p>
                                    )}
                                    {isBrokenLinkArtifact && (
                                      req.verificationStatus === 'ACCEPTED' ? (
                                        <p className="text-xs text-ink-muted italic">Đã được hội đồng xác nhận trực tiếp.</p>
                                      ) : (
                                        <p role="alert" className="text-xs text-status-error-text">Liên kết không hợp lệ (chỉ hỗ trợ HTTPS).</p>
                                      )
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-sm text-ink-muted">Chưa có tệp</span>
                                )}
                              </td>

                              <td className="ui-table__actions-col">
                                <div className="srt-action-cell">
                                  {artifact && artifact.scanStatus !== 'QUARANTINED' && (
                                    <EvidenceDownloadButton
                                      compact
                                      projectId={timeline.projectId}
                                      gateCode={selectedGate.code}
                                      requirement={req}
                                    />
                                  )}

                                  {req.verificationStatus === 'ACCEPTED' && selectedGate.status !== 'REVISION_REQUIRED' ? (
                                    <span className="srt-pill srt-pill--success">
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
                                        <div className="flex flex-col items-end gap-1">
                                          <button
                                            type="button"
                                            disabled
                                            aria-disabled="true"
                                            aria-describedby={`member-only-notice-${req.id}`}
                                            title={reasonLabel || 'Hồ sơ hiện bị khóa nộp'}
                                            className="srt-action-btn srt-action-btn--disabled"
                                          >
                                            {isRevision ? 'Nộp bản sửa' : artifact ? 'Nộp lại' : 'Nộp tài liệu'}
                                          </button>
                                          <span
                                            id={`member-only-notice-${req.id}`}
                                            className="max-w-[180px] truncate text-right text-xs text-ink-muted"
                                            title={reasonLabel || undefined}
                                          >
                                            {reasonLabel || 'Bị chặn nộp'}
                                          </span>
                                        </div>
                                      )
                                    }

                                    return (
                                      <button
                                        type="button"
                                        onClick={() => setActiveReqForSubmission(req)}
                                        className={`srt-action-btn ${isRevision ? 'srt-action-btn--danger' : 'srt-action-btn--primary'}`}
                                      >
                                        {req.scope === 'INDIVIDUAL'
                                          ? (isRevision ? 'Tải bản sửa' : 'Tải bản nháp')
                                          : (isRevision ? 'Nộp bản sửa' : artifact ? 'Nộp lại' : 'Nộp tài liệu')}
                                      </button>
                                    )
                                  })()}
                                </div>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </Table>
                  </div>

                  {onSubmitForReview && !isGateLocked && (!isOversightViewer || isGateFrozenInReview) && (
                    <div className="srt-sheet-footer">
                      {isGateFrozenInReview ? (
                        <span className="inline-flex items-center gap-2 text-sm font-semibold text-status-success-text">
                          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">lock</span>
                          Đã gửi hồ sơ thẩm định{submittedRound ? ` Vòng ${submittedRound}` : ''} — chờ Hội đồng duyệt.
                        </span>
                      ) : (
                        <>
                          <span className="text-sm text-ink-muted">
                            Kiểm tra đủ tệp bắt buộc trước khi gửi thẩm định.
                          </span>
                          <div className="flex flex-wrap items-center gap-3">
                            {submitError && <p role="alert" className="text-sm text-status-error-text">{submitError}</p>}
                            <button
                              type="button"
                              disabled={!canSubmitSelectedGate || submittingGate || selectedGate.requirements.some((req) => req.isMandatory && !req.latestArtifact)}
                              className="srt-submit-gate-btn"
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
                <div>
                  {(selectedGate.reviewerFeedbacks?.length ?? 0) > 0 && (
                    <div>
                      <div className="border-b border-hairline bg-table-header-bg px-5 py-2.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                        Kết luận Hội đồng Phản biện · {selectedGate.code}
                      </div>
                      <ul className="srt-feedback-list">
                        {selectedGate.reviewerFeedbacks!.map((item, index) => (
                          <li key={`${item.reviewerId}-${item.decidedAt ?? index}-${index}`} className="srt-feedback-item">
                            <div className="srt-feedback-item__head">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-ink">{item.reviewerName}</span>
                                {item.roundNumber != null && <span className="srt-pill">Vòng {item.roundNumber}</span>}
                                {item.decision && (
                                  <span className="srt-pill">
                                    {gateStatusLabels[item.decision as GateStatus] ?? displayLabel(item.decision)}
                                  </span>
                                )}
                              </div>
                              {item.decidedAt && <time dateTime={item.decidedAt}>{dateTimeLabel(item.decidedAt)}</time>}
                            </div>
                            <p className="m-0 whitespace-pre-wrap text-ink">{item.notes || 'Không có nhận xét bổ sung.'}</p>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div>
                    <div className="border-y border-hairline bg-table-header-bg px-5 py-2.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                      Nhận xét hướng dẫn · {selectedGate.code}
                    </div>
                    {gateFeedbacks.length > 0 ? (
                      <ul className="srt-feedback-list">
                        {gateFeedbacks.map((item, index) => (
                          <li key={`${item.submittedAt}-${index}`} className="srt-feedback-item">
                            <div className="srt-feedback-item__head">
                              <span className="font-semibold text-primary">{item.supervisorName ?? 'Giảng viên hướng dẫn'}</span>
                              <time dateTime={item.submittedAt}>{dateTimeLabel(item.submittedAt)}</time>
                            </div>
                            <p className="m-0 whitespace-pre-wrap text-ink">{item.feedback}</p>
                          </li>
                        ))}
                      </ul>
                    ) : (selectedGate.reviewerFeedbacks?.length ?? 0) === 0 ? (
                      <div className="ui-empty-calm">
                        <span className="material-symbols-outlined" aria-hidden="true">chat_bubble_outline</span>
                        <span>Chưa có nhận xét cho Chặng này.</span>
                      </div>
                    ) : (
                      <p className="px-5 py-4 text-sm text-ink-muted">Chưa có nhận xét riêng từ giảng viên hướng dẫn.</p>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: YÊU CẦU CHỈNH SỬA */}
              {activeTab === 'revisions' && (
                <div>
                  {revisionItems.length > 0 ? (
                    <ul className="srt-feedback-list">
                      {revisionItems.map((req) => (
                        <li key={req.id} className="srt-feedback-item space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <strong className="text-sm font-bold text-status-error-text">{req.title}</strong>
                              <span className="font-mono text-xs text-ink-muted">({formatRequirementCode(req.code)})</span>
                            </div>
                            <span className="srt-pill srt-pill--danger">
                              {req.verificationStatus === 'REJECTED' ? 'Cần nộp lại' : 'Cần chỉnh sửa'}
                            </span>
                          </div>
                          {req.reviewerFeedback && (
                            <p className="m-0 text-sm text-ink leading-relaxed">
                              <strong>Góp ý:</strong> {req.reviewerFeedback}
                            </p>
                          )}
                          {req.verifications && req.verifications.length > 0 && (
                            <ul className="space-y-1">
                              {req.verifications.map((ver) => (
                                <li key={`${ver.assignmentId}-${ver.reviewerId}`} className="text-sm text-ink-soft">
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
                                    className="srt-action-btn srt-action-btn--danger"
                                  >
                                    Nộp bản sửa đổi ngay
                                  </button>
                                )
                              }
                              return (
                                <span className="text-xs text-ink-muted">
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
                    <div className="ui-empty-calm">
                      <span className="material-symbols-outlined text-status-success-text" aria-hidden="true">check_circle</span>
                      <span>Không có yêu cầu chỉnh sửa tồn đọng.</span>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Sibling Checklist Panel (ZERO card-inside-card nesting!) */}
          {selectedGate && Number.isInteger(numericProjectId) && numericProjectId > 0 && (
            viewerRole === 'student' && selectedGate.hasPublishedChecklist === false ? (
              <section
                className="ui-sheet p-5 text-sm text-ink-muted"
                aria-label={`Bảng kiểm Chặng ${selectedGate.code}`}
              >
                <p className="m-0 font-semibold text-ink">Bảng kiểm Chặng {selectedGate.code} chưa được phát hành</p>
                <p className="mt-1 m-0">Khi giảng viên phát hành, các tiêu chí sẽ hiển thị tại đây.</p>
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

        {/* Right 35%: Pinned Feedback Sheet + Comments + Qualitative AI Preflight */}
        {hasRightColumn && (
          <aside className="srt-aside-col">
            {hasPinnedFeedback && selectedGate && (
              <section className="ui-sheet" aria-label={`Phản hồi ghim ${selectedGate.code}`}>
                <div className="ui-sheet__bar">
                  <h3 className="ui-sheet__title">Phản hồi ghim · {selectedGate.code}</h3>
                  <span className="srt-pill">
                    {gateFeedbacks.length + (selectedGate.reviewerFeedbacks?.length ?? 0)} mục
                  </span>
                </div>
                <ul className="srt-feedback-list">
                  {(selectedGate.reviewerFeedbacks ?? []).map((item, index) => (
                    <li key={`pin-rev-${item.reviewerId}-${item.decidedAt ?? index}-${index}`} className="srt-feedback-item">
                      <div className="srt-feedback-item__head">
                        <span className="font-semibold text-ink">{item.reviewerName}</span>
                        {item.decidedAt && <time dateTime={item.decidedAt}>{dateTimeLabel(item.decidedAt)}</time>}
                      </div>
                      <p className="m-0 whitespace-pre-wrap text-ink-soft">{item.notes || 'Không có nhận xét bổ sung.'}</p>
                    </li>
                  ))}
                  {gateFeedbacks.map((item, index) => (
                    <li key={`pin-sup-${item.submittedAt}-${index}`} className="srt-feedback-item">
                      <div className="srt-feedback-item__head">
                        <span className="font-semibold text-primary">{item.supervisorName ?? 'Giảng viên hướng dẫn'}</span>
                        <time dateTime={item.submittedAt}>{dateTimeLabel(item.submittedAt)}</time>
                      </div>
                      <p className="m-0 whitespace-pre-wrap text-ink">{item.feedback}</p>
                    </li>
                  ))}
                </ul>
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
