import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../../components/ui/Button'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { Pagination } from '../../../components/ui/Pagination'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../../components/ui/Table'
import { useClientPagination } from '../../../components/ui/useClientPagination'
import { WorkspaceEmptyState } from '../../../components/ui/WorkspaceState'
import {
  remindBroadcastTarget,
  verifyBroadcastTarget,
  type SupervisorBroadcastDto,
  type SupervisorBroadcastTargetDto,
} from '../../../services/api/supervisor-broadcasts.api'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'

function targetStatusMeta(status: string): { label: string; tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger' } {
  switch (status) {
    case 'VERIFIED': return { label: 'Đã xác nhận đạt', tone: 'success' }
    case 'SUBMITTED': return { label: 'Chờ GV duyệt', tone: 'info' }
    case 'NEEDS_REVISION': return { label: 'Cần bổ sung', tone: 'danger' }
    case 'ACKNOWLEDGED': return { label: 'Đã tiếp nhận', tone: 'warning' }
    default: return { label: 'Chưa đọc', tone: 'neutral' }
  }
}

function formatDateTimeVn(value?: string | null) {
  if (!value) return '—'
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
}

export function LecturerBroadcastsTab({
  broadcasts,
  loading,
  highlightBroadcastId,
  onOpenCreate,
  onTargetUpdated,
}: {
  broadcasts: SupervisorBroadcastDto[]
  loading: boolean
  highlightBroadcastId?: number | null
  onOpenCreate: () => void
  onTargetUpdated: (broadcastId: number, target: SupervisorBroadcastTargetDto) => void
}) {
  const [busyTargetId, setBusyTargetId] = useState<number | null>(null)
  const [revisionTarget, setRevisionTarget] = useState<{ broadcastId: number; target: SupervisorBroadcastTargetDto } | null>(null)
  const [revisionNote, setRevisionNote] = useState('')
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const broadcastsPager = useClientPagination(broadcasts, 5)

  const handleVerify = async (
    broadcastId: number,
    target: SupervisorBroadcastTargetDto,
    decision: 'VERIFIED' | 'NEEDS_REVISION',
    note?: string,
  ) => {
    setBusyTargetId(target.id)
    setFeedback(null)
    try {
      const updated = await verifyBroadcastTarget(broadcastId, target.id, {
        decision,
        note: note?.trim() || null,
        concurrencyToken: target.concurrencyToken,
      })
      onTargetUpdated(broadcastId, updated)
      setRevisionTarget(null)
      setRevisionNote('')
      setFeedback({
        tone: 'success',
        text: decision === 'VERIFIED'
          ? `Đã xác nhận đạt cho nhóm ${target.projectCode}.`
          : `Đã gửi yêu cầu bổ sung tới nhóm ${target.projectCode}.`,
      })
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Không thể cập nhật trạng thái nhóm.') })
    } finally {
      setBusyTargetId(null)
    }
  }

  const handleRemind = async (broadcastId: number, target: SupervisorBroadcastTargetDto) => {
    setBusyTargetId(target.id)
    setFeedback(null)
    try {
      const updated = await remindBroadcastTarget(broadcastId, target.id)
      onTargetUpdated(broadcastId, updated)
      setFeedback({ tone: 'success', text: `Đã gửi nhắc nhở tới nhóm ${target.projectCode}.` })
    } catch (err) {
      setFeedback({ tone: 'error', text: humanizeHttpError(err, 'Chưa thể gửi nhắc nhở (giới hạn 1 lần / 12 giờ).') })
    } finally {
      setBusyTargetId(null)
    }
  }

  if (loading && broadcasts.length === 0) {
    return <p role="status" className="py-8 text-center text-sm text-ink-muted">Đang tải danh sách mốc kiểm tra đã giao…</p>
  }

  if (broadcasts.length === 0) {
    return (
      <WorkspaceEmptyState
        icon="campaign"
        title="Chưa có mốc kiểm tra chung nào"
        message="Giao một mốc kiểm tra hàng loạt cho nhiều nhóm đang phụ trách để theo dõi tiến độ phản hồi trên cùng một bảng."
        action={<Button onClick={onOpenCreate} icon="campaign">Giao mốc kiểm tra chung</Button>}
      />
    )
  }

  return (
    <section className="space-y-4" aria-label="Bảng theo dõi mốc kiểm tra đã giao">
      {feedback && <InlineAlert tone={feedback.tone}>{feedback.text}</InlineAlert>}

      {broadcastsPager.paginatedItems.map(bc => {
        const isHighlighted = highlightBroadcastId === bc.id
        return (
          <article
            key={bc.id}
            className={`ui-tactile-card p-5 space-y-3 ${isHighlighted ? 'border-primary ring-1 ring-primary/30' : ''}`}
          >
            <header className="flex flex-wrap items-start justify-between gap-3 border-b border-hairline pb-3">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-ink">{bc.title}</h3>
                  <StatusBadge
                    tone="info"
                    label={bc.senderRole === 'PRIMARY' ? 'GVHD Chính' : 'Cố vấn chuyên ngành'}
                  />
                  {bc.requireAttachment && (
                    <StatusBadge tone="warning" label="Bắt buộc tệp minh chứng" />
                  )}
                </div>
                <p className="text-xs text-ink-soft whitespace-pre-wrap">{bc.instructions}</p>
                <p className="text-xs text-ink-muted">
                  Giao lúc: {formatDateTimeVn(bc.createdAt)}
                  {bc.dueAt ? ` · Hạn chót: ${formatDateTimeVn(bc.dueAt)}` : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <StatusBadge tone="success" label={`Đạt: ${bc.verifiedCount}/${bc.totalTargets}`} />
                {bc.submittedCount > 0 && <StatusBadge tone="info" label={`Chờ duyệt: ${bc.submittedCount}`} />}
                {bc.needsRevisionCount > 0 && <StatusBadge tone="danger" label={`Bổ sung: ${bc.needsRevisionCount}`} />}
                {bc.overdueCount > 0 && <StatusBadge tone="warning" label={`Quá hạn: ${bc.overdueCount}`} />}
              </div>
            </header>

            <Table className="text-xs">
              <TableHead>
                <TableRow head>
                  <TableHeaderCell>Nhóm / Đồ án</TableHeaderCell>
                  <TableHeaderCell>Trạng thái</TableHeaderCell>
                  <TableHeaderCell>Phản hồi & Minh chứng</TableHeaderCell>
                  <TableHeaderCell align="right">Thao tác</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {bc.targets.map(target => {
                  const meta = targetStatusMeta(target.status)
                  const busy = busyTargetId === target.id
                  const canRemind = ['UNREAD', 'ACKNOWLEDGED', 'NEEDS_REVISION'].includes(target.status)
                  return (
                    <TableRow key={target.id}>
                      <TableCell className="align-top">
                        <Link
                          to={`/supervisor/projects/${target.projectId}/workspace`}
                          className="font-semibold text-primary hover:underline"
                        >
                          {target.projectCode}
                        </Link>
                        <div className="text-ink-soft">{target.teamName}</div>
                      </TableCell>
                      <TableCell className="align-top">
                        <StatusBadge tone={meta.tone} label={meta.label} />
                        {target.respondedAt && (
                          <div className="mt-1 text-xs text-ink-muted">Nộp: {formatDateTimeVn(target.respondedAt)}</div>
                        )}
                      </TableCell>
                      <TableCell className="align-top max-w-md">
                        {target.responseNote ? (
                          <p className="text-ink whitespace-pre-wrap">{target.responseNote}</p>
                        ) : (
                          <span className="text-ink-muted">Chưa có phản hồi</span>
                        )}
                        {target.evidenceFileName && (
                          <div className="mt-1 inline-flex items-center gap-1 rounded bg-canvas px-2 py-0.5 font-mono text-xs text-ink-soft">
                            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">attach_file</span>
                            <span>{target.evidenceFileName}</span>
                          </div>
                        )}
                        {target.reviewerNote && (
                          <p className="mt-1 text-xs text-status-warning-text">Nhận xét GV: {target.reviewerNote}</p>
                        )}
                      </TableCell>
                      <TableCell align="right" className="align-top">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          {target.status === 'SUBMITTED' && (
                            <>
                              <Button
                                size="sm"
                                disabled={busy}
                                onClick={() => void handleVerify(bc.id, target, 'VERIFIED')}
                              >
                                Duyệt đạt
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={busy}
                                onClick={() => {
                                  setRevisionTarget({ broadcastId: bc.id, target })
                                  setRevisionNote(target.reviewerNote ?? '')
                                }}
                              >
                                Yêu cầu bổ sung
                              </Button>
                            </>
                          )}
                          {canRemind && (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busy}
                              onClick={() => void handleRemind(bc.id, target)}
                            >
                              Nhắc
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>

            {revisionTarget && revisionTarget.broadcastId === bc.id && (
              <div className="rounded-lg border border-status-warning-border bg-status-warning-bg/40 p-3 space-y-2">
                <p className="text-xs font-semibold text-ink">
                  Ghi chú yêu cầu bổ sung cho nhóm {revisionTarget.target.projectCode}:
                </p>
                <textarea
                  rows={2}
                  value={revisionNote}
                  onChange={e => setRevisionNote(e.target.value)}
                  placeholder="Nêu rõ điểm nhóm cần chỉnh sửa hoặc bổ sung…"
                  className="w-full rounded-lg border border-hairline bg-card px-2.5 py-1.5 text-xs text-ink"
                />
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setRevisionTarget(null)}>Hủy</Button>
                  <Button
                    size="sm"
                    disabled={busyTargetId === revisionTarget.target.id}
                    onClick={() => void handleVerify(bc.id, revisionTarget.target, 'NEEDS_REVISION', revisionNote)}
                  >
                    Gửi yêu cầu bổ sung
                  </Button>
                </div>
              </div>
            )}
          </article>
        )
      })}
      {broadcastsPager.showPagination && (
        <Pagination
          page={broadcastsPager.page}
          pages={broadcastsPager.pages}
          total={broadcastsPager.total}
          pageSize={broadcastsPager.pageSize}
          onPage={broadcastsPager.setPage}
          onPageSizeChange={broadcastsPager.setPageSize}
        />
      )}
    </section>
  )
}
