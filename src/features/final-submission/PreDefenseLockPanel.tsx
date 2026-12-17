import { useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { Link, useInRouterContext } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { EmbeddedDocumentViewer } from '../../components/ui/EmbeddedDocumentViewer'
import { InlineAlert } from '../../components/ui/InlineAlert'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { ImpactDiffSheet } from '../../components/ui/WorkspacePrimitives'
import { useActionConfirmation } from '../../components/ui/useActionConfirmation'
import { downloadDeliverableFile } from '../../services/api/deliverables.api'
import { getFileSafePreview } from '../../services/api/office-preview.api'
import { HttpError } from '../../services/http/http-client'
import { humanizeHttpError } from '../../services/http/humanize-http-error'
import {
  classifyMajorDiscipline,
  classifyTextDiscipline,
  DISCIPLINE_PILLS,
  resolveDefaultMentorDiscipline,
  type DisciplinePillKey,
} from '../../shared/discipline-filter'
import { resolveMajorDisplayName } from '../../shared/major-labels'
import { AuthSessionContext } from '../auth/context/auth-session-context'
import { ExecutionAccessContext } from '../execution/context/ExecutionAccessContext'
import * as checklistApi from '../review-gates/api/project-checklists-api'
import { mentorReviewFinalSubmission } from './final-submission-api'

const MIN_REOPEN_REASON_LENGTH = 10

interface PreDefenseLockPanelProps {
  projectId: number
  mode: 'mentor' | 'supervisor' | 'department'
  projectStatus?: string | null
  mentorMajorId?: number | null
  onChanged?: () => void
}

type MentorReviewEntry = NonNullable<checklistApi.PreDefenseLockStatusDto['mentorReviews']>[number]

interface DraftReviewFileItem {
  id: number
  fileName: string
  contentType: string
  sizeBytes: number
  deliverableTitle: string
  versionNumber: number
  wasRequired: boolean
  discipline: 'CNTT' | 'MKT' | 'INTEGRATION'
}

function resolvePendingMajorSummary(reviews: readonly MentorReviewEntry[]): string | null {
  const pending = reviews.filter((r) => r.decision !== 'APPROVED')
  const source = pending.length > 0 ? pending : reviews
  const names = Array.from(
    new Set(source.map((r) => resolveMajorDisplayName(r)).filter((n): n is string => Boolean(n))),
  )
  return names.length > 0 ? names.join(', ') : null
}

function findActiveMentorReview(
  reviews: readonly MentorReviewEntry[],
  activeUserId: number | null,
  activeMajorId: number | null,
): MentorReviewEntry | null {
  if (reviews.length === 0) return null
  if (activeUserId != null) {
    const ownReviews = reviews.filter((r) => Number(r.reviewerUserId) === Number(activeUserId))
    if (ownReviews.length === 0) return null
    if (activeMajorId != null) {
      return ownReviews.find(
        (r) => r.majorId != null && Number(r.majorId) === Number(activeMajorId),
      ) ?? null
    }
    return ownReviews.find((r) => r.decision === 'PENDING') ?? ownReviews[0]
  }
  if (activeMajorId != null) {
    const byMajor = reviews.filter((r) => r.majorId != null && Number(r.majorId) === Number(activeMajorId))
    return byMajor.find((r) => r.decision === 'PENDING') ?? byMajor[0] ?? null
  }
  return null
}

function formatLockError(reason: unknown, fallback: string, majorLabel?: string | null): string {
  if (reason instanceof HttpError) {
    const code = (reason.problem?.code ?? reason.problem?.errorCode ?? '').trim().toUpperCase()
    const disciplinePhrase = majorLabel ? `Cố vấn ${majorLabel}` : 'Cố vấn chuyên ngành'
    if (code === 'GATE_3_NOT_PASSED') return 'Chưa thể xác nhận hồ sơ: Chặng 3 chưa đạt điều kiện bảo vệ.'
    if (code === 'PEER_VOTING_REQUIRED' || code === 'BOX_VOTING_INCOMPLETE') {
      return 'Chưa thể gửi xác nhận: Nhóm chưa hoàn tất Đánh giá chéo nội bộ Mốc 4.'
    }
    if (code === 'MENTOR_MKT_REVIEW_REQUIRED' || code === 'MENTOR_REVIEW_PENDING') {
      return `Đang chờ ${disciplinePhrase} kiểm tra trước khi GVHD chính xác nhận.`
    }
    if (code === 'EVALUATION_ALREADY_STARTED') return 'Không thể mở lại hồ sơ: Đồ án đã chuyển sang giai đoạn bảo vệ.'
    if (code === 'STALE_CONCURRENCY_TOKEN') return 'Trạng thái hồ sơ vừa thay đổi. Dữ liệu đã được làm mới, vui lòng kiểm tra lại.'
    if (code === 'ADMIN_NOT_ACADEMIC_AUTHORITY' || reason.status === 403) {
      return 'Chỉ Cố vấn chuyên ngành, GVHD chính hoặc Cán bộ Khoa chủ trì mới có quyền thực hiện thao tác này.'
    }
    return humanizeHttpError(reason, fallback)
  }
  return fallback
}

function getStatusBadgeMeta(
  lockWorkflowStatus: checklistApi.PreDefenseLockStatusDto['lockWorkflowStatus'],
  pendingMajorSummary: string | null,
): { label: string; tone: 'neutral' | 'warning' | 'success' } {
  switch (lockWorkflowStatus) {
    case 'PENDING_MENTOR_CHECK':
      return {
        label: pendingMajorSummary
          ? `Chờ Cố vấn ${pendingMajorSummary} kiểm tra`
          : 'Chờ Cố vấn chuyên ngành kiểm tra',
        tone: 'warning',
      }
    case 'PENDING_SUPERVISOR_LOCK':
      return { label: 'Chờ GVHD chính xác nhận', tone: 'warning' }
    case 'LOCKED':
      return { label: 'Đã xác nhận', tone: 'success' }
    default:
      return { label: 'Đang soạn thảo', tone: 'neutral' }
  }
}

function getMentorDecisionBadge(review: MentorReviewEntry): { label: string; tone: 'warning' | 'success' | 'danger' } {
  if (review.decision === 'APPROVED') {
    const majorLabel = resolveMajorDisplayName(review)
    return {
      label: majorLabel ? `Phần ${majorLabel} đạt` : 'Phần chuyên ngành đạt',
      tone: 'success',
    }
  }
  if (review.decision === 'RETURNED') {
    return { label: 'Đã trả về chỉnh sửa', tone: 'danger' }
  }
  return { label: 'Đang kiểm tra', tone: 'warning' }
}

export function PreDefenseLockPanel({ projectId, mode, projectStatus, mentorMajorId, onChanged }: PreDefenseLockPanelProps) {
  const inRouter = useInRouterContext()
  const auth = useContext(AuthSessionContext)
  const executionAccess = useContext(ExecutionAccessContext)
  const { requestConfirmation, confirmationDialog } = useActionConfirmation()
  const [status, setStatus] = useState<checklistApi.PreDefenseLockStatusDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [notes, setNotes] = useState('')
  const [reason, setReason] = useState('')
  const [copiedSha, setCopiedSha] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [overrideDiffOpen, setOverrideDiffOpen] = useState(false)
  const [disciplineFilter, setDisciplineFilter] = useState<DisciplinePillKey>('ALL')
  const [disciplineTouched, setDisciplineTouched] = useState(false)
  const [splitPaneOpen, setSplitPaneOpen] = useState(mode === 'mentor' || mode === 'supervisor')
  const [selectedFileId, setSelectedFileId] = useState<number | null>(null)

  const activeUserId = auth?.session?.user?.id ?? executionAccess?.currentUserId ?? null
  const activeMentorMajorId = mentorMajorId ?? executionAccess?.supervisor?.majorId ?? null
  const projectMajors = executionAccess?.project?.majors ?? []

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const next = await checklistApi.getPreDefenseLockStatus(projectId)
      setStatus(next)
      setError(null)
    } catch (err) {
      if (err instanceof HttpError && (err.status === 404 || err.status === 403)) {
        setStatus(null)
        setError(null)
      } else {
        setError(formatLockError(err, 'Chưa tải được trạng thái xác nhận hồ sơ cuối kỳ.'))
      }
    } finally {
      setLoading(false)
    }
  }, [projectId])

  useEffect(() => { void load() }, [load])

  const mentorReviews = useMemo(() => status?.mentorReviews ?? [], [status?.mentorReviews])
  const myReview = mode === 'mentor' ? findActiveMentorReview(mentorReviews, activeUserId, activeMentorMajorId) : null
  const pendingMajorSummary = resolvePendingMajorSummary(mentorReviews)
  const myMajorLabel = resolveMajorDisplayName(myReview) ?? pendingMajorSummary
  const disciplinePartLabel = myMajorLabel ? `phần ${myMajorLabel}` : 'phần chuyên ngành'
  const disciplineMentorLabel = myMajorLabel ? `Cố vấn ${myMajorLabel}` : 'Cố vấn chuyên ngành'

  // Auto-focus Mentor's assigned discipline once review/major metadata is known
  const defaultMentorDiscipline = useMemo<DisciplinePillKey>(() => {
    if (mode !== 'mentor') return 'ALL'
    return resolveDefaultMentorDiscipline(projectMajors, activeMentorMajorId, myReview)
  }, [mode, projectMajors, activeMentorMajorId, myReview])

  const effectiveDiscipline: DisciplinePillKey = disciplineTouched ? disciplineFilter : defaultMentorDiscipline

  const draftFiles = useMemo<DraftReviewFileItem[]>(() => {
    const items = status?.draftItems ?? []
    const flattened: DraftReviewFileItem[] = []
    for (const item of items) {
      const discipline = classifyTextDiscipline(`${item.title} ${(item.files ?? []).map(f => f.fileName).join(' ')}`)
      for (const file of item.files ?? []) {
        flattened.push({
          id: file.id,
          fileName: file.fileName,
          contentType: file.contentType,
          sizeBytes: file.sizeBytes,
          deliverableTitle: item.title,
          versionNumber: item.versionNumber,
          wasRequired: item.wasRequired,
          discipline,
        })
      }
    }
    return flattened
  }, [status?.draftItems])

  const filteredDraftFiles = useMemo(() => {
    if (effectiveDiscipline === 'ALL') return draftFiles
    return draftFiles.filter(file => file.discipline === effectiveDiscipline)
  }, [draftFiles, effectiveDiscipline])

  const filteredMentorReviews = useMemo(() => {
    if (effectiveDiscipline === 'ALL' || effectiveDiscipline === 'INTEGRATION') return mentorReviews
    const matching = mentorReviews.filter(review => classifyMajorDiscipline(review) === effectiveDiscipline)
    return matching.length > 0 ? matching : mentorReviews
  }, [mentorReviews, effectiveDiscipline])

  const activePreviewFile = useMemo(() => {
    if (filteredDraftFiles.length === 0) return draftFiles[0] ?? null
    if (selectedFileId != null) {
      const explicit = filteredDraftFiles.find(file => file.id === selectedFileId)
      if (explicit) return explicit
    }
    return filteredDraftFiles[0]
  }, [filteredDraftFiles, draftFiles, selectedFileId])

  const showDisciplinePills =
    projectMajors.length > 1
    || mentorReviews.length > 0
    || mode === 'mentor'
    || draftFiles.length > 1

  const showSplitPane = splitPaneOpen && activePreviewFile !== null

  const handleDownloadDraftFile = useCallback(async (file: DraftReviewFileItem) => {
    const blob = await downloadDeliverableFile(file.id)
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = file.fileName
    anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }, [])

  const handleMentorDecision = async (decision: 'APPROVE_MENTOR_CHECK' | 'RETURN_TO_OPEN') => {
    if (!status || !myReview) return
    if (decision === 'RETURN_TO_OPEN' && !notes.trim()) {
      setError('Vui lòng nhập nhận xét lý do khi trả hồ sơ về cho nhóm chỉnh sửa.')
      return
    }
    setBusy(true); setError(null); setNotice(null)
    try {
      const reviewConcurrencyToken = myReview.concurrencyToken
      const updated = await mentorReviewFinalSubmission(projectId, {
        decision,
        notes: notes.trim() || null,
        concurrencyToken: reviewConcurrencyToken,
      })
      setStatus(updated as checklistApi.PreDefenseLockStatusDto)
      setNotes('')
      setNotice(
        decision === 'APPROVE_MENTOR_CHECK'
          ? `Đã xác nhận ${disciplinePartLabel} đạt. Hồ sơ đã chuyển sang bước tiếp theo để GVHD chính xác nhận phiên bản cuối.`
          : 'Đã trả hồ sơ về trạng thái Đang soạn thảo kèm nhận xét cho nhóm chỉnh sửa.',
      )
      onChanged?.()
    } catch (err) {
      if (err instanceof HttpError && err.status === 409) await load()
      setError(formatLockError(err, `Không thể xử lý kiểm tra ${disciplinePartLabel}.`, myMajorLabel))
    } finally {
      setBusy(false)
    }
  }

  const handleSupervisorDecision = async (decision: 'LOCK' | 'RETURN_TO_OPEN') => {
    if (!status) return
    if (decision === 'RETURN_TO_OPEN' && !notes.trim()) {
      setError('Vui lòng nhập ghi chú lý do khi trả hồ sơ về cho nhóm chỉnh sửa.')
      return
    }
    if (decision === 'LOCK') {
      const confirmed = await requestConfirmation({
        title: 'Xác nhận phiên bản cuối của đồ án?',
        description: 'Thao tác này sẽ chốt toàn bộ tài liệu bàn giao cuối kỳ và mở bước để nhóm nộp bài chính thức lên EduNext.',
        confirmLabel: 'Xác nhận phiên bản cuối',
      })
      if (confirmed === null) return
    }
    setBusy(true); setError(null); setNotice(null)
    try {
      const updated = await checklistApi.supervisorDecideFinalLock(projectId, {
        decision,
        notes: notes.trim() || undefined,
        concurrencyToken: status.draftConcurrencyToken ?? undefined,
      })
      setStatus(updated)
      setNotes('')
      setNotice(
        decision === 'LOCK'
          ? 'Đã xác nhận phiên bản cuối thành công. Nhóm có thể tải hồ sơ nộp lên EduNext.'
          : 'Đã trả hồ sơ về trạng thái Đang soạn thảo kèm ghi chú cho nhóm chỉnh sửa.',
      )
      onChanged?.()
    } catch (err) {
      if (err instanceof HttpError && err.status === 409) await load()
      setError(formatLockError(err, 'Không thể xử lý quyết định xác nhận hồ sơ.', pendingMajorSummary))
    } finally {
      setBusy(false)
    }
  }

  const handleOverrideConfirm = () => {
    if (!status) return
    if (!reason.trim()) {
      setError('Vui lòng nhập lý do bắt buộc trước khi thực hiện Xác nhận thay (Quá hạn).')
      return
    }
    setOverrideDiffOpen(true)
  }

  const executeOverrideConfirm = async () => {
    if (!status || !reason.trim()) return
    setBusy(true); setError(null); setNotice(null)
    try {
      const updated = await checklistApi.forceLockFinal(projectId, reason.trim(), status.draftConcurrencyToken ?? undefined)
      setOverrideDiffOpen(false)
      setStatus(updated)
      setReason('')
      setNotice('Đã thực hiện Xác nhận thay (Quá hạn) thành công cho hồ sơ bàn giao cuối kỳ.')
      onChanged?.()
    } catch (err) {
      setOverrideDiffOpen(false)
      if (err instanceof HttpError && err.status === 409) await load()
      setError(formatLockError(err, 'Không thể thực hiện Xác nhận thay (Quá hạn).', pendingMajorSummary))
    } finally {
      setBusy(false)
    }
  }

  const handleReopen = async () => {
    if (!status) return
    const trimmedReason = reason.trim()
    if (trimmedReason.length < MIN_REOPEN_REASON_LENGTH) {
      setError(`Vui lòng nhập lý do mở lại hồ sơ tối thiểu ${MIN_REOPEN_REASON_LENGTH} ký tự.`)
      return
    }
    const confirmed = await requestConfirmation({
      title: 'Mở lại hồ sơ bàn giao?',
      description: 'Đồ án sẽ quay về trạng thái Đang thực hiện và bản nháp được mở lại để nhóm chỉnh sửa.',
      confirmLabel: 'Xác nhận mở lại',
      danger: true,
    })
    if (confirmed === null) return
    setBusy(true); setError(null); setNotice(null)
    try {
      const updated = await checklistApi.reopenFinalLock(projectId, {
        reason: trimmedReason,
        concurrencyToken: status.draftConcurrencyToken ?? undefined,
      })
      setStatus(updated)
      setReason('')
      setNotice('Đã mở lại hồ sơ bàn giao để chỉnh sửa và gửi thông báo cho nhóm cùng GVHD.')
      onChanged?.()
    } catch (err) {
      if (err instanceof HttpError && err.status === 409) await load()
      setError(formatLockError(err, 'Không thể mở lại hồ sơ bàn giao.', pendingMajorSummary))
    } finally {
      setBusy(false)
    }
  }

  if (loading) return null
  if (!status) {
    if (!error) return null
    return (
      <InlineAlert
        tone="error"
        action={
          <Button variant="secondary" size="sm" className="min-h-10" onClick={() => void load()}>
            Thử lại
          </Button>
        }
      >
        {error}
      </InlineAlert>
    )
  }

  const badge = getStatusBadgeMeta(status.lockWorkflowStatus, pendingMajorSummary)
  const normalizedProjectStatus = (projectStatus ?? status.projectStatus ?? '').toUpperCase()
  const isProjectFinalized = normalizedProjectStatus === 'COMPLETED' || normalizedProjectStatus === 'ARCHIVED'
  const draftFileCount = typeof status.manifestFileCount === 'number'
    ? status.manifestFileCount
    : (status.draftItems ?? []).reduce((sum, item) => sum + (item.files?.length ?? 0), 0)
  const isWaitingMentor = status.lockWorkflowStatus === 'PENDING_MENTOR_CHECK'
  const isWaitingSupervisor = status.lockWorkflowStatus === 'PENDING_SUPERVISOR_LOCK'
  const isLocked = status.lockWorkflowStatus === 'LOCKED'
  const reopenReasonLength = reason.trim().length
  const reopenReasonTooShort = isLocked && reopenReasonLength > 0 && reopenReasonLength < MIN_REOPEN_REASON_LENGTH

  const handleCopySha = () => {
    if (!status.coldManifestSha256) return
    void navigator.clipboard?.writeText(status.coldManifestSha256).then(() => {
      setCopiedSha(true)
      window.setTimeout(() => setCopiedSha(false), 2000)
    }).catch(() => undefined)
  }

  const decisionPanel = (
    <section className="rounded-xl border border-hairline bg-card p-5 space-y-4" aria-label="Quy trình xác nhận hồ sơ bàn giao cuối kỳ">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-heading text-base font-bold text-ink">
            {mode === 'mentor'
              ? `Kiểm tra ${disciplinePartLabel} (Cố vấn chuyên ngành)`
              : mode === 'supervisor'
                ? 'Xác nhận phiên bản cuối (GVHD chính)'
                : 'Điều hành xác nhận hồ sơ cuối kỳ (Khoa chủ trì)'}
          </h2>
          {status.submissionCycle ? (
            <p className="mt-0.5 text-xs text-ink-muted">Đợt nộp lần {status.submissionCycle}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {draftFiles.length > 0 && (
            <button
              type="button"
              onClick={() => setSplitPaneOpen(open => !open)}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-primary/30 bg-primary-subtle px-2.5 py-1 text-xs font-semibold text-primary transition-colors hover:bg-primary/15"
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">vertical_split</span>
              <span>{showSplitPane ? 'Thu gọn xem song song' : 'Xem tài liệu song song'}</span>
            </button>
          )}
          <StatusBadge tone={badge.tone} label={badge.label} />
        </div>
      </div>

      {showDisciplinePills && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="ws-toolbar__segments" role="group" aria-label="Lọc chuyên ngành hồ sơ cuối kỳ">
            {DISCIPLINE_PILLS.map((pill) => (
              <button
                key={pill.key}
                type="button"
                className="ws-toolbar__segment"
                aria-pressed={effectiveDiscipline === pill.key}
                onClick={() => {
                  setDisciplineTouched(true)
                  setDisciplineFilter(pill.key)
                }}
              >
                {pill.label}
              </button>
            ))}
          </div>
          {draftFiles.length > 0 && (
            <span className="text-xs text-ink-muted">
              {filteredDraftFiles.length} / {draftFiles.length} tệp
            </span>
          )}
        </div>
      )}

      {filteredMentorReviews.length > 0 && (
        <div className="rounded-lg border border-hairline bg-canvas p-3 space-y-2">
          <p className="text-xs font-semibold text-ink-soft">Trạng thái kiểm tra của Cố vấn chuyên ngành</p>
          <ul className="space-y-1.5">
            {filteredMentorReviews.map((review) => {
              const meta = getMentorDecisionBadge(review)
              const reviewMajorLabel = resolveMajorDisplayName(review)
              return (
                <li key={review.reviewId} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="font-semibold text-ink">{review.reviewerName}</span>
                    {reviewMajorLabel ? (
                      <span className="ml-1.5 text-ink-muted">({reviewMajorLabel})</span>
                    ) : null}
                    {review.feedbackNotes ? <p className="mt-0.5 text-ink-muted">{review.feedbackNotes}</p> : null}
                  </div>
                  <StatusBadge tone={meta.tone} label={meta.label} />
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {status.coldManifestSha256 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline bg-canvas px-3 py-2">
          <p className="min-w-0 flex-1 font-mono text-xs text-ink-soft break-all">
            <strong>Mã kiểm toàn vẹn SHA-256:</strong> {status.coldManifestSha256}
          </p>
          <button
            type="button"
            onClick={handleCopySha}
            className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-md border border-hairline bg-card px-2.5 py-1 text-xs font-semibold text-ink-soft transition-colors hover:border-primary/35 hover:text-primary"
          >
            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
              {copiedSha ? 'check' : 'content_copy'}
            </span>
            <span>{copiedSha ? 'Đã sao chép' : 'Sao chép'}</span>
          </button>
        </div>
      )}

      {status.forceLockReason && (
        <p className="rounded-lg border border-status-warning-border bg-status-warning-bg px-3 py-2 text-xs text-status-warning-text">
          <strong>Xác nhận thay (Quá hạn) bởi Khoa chủ trì:</strong> {status.forceLockReason}
        </p>
      )}

      {error && <InlineAlert tone="error">{error}</InlineAlert>}
      {notice && <InlineAlert tone="success">{notice}</InlineAlert>}

      {/* CỐ VẤN CHUYÊN NGÀNH: Kiểm tra phần chuyên ngành khi PENDING_MENTOR_CHECK */}
      {mode === 'mentor' && isWaitingMentor && (
        !myReview ? (
          <InlineAlert tone="info">
            Bạn không có phân công kiểm tra chuyên ngành đang chờ cho đợt nộp này. Chế độ hiện tại chỉ hiển thị trạng thái kiểm tra.
          </InlineAlert>
        ) : myReview.decision === 'APPROVED' ? (
          <InlineAlert tone="success">
            Bạn đã xác nhận {disciplinePartLabel} đạt. Hồ sơ đang chờ các Cố vấn chuyên ngành khác (nếu có) hoàn tất trước khi chuyển sang GVHD chính.
          </InlineAlert>
        ) : (
          <div className="space-y-3 rounded-lg border border-primary/25 bg-primary-subtle/30 p-4">
            <p className="text-sm text-ink">
              Trưởng nhóm đã gửi hồ sơ cuối kỳ. Vui lòng kiểm tra {disciplinePartLabel} rồi xác nhận đạt hoặc trả về chỉnh sửa.
            </p>
            <label className="block text-xs font-semibold text-ink-soft">
              Nhận xét của {disciplineMentorLabel} (bắt buộc nếu trả về chỉnh sửa)
              <textarea
                rows={2}
                value={notes}
                disabled={busy}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={`Ghi nhận ngắn gọn kết quả kiểm tra ${disciplinePartLabel}...`}
                className="mt-1 w-full rounded-lg border border-hairline bg-card p-2.5 text-sm font-normal text-ink"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button className="min-h-10" disabled={busy} onClick={() => void handleMentorDecision('APPROVE_MENTOR_CHECK')}>
                {busy ? 'Đang xử lý…' : `Xác nhận ${disciplinePartLabel} đạt`}
              </Button>
              <Button className="min-h-10" variant="secondary" disabled={busy} onClick={() => void handleMentorDecision('RETURN_TO_OPEN')}>
                Trả về chỉnh sửa
              </Button>
            </div>
          </div>
        )
      )}

      {/* GVHD CHÍNH: Khóa nút Xác nhận phiên bản cuối khi PENDING_MENTOR_CHECK, mở khi PENDING_SUPERVISOR_LOCK */}
      {mode === 'supervisor' && (isWaitingMentor || isWaitingSupervisor) && (
        <div className="space-y-3 rounded-lg border border-primary/25 bg-primary-subtle/30 p-4">
          {isWaitingMentor ? (
            <p className="text-sm font-medium text-status-warning-text">
              Đang chờ {pendingMajorSummary ? `Cố vấn ${pendingMajorSummary}` : 'Cố vấn chuyên ngành'} kiểm tra{' '}
              {pendingMajorSummary ? `phần ${pendingMajorSummary}` : 'hồ sơ chuyên ngành'}. Bạn vẫn có thể trả hồ sơ về chỉnh sửa nếu cần.
            </p>
          ) : (
            <p className="text-sm text-ink">
              Trưởng nhóm đã hoàn tất nộp hồ sơ bàn giao cuối kỳ. Kiểm tra các tài liệu trước khi bấm Xác nhận phiên bản cuối.
            </p>
          )}
          <label className="block text-xs font-semibold text-ink-soft">
            Ghi chú của GVHD (bắt buộc nếu trả về chỉnh sửa)
            <textarea
              rows={2}
              value={notes}
              disabled={busy}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Nhập nhận xét kiểm tra hồ sơ hoặc nội dung nhóm cần bổ sung..."
              className="mt-1 w-full rounded-lg border border-hairline bg-card p-2.5 text-sm font-normal text-ink"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button
              className="min-h-10"
              disabled={busy || isWaitingMentor}
              onClick={() => void handleSupervisorDecision('LOCK')}
            >
              {busy ? 'Đang xử lý…' : 'Xác nhận phiên bản cuối'}
            </Button>
            <Button className="min-h-10" variant="secondary" disabled={busy} onClick={() => void handleSupervisorDecision('RETURN_TO_OPEN')}>
              Trả về chỉnh sửa
            </Button>
          </div>
        </div>
      )}

      {(mode === 'supervisor' || mode === 'mentor') && status.lockWorkflowStatus === 'OPEN' && (
        <p className="text-xs text-ink-muted">
          Nhóm đang soạn bản nháp bàn giao. Sau khi Trưởng nhóm gửi xác nhận phiên bản cuối, hộp duyệt sẽ mở tại đây.
        </p>
      )}

      {(mode === 'supervisor' || mode === 'mentor') && isLocked && (
        <InlineAlert tone="success">
          {isProjectFinalized ? (
            <><strong>Đồ án đã hoàn thành &amp; lưu trữ:</strong> Hồ sơ bàn giao cuối kỳ đã được chốt lưu trữ bất biến.</>
          ) : (
            <><strong>Đã xác nhận phiên bản cuối:</strong> Hồ sơ đã chốt, nhóm có thể tải gói tài liệu nộp lên cổng EduNext.</>
          )}
        </InlineAlert>
      )}

      {mode === 'department' && isLocked && (
        <InlineAlert
          tone="success"
          action={inRouter ? (
            <Link
              to={isProjectFinalized ? `/department/projects/${projectId}/result` : '/department/council-proposals'}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
            >
              <span>{isProjectFinalized ? 'Xem hồ sơ kết quả' : 'Mở Đề xuất Hội đồng'}</span>
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">arrow_forward</span>
            </Link>
          ) : undefined}
        >
          {isProjectFinalized ? (
            <><strong>Đồ án đã hoàn thành:</strong> Hồ sơ bàn giao cuối kỳ đã chốt và lưu trữ bất biến để đối chiếu học vụ.</>
          ) : (
            <><strong>Hồ sơ đã xác nhận:</strong> Nhóm có thể nộp bài lên EduNext và Khoa có thể sắp xếp Hội đồng bảo vệ.</>
          )}
        </InlineAlert>
      )}

      {mode === 'department' && !isProjectFinalized && (
        <div className="space-y-3 rounded-lg border border-hairline bg-canvas/50 p-4">
          <div className="space-y-0.5">
            <p className="text-xs font-bold text-ink-soft">
              {isLocked
                ? 'Thao tác ngoại lệ · Mở lại hồ sơ chỉnh sửa'
                : 'Thao tác ngoại lệ · Xác nhận thay (Quá hạn)'}
            </p>
            <p className="text-xs text-ink-muted">
              {isLocked
                ? 'Mở lại bản nháp khi nhóm cần bổ sung tệp trước khi chuyển sang Hội đồng bảo vệ.'
                : 'Chỉ dùng khi quá hạn nộp cuối hoặc GVHD chính vắng mặt.'}
            </p>
          </div>
          <label className="block text-xs font-semibold text-ink-soft">
            {isLocked ? `Lý do nghiệp vụ (bắt buộc, tối thiểu ${MIN_REOPEN_REASON_LENGTH} ký tự)` : 'Lý do nghiệp vụ (bắt buộc)'}
            <input
              type="text"
              value={reason}
              disabled={busy}
              aria-invalid={reopenReasonTooShort || undefined}
              onChange={(e) => {
                setReason(e.target.value)
                if (error) setError(null)
              }}
              placeholder={isLocked
                ? 'Ví dụ: Nhóm nộp nhầm bản cũ, cần mở lại để cập nhật...'
                : 'Ví dụ: Quá hạn nộp cuối hoặc GVHD vắng mặt...'}
              className="mt-1 min-h-10 w-full rounded-lg border border-hairline bg-card px-3 text-sm font-normal text-ink"
            />
          </label>
          {isLocked && (
            <p className={`text-xs ${reopenReasonTooShort ? 'font-medium text-status-error-text' : 'text-ink-muted'}`}>
              {reopenReasonTooShort
                ? `Cần tối thiểu ${MIN_REOPEN_REASON_LENGTH} ký tự để mở lại hồ sơ (hiện có ${reopenReasonLength}/${MIN_REOPEN_REASON_LENGTH} ký tự).`
                : `Độ dài lý do: ${reopenReasonLength}/${MIN_REOPEN_REASON_LENGTH} ký tự tối thiểu.`}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {!isLocked ? (
              <Button className="min-h-10" variant="danger" disabled={busy} onClick={() => void handleOverrideConfirm()}>
                {busy ? 'Đang xử lý…' : 'Xác nhận thay (Quá hạn)'}
              </Button>
            ) : (
              <Button className="min-h-10" variant="secondary" disabled={busy} onClick={() => void handleReopen()}>
                {busy ? 'Đang mở lại…' : 'Mở lại hồ sơ'}
              </Button>
            )}
          </div>
        </div>
      )}
    </section>
  )

  return (
    <div className="space-y-4">
      {confirmationDialog}
      <ImpactDiffSheet
        open={overrideDiffOpen}
        danger
        busy={busy}
        title="Xác nhận thay hồ sơ (Quá hạn)?"
        summary="Chỉ dùng khi quá hạn nộp hoặc GVHD vắng mặt. Hệ thống sẽ chốt phiên bản cuối, ghi nhận người thực hiện và lưu nhật ký kiểm toán."
        confirmLabel="Xác nhận thay (Quá hạn)"
        rows={[
          { label: 'Trạng thái hồ sơ', before: badge.label, after: 'Đã xác nhận (Xác nhận thay)', highlight: 'danger' },
          {
            label: 'Thành viên chịu ảnh hưởng',
            before: 'Đang mở chỉnh sửa',
            after: status.activeMemberCount != null ? `${status.activeMemberCount} sinh viên hoạt động` : 'Toàn bộ thành viên hoạt động của nhóm',
            highlight: 'warning',
          },
          {
            label: 'Mã kiểm toàn vẹn tệp (SHA-256)',
            before: 'Có thể chỉnh sửa',
            after: `Chốt bất biến ${draftFileCount} tệp (SHA-256)`,
            highlight: 'warning',
          },
          { label: 'Lý do kiểm toán', before: '', after: reason.trim() || '—', highlight: 'neutral' },
        ]}
        onClose={() => setOverrideDiffOpen(false)}
        onConfirm={() => void executeOverrideConfirm()}
      />

      {isWaitingMentor && (mode !== 'mentor' || myReview?.decision === 'PENDING') && (
        <InlineAlert tone="warning">
          <strong>
            {mode === 'mentor'
              ? `Cần kiểm tra bàn giao chuyên ngành (${disciplinePartLabel}):`
              : `Đang chờ Cố vấn chuyên ngành kiểm tra (${pendingMajorSummary ?? 'Chuyên ngành'}):`}
          </strong>{' '}
          {mode === 'mentor'
            ? 'Nhóm đã gửi hồ sơ bàn giao cuối kỳ. Hãy kiểm tra phần chuyên ngành và xác nhận đạt hoặc trả về chỉnh sửa để chuyển sang bước GVHD chính xác nhận.'
            : 'GVHD chính sẽ mở khóa nút Xác nhận phiên bản cuối ngay sau khi Cố vấn chuyên ngành hoàn tất kiểm tra.'}
        </InlineAlert>
      )}

      {showSplitPane && activePreviewFile ? (
        <div
          className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]"
          data-testid="final-check-split-pane"
        >
          <div className="min-w-0 space-y-2.5">
            {draftFiles.length > 1 && (
              <div
                className="flex flex-wrap items-center gap-1.5 rounded-xl border border-hairline bg-card p-2"
                role="tablist"
                aria-label="Chọn tài liệu xem song song"
              >
                {(filteredDraftFiles.length > 0 ? filteredDraftFiles : draftFiles).map(file => {
                  const selected = file.id === activePreviewFile.id
                  return (
                    <button
                      key={file.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setSelectedFileId(file.id)}
                      className={`inline-flex min-h-8 max-w-[260px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                        selected
                          ? 'border-primary bg-primary-subtle text-primary'
                          : 'border-hairline bg-canvas text-ink-soft hover:border-primary/40 hover:text-primary'
                      }`}
                      title={`${file.deliverableTitle} · ${file.fileName}`}
                    >
                      <span className="material-symbols-outlined shrink-0 text-[15px]" aria-hidden="true">description</span>
                      <span className="truncate">{file.fileName}</span>
                    </button>
                  )
                })}
                {filteredDraftFiles.length === 0 && (
                  <button
                    type="button"
                    onClick={() => { setDisciplineTouched(true); setDisciplineFilter('ALL') }}
                    className="ml-auto text-xs font-semibold text-primary hover:underline"
                  >
                    Xem tất cả ({draftFiles.length})
                  </button>
                )}
              </div>
            )}

            <EmbeddedDocumentViewer
              variant="pane"
              className="xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)]"
              ariaLabel="Trình xem tài liệu bàn giao cuối kỳ"
              fileId={activePreviewFile.id}
              heading={activePreviewFile.deliverableTitle}
              fileName={activePreviewFile.fileName}
              subtitle={`v${activePreviewFile.versionNumber}${activePreviewFile.wasRequired ? ' · Bắt buộc' : ''}`}
              fileSize={activePreviewFile.sizeBytes}
              contentType={activePreviewFile.contentType}
              preferPdfJsViewer
              annotationContext={{
                projectId,
                targetType: 'PROJECT_FILE',
                targetId: activePreviewFile.id,
                fileVersion: activePreviewFile.versionNumber,
              }}
              loadBlob={signal => downloadDeliverableFile(activePreviewFile.id, signal)}
              loadSafePreview={signal => getFileSafePreview(activePreviewFile.id, signal)}
              onDownload={() => handleDownloadDraftFile(activePreviewFile)}
              onClose={() => setSplitPaneOpen(false)}
              closeLabel="Thu gọn xem trước"
              downloadLabel="Tải gốc"
            />
          </div>
          <div className="min-w-0">{decisionPanel}</div>
        </div>
      ) : (
        decisionPanel
      )}
    </div>
  )
}
