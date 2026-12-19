import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { IconActionButton } from '../../../components/ui/IconActionButton'
import { getInitials } from '../../../components/ui/initials'
import { Modal } from '../../../components/ui/Modal'
import { displayLabel } from '../../../components/ui/display-label'
import { HttpError } from '../../../services/http/http-client'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import { listStageReviewSessions, type StageReviewSessionDto } from '../../../services/api/stage-reviews.api'
import {
  createAnchoredComment,
  listAnchoredComments,
  resolveAnchoredComment,
  type AnchoredComment,
} from '../../projects/api/project-hub-api'
import { downloadDepartmentDocument } from '../../department-documents/department-documents-api'
import { dateTimeLabel } from '../../execution/execution-utils'
import {
  formatGateDisplayTitle,
  humanizeDisciplineTag,
  normalizeSubstantiveNote,
  splitProjectDisplayTitle,
} from '../../../utils/projectDisplayTitle'
import { formatSessionRoleShort } from '../api/online-gate-schedule-api'
import type { DefenseReadinessSummary, GateStatus, StudentGateRequirement, StudentReviewTimelineDto } from '../types/review-gates.types'
import { ReviewSubmissionModal, type ReviewSubmissionPayload } from './ReviewSubmissionModal'
import { EvidenceDownloadButton } from './EvidenceDownloadButton'
import { DefenseReadinessChecker } from './DefenseReadinessChecker'
import { ProjectChecklistPanel } from './ProjectChecklistPanel'
import { evidenceArtifactLabel, isLinkArtifact, safeEvidenceLink } from '../utils/evidence-link'
import { gateStatusLabels, requirementTypeLabel } from '../utils/review-gate-labels'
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

function formatStageCodeHeading(code: string): string {
  const match = code.trim().match(/^G(\d+)$/i)
  if (match) return `Chặng ${match[1]}`
  return code.trim() || 'Chặng'
}

const SYSTEM_GATE_TITLE_RE = /^(?:(?:review\s*gate|gate)\s*\d*\s*$|(?:review\s*gate|gate)\s*\d*\s*[:—–·-]\s*\S|review\s+gate\s+\d+\b)/i

export function displayGateTitle(code: string | null | undefined, rawTitle: string | null | undefined): string {
  const cleaned = (rawTitle ?? '').replace(/\s+/g, ' ').trim()
  if (!cleaned || SYSTEM_GATE_TITLE_RE.test(cleaned)) {
    return formatGateDisplayTitle(code, cleaned)
  }
  return cleaned
}

const REVIEWER_PREFIXED_RE = /^\[([^\]]+)\]\s+(.+)$/
const TRIVIAL_ASCII_PASS_SET = new Set([
  'dat',
  'da dat',
  'dat yeu cau',
  'ok',
  'oke',
  'okay',
  'good',
  'tot',
  'pass',
  'passed',
  'accept',
  'accepted',
  'approved',
  'duyet',
  'da duyet',
  'chap thuan',
  'dong y',
])

function stripVietnamesePassNoise(rawNote: string): string {
  return rawNote
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[.!?,;]+$/g, '')
    .trim()
}

function isTrivialPositiveFeedback(rawNote: string | null | undefined): boolean {
  const cleaned = (rawNote ?? '').replace(/\s+/g, ' ').trim()
  if (!cleaned) return true
  if (!normalizeSubstantiveNote(cleaned)) return true
  return TRIVIAL_ASCII_PASS_SET.has(stripVietnamesePassNoise(cleaned))
}

function normalizeStandaloneFeedback(rawNote: string | null | undefined): string {
  const trimmed = rawNote?.trim() ?? ''
  if (!trimmed) return ''
  if (stripVietnamesePassNoise(trimmed) === 'dat') return 'Đạt'
  return trimmed
}

function extractSubstantiveRequirementFeedback(
  rawFeedback: string | null | undefined,
  verificationStatus: StudentGateRequirement['verificationStatus'],
  verifications: NonNullable<StudentGateRequirement['verifications']>,
): string | null {
  const trimmed = rawFeedback?.trim() ?? ''
  if (!trimmed) return null

  const isAlreadyInVerifications = (candidate: string) =>
    verifications.some((v) => {
      const vf = v.feedback?.trim()
      if (!vf) return false
      return vf === candidate || candidate.includes(vf)
    })

  const hasAcceptedReviewer = (reviewerName: string) => {
    const target = reviewerName.trim().toLowerCase()
    return verifications.some(
      (v) => v.decision === 'ACCEPTED' && v.reviewerName.trim().toLowerCase() === target,
    )
  }

  // Only split pipe/newline-joined entries when corroborated by rendered verifications
  // and matching the backend's "[Reviewer Name] note" aggregate pattern; never alter
  // unverified bracketed feedback like "[API] GET /items | [UI] Hiển thị danh sách".
  const candidateParts = trimmed
    .split(/(?:\s+\|\s+|\r?\n+)/)
    .map((part) => part.trim())
    .filter(Boolean)
  const isStructuredAggregate =
    verifications.length > 0
    && candidateParts.length > 0
    && candidateParts.every((part) => REVIEWER_PREFIXED_RE.test(part))

  if (isStructuredAggregate) {
    const kept = candidateParts.filter((part) => {
      const match = part.match(REVIEWER_PREFIXED_RE)
      if (!match) return true
      const reviewerName = match[1].trim()
      const body = match[2].trim()
      // Suppress trivial positive echoes ONLY when a matching ACCEPTED verdict chip is already rendered
      if (isTrivialPositiveFeedback(body) && hasAcceptedReviewer(reviewerName)) {
        return false
      }
      return !isAlreadyInVerifications(part) && !isAlreadyInVerifications(body)
    })
    if (kept.length === 0) return null
    if (kept.length === candidateParts.length) return trimmed
    return kept.join(' · ')
  }

  // Suppress trivial free-text echoes ONLY when the requirement already displays an ACCEPTED verdict
  const hasRenderedPositiveVerdict =
    verificationStatus === 'ACCEPTED' || verifications.some((v) => v.decision === 'ACCEPTED')
  if (isTrivialPositiveFeedback(trimmed) && hasRenderedPositiveVerdict) return null
  if (isAlreadyInVerifications(trimmed)) return null
  return normalizeStandaloneFeedback(trimmed)
}

function hasActionableRevision(req: StudentGateRequirement): boolean {
  if (req.verificationStatus === 'REJECTED' || req.verificationStatus === 'QUARANTINED') {
    return true
  }
  if (req.verificationStatus === 'ACCEPTED') {
    return false
  }
  const verifications = req.verifications ?? []
  if (verifications.some((v) => v.decision === 'REJECTED' || !isTrivialPositiveFeedback(v.feedback))) {
    return true
  }
  return Boolean(
    extractSubstantiveRequirementFeedback(req.reviewerFeedback, req.verificationStatus, verifications),
  )
}

function formatSubmitter(submittedBy?: string | null, submittedByName?: string | null): string {
  if (submittedByName?.trim()) return submittedByName.trim()
  if (!submittedBy?.trim()) return 'Thành viên nhóm'
  if (/^\d+$/.test(submittedBy.trim())) return 'Thành viên nhóm'
  return submittedBy.trim()
}

function formatCouncilTimestamp(value?: string | null): string {
  if (!value) return ''
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return dateTimeLabel(value)
  const timePart = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(parsed)
  const datePart = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(parsed)
  return `${timePart} · ${datePart}`
}

