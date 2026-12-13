import { useCallback, useEffect, useState } from 'react'
import { Link, useInRouterContext } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { InlineAlert } from '../../components/ui/InlineAlert'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { ImpactDiffSheet } from '../../components/ui/WorkspacePrimitives'
import { useActionConfirmation } from '../../components/ui/useActionConfirmation'
import { HttpError } from '../../services/http/http-client'
import { humanizeHttpError } from '../../services/http/humanize-http-error'
import * as checklistApi from '../review-gates/api/project-checklists-api'
import { mentorReviewFinalSubmission } from './final-submission-api'

interface PreDefenseLockPanelProps {
  projectId: number
  mode: 'mentor' | 'supervisor' | 'department'
  projectStatus?: string | null
  onChanged?: () => void
}

function formatLockError(reason: unknown, fallback: string): string {
  if (reason instanceof HttpError) {
    const code = reason.problem?.code ?? reason.problem?.errorCode
    if (code === 'GATE_3_NOT_PASSED') return 'Chưa thể xác nhận hồ sơ: Chặng 3 chưa đạt điều kiện bảo vệ.'
    if (code === 'BOX_VOTING_INCOMPLETE') return 'Chưa thể gửi xác nhận: Nhóm chưa hoàn tất Đánh giá chéo nội bộ Mốc 4.'
    if (code === 'MENTOR_REVIEW_PENDING') return 'Đang chờ Cố vấn Marketing kiểm tra phần Marketing trước khi GVHD chính xác nhận.'
    if (code === 'EVALUATION_ALREADY_STARTED') return 'Không thể mở lại hồ sơ: Đồ án đã chuyển sang giai đoạn bảo vệ.'
    if (code === 'STALE_CONCURRENCY_TOKEN') return 'Trạng thái hồ sơ vừa thay đổi. Dữ liệu đã được làm mới, vui lòng kiểm tra lại.'
    if (code === 'ADMIN_NOT_ACADEMIC_AUTHORITY' || reason.status === 403) {
      return 'Chỉ Cố vấn Marketing, GVHD chính hoặc Cán bộ Khoa chủ trì mới có quyền thực hiện thao tác này.'
    }
    return humanizeHttpError(reason, fallback)
  }
  return fallback
}

const statusMeta: Record<checklistApi.PreDefenseLockStatusDto['lockWorkflowStatus'], { label: string; tone: 'neutral' | 'warning' | 'success' }> = {
  OPEN: { label: 'Đang soạn thảo', tone: 'neutral' },
  PENDING_MENTOR_CHECK: { label: 'Chờ Cố vấn Marketing kiểm tra', tone: 'warning' },
  PENDING_SUPERVISOR_LOCK: { label: 'Chờ GVHD chính xác nhận', tone: 'warning' },
  LOCKED: { label: 'Đã xác nhận', tone: 'success' },
}

const mentorDecisionLabel: Record<'PENDING' | 'APPROVED' | 'RETURNED', { label: string; tone: 'warning' | 'success' | 'danger' }> = {
  PENDING: { label: 'Đang kiểm tra', tone: 'warning' },
  APPROVED: { label: 'Phần Marketing đạt', tone: 'success' },
  RETURNED: { label: 'Đã trả về chỉnh sửa', tone: 'danger' },
}

