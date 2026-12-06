import { useCallback, useEffect, useState } from 'react'
import { Link, useInRouterContext } from 'react-router-dom'
import { env } from '../../app/config/env'
import { Button } from '../../components/ui/Button'
import { InlineAlert } from '../../components/ui/InlineAlert'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { ImpactDiffSheet } from '../../components/ui/WorkspacePrimitives'
import { useActionConfirmation } from '../../components/ui/useActionConfirmation'
import { HttpError } from '../../services/http/http-client'
import { humanizeHttpError } from '../../services/http/humanize-http-error'
import * as checklistApi from '../review-gates/api/project-checklists-api'

interface PreDefenseLockPanelProps {
  projectId: number
  mode: 'supervisor' | 'department'
  projectStatus?: string | null
  onChanged?: () => void
}

function formatLockError(reason: unknown, fallback: string): string {
  if (reason instanceof HttpError) {
    const code = reason.problem?.code ?? reason.problem?.errorCode
    if (code === 'GATE_3_NOT_PASSED') return 'Chưa thể khóa hồ sơ: Cổng Gate 3 (và các cổng chặn bảo vệ) chưa đạt.'
    if (code === 'EVALUATION_ALREADY_STARTED') return 'Không thể mở lại hồ sơ: Đồ án đã phát sinh phân công chấm hoặc phiếu đánh giá.'
    if (code === 'COLD_PACKAGE_INCOMPLETE') return 'Hồ sơ chấm nguội (Cold) chưa hoàn tất đủ các mục bắt buộc.'
    if (code === 'STALE_CONCURRENCY_TOKEN') return 'Trạng thái hồ sơ vừa thay đổi. Dữ liệu đã được làm mới, vui lòng kiểm tra lại.'
    if (code === 'ADMIN_NOT_ACADEMIC_AUTHORITY' || reason.status === 403) return 'Chỉ GVHD Chính (bước ký duyệt) hoặc Giáo vụ Khoa chủ trì (Khóa cưỡng chế / Mở lại) mới có quyền thực hiện thao tác này.'
    return humanizeHttpError(reason, fallback)
  }
  return fallback
}