function humanizeScopeLabel(scope: string): string {
  const normalized = scope.trim().toUpperCase()
  if (normalized === 'COMMON') return 'Chung toàn nhóm'
  if (normalized === 'INTEGRATION') return 'Liên ngành'
  if (normalized === 'MAJOR_SPECIFIC') return 'Chuyên ngành'
  if (normalized === 'INDIVIDUAL') return 'Cá nhân'
  const humanized = humanizeDisciplineTag(scope)
  if (humanized && humanized !== scope) return humanized
  return displayLabel(scope)
}

function humanizeRequirementType(type: StudentGateRequirement['type']): string {
  const raw = String(type ?? '').trim()
  if (!raw) return 'Tài liệu'
  const fromTag = humanizeDisciplineTag(raw)
  if (fromTag && fromTag !== raw) return fromTag
  return requirementTypeLabel(type)
}

function humanizeBranchName(branch: { scope: string; name: string }): string {
  const rawName = branch.name?.trim()
  if (rawName) {
    const mapped = humanizeDisciplineTag(rawName)
    if (mapped) return mapped
  }
  return humanizeDisciplineTag(branch.scope) || displayLabel(branch.scope)
}

export function formatStagePct(value: number): string {
  return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(value)}%`
}

export function defenseReadinessLabel(status?: string | null, isReady?: boolean | null): string {
  if (isReady === false) return 'Chưa đủ điều kiện'
  if (isReady === true) return 'Đủ điều kiện'
  const normalized = status?.trim().toUpperCase()
  if (normalized === 'READY' || normalized === 'ELIGIBLE' || normalized === 'PASSED') return 'Đủ điều kiện'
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

const SEVERITY_LABELS: Record<AnchoredComment['severity'], string> = {
  INFO: 'Thông tin',
  WARNING: 'Cần lưu ý',
  CRITICAL: 'Nghiêm trọng',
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
  /** Optional external trigger state to open the Defense Readiness modal from the parent header. */
  defenseModalOpen?: boolean
  onDefenseModalOpenChange?: (open: boolean) => void
  /** Enables live anchored comments stream + composer inside the unified right feedback panel. */
  enableAnchoredComments?: boolean
  canCreateComment?: boolean
  canResolveComments?: boolean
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
  enableAnchoredComments = false,
  canCreateComment = false,
  canResolveComments = false,
}: StudentReviewTimelineProps) {
  const isOversightViewer = viewerRole === 'staff' || viewerRole === 'lecturer'
  const isStudentViewer = viewerRole === 'student'
  const [uncontrolledGateCode, setUncontrolledGateCode] = useState(timeline.currentGateCode || timeline.gates[0]?.code)
  const selectedGateCode = controlledGateCode && timeline.gates.some((g) => g.code === controlledGateCode)
    ? controlledGateCode
    : (uncontrolledGateCode && timeline.gates.some((g) => g.code === uncontrolledGateCode)
      ? uncontrolledGateCode
      : (timeline.currentGateCode || timeline.gates[0]?.code))
  const selectGate = (code: string) => {
    setUncontrolledGateCode(code)
    setReqFilter('ALL')
    setReqSearch('')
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
  const [reqSearch, setReqSearch] = useState('')
  const [reqFilter, setReqFilter] = useState<'ALL' | 'MANDATORY' | 'ACTION_NEEDED' | 'ACCEPTED' | 'REVISIONS'>('ALL')
  const [downloadingTemplateId, setDownloadingTemplateId] = useState<number | null>(null)
  const [templateDownloadError, setTemplateDownloadError] = useState<string | null>(null)
  const [stageReviewSessions, setStageReviewSessions] = useState<StageReviewSessionDto[]>([])
  const [stageScheduleError, setStageScheduleError] = useState<string | null>(null)
  const [stageScheduleRetryKey, setStageScheduleRetryKey] = useState(0)

  // Unified Right-Rail Anchored Comments state — strictly keyed by projectId:gateCode so switching
  // gates never leaks previous gate items, drafts, notices, or late responses across scopes.
  const numericProjectId = Number(timeline.projectId)
  const canLoadAnchoredComments = Boolean(enableAnchoredComments && Number.isInteger(numericProjectId) && numericProjectId > 0)
  const selectedGate = timeline.gates.find((g) => g.code === selectedGateCode) || timeline.gates[0]
  const activeGateCode = selectedGate?.code ?? ''
  const commentsScopeKey = canLoadAnchoredComments && activeGateCode ? `${numericProjectId}:${activeGateCode}` : ''

  const [commentsFetchState, setCommentsFetchState] = useState<{
    scopeKey: string
    status: 'ready' | 'error'
    items: AnchoredComment[]
    error: string | null
  } | null>(null)
  const [commentsRetrySeq, setCommentsRetrySeq] = useState(0)
  const [draftsByScope, setDraftsByScope] = useState<
    Record<string, { anchorRef: string; severity: 'INFO' | 'WARNING' | 'CRITICAL'; content: string }>
  >({})
  const [commentBusyScope, setCommentBusyScope] = useState<string | null>(null)
  const [commentActionFeedback, setCommentActionFeedback] = useState<{
    scopeKey: string
    error: string | null
    notice: string | null
  } | null>(null)

  const commentsFetchSeqRef = useRef(0)
  const commentsAbortRef = useRef<AbortController | null>(null)
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      commentsAbortRef.current?.abort()
    }
  }, [])

  const activeCommentsFetch = commentsScopeKey && commentsFetchState?.scopeKey === commentsScopeKey ? commentsFetchState : null
  const anchoredComments = activeCommentsFetch?.status === 'ready' ? activeCommentsFetch.items : []
  const commentsLoading = Boolean(commentsScopeKey && !activeCommentsFetch)
  const commentsError = activeCommentsFetch?.status === 'error' ? activeCommentsFetch.error : null
  const activeDraft = (commentsScopeKey ? draftsByScope[commentsScopeKey] : undefined) ?? {
    anchorRef: '',
    severity: 'INFO' as const,
    content: '',
  }
  const anchorRefInput = activeDraft.anchorRef
  const commentSeverity = activeDraft.severity
  const commentBody = activeDraft.content
  const commentBusy = Boolean(commentsScopeKey && commentBusyScope === commentsScopeKey)
  const commentActionError = commentsScopeKey && commentActionFeedback?.scopeKey === commentsScopeKey ? commentActionFeedback.error : null
  const commentActionNotice = commentsScopeKey && commentActionFeedback?.scopeKey === commentsScopeKey ? commentActionFeedback.notice : null

  const updateActiveDraft = useCallback(
    (patch: Partial<{ anchorRef: string; severity: 'INFO' | 'WARNING' | 'CRITICAL'; content: string }>) => {
      if (!commentsScopeKey) return
      setDraftsByScope((prev) => {
        const current = prev[commentsScopeKey] ?? { anchorRef: '', severity: 'INFO' as const, content: '' }
        return { ...prev, [commentsScopeKey]: { ...current, ...patch } }
      })
    },
    [commentsScopeKey],
  )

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

  const fetchScopedComments = useCallback(async (projectId: number, gateCode: string, scopeKey: string) => {
    commentsAbortRef.current?.abort()
    const controller = new AbortController()
    commentsAbortRef.current = controller
    const seq = ++commentsFetchSeqRef.current
    try {
      const list = await listAnchoredComments(projectId, gateCode, controller.signal)
      if (!mountedRef.current || controller.signal.aborted || seq !== commentsFetchSeqRef.current) return
      setCommentsFetchState({
        scopeKey,
        status: 'ready',
        items: Array.isArray(list) ? list : [],
        error: null,
      })
    } catch (reason) {
      if (!mountedRef.current || controller.signal.aborted || seq !== commentsFetchSeqRef.current) return
      if (reason instanceof HttpError && reason.status === 404) {
        setCommentsFetchState({ scopeKey, status: 'ready', items: [], error: null })
      } else {
        setCommentsFetchState({
          scopeKey,
          status: 'error',
          items: [],
          error: humanizeHttpError(reason, 'Chưa tải được nhận xét ghim theo tiêu chí.'),
        })
      }
    }
  }, [])

  useEffect(() => {
    if (!commentsScopeKey || !activeGateCode) {
      commentsAbortRef.current?.abort()
      return
    }
    void fetchScopedComments(numericProjectId, activeGateCode, commentsScopeKey)
    return () => {
      commentsAbortRef.current?.abort()
    }
  }, [commentsScopeKey, numericProjectId, activeGateCode, commentsRetrySeq, fetchScopedComments])

  const handleCreateAnchoredComment = async () => {
    if (!commentsScopeKey || !activeGateCode || !anchorRefInput.trim() || !commentBody.trim()) return
    const targetScopeKey = commentsScopeKey
    const targetProjectId = numericProjectId
    const targetGateCode = activeGateCode
    const submittedAnchor = anchorRefInput.trim()
    const submittedContent = commentBody.trim()
    const submittedSeverity = isStudentViewer && commentSeverity === 'CRITICAL' ? 'WARNING' : commentSeverity

    setCommentBusyScope(targetScopeKey)
    setCommentActionFeedback({ scopeKey: targetScopeKey, error: null, notice: null })
    // Invalidate any older in-flight GET so it cannot overwrite the upcoming mutation.
    commentsAbortRef.current?.abort()
    commentsFetchSeqRef.current++
    try {
      await createAnchoredComment(targetProjectId, targetGateCode, {
        anchorRef: submittedAnchor,
        severity: submittedSeverity,
        content: submittedContent,
      })
      if (!mountedRef.current) return
      setDraftsByScope((prev) => {
        const current = prev[targetScopeKey]
        if (!current) return prev
        return { ...prev, [targetScopeKey]: { ...current, content: '' } }
      })
      setCommentActionFeedback({ scopeKey: targetScopeKey, error: null, notice: 'Đã gửi nhận xét ghim.' })
      // Authoritative readback of comments + gate timeline so server-derived blockers stay synchronized.
      await fetchScopedComments(targetProjectId, targetGateCode, targetScopeKey)
      if (onReload) {
        try {
          await onReload()
        } catch {
          // Keep saved confirmation; timeline refresh is non-destructive.
        }
      }
    } catch (reason) {
      if (!mountedRef.current) return
      setCommentActionFeedback({
        scopeKey: targetScopeKey,
        error: humanizeHttpError(reason, 'Không thể gửi nhận xét ghim.'),
        notice: null,
      })
    } finally {
      if (mountedRef.current) {
        setCommentBusyScope((curr) => (curr === targetScopeKey ? null : curr))
      }
    }
  }

  const handleResolveAnchoredComment = async (commentId: number) => {
    if (!commentsScopeKey || !activeGateCode) return
    const targetScopeKey = commentsScopeKey
    const targetProjectId = numericProjectId
    const targetGateCode = activeGateCode

    setCommentBusyScope(targetScopeKey)
    setCommentActionFeedback({ scopeKey: targetScopeKey, error: null, notice: null })
    commentsAbortRef.current?.abort()
    commentsFetchSeqRef.current++
    try {
      await resolveAnchoredComment(targetProjectId, targetGateCode, commentId)
      if (!mountedRef.current) return
      setCommentActionFeedback({ scopeKey: targetScopeKey, error: null, notice: 'Đã đánh dấu xử lý nhận xét.' })
      await fetchScopedComments(targetProjectId, targetGateCode, targetScopeKey)
      if (onReload) {
        try {
          await onReload()
        } catch {
          // Non-destructive refresh failure leaves resolved state intact.
        }
      }
    } catch (reason) {
      if (!mountedRef.current) return
      setCommentActionFeedback({
        scopeKey: targetScopeKey,
        error: humanizeHttpError(reason, 'Không thể đánh dấu đã xử lý nhận xét này.'),
        notice: null,
      })
    } finally {
      if (mountedRef.current) {
        setCommentBusyScope((curr) => (curr === targetScopeKey ? null : curr))
      }
    }
  }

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

  const revisionItems = useMemo(
    () => (selectedGate?.requirements ?? []).filter(hasActionableRevision),
    [selectedGate],
  )

  const effectiveReqFilter = reqFilter === 'REVISIONS' && revisionItems.length === 0 ? 'ALL' : reqFilter

  const filteredRequirements = useMemo(() => {
    const list = selectedGate?.requirements ?? []
    const needle = reqSearch.trim().toLowerCase()
    return list.filter((req) => {
      if (effectiveReqFilter === 'MANDATORY' && !req.isMandatory) return false
      if (effectiveReqFilter === 'ACTION_NEEDED' && !['PENDING', 'REJECTED', 'QUARANTINED'].includes(req.verificationStatus)) return false
      if (effectiveReqFilter === 'ACCEPTED' && req.verificationStatus !== 'ACCEPTED') return false
      if (effectiveReqFilter === 'REVISIONS' && !hasActionableRevision(req)) {
        return false
      }
      if (!needle) return true
      return (
        req.title.toLowerCase().includes(needle)
        || req.code.toLowerCase().includes(needle)
        || (req.latestArtifact?.filename ?? '').toLowerCase().includes(needle)
      )
    })
  }, [selectedGate, effectiveReqFilter, reqSearch])

  const submissionRequirement = selectedGate?.requirements.find((req) => req.id === activeReqForSubmission?.id) ?? null
  const completedGatesCount = timeline.gates.filter((g) => g.status === 'PASSED').length
  const totalGatesCount = timeline.gates.length
  const gateFeedbacks = (timeline.supervisorFeedbacks ?? []).filter((item) => item.gateCode === selectedGate?.code)
  const reviewerFeedbacks = selectedGate?.reviewerFeedbacks ?? []

  const stepperModifier = totalGatesCount <= 1
    ? 'srt-stepper-rail--1'
    : totalGatesCount === 2
      ? 'srt-stepper-rail--2'
      : totalGatesCount >= 4
        ? 'srt-stepper-rail--4'
        : ''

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
  const actionNeededCount = (selectedGate?.requirements ?? []).filter((r) => ['PENDING', 'REJECTED', 'QUARANTINED'].includes(r.verificationStatus)).length
  const acceptedTotalCount = (selectedGate?.requirements ?? []).filter((r) => r.verificationStatus === 'ACCEPTED').length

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
  const splitName = splitProjectDisplayTitle(timeline.projectName)

  const openCriticalCount = anchoredComments.filter((c) => c.severity === 'CRITICAL' && c.status === 'OPEN').length
  const totalFeedbackCount = reviewerFeedbacks.length + gateFeedbacks.length + anchoredComments.length
  const showUnifiedFeedbackPanel = Boolean(
    selectedGate && (canLoadAnchoredComments || reviewerFeedbacks.length > 0 || gateFeedbacks.length > 0 || !aside),
  )
  const hasRightColumn = Boolean(showUnifiedFeedbackPanel || aside)

  const getStageSegmentStatusMeta = (status: GateStatus, isCurrent: boolean) => {
    switch (status) {
      case 'PASSED':
        return { icon: 'check_circle', label: 'Đã đạt', tone: 'success' as const }
      case 'FAILED':
        return { icon: 'cancel', label: 'Không đạt', tone: 'danger' as const }
      case 'REVISION_REQUIRED':
        return { icon: 'priority_high', label: 'Cần chỉnh sửa', tone: 'danger' as const }
      case 'IN_REVIEW':
        return { icon: 'schedule', label: 'Đang thẩm định', tone: 'primary' as const }
      case 'PLANNED':
        return { icon: isCurrent ? 'radio_button_checked' : 'radio_button_unchecked', label: isCurrent ? 'Mốc hiện tại' : 'Kế hoạch', tone: isCurrent ? ('primary' as const) : ('neutral' as const) }
      default:
        return { icon: 'lock', label: gateStatusLabels[status] ?? 'Chưa mở', tone: 'neutral' as const }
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

  return (
    <div className="review-gates-surface min-w-0 space-y-5">
      {/* Standalone compact context strip (rendered ONLY when used outside StudentReviewTimelinePage) */}
      {!hideContextHeader && (
        <div className="srt-standalone-strip">
          <div className="srt-standalone-strip__left">
            <span className="srt-project-name" title={splitName.fullTitle}>{splitName.shortTitle}</span>
            {timeline.effectivePolicyVersion && (
              <span className="srt-pill srt-pill--success">
                {/^v/i.test(timeline.effectivePolicyVersion)
                  ? timeline.effectivePolicyVersion
                  : `v${timeline.effectivePolicyVersion}`}
              </span>
            )}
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
          </div>

          <div className="ui-icon-group">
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

      {/* Unauthenticated deny-by-default notice (quiet compact bar — NO full-width yellow member banner!) */}
      {!isAuthenticated && (
        <p className="srt-notice border border-hairline bg-card text-ink-soft">
          <span>
            <strong className="text-ink">Thông báo phân quyền:</strong> Chưa phát hiện phiên làm việc sinh viên hợp lệ. Quyền nộp hồ sơ chỉ dành cho sinh viên thuộc nhóm đồ án.
          </span>
        </p>
      )}

      {/* Sleek Horizontal 3-Stage Stepper Capsule (Replaces 3 giant stacked cards + separate major row) */}
      <section className="srt-stepper-capsule" aria-label="Danh sách các Chặng đánh giá">
        <div className={`srt-stepper-rail ${stepperModifier}`} role="group" aria-label="Chọn Chặng đánh giá">
          {timeline.gates.map((gate) => {
            const isSelected = gate.code === selectedGateCode
            const isCurrent = gate.code === timeline.currentGateCode
            const meta = getStageSegmentStatusMeta(gate.status, isCurrent)
            const stageLabel = formatStageCodeHeading(gate.code)
            const displayTitle = displayGateTitle(gate.code, gate.title)
            return (
              <button
                key={gate.gateInstanceId}
                type="button"
                aria-pressed={isSelected}
                data-status={gate.status}
                onClick={() => selectGate(gate.code)}
                className="srt-stepper-seg"
              >
                <div className="srt-stepper-seg__top">
                  <span className={`srt-stepper-seg__indicator srt-stepper-seg__indicator--${meta.tone}`}>
                    <span className="material-symbols-outlined" aria-hidden="true">{meta.icon}</span>
                    <span className="srt-stepper-seg__code">{gate.code}</span>
                    {stageLabel !== gate.code && (
                      <span className="srt-stepper-seg__short">· {stageLabel}</span>
                    )}
                  </span>

                  <span className="srt-stepper-seg__badges">
                    {isCurrent && (
                      <span className="srt-stepper-seg__current">Mốc hiện tại</span>
                    )}
                    {!(isCurrent && gate.status === 'PLANNED') && (
                      <span className={`srt-stepper-seg__status srt-stepper-seg__status--${meta.tone}`}>
                        {meta.label}
                      </span>
                    )}
                  </span>
                </div>

                <span className="srt-stepper-seg__title" title={displayTitle}>
                  {displayTitle}
                </span>
              </button>
            )
          })}
        </div>

        {/* Integrated Compact Meta Ribbon: Active Stage Dates + Inline Major Progress Chips */}
        {selectedGate && (
          <div className="srt-stepper-meta">
            <div className="srt-stepper-meta__left">
              <span className="srt-stepper-meta__item">
                <span className="material-symbols-outlined" aria-hidden="true">calendar_today</span>
                <span>{formatGateWindow(selectedGate.windowStart, selectedGate.windowEnd)}</span>
              </span>

              <span className="srt-stepper-meta__sep" aria-hidden="true">·</span>

              <strong
                className={`srt-stepper-meta__verdict ${
                  selectedGate.status === 'PASSED' || isGateFrozenInReview
                    ? 'text-status-success-text'
                    : selectedGate.status === 'REVISION_REQUIRED' && canSubmitSelectedGate
                      ? 'text-status-warning-text'
                      : selectedGate.reviewEligibility === 'BLOCKED'
                        ? 'text-status-error-text'
                        : 'text-status-success-text'
                }`}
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

              {totalGatesCount > 0 && (
                <>
                  <span className="srt-stepper-meta__sep" aria-hidden="true">·</span>
                  <span className="srt-stepper-meta__progress">
                    Đã đạt ({completedGatesCount}/{totalGatesCount})
                    {timeline.taskProgress != null && (
                      <> · Công việc <strong className="text-ink">{formatStagePct(timeline.taskProgress)}</strong></>
                    )}
                  </span>
                </>
              )}
            </div>

            {timeline.projectMode === 'INTERDISCIPLINARY' && timeline.disciplineProgress && timeline.disciplineProgress.length > 0 && (
              <div className="srt-stepper-meta__branches" aria-label="Tiến độ theo chuyên ngành">
                {timeline.disciplineProgress.map((branch) => (
                  <span
                    key={branch.scope}
                    className={`srt-branch-chip ${branch.progress != null && branch.progress >= 100 ? 'srt-branch-chip--done' : ''}`}
                    title={branch.name}
                  >
                    <span>{humanizeBranchName(branch)}</span>
                    <strong>{branch.progress != null ? `${branch.progress}%` : '—'}</strong>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Clean 2-Column Editorial Review Studio (minmax(0, 1fr) Evidence List / 340px Unified Feedback Stream) */}
      <div className={hasRightColumn ? 'srt-studio-grid' : 'min-w-0'}>
        {/* Left Column: Hồ sơ & Minh chứng Chặng */}
        <div className="srt-main-col">
          {selectedGate && (
            <section className="srt-studio-card" aria-label={`Hồ sơ và minh chứng ${selectedGate.code}`}>
              <div className="srt-studio-card__head">
                <div className="srt-studio-card__title-group">
                  <h2 className="srt-studio-card__title">
                    Hồ sơ &amp; Minh chứng · {formatStageCodeHeading(selectedGate.code)}
                  </h2>
                  {mandatoryReqs.length > 0 && (
                    <span className={`srt-pill ${acceptedMandatoryCount >= mandatoryReqs.length ? 'srt-pill--success' : ''}`}>
                      {acceptedMandatoryCount}/{mandatoryReqs.length} bắt buộc đạt
                    </span>
                  )}
                </div>
                {(() => {
                  const stageHeading = formatStageCodeHeading(selectedGate.code)
                  const cleanGateTitle = displayGateTitle(selectedGate.code, selectedGate.title)
                  const subtitleText = selectedGate.objective?.trim()
                    || (cleanGateTitle && cleanGateTitle !== stageHeading ? cleanGateTitle : '')
                  return subtitleText ? (
                    <p className="srt-studio-card__objective">{subtitleText}</p>
                  ) : null
                })()}
              </div>

              {/* Contextual Session & Status Banners (only when active) */}
              {(stageScheduleError
                || publishedStageSessions.length > 0
                || selectedGate.scheduledSession
                || selectedGate.status === 'IN_REVIEW'
                || (selectedGate.status === 'PLANNED' && visibleBlockingReasons.length === 0 && mandatoryReqs.length > 0 && mandatoryReqs.every((req) => Boolean(req.latestArtifact)))
                || visibleBlockingReasons.length > 0) && (
                <div className="srt-banner-stack">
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
                    <div className="space-y-2" aria-label="Lịch phiên đánh giá Chặng đã công bố">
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
                                <span>{isOnline ? 'Trực tuyến' : 'Trực tiếp'}</span>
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
                              <span>Vào phòng họp trực tuyến</span>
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

              {/* ONE Single Flat Toolbar Row (NO box-inside-tab-inside-box!) */}
              {selectedGate.requirements.length > 0 && (
                <div className="srt-flat-toolbar">
                  <div className="srt-filter-pills" role="tablist" aria-label="Lọc danh mục minh chứng">
                    {([
                      ['ALL', 'Tất cả', selectedGate.requirements.length],
                      ['MANDATORY', 'Bắt buộc', mandatoryReqs.length],
                      ['ACTION_NEEDED', 'Cần xử lý', actionNeededCount],
                      ['ACCEPTED', 'Đã duyệt', acceptedTotalCount],
                    ] as const).map(([key, label, count]) => (
                      <button
                        key={key}
                        type="button"
                        role="tab"
                        aria-selected={effectiveReqFilter === key}
                        onClick={() => setReqFilter(key)}
                        className="srt-filter-pill"
                      >
                        <span>{label}</span>
                        <span className="srt-filter-pill__count">{count}</span>
                      </button>
                    ))}

                    {revisionItems.length > 0 && (
                      <button
                        type="button"
                        role="tab"
                        aria-selected={effectiveReqFilter === 'REVISIONS'}
                        onClick={() => setReqFilter('REVISIONS')}
                        className="srt-filter-pill srt-filter-pill--danger"
                      >
                        <span>Cần chỉnh sửa</span>
                        <span className="srt-filter-pill__count">{revisionItems.length}</span>
                      </button>
                    )}
                  </div>

                  <div className="srt-toolbar-end">
                    {(effectiveReqFilter !== 'ALL' || Boolean(reqSearch.trim())) && (
                      <button
                        type="button"
                        onClick={() => {
                          setReqFilter('ALL')
                          setReqSearch('')
                        }}
                        className="srt-clear-filter-btn"
                      >
                        Xóa bộ lọc
                      </button>
                    )}

                    {selectedGate.requirements.length > 1 && (
                      <div className="srt-inline-search">
                        <span className="material-symbols-outlined srt-inline-search__icon" aria-hidden="true">search</span>
                        <input
                          type="search"
                          value={reqSearch}
                          onChange={(e) => setReqSearch(e.target.value)}
                          placeholder="Tìm minh chứng..."
                          aria-label="Tìm minh chứng"
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Fixed-Column Semantic Evidence Grid List (CSS Grid list, zero nested cards-in-cards) */}
              {filteredRequirements.length === 0 ? (
                <div className="ui-empty-calm">
                  <span className="material-symbols-outlined" aria-hidden="true">inventory_2</span>
                  <span>
                    {selectedGate.requirements.length === 0
                      ? 'Chặng này chưa có yêu cầu minh chứng nào.'
                      : 'Không có yêu cầu minh chứng khớp bộ lọc.'}
                  </span>
                  {selectedGate.requirements.length > 0 && (effectiveReqFilter !== 'ALL' || Boolean(reqSearch.trim())) && (
                    <button
                      type="button"
                      onClick={() => {
                        setReqFilter('ALL')
                        setReqSearch('')
                      }}
                      className="srt-clear-filter-btn"
                    >
                      Xóa bộ lọc
                    </button>
                  )}
                </div>
              ) : (
                <div className="srt-evidence-wrap">
                  <div className="srt-evidence-head" aria-hidden="true">
                    <span>Hạng mục minh chứng</span>
                    <span>Phạm vi</span>
                    <span>Bản nộp mới nhất</span>
                    <span>Thẩm định</span>
                    <span className="srt-evidence-head__actions">Thao tác</span>
                  </div>

                  <ul className="srt-evidence-list" aria-label="Danh mục minh chứng Chặng">
                    {filteredRequirements.map((req) => {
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
                      const scopeTag = humanizeScopeLabel(req.scope)
                      const typeTag = humanizeRequirementType(req.type)
                      const distinctReqFeedback = extractSubstantiveRequirementFeedback(
                        req.reviewerFeedback,
                        req.verificationStatus,
                        verifications,
                      )

                      return (
                        <li
                          key={req.id}
                          aria-label={req.title}
                          data-status={req.verificationStatus}
                          className="srt-evidence-row"
                        >
                          {/* Col 1: Hạng mục minh chứng */}
                          <div className="srt-ev-col srt-ev-col--item">
                            <div className="srt-ev-title-line">
                              {req.isMandatory && (
                                <span
                                  className="srt-mandatory-dot"
                                  title="Minh chứng bắt buộc"
                                  aria-label="Bắt buộc"
                                />
                              )}
                              <span className="srt-req-title">{req.title}</span>
                            </div>

                            <p className="srt-ev-caption">
                              <span>{typeTag}</span>
                              <span aria-hidden="true">·</span>
                              <span>{req.isMandatory ? 'Bắt buộc' : 'Khuyến nghị'}</span>
                              {req.scope === 'INDIVIDUAL' && req.targetStudentName && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{req.targetStudentName}</span>
                                </>
                              )}
                            </p>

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
                              <p role="alert" className="m-0 text-xs text-status-error-text">{templateDownloadError}</p>
                            )}
                          </div>

                          {/* Col 2: Phạm vi (FIXED vertical alignment across every row) */}
                          <div className="srt-ev-col srt-ev-col--scope">
                            <span className="srt-scope-tag">{scopeTag}</span>
                          </div>

                          {/* Col 3: Bản nộp mới nhất (clean plain typography, ZERO nested gray pill box!) */}
                          <div className="srt-ev-col srt-ev-col--artifact">
                            {artifact ? (
                              <div className="srt-artifact-plain">
                                <div className="srt-artifact-line" title={artifact.linkUrl ?? artifact.filename}>
                                  <span className="material-symbols-outlined srt-artifact-line__icon" aria-hidden="true">
                                    {isLinkArtifact(artifact) ? 'link' : 'attach_file'}
                                  </span>
                                  <span className="srt-artifact-line__ver">v{artifact.version}</span>
                                  <span className="srt-artifact-line__sep" aria-hidden="true">·</span>
                                  <span className="srt-artifact-line__name">{evidenceArtifactLabel(artifact)}</span>
                                </div>

                                <p className="srt-artifact-meta">
                                  {dateTimeLabel(artifact.submittedAt)} · {formatSubmitter(artifact.submittedBy, artifact.submittedByName)}
                                </p>

                                {(() => {
                                  const rawArtifactNote = artifact.notes?.trim() ?? ''
                                  return rawArtifactNote && normalizeSubstantiveNote(rawArtifactNote) ? (
                                    <p className="srt-artifact-notes">&ldquo;{rawArtifactNote}&rdquo;</p>
                                  ) : null
                                })()}

                                {artifact.scanStatus && artifact.scanStatus !== 'READY' && (
                                  <p
                                    role={artifact.scanStatus === 'QUARANTINED' ? 'alert' : 'status'}
                                    className={`srt-artifact-alert ${
                                      artifact.scanStatus === 'QUARANTINED'
                                        ? 'srt-artifact-alert--danger'
                                        : 'srt-artifact-alert--warning'
                                    }`}
                                  >
                                    Bảo mật: {displayLabel(artifact.scanStatus)}
                                    {artifact.scanDetails ? ` — ${artifact.scanDetails}` : ''}
                                  </p>
                                )}

                                {!artifact.downloadUrl && !isLinkArtifact(artifact) && !requiresLink && (
                                  <p className="m-0 text-xs text-ink-muted">Chưa có tệp được lưu để tải.</p>
                                )}
                                {isLegacyFileOnLinkReq && (
                                  <p className="m-0 text-xs font-medium text-status-warning-text">
                                    Cần nộp phiên bản mới bằng đường dẫn HTTPS hợp lệ.
                                  </p>
                                )}
                                {isBrokenLinkArtifact && (
                                  req.verificationStatus === 'ACCEPTED' ? (
                                    <p className="m-0 text-xs text-ink-muted italic">Đã được hội đồng xác nhận trực tiếp.</p>
                                  ) : (
                                    <p role="alert" className="m-0 text-xs text-status-error-text">Liên kết không hợp lệ (chỉ hỗ trợ HTTPS).</p>
                                  )
                                )}
                              </div>
                            ) : (
                              <p className="srt-no-artifact">Chưa tải lên</p>
                            )}
                          </div>

                          {/* Col 4: Thẩm định (single status badge + clean compact reviewer lines) */}
                          <div className="srt-ev-col srt-ev-col--review">
                            <div className="srt-ev-status-wrap">
                              {isPartialApproval ? (
                                <div className="srt-partial-status">
                                  <span className="srt-pill srt-pill--warning">
                                    {acceptedCount}/{requiredCount} đã duyệt
                                  </span>
                                  <span className="text-xs text-ink-muted">Chờ phản biện còn lại</span>
                                </div>
                              ) : requiredCount > 1 && req.verificationStatus === 'ACCEPTED' ? (
                                <span className="srt-pill srt-pill--success">
                                  Chấp thuận ({acceptedCount}/{requiredCount})
                                </span>
                              ) : requiredCount > 1 && req.verificationStatus === 'REJECTED' ? (
                                <div className="srt-partial-status">
                                  {getVerificationBadge(req.verificationStatus, selectedGate.status)}
                                  <span className="text-xs text-ink-muted">
                                    {acceptedCount} đạt · {rejectedCount} sửa
                                  </span>
                                </div>
                              ) : (
                                getVerificationBadge(req.verificationStatus, selectedGate.status)
                              )}
                            </div>

                            {verifications.length > 0 && (
                              <ul className="srt-verdict-lines" aria-label="Nhận xét của từng phản biện">
                                {verifications.map((ver) => {
                                  const accepted = ver.decision === 'ACCEPTED'
                                  const rejected = ver.decision === 'REJECTED'
                                  const decisionText = accepted
                                    ? 'Đã duyệt'
                                    : rejected
                                      ? 'Yêu cầu sửa'
                                      : displayLabel(ver.decision)
                                  const rawVerFeedback = ver.feedback?.trim() ?? ''
                                  const substantiveFeedback = rawVerFeedback
                                    ? (accepted
                                      ? (!isTrivialPositiveFeedback(rawVerFeedback) ? normalizeStandaloneFeedback(rawVerFeedback) : null)
                                      : normalizeStandaloneFeedback(rawVerFeedback))
                                    : null

                                  return (
                                    <li
                                      key={`${ver.assignmentId}-${ver.reviewerId}`}
                                      className={`srt-verdict-line ${
                                        accepted
                                          ? 'srt-verdict-line--accepted'
                                          : rejected
                                            ? 'srt-verdict-line--rejected'
                                            : ''
                                      }`}
                                    >
                                      <span className="material-symbols-outlined srt-verdict-line__icon" aria-hidden="true">
                                        {accepted ? 'check' : rejected ? 'close' : 'info'}
                                      </span>
                                      <span className="srt-verdict-line__copy">
                                        <span className="srt-verdict-line__row">
                                          <strong className="srt-verdict-line__name" title={ver.reviewerName}>{ver.reviewerName}</strong>
                                          <span className="srt-verdict-line__decision">{decisionText}</span>
                                        </span>
                                        {substantiveFeedback && (
                                          <span className="srt-verdict-line__note">{substantiveFeedback}</span>
                                        )}
                                      </span>
                                    </li>
                                  )
                                })}
                              </ul>
                            )}

                            {distinctReqFeedback && (
                              <div
                                className={`srt-verdict-line srt-verdict-line--summary ${
                                  req.verificationStatus === 'ACCEPTED'
                                    ? 'srt-verdict-line--accepted'
                                    : req.verificationStatus === 'REJECTED'
                                      ? 'srt-verdict-line--rejected'
                                      : ''
                                }`}
                              >
                                <span className="material-symbols-outlined srt-verdict-line__icon" aria-hidden="true">
                                  {req.verificationStatus === 'ACCEPTED' ? 'check' : req.verificationStatus === 'REJECTED' ? 'priority_high' : 'chat_bubble_outline'}
                                </span>
                                <span className="srt-verdict-line__copy">
                                  <strong className="srt-verdict-line__name">Nhận xét:</strong>{' '}
                                  <span className="srt-verdict-line__note">{distinctReqFeedback}</span>
                                </span>
                              </div>
                            )}
                          </div>

                          {/* Col 5: Thao tác (FIXED right — uniform icon-only preview/download + submit action if applicable) */}
                          <div className="srt-ev-col srt-ev-col--actions">
                            <div className="srt-action-cell">
                              {artifact && artifact.scanStatus !== 'QUARANTINED' && (
                                <EvidenceDownloadButton
                                  compact
                                  projectId={timeline.projectId}
                                  gateCode={selectedGate.code}
                                  requirement={req}
                                />
                              )}

                              {req.verificationStatus === 'ACCEPTED' && selectedGate.status !== 'REVISION_REQUIRED' ? null : (() => {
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
                                  const effectiveReason = reasonLabel || 'Hồ sơ hiện bị khóa nộp'
                                  return (
                                    <div className="srt-disabled-upload">
                                      <button
                                        type="button"
                                        disabled
                                        aria-disabled="true"
                                        aria-describedby={`member-only-notice-${req.id}`}
                                        title={effectiveReason}
                                        className="srt-action-btn srt-action-btn--disabled"
                                      >
                                        {isRevision ? 'Nộp bản sửa' : artifact ? 'Nộp lại' : 'Nộp tài liệu'}
                                      </button>
                                      <span
                                        id={`member-only-notice-${req.id}`}
                                        className="srt-upload-reason"
                                        title={effectiveReason}
                                      >
                                        {effectiveReason}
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
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}

              {/* Studio Footer: Quiet 1-line inline member note + Official Submit CTA */}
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
                        {isStudentViewer && !isLeader
                          ? 'Thành viên nộp minh chứng cá nhân/ngành · Trưởng nhóm phụ trách gửi hồ sơ Chặng chính thức.'
                          : 'Kiểm tra đủ tệp bắt buộc trước khi gửi thẩm định.'}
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
            </section>
          )}

          {/* Sibling Checklist Panel */}
          {selectedGate && Number.isInteger(numericProjectId) && numericProjectId > 0 && (
            viewerRole === 'student' && selectedGate.hasPublishedChecklist === false ? (
              <section
                className="srt-studio-card p-5 text-sm text-ink-muted"
                aria-label={`Bảng kiểm Chặng ${selectedGate.code}`}
              >
                <p className="m-0 font-semibold text-ink">Bảng kiểm {formatStageCodeHeading(selectedGate.code)} chưa được phát hành</p>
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

        {/* Right Column (340px): ONE Unified Phản hồi & Nhận xét Chặng Studio Panel */}
        {hasRightColumn && (
          <aside className="srt-aside-col">
            {showUnifiedFeedbackPanel && selectedGate && (
              <section
                className="srt-feedback-studio"
                aria-label={`Phản hồi và nhận xét Chặng ${selectedGate.code}`}
              >
                <div className="srt-feedback-studio__head">
                  <div className="srt-feedback-studio__title-wrap">
                    <h3 className="srt-feedback-studio__title">Phản hồi &amp; Nhận xét</h3>
                    <span className="srt-pill srt-pill--mono">{selectedGate.code}</span>
                  </div>
                  <span className="srt-pill">{totalFeedbackCount} mục</span>
                </div>

                {openCriticalCount > 0 && (
                  <div className="srt-feedback-critical-bar" role="status">
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">error</span>
                    <span>{openCriticalCount} góp ý nghiêm trọng chưa giải quyết</span>
                  </div>
                )}

                {commentActionError && (
                  <div role="alert" className="srt-feedback-inline-msg srt-feedback-inline-msg--error">
                    {commentActionError}
                  </div>
                )}
                {commentActionNotice && (
                  <p role="status" className="srt-feedback-inline-msg srt-feedback-inline-msg--success">
                    {commentActionNotice}
                  </p>
                )}

                <div className="srt-feedback-stream">
                  {commentsError && (
                    <div className="srt-feedback-inline-msg srt-feedback-inline-msg--warning">
                      <span>{commentsError}</span>
                      <button
                        type="button"
                        onClick={() => setCommentsRetrySeq((s) => s + 1)}
                        className="srt-retry-link"
                      >
                        Thử lại
                      </button>
                    </div>
                  )}

                  {reviewerFeedbacks.length > 0 && (() => {
                    const passedCount = reviewerFeedbacks.filter((item) => {
                      const d = (item.decision ?? '').trim().toUpperCase()
                      return d === 'PASSED' || d === 'ACCEPTED'
                    }).length
                    const revisionCount = reviewerFeedbacks.filter((item) => {
                      const d = (item.decision ?? '').trim().toUpperCase()
                      return d === 'REVISION_REQUIRED' || d === 'REJECTED' || d === 'FAILED'
                    }).length
                    const totalCount = reviewerFeedbacks.length
                    const allPassed = passedCount === totalCount && totalCount > 0
                    const consensusTone = allPassed ? 'success' : revisionCount > 0 ? 'warning' : 'neutral'
                    const consensusIcon = allPassed ? 'verified' : revisionCount > 0 ? 'edit_note' : 'schedule'
                    const consensusText = allPassed
                      ? `${passedCount}/${totalCount} phản biện đã đạt`
                      : revisionCount > 0
                        ? `${revisionCount}/${totalCount} phản biện yêu cầu chỉnh sửa`
                        : `${passedCount}/${totalCount} phản biện đã thẩm định`

                    return (
                      <div className="srt-stream-group">
                        <div className="srt-stream-group__head">
                          <span className="srt-stream-group__label">Hội đồng thẩm định</span>
                        </div>
                        <div className={`srt-consensus-banner srt-consensus-banner--${consensusTone}`} role="status">
                          <span className="material-symbols-outlined srt-consensus-banner__icon" aria-hidden="true">
                            {consensusIcon}
                          </span>
                          <span>{consensusText}</span>
                        </div>
                        <ul className="srt-stream-list">
                          {reviewerFeedbacks.map((item, index) => {
                            const rawNotes = item.notes?.trim() ?? ''
                            const normalizedDecision = (item.decision ?? '').trim().toUpperCase()
                            const isPositiveDecision = normalizedDecision === 'PASSED' || normalizedDecision === 'ACCEPTED'
                            const isRevisionDecision = normalizedDecision === 'REVISION_REQUIRED' || normalizedDecision === 'REJECTED' || normalizedDecision === 'FAILED'
                            const cardTone = isPositiveDecision ? 'success' : isRevisionDecision ? 'warning' : 'neutral'
                            const verdictPillLabel = isPositiveDecision
                              ? 'Đạt'
                              : isRevisionDecision
                                ? 'Cần sửa'
                                : item.decision
                                  ? (gateStatusLabels[item.decision as GateStatus] ?? displayLabel(item.decision))
                                  : null
                            const hasDisplayableNote = Boolean(
                              rawNotes && (!isPositiveDecision || !isTrivialPositiveFeedback(rawNotes)),
                            )
                            const metaParts: string[] = []
                            if (item.roundNumber != null) metaParts.push(`Vòng ${item.roundNumber}`)
                            if (item.decidedAt) metaParts.push(formatCouncilTimestamp(item.decidedAt))

                            return (
                              <li
                                key={`rev-${item.reviewerId}-${item.decidedAt ?? index}-${index}`}
                                className={`srt-council-card srt-council-card--${cardTone}`}
                              >
                                <div className="srt-council-card__head">
                                  <div className="srt-council-card__identity">
                                    <span className={`srt-council-avatar srt-council-avatar--${cardTone}`} aria-hidden="true">
                                      {getInitials(item.reviewerName)}
                                    </span>
                                    <div className="srt-council-card__who">
                                      <span className="srt-council-card__name" title={item.reviewerName}>
                                        {item.reviewerName}
                                      </span>
                                      {metaParts.length > 0 && (
                                        <div className="srt-council-card__meta">
                                          {item.roundNumber != null && <span>Vòng {item.roundNumber}</span>}
                                          {item.roundNumber != null && item.decidedAt && <span aria-hidden="true">·</span>}
                                          {item.decidedAt && (
                                            <time dateTime={item.decidedAt}>{formatCouncilTimestamp(item.decidedAt)}</time>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                  {verdictPillLabel && (
                                    <span className={`srt-verdict-badge srt-verdict-badge--${cardTone}`}>
                                      {verdictPillLabel}
                                    </span>
                                  )}
                                </div>

                                {hasDisplayableNote ? (
                                  <div className="srt-council-quote">
                                    <p className="srt-stream-entry__body">
                                      {isPositiveDecision ? rawNotes : normalizeStandaloneFeedback(rawNotes)}
                                    </p>
                                  </div>
                                ) : isPositiveDecision ? (
                                  <p className="srt-council-confirm srt-council-confirm--success">
                                    <span className="material-symbols-outlined" aria-hidden="true">check_circle</span>
                                    <span>Xác nhận đạt tiêu chí Chặng</span>
                                  </p>
                                ) : isRevisionDecision ? (
                                  <p className="srt-council-confirm srt-council-confirm--warning">
                                    <span className="material-symbols-outlined" aria-hidden="true">edit_note</span>
                                    <span>Đề nghị bổ sung theo tiêu chí Chặng</span>
                                  </p>
                                ) : (
                                  <p className="srt-council-confirm">
                                    <span className="material-symbols-outlined" aria-hidden="true">schedule</span>
                                    <span>Chờ ghi nhận kết luận thẩm định</span>
                                  </p>
                                )}
                              </li>
                            )
                          })}
                        </ul>
                      </div>
                    )
                  })()}

                  {gateFeedbacks.length > 0 && (
                    <div className="srt-stream-group">
                      <div className="srt-stream-group__head">
                        <span className="srt-stream-group__label">Nhận xét hướng dẫn</span>
                        <span className="srt-stream-group__count">{gateFeedbacks.length}</span>
                      </div>
                      <ul className="srt-stream-list">
                        {gateFeedbacks.map((item, index) => (
                          <li key={`sup-${item.submittedAt}-${index}`} className="srt-council-card srt-council-card--primary">
                            <div className="srt-council-card__head">
                              <div className="srt-council-card__identity">
                                <span className="srt-council-avatar srt-council-avatar--primary" aria-hidden="true">
                                  {getInitials(item.supervisorName ?? 'GVHD')}
                                </span>
                                <div className="srt-council-card__who">
                                  <span className="srt-council-card__name">
                                    {item.supervisorName ?? 'Giảng viên hướng dẫn'}
                                  </span>
                                  <div className="srt-council-card__meta">
                                    <time dateTime={item.submittedAt}>{formatCouncilTimestamp(item.submittedAt)}</time>
                                  </div>
                                </div>
                              </div>
                            </div>
                            <div className="srt-council-quote">
                              <p className="srt-stream-entry__body">{item.feedback}</p>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {canLoadAnchoredComments && (
                    <div className="srt-stream-group">
                      <div className="srt-stream-group__head">
                        <span className="srt-stream-group__label">Nhận xét ghim theo tiêu chí</span>
                        <span className="srt-stream-group__count">{anchoredComments.length}</span>
                      </div>
                      {commentsLoading && anchoredComments.length === 0 ? (
                        <p className="srt-stream-muted">Đang tải nhận xét ghim…</p>
                      ) : anchoredComments.length > 0 ? (
                        <ul className="srt-stream-list">
                          {anchoredComments.map((comment) => {
                            const studentBlockedFromCritical =
                              isStudentViewer
                              && comment.severity === 'CRITICAL'
                              && (currentUserId == null || comment.createdBy !== currentUserId)
                            const sevTone =
                              comment.severity === 'CRITICAL'
                                ? 'danger'
                                : comment.severity === 'WARNING'
                                  ? 'warning'
                                  : 'primary'
                            return (
                              <li key={comment.id} className={`srt-council-card srt-council-card--${sevTone} srt-stream-entry--anchored`}>
                                <div className="srt-stream-entry__head">
                                  <span className={`srt-pill srt-pill--${sevTone === 'primary' ? 'neutral' : sevTone}`}>
                                    {SEVERITY_LABELS[comment.severity] ?? comment.severity}
                                  </span>
                                  <span className="srt-anchor-ref" title={comment.anchorRef}>
                                    <span className="material-symbols-outlined srt-anchor-ref__icon" aria-hidden="true">push_pin</span>
                                    <span className="truncate">{comment.anchorRef}</span>
                                  </span>
                                </div>
                                <div className="srt-council-quote">
                                  <p className="srt-stream-entry__body">{comment.content}</p>
                                </div>
                                <div className="srt-stream-entry__foot">
                                  {comment.status === 'OPEN' && canResolveComments && !studentBlockedFromCritical ? (
                                    <button
                                      type="button"
                                      disabled={commentBusy}
                                      onClick={() => void handleResolveAnchoredComment(comment.id)}
                                      className="srt-resolve-btn"
                                    >
                                      Đánh dấu đã xử lý
                                    </button>
                                  ) : comment.status === 'OPEN' && studentBlockedFromCritical ? (
                                    <span className="text-xs font-semibold text-status-warning-text">
                                      Chờ GVHD / Phản biện xác nhận
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-status-success-text">
                                      <span className="material-symbols-outlined text-[14px]" aria-hidden="true">check_circle</span>
                                      <span>{comment.status === 'RESOLVED' ? 'Đã xử lý' : displayLabel(comment.status)}</span>
                                    </span>
                                  )}
                                </div>
                              </li>
                            )
                          })}
                        </ul>
                      ) : reviewerFeedbacks.length === 0 && gateFeedbacks.length === 0 ? null : (
                        <div className="srt-pinned-empty">
                          <span className="material-symbols-outlined" aria-hidden="true">push_pin</span>
                          <span>Chưa có nhận xét ghim cho {formatStageCodeHeading(selectedGate.code)}.</span>
                        </div>
                      )}
                    </div>
                  )}

                  {!commentsLoading && totalFeedbackCount === 0 && !commentsError && (
                    <div className="srt-stream-empty">
                      <span className="material-symbols-outlined" aria-hidden="true">forum</span>
                      <p className="m-0">Chưa có phản hồi hoặc nhận xét cho {formatStageCodeHeading(selectedGate.code)}.</p>
                    </div>
                  )}
                </div>

                {/* Inline Composer cleanly docked at the bottom of the unified stream card */}
                {canLoadAnchoredComments && canCreateComment && (
                  <form
                    className="srt-feedback-composer"
                    onSubmit={(e) => {
                      e.preventDefault()
                      void handleCreateAnchoredComment()
                    }}
                  >
                    <div className="srt-composer-row">
                      <input
                        aria-label="Vị trí neo góp ý"
                        className="srt-composer-input"
                        placeholder="VD: Trang 12 / Mục 3.2"
                        value={anchorRefInput}
                        onChange={(e) => updateActiveDraft({ anchorRef: e.target.value })}
                      />
                      <select
                        aria-label="Mức độ góp ý"
                        className="srt-composer-select"
                        value={commentSeverity}
                        onChange={(e) => updateActiveDraft({ severity: e.target.value as 'INFO' | 'WARNING' | 'CRITICAL' })}
                      >
                        <option value="INFO">Thông tin</option>
                        <option value="WARNING">Cần lưu ý</option>
                        {!isStudentViewer && <option value="CRITICAL">Nghiêm trọng</option>}
                      </select>
                    </div>
                    <div className="srt-composer-send-row">
                      <input
                        aria-label="Nội dung góp ý neo"
                        className="srt-composer-input srt-composer-input--grow"
                        placeholder="Nhập nhận xét gắn vị trí tài liệu…"
                        value={commentBody}
                        onChange={(e) => updateActiveDraft({ content: e.target.value })}
                      />
                      <button
                        type="submit"
                        disabled={commentBusy || !anchorRefInput.trim() || !commentBody.trim()}
                        className="srt-composer-submit"
                      >
                        Gửi
                      </button>
                    </div>
                  </form>
                )}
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