export function PreDefenseLockPanel({ projectId, mode, projectStatus, onChanged }: PreDefenseLockPanelProps) {
  const inRouter = useInRouterContext()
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

  const handleMentorDecision = async (decision: 'APPROVE_MENTOR_CHECK' | 'RETURN_TO_OPEN') => {
    if (!status) return
    if (decision === 'RETURN_TO_OPEN' && !notes.trim()) {
      setError('Vui lòng nhập nhận xét lý do khi trả hồ sơ về cho nhóm chỉnh sửa.')
      return
    }
    setBusy(true); setError(null); setNotice(null)
    try {
      const updated = await mentorReviewFinalSubmission(projectId, {
        decision,
        notes: notes.trim() || null,
        concurrencyToken: status.draftConcurrencyToken ?? null,
      })
      setStatus(updated as checklistApi.PreDefenseLockStatusDto)
      setNotes('')
      setNotice(
        decision === 'APPROVE_MENTOR_CHECK'
          ? 'Đã xác nhận phần Marketing đạt. Hồ sơ đã chuyển sang GVHD chính xác nhận phiên bản cuối.'
          : 'Đã trả hồ sơ về trạng thái Đang soạn thảo kèm nhận xét cho nhóm chỉnh sửa.',
      )
      onChanged?.()
    } catch (err) {
      if (err instanceof HttpError && err.status === 409) await load()
      setError(formatLockError(err, 'Không thể xử lý kiểm tra phần Marketing.'))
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
      setError(formatLockError(err, 'Không thể xử lý quyết định xác nhận hồ sơ.'))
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
      setError(formatLockError(err, 'Không thể thực hiện Xác nhận thay (Quá hạn).'))
    } finally {
      setBusy(false)
    }
  }

  const handleReopen = async () => {
    if (!status) return
    if (!reason.trim()) {
      setError('Vui lòng nhập lý do bắt buộc khi mở lại hồ sơ bàn giao.')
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
        reason: reason.trim(),
        concurrencyToken: status.draftConcurrencyToken ?? undefined,
      })
      setStatus(updated)
      setReason('')
      setNotice('Đã mở lại hồ sơ bàn giao để chỉnh sửa và gửi thông báo cho nhóm cùng GVHD.')
      onChanged?.()
    } catch (err) {
      if (err instanceof HttpError && err.status === 409) await load()
      setError(formatLockError(err, 'Không thể mở lại hồ sơ bàn giao.'))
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

  const badge = statusMeta[status.lockWorkflowStatus] ?? statusMeta.OPEN
  const normalizedProjectStatus = (projectStatus ?? status.projectStatus ?? '').toUpperCase()
  const isProjectFinalized = normalizedProjectStatus === 'COMPLETED' || normalizedProjectStatus === 'ARCHIVED'
  const draftFileCount = (status.draftItems ?? []).reduce((sum, item) => sum + (item.files?.length ?? 0), 0)
  const shaFileCount = status.manifestFileCount ?? draftFileCount
  const isWaitingMentor = status.lockWorkflowStatus === 'PENDING_MENTOR_CHECK'
  const isWaitingSupervisor = status.lockWorkflowStatus === 'PENDING_SUPERVISOR_LOCK'
  const mentorReviews = status.mentorReviews ?? []

  const handleCopySha = () => {
    if (!status.coldManifestSha256) return
    void navigator.clipboard?.writeText(status.coldManifestSha256).then(() => {
      setCopiedSha(true)
      window.setTimeout(() => setCopiedSha(false), 2000)
    }).catch(() => undefined)
  }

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
            after: `Chốt bất biến ${shaFileCount} tệp (SHA-256)`,
            highlight: 'warning',
          },
          { label: 'Lý do kiểm toán', before: '', after: reason.trim() || '—', highlight: 'neutral' },
        ]}
        onClose={() => setOverrideDiffOpen(false)}
        onConfirm={() => void executeOverrideConfirm()}
      />

      <section className="rounded-xl border border-hairline bg-card p-5 space-y-4" aria-label="Quy trình xác nhận hồ sơ bàn giao cuối kỳ">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-heading text-base font-bold text-ink">
              {mode === 'mentor'
                ? 'Kiểm tra phần Marketing (Cố vấn chuyên ngành)'
                : mode === 'supervisor'
                  ? 'Xác nhận phiên bản cuối (GVHD chính)'
                  : 'Điều hành xác nhận hồ sơ cuối kỳ (Khoa chủ trì)'}
            </h2>
            {status.submissionCycle ? (
              <p className="mt-0.5 text-xs text-ink-muted">Đợt nộp lần {status.submissionCycle}</p>
            ) : null}
          </div>
          <StatusBadge tone={badge.tone} label={badge.label} />
        </div>

        {mentorReviews.length > 0 && (
          <div className="rounded-lg border border-hairline bg-canvas p-3 space-y-2">
            <p className="text-xs font-semibold text-ink-soft">Trạng thái kiểm tra của Cố vấn chuyên ngành</p>
            <ul className="space-y-1.5">
              {mentorReviews.map((review) => {
                const meta = mentorDecisionLabel[review.decision] ?? mentorDecisionLabel.PENDING
                return (
                  <li key={review.reviewId} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-semibold text-ink">{review.reviewerName}</span>
                      {review.majorCode ? <span className="ml-1.5 font-mono text-ink-muted">({review.majorCode})</span> : null}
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

        {/* MENTOR MKT: Kiểm tra phần Marketing khi PENDING_MENTOR_CHECK */}
        {mode === 'mentor' && isWaitingMentor && (
          <div className="space-y-3 rounded-lg border border-primary/25 bg-primary-subtle/30 p-4">
            <p className="text-sm text-ink">
              Trưởng nhóm đã gửi hồ sơ cuối kỳ. Vui lòng kiểm tra phần Marketing rồi xác nhận đạt hoặc trả về chỉnh sửa.
            </p>
            <label className="block text-xs font-semibold text-ink-soft">
              Nhận xét của Cố vấn Marketing (bắt buộc nếu trả về chỉnh sửa)
              <textarea
                rows={2}
                value={notes}
                disabled={busy}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ghi nhận ngắn gọn kết quả kiểm tra phần Marketing..."
                className="mt-1 w-full rounded-lg border border-hairline bg-card p-2.5 text-sm font-normal text-ink"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button className="min-h-10" disabled={busy} onClick={() => void handleMentorDecision('APPROVE_MENTOR_CHECK')}>
                {busy ? 'Đang xử lý…' : 'Xác nhận phần Marketing đạt'}
              </Button>
              <Button className="min-h-10" variant="secondary" disabled={busy} onClick={() => void handleMentorDecision('RETURN_TO_OPEN')}>
                Trả về chỉnh sửa
              </Button>
            </div>
          </div>
        )}

        {/* GVHD CHÍNH: Khóa nút Xác nhận phiên bản cuối khi PENDING_MENTOR_CHECK, mở khi PENDING_SUPERVISOR_LOCK */}
        {mode === 'supervisor' && (isWaitingMentor || isWaitingSupervisor) && (
          <div className="space-y-3 rounded-lg border border-primary/25 bg-primary-subtle/30 p-4">
            {isWaitingMentor ? (
              <p className="text-sm font-medium text-status-warning-text">
                Đang chờ Cố vấn Marketing kiểm tra phần Marketing. Bạn vẫn có thể trả hồ sơ về chỉnh sửa nếu cần.
              </p>
            ) : (
              <p className="text-sm text-ink">
                Trưởng nhóm đã hoàn tất nộp hồ sơ bàn giao cuối kỳ. Kiểm tra các tài liệu bên dưới trước khi bấm Xác nhận phiên bản cuối.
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

        {(mode === 'supervisor' || mode === 'mentor') && status.lockWorkflowStatus === 'LOCKED' && (
          <InlineAlert tone="success">
            {isProjectFinalized ? (
              <><strong>Đồ án đã hoàn thành &amp; lưu trữ:</strong> Hồ sơ bàn giao cuối kỳ đã được chốt lưu trữ bất biến.</>
            ) : (
              <><strong>Đã xác nhận phiên bản cuối:</strong> Hồ sơ đã chốt, nhóm có thể tải gói tài liệu nộp lên cổng EduNext.</>
            )}
          </InlineAlert>
        )}

        {mode === 'department' && status.lockWorkflowStatus === 'LOCKED' && (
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
                {status.lockWorkflowStatus === 'LOCKED'
                  ? 'Thao tác ngoại lệ · Mở lại hồ sơ chỉnh sửa'
                  : 'Thao tác ngoại lệ · Xác nhận thay (Quá hạn)'}
              </p>
              <p className="text-xs text-ink-muted">
                {status.lockWorkflowStatus === 'LOCKED'
                  ? 'Mở lại bản nháp khi nhóm cần bổ sung tệp trước khi chuyển sang Hội đồng bảo vệ.'
                  : 'Chỉ dùng khi quá hạn nộp cuối hoặc GVHD chính vắng mặt.'}
              </p>
            </div>
            <label className="block text-xs font-semibold text-ink-soft">
              Lý do nghiệp vụ (bắt buộc)
              <input
                type="text"
                value={reason}
                disabled={busy}
                onChange={(e) => setReason(e.target.value)}
                placeholder={status.lockWorkflowStatus === 'LOCKED'
                  ? 'Ví dụ: Nhóm nộp nhầm bản cũ, cần mở lại để cập nhật...'
                  : 'Ví dụ: Quá hạn nộp cuối hoặc GVHD vắng mặt...'}
                className="mt-1 min-h-10 w-full rounded-lg border border-hairline bg-card px-3 text-sm font-normal text-ink"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              {status.lockWorkflowStatus !== 'LOCKED' ? (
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
    </div>
  )
}