const statusMeta: Record<checklistApi.PreDefenseLockStatusDto['lockWorkflowStatus'], { label: string; tone: 'neutral' | 'warning' | 'success' }> = {
  OPEN: { label: 'Đang soạn nháp', tone: 'neutral' },
  PENDING_SUPERVISOR_LOCK: { label: 'Chờ GVHD ký khóa', tone: 'warning' },
  LOCKED: { label: 'Đã khóa Final + Cold', tone: 'success' },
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
        setError(formatLockError(err, 'Chưa tải được trạng thái khóa hồ sơ Tiền-Defense.'))
      }
    } finally {
      setLoading(false)
    }
  }, [projectId])

  useEffect(() => { void load() }, [load])

  const handleSupervisorDecision = async (decision: 'LOCK' | 'RETURN_TO_OPEN') => {
    if (!status) return
    if (decision === 'RETURN_TO_OPEN' && !notes.trim()) {
      setError('Vui lòng nhập ghi chú lý do khi trả hồ sơ về cho nhóm chỉnh sửa.')
      return
    }
    if (decision === 'LOCK') {
      const confirmed = await requestConfirmation({
        title: 'Ký khóa đồng thời Final & Cold?',
        description: 'Thao tác này sẽ đóng băng toàn bộ tệp gói nộp cuối và hồ sơ chấm nguội trong một giao dịch duy nhất, chuyển đồ án sang trạng thái Bàn giao cuối kỳ.',
        confirmLabel: 'Xác nhận ký khóa',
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
      setNotice(decision === 'LOCK'
        ? 'Đã ký khóa thành công gói Final & Cold. Đồ án đã chuyển sang trạng thái Bàn giao cuối kỳ.'
        : 'Đã trả hồ sơ bàn giao về trạng thái Đang soạn nháp kèm ghi chú cho nhóm chỉnh sửa.')
      onChanged?.()
    } catch (err) {
      if (err instanceof HttpError && err.status === 409) await load()
      setError(formatLockError(err, 'Không thể xử lý quyết định khóa hồ sơ.'))
    } finally {
      setBusy(false)
    }
  }

  const [forceLockDiffOpen, setForceLockDiffOpen] = useState(false)

  const handleForceLock = () => {
    if (!status) return
    if (!reason.trim()) {
      setError('Vui lòng nhập lý do bắt buộc trước khi thực hiện Khóa cưỡng chế (Force-Lock).')
      return
    }
    setForceLockDiffOpen(true)
  }

  const executeForceLock = async () => {
    if (!status || !reason.trim()) return
    setBusy(true); setError(null); setNotice(null)
    try {
      const updated = await checklistApi.forceLockFinal(projectId, reason.trim(), status.draftConcurrencyToken ?? undefined)
      setForceLockDiffOpen(false)
      setStatus(updated)
      setReason('')
      setNotice('Đã thực hiện Khóa cưỡng chế (Force-Lock) thành công cho gói Final & Cold.')
      onChanged?.()
    } catch (err) {
      setForceLockDiffOpen(false)
      if (err instanceof HttpError && err.status === 409) await load()
      setError(formatLockError(err, 'Không thể thực hiện Force-Lock.'))
    } finally {
      setBusy(false)
    }
  }

  const handleReopen = async () => {
    if (!status) return
    if (!reason.trim()) {
      setError('Vui lòng nhập lý do bắt buộc khi mở lại hồ sơ bàn giao (Reopen).')
      return
    }
    const confirmed = await requestConfirmation({
      title: 'Mở lại hồ sơ bàn giao (Reopen)?',
      description: 'Chỉ thực hiện được khi chưa phát sinh bất kỳ phân công chấm hoặc phiếu chấm nào. Đồ án sẽ quay về trạng thái Đang thực hiện và bản nháp được mở lại để chỉnh sửa.',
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
          <Button variant="secondary" size="sm" className="min-h-11" onClick={() => void load()}>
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
        open={forceLockDiffOpen}
        danger
        busy={busy}
        title="Khóa cưỡng chế hồ sơ (Force-Lock)?"
        summary="Chỉ dùng khi quá hạn hoặc GVHD vắng mặt. Hệ thống sẽ đóng băng Final + Cold, ghi nhận người khóa cưỡng chế và lưu vết Audit Log."
        confirmLabel="Xác nhận Force-Lock"
        rows={[
          { label: 'Trạng thái hồ sơ', before: badge.label, after: 'Đã khóa (Khóa cưỡng chế)', highlight: 'danger' },
          {
            label: 'Thành viên chịu ảnh hưởng',
            before: 'Đang mở chỉnh sửa',
            after: status.activeMemberCount != null ? `${status.activeMemberCount} sinh viên hoạt động` : 'Toàn bộ thành viên hoạt động của nhóm',
            highlight: 'warning',
          },
          {
            label: 'Gói Final & Cold (SHA-256)',
            before: 'Có thể chỉnh sửa',
            after: `Đóng băng bất biến ${shaFileCount} tệp (SHA-256)`,
            highlight: 'warning',
          },
          { label: 'Lý do kiểm toán', before: '', after: reason.trim() || '—', highlight: 'neutral' },
        ]}
        onClose={() => setForceLockDiffOpen(false)}
        onConfirm={() => void executeForceLock()}
      />
      <section className="rounded-xl border border-hairline bg-card p-5 shadow-xs space-y-4" aria-label="Quy trình khóa hồ sơ Tiền-Defense 2 bước">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-ink">
              {mode === 'supervisor' ? 'Phê duyệt khóa hồ sơ Tiền-Defense (Bước 2 · GVHD Chính)' : 'Điều hành khóa hồ sơ Tiền-Defense (Khoa chủ trì)'}
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Quy trình 2 bước hợp nhất Final Submission &amp; Cold Package trong một giao dịch nguyên tử.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {env.coldReportEnabled && inRouter && (
              <Link
                to={`/${mode === 'department' ? 'department' : 'supervisor'}/projects/${projectId}/cold-reports`}
                className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-hairline bg-canvas px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary-subtle"
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">fact_check</span>
                {status.coldPackageId ? 'Xem hồ sơ Chấm nguội (Cold)' : 'Hồ sơ Chấm nguội (Chưa áp dụng)'}
              </Link>
            )}
            <StatusBadge tone={badge.tone} label={badge.label} />
          </div>
        </div>

        {status.coldManifestSha256 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline bg-canvas px-3 py-2">
            <p className="min-w-0 flex-1 font-mono text-xs text-ink-soft break-all">
              <strong>ColdManifest SHA-256:</strong> {status.coldManifestSha256}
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
            <strong>Khóa cưỡng chế bởi Khoa:</strong> {status.forceLockReason}
          </p>
        )}

        {error && <InlineAlert tone="error">{error}</InlineAlert>}
        {notice && <InlineAlert tone="success">{notice}</InlineAlert>}

        {mode === 'supervisor' && status.lockWorkflowStatus === 'PENDING_SUPERVISOR_LOCK' && (
          <div className="space-y-3 rounded-lg border border-primary/25 bg-primary-subtle/30 p-4">
            <p className="text-sm text-ink">
              Trưởng nhóm đã gửi yêu cầu khóa hồ sơ bàn giao cuối &amp; chấm nguội. Hãy kiểm tra các hạng mục bàn giao và hồ sơ Chấm nguội bên dưới trước khi ký khóa.
            </p>
            <label className="block text-xs font-semibold text-ink-soft">
              Ghi chú của GVHD (bắt buộc nếu Trả về chỉnh sửa)
              <textarea
                rows={2}
                value={notes}
                disabled={busy}
                onChange={e => setNotes(e.target.value)}
                placeholder="Nhập nhận xét kiểm tra hồ sơ hoặc nội dung nhóm cần bổ sung..."
                className="mt-1 w-full rounded-lg border border-hairline bg-card p-2.5 text-sm font-normal text-ink"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button className="min-h-11" disabled={busy} onClick={() => void handleSupervisorDecision('LOCK')}>
                {busy ? 'Đang xử lý…' : 'Ký khóa Final & Cold'}
              </Button>
              <Button className="min-h-11" variant="secondary" disabled={busy} onClick={() => void handleSupervisorDecision('RETURN_TO_OPEN')}>
                Trả về nhóm chỉnh sửa
              </Button>
            </div>
          </div>
        )}

        {mode === 'supervisor' && status.lockWorkflowStatus === 'OPEN' && (
          <p className="text-xs text-ink-muted">
            Nhóm đang soạn bản nháp bàn giao. Sau khi Trưởng nhóm bấm <strong>Gửi duyệt khóa cho GVHD</strong>, hộp phê duyệt Bước 2 sẽ mở tại đây.
          </p>
        )}

        {mode === 'supervisor' && status.lockWorkflowStatus === 'LOCKED' && (
          <InlineAlert tone="success">
            {isProjectFinalized ? (
              <>
                <strong>Đồ án đã hoàn thành &amp; công bố kết quả:</strong> Toàn bộ Hạng mục bàn giao và Hồ sơ Chấm nguội đã được chốt và lưu trữ bất biến.
              </>
            ) : (
              <>
                <strong>Đã duyệt &amp; ký khóa thành công:</strong> Toàn bộ Hạng mục bàn giao và Hồ sơ Chấm nguội đã được đóng băng và tự động chuyển sang Khoa/Bộ môn để phân công người chấm.
              </>
            )}
          </InlineAlert>
        )}

        {mode === 'department' && status.lockWorkflowStatus === 'LOCKED' && (
          <InlineAlert
            tone="success"
            action={inRouter ? (
              <Link
                to={isProjectFinalized ? `/department/projects/${projectId}/result` : `/department/projects/${projectId}/evaluators`}
                className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
              >
                <span>{isProjectFinalized ? 'Xem kết quả đã công bố' : 'Phân công người chấm ngay'}</span>
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">arrow_forward</span>
              </Link>
            ) : undefined}
          >
            {isProjectFinalized ? (
              <>
                <strong>Đồ án đã hoàn thành &amp; công bố kết quả:</strong> Gói bàn giao cuối kỳ và hồ sơ Chấm nguội đã được khóa và lưu trữ bất biến để đối chiếu học vụ.
              </>
            ) : (
              <>
                <strong>Hồ sơ đã sẵn sàng chấm điểm:</strong> Gói bàn giao cuối kỳ và hồ sơ Chấm nguội đã được khóa. Khoa/Bộ môn có thể tiến hành phân công giám khảo Chấm nguội và Hội đồng bảo vệ ngay.
              </>
            )}
          </InlineAlert>
        )}

        {mode === 'department' && !isProjectFinalized && (
          <div className="space-y-3 rounded-lg border border-hairline bg-canvas/50 p-4">
            <div className="space-y-0.5">
              <p className="text-xs font-bold uppercase tracking-wide text-ink-soft">
                {status.lockWorkflowStatus === 'LOCKED'
                  ? 'Thao tác ngoại lệ · Mở lại hồ sơ (Reopen)'
                  : 'Thao tác ngoại lệ · Khóa cưỡng chế (Force-Lock)'}
              </p>
              <p className="text-xs text-ink-muted">
                {status.lockWorkflowStatus === 'LOCKED'
                  ? 'Chỉ mở lại được khi chưa phát sinh bất kỳ phân công người chấm hoặc phiếu đánh giá nào.'
                  : 'Chỉ dùng khi quá hạn nộp cuối hoặc GVHD Chính vắng mặt để kịp tiến độ chấm nguội.'}
              </p>
            </div>
            <label className="block text-xs font-semibold text-ink-soft">
              Lý do nghiệp vụ (bắt buộc cho Force-Lock / Reopen)
              <input
                type="text"
                value={reason}
                disabled={busy}
                onChange={e => setReason(e.target.value)}
                placeholder={status.lockWorkflowStatus === 'LOCKED'
                  ? 'Ví dụ: Nhóm nộp nhầm bản cũ, chưa phát sinh phiếu chấm...'
                  : 'Ví dụ: Quá hạn nộp cuối hoặc GVHD vắng mặt, khóa để kịp chấm nguội...'}
                className="mt-1 min-h-11 w-full rounded-lg border border-hairline bg-card px-3 text-sm font-normal text-ink"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              {status.lockWorkflowStatus !== 'LOCKED' ? (
                <Button className="min-h-11" variant="danger" disabled={busy} onClick={() => void handleForceLock()}>
                  {busy ? 'Đang khóa…' : 'Khóa cưỡng chế (Force-Lock)'}
                </Button>
              ) : (
                <Button className="min-h-11" variant="secondary" disabled={busy} onClick={() => void handleReopen()}>
                  {busy ? 'Đang mở lại…' : 'Mở lại hồ sơ (Reopen)'}
                </Button>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
