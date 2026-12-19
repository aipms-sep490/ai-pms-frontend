import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../../components/ui/Button'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { useActionConfirmation } from '../../../components/ui/useActionConfirmation'
import { WorkspaceEmptyState } from '../../../components/ui/WorkspaceState'
import { HttpError } from '../../../services/http/http-client'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import * as api from '../../academic/api/academic-blueprints-api'
import { dateTimeLabel } from '../../execution/execution-utils'

type StatusFilter = 'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL'

interface DepartmentDeadlineRequestsPanelProps {
  requests: api.GateDeadlineChangeRequestDto[]
  loading?: boolean
  loadError?: string | null
  onReload: () => Promise<void> | void
  onReviewed?: (message: string) => void
}

const GATE_STATUS_LABELS: Record<string, string> = {
  PLANNED: 'Đang mở',
  IN_REVIEW: 'Đang thẩm định',
  REVISION_REQUIRED: 'Cần chỉnh sửa',
  LOCKED: 'Chưa mở',
  PASSED: 'Đã đạt',
  FAILED: 'Không đạt',
}

function formatVnDateTime(value?: string | null): string {
  if (!value) return 'Chưa thiết lập'
  return dateTimeLabel(value)
}

export function DepartmentDeadlineRequestsPanel({
  requests,
  loading = false,
  loadError = null,
  onReload,
  onReviewed,
}: DepartmentDeadlineRequestsPanelProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('PENDING')
  const [search, setSearch] = useState('')
  const [reviewNotes, setReviewNotes] = useState<Record<number, string>>({})
  const [busyId, setBusyId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const { requestConfirmation, confirmationDialog } = useActionConfirmation()

  const counts = useMemo(() => {
    let pending = 0
    let approved = 0
    let rejected = 0
    for (const r of requests) {
      if (r.status === 'PENDING') pending += 1
      else if (r.status === 'APPROVED') approved += 1
      else if (r.status === 'REJECTED') rejected += 1
    }
    return { pending, approved, rejected, all: requests.length }
  }, [requests])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return requests.filter(r => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false
      if (!q) return true
      const haystack = `${r.projectCode ?? ''} ${r.projectTitle ?? ''} ${r.gateCode} ${r.requestedByName ?? ''} ${r.reason}`.toLowerCase()
      return haystack.includes(q)
    })
  }, [requests, statusFilter, search])

  const handleReview = async (req: api.GateDeadlineChangeRequestDto, decision: 'APPROVED' | 'REJECTED') => {
    const noteText = reviewNotes[req.id]?.trim() || ''
    if (noteText.length > 2000) {
      setError('Ghi chú xử lý không được vượt quá 2000 ký tự.')
      return
    }
    const projLabel = req.projectCode ?? `Đồ án #${req.projectId}`
    const confirmed = await requestConfirmation({
      title: decision === 'APPROVED'
        ? `Phê duyệt dời hạn Chặng ${req.gateCode} (${projLabel})?`
        : `Từ chối đề nghị dời hạn Chặng ${req.gateCode} (${projLabel})?`,
      description: decision === 'APPROVED'
        ? 'Ba mốc hạn mới sẽ áp dụng ngay cho Chặng đánh giá của đồ án này và thông báo cho nhóm.'
        : 'Đề nghị sẽ bị từ chối và giữ nguyên mốc hạn hiện tại của Chặng.',
      confirmLabel: decision === 'APPROVED' ? 'Xác nhận phê duyệt' : 'Xác nhận từ chối',
      danger: decision === 'REJECTED',
    })
    if (confirmed === null) return

    setBusyId(req.id)
    setError(null)
    setNotice(null)
    try {
      await api.reviewGateDeadlineChangeRequest(req.projectId, req.id, {
        decision,
        reviewNotes: noteText || undefined,
        concurrencyToken: req.concurrencyToken,
      })
      const msg = decision === 'APPROVED'
        ? `Đã phê duyệt dời hạn Chặng ${req.gateCode} cho đồ án ${projLabel}.`
        : `Đã từ chối đề nghị dời hạn Chặng ${req.gateCode} của đồ án ${projLabel}.`
      setNotice(msg)
      setReviewNotes(prev => {
        const next = { ...prev }
        delete next[req.id]
        return next
      })
      await onReload()
      onReviewed?.(msg)
    } catch (err) {
      if (err instanceof HttpError && err.status === 409) {
        setError(humanizeHttpError(err, 'Đơn đề nghị vừa được cập nhật đồng thời. Danh sách mới đã được tải lại.'))
        await onReload()
      } else {
        setError(humanizeHttpError(err, 'Không thể xử lý đơn đề nghị dời hạn Chặng.'))
      }
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section aria-label="Hàng đợi đề nghị dời hạn Chặng đánh giá" className="space-y-4">
      {confirmationDialog}
      {/* Header & Filter Bar */}
      <div className="rounded-xl border border-hairline bg-card p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-ink">Hàng đợi Đề nghị điều chỉnh hạn Chặng đánh giá</h3>
            <p className="text-xs text-ink-muted">
              Đối chiếu hạn cũ → hạn mới (giờ Việt Nam · UTC+7) và phê duyệt/từ chối các đề nghị điều chỉnh mốc Chặng trong phạm vi Khoa phụ trách.
            </p>
          </div>
          <Button size="sm" variant="secondary" icon="refresh" disabled={loading || busyId !== null} onClick={() => void onReload()}>
            Làm mới
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-3">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc đề nghị dời hạn theo trạng thái">
            {(
              [
                { value: 'PENDING', label: 'Chờ duyệt', count: counts.pending },
                { value: 'APPROVED', label: 'Đã phê duyệt', count: counts.approved },
                { value: 'REJECTED', label: 'Đã từ chối', count: counts.rejected },
                { value: 'ALL', label: 'Tất cả', count: counts.all },
              ] as const
            ).map(tab => {
              const active = statusFilter === tab.value
              return (
                <button
                  key={tab.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStatusFilter(tab.value)}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${
                    active
                      ? 'border-primary bg-primary text-white shadow-2xs'
                      : 'border-hairline bg-canvas text-ink-soft hover:border-line-strong hover:text-ink'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-xs tabular-nums ${
                      active
                        ? 'bg-white/20 text-white'
                        : tab.value === 'PENDING' && tab.count > 0
                          ? 'bg-status-warning-bg text-status-warning-text border border-status-warning-border'
                          : 'bg-card text-ink-muted border border-hairline'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              )
            })}
          </div>

          <label className="relative min-w-[240px] flex-1 sm:max-w-xs">
            <span className="sr-only">Tìm đề nghị dời hạn</span>
            <input
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Tìm theo mã đồ án, tên đồ án, Chặng, người gửi..."
              className="min-h-9 w-full rounded-lg border border-hairline bg-canvas px-3 text-xs text-ink placeholder:text-ink-muted focus:border-primary focus:outline-none"
            />
          </label>
        </div>
      </div>

      {notice && (
        <div role="status" className="rounded-xl border border-status-success-border bg-status-success-bg px-4 py-3 text-xs font-semibold text-status-success-text">
          {notice}
        </div>
      )}
      {(error || loadError) && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-status-error-border bg-status-error-bg px-4 py-3 text-xs font-semibold text-status-error-text">
          <span>{error ?? loadError}</span>
          {loadError && !error && (
            <Button size="sm" variant="secondary" onClick={() => void onReload()}>Thử tải lại</Button>
          )}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-hairline bg-card p-8 text-center text-sm text-ink-muted">
          Đang tải danh sách đề nghị dời hạn Chặng…
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-hairline bg-card p-6">
          <WorkspaceEmptyState
            title={statusFilter === 'PENDING' ? 'Không có đề nghị dời hạn nào đang chờ duyệt' : 'Không tìm thấy đề nghị dời hạn phù hợp'}
            message={
              statusFilter === 'PENDING'
                ? 'Khi sinh viên hoặc GVHD gửi đề nghị điều chỉnh mốc hạn Chặng đánh giá, đơn sẽ xuất hiện tại đây kèm đối chiếu Hạn cũ → Hạn mới.'
                : 'Thử chuyển sang bộ lọc trạng thái khác hoặc xóa từ khóa tìm kiếm.'
            }
          />
        </div>
      ) : (
        <ul className="space-y-4">
          {filtered.map(req => {
            const isPending = req.status === 'PENDING'
            const isApproved = req.status === 'APPROVED'
            const canDecide = req.canReview !== false
            const gateStatusLabel = req.gateStatus ? GATE_STATUS_LABELS[req.gateStatus] ?? req.gateStatus : null
            const showOldDiff = isPending

            return (
              <li key={req.id} className="rounded-xl border border-hairline bg-card p-5 shadow-2xs space-y-4 text-xs">
                {/* Card Top Meta */}
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-hairline pb-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md border border-primary/25 bg-primary-subtle px-2 py-0.5 font-mono text-xs font-extrabold text-primary">
                        Chặng {req.gateCode}
                      </span>
                      {gateStatusLabel && (
                        <StatusBadge
                          tone={req.gateStatus === 'PASSED' ? 'success' : req.gateStatus === 'REVISION_REQUIRED' ? 'warning' : 'neutral'}
                          label={`Trạng thái Chặng: ${gateStatusLabel}`}
                        />
                      )}
                      <StatusBadge
                        tone={isApproved ? 'success' : req.status === 'REJECTED' ? 'danger' : 'warning'}
                        label={isApproved ? 'Đã phê duyệt' : req.status === 'REJECTED' ? 'Đã từ chối' : 'Chờ Khoa duyệt'}
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-ink">
                      <Link
                        to={`/department/projects/${req.projectId}/governance`}
                        className="text-primary hover:underline"
                      >
                        {req.projectCode ?? `Đồ án #${req.projectId}`}
                      </Link>
                      {req.projectTitle && (
                        <>
                          <span className="text-ink-muted">—</span>
                          <span className="truncate">{req.projectTitle}</span>
                        </>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
                      <span>Người gửi: <strong className="font-semibold text-ink-soft">{req.requestedByName ?? 'Thành viên đồ án'}</strong></span>
                      <span className="tabular-nums">Gửi lúc: {formatVnDateTime(req.createdAt)}</span>
                      {req.reviewedAt && (
                        <span className="tabular-nums">
                          Xử lý lúc: {formatVnDateTime(req.reviewedAt)}{req.reviewedByName ? ` (${req.reviewedByName})` : ''}
                        </span>
                      )}
                    </div>
                  </div>
                  <Link
                    to={`/department/projects/${req.projectId}/governance`}
                    className="inline-flex min-h-9 shrink-0 items-center rounded-lg border border-hairline bg-canvas px-3 py-1.5 text-xs font-semibold text-ink-soft hover:border-primary hover:text-primary"
                  >
                    Mở hồ sơ đồ án ↗
                  </Link>
                </div>

                {/* Old -> New Deadlines Diff Grid */}
                <div className="grid gap-3 md:grid-cols-3">
                  {[
                    { label: 'Hạn nộp bài', oldVal: req.currentSubmissionDueAt, newVal: req.requestedSubmissionDueAt },
                    { label: 'Hạn kết thúc chấm', oldVal: req.currentReviewEndAt, newVal: req.requestedReviewEndAt },
                    { label: 'Hạn nộp bản sửa', oldVal: req.currentRevisionDueAt, newVal: req.requestedRevisionDueAt },
                  ].map(col => (
                    <div key={col.label} className="rounded-lg border border-hairline bg-canvas p-3 space-y-1.5">
                      <span className="block text-xs font-bold uppercase tracking-wide text-ink-muted">{col.label}</span>
                      {showOldDiff && col.oldVal ? (
                        <div className="space-y-1 tabular-nums">
                          <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                            <span>Hạn cũ:</span>
                            <span className="line-through">{formatVnDateTime(col.oldVal)}</span>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-xs font-bold text-primary">
                            <span>Hạn mới →</span>
                            <span>{formatVnDateTime(col.newVal)}</span>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2 text-xs font-bold tabular-nums text-ink">
                          <span>{isApproved ? 'Hạn đã áp dụng:' : 'Hạn đề xuất:'}</span>
                          <span>{formatVnDateTime(col.newVal)}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {/* Reason & Review Notes */}
                <div className="rounded-lg border border-hairline bg-canvas/50 p-3 space-y-1">
                  <p className="text-ink"><strong className="font-bold">Lý do đề nghị:</strong> {req.reason}</p>
                  {req.reviewNotes && (
                    <p className="text-ink-soft">
                      <strong className="font-bold">Ghi chú phản hồi của Khoa:</strong> {req.reviewNotes}
                    </p>
                  )}
                </div>

                {/* Review Action Controls */}
                {isPending && (
                  canDecide ? (
                    <div className="flex flex-wrap items-center gap-2 border-t border-hairline pt-3">
                      <input
                        type="text"
                        maxLength={2000}
                        aria-label={`Ghi chú xử lý đơn #${req.id}`}
                        placeholder="Nhập ghi chú phê duyệt hoặc lý do từ chối (tùy chọn)..."
                        value={reviewNotes[req.id] ?? ''}
                        disabled={busyId === req.id}
                        onChange={e => setReviewNotes(prev => ({ ...prev, [req.id]: e.target.value }))}
                        className="min-h-10 min-w-[220px] flex-1 rounded-lg border border-hairline bg-canvas px-3 text-xs text-ink focus:border-primary focus:outline-none"
                      />
                      <Button
                        size="sm"
                        disabled={busyId === req.id}
                        onClick={() => void handleReview(req, 'APPROVED')}
                      >
                        {busyId === req.id ? 'Đang xử lý…' : 'Phê duyệt'}
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={busyId === req.id}
                        onClick={() => void handleReview(req, 'REJECTED')}
                      >
                        Từ chối
                      </Button>
                    </div>
                  ) : (
                    <p className="border-t border-hairline pt-2.5 text-xs font-medium text-ink-muted">
                      Chỉ Khoa chủ trì của đồ án mới có quyền phê duyệt hoặc từ chối đề nghị dời hạn này.
                    </p>
                  )
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
