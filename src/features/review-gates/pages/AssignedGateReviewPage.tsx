import { useCallback, useEffect, useRef, useState } from 'react'
import { WorkspacePage } from '../../../components/ui/WorkspacePage'
import { Button } from '../../../components/ui/Button'
import { PageLoading } from '../../../components/ui/PageLoading'
import { getAssignedReviewPage, submitGateDecision, verifyEvidence } from '../api/review-gates-api'
import { Pagination } from '../../../components/ui/Pagination'
import { StatTileRow } from '../../../components/ui/StatTileRow'
import type { AssignedReviewItem } from '../types/review-gates.types'
import { AssignedReviewQueue } from '../components/AssignedReviewQueue'
import { HttpError } from '../../../services/http/http-client'
import { humanizeHttpError } from '../../../services/http/humanize-http-error'
import { ReviewGatesMockNotice } from '../components/ReviewGatesMockNotice'

export function AssignedGateReviewPage() {
  const [assignments, setAssignments] = useState<AssignedReviewItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [totalCount, setTotalCount] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const requestId = useRef(0)

  const loadAssignments = useCallback(async () => {
    const currentRequest = ++requestId.current
    try {
      setLoading(true)
      setError(null)
      const data = await getAssignedReviewPage(page, pageSize)
      if (currentRequest !== requestId.current) return
      setAssignments(data.items)
      setTotalCount(data.totalCount)
      setTotalPages(data.totalPages)
      setHasLoaded(true)
    } catch (err) {
      if (currentRequest === requestId.current) {
        setError(err instanceof HttpError && err.problem?.code === 'REVIEW_QUEUE_BUSY'
          ? 'Hàng đợi thẩm định đang bận. Vui lòng thử lại sau ít giây; ghi chú của bạn được giữ nguyên.'
          : humanizeHttpError(err, 'Không thể tải danh sách đồ án được phân công thẩm định.'))
      }
    } finally {
      if (currentRequest === requestId.current) setLoading(false)
    }
  }, [page, pageSize])

  useEffect(() => {
    const activeRequest = requestId
    void loadAssignments()
    return () => { activeRequest.current++ }
  }, [loadAssignments])

  const handleVerifyEvidence = async (
    assignmentId: string,
    requirementId: string,
    decision: 'ACCEPTED' | 'REJECTED',
    feedback?: string,
    concurrencyToken?: string,
  ) => {
    const assignment = assignments.find((a) => a.id === assignmentId)
    const req = assignment?.requirements.find((r) => r.id === requirementId)
    const updated = await verifyEvidence({
      assignmentId,
      requirementId,
      decision,
      feedback,
      concurrencyToken: concurrencyToken || '',
      packageId: assignment?.latestPackageId ?? undefined,
      evidenceId: req?.latestArtifact?.evidenceId ?? undefined,
      evidenceVersion: req?.latestArtifact?.version ?? undefined,
    })
    setAssignments((prev) => prev.map((item) => (item.id === updated.id ? updated : item)))
  }

  const handleSubmitDecision = async (
    assignmentId: string,
    decision: 'PASSED' | 'REVISION_REQUIRED',
    notes: string,
    concurrencyToken?: string,
  ) => {
    const assignment = assignments.find((a) => a.id === assignmentId)
    const updated = await submitGateDecision({
      assignmentId,
      decision,
      notes,
      concurrencyToken: concurrencyToken || '',
      packageId: assignment?.latestPackageId ?? undefined,
    })
    setAssignments((prev) => prev.map((item) => (item.id === updated.id ? updated : item)))
  }

  return (
    <WorkspacePage
      size="wide"
      className="review-gates-surface space-y-5"
      eyebrow="Hội đồng thẩm định"
      title="Thẩm định tiến trình đồ án"
      description="Xem xét minh chứng học thuật theo phiên bản được nộp, đối chiếu tiêu chí và đưa ra quyết định thẩm định chính thức."
      action={<Button variant="secondary" size="sm" icon="refresh" aria-label="Tải lại" disabled={loading} onClick={() => void loadAssignments()} />}
    >
      <ReviewGatesMockNotice />
      {loading && !hasLoaded ? (
        <div className="py-12">
          <PageLoading label="Đang tải các đợt thẩm định được phân công..." />
        </div>
      ) : <>
      {error && (
        <div role="alert" className="rounded-xl border border-status-error-border bg-status-error-bg p-6 text-center text-status-error-text">
          <p className="font-semibold">{error}</p>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadAssignments()}
            className="mt-3 min-h-11 rounded-lg bg-status-error-text px-4 py-2 text-xs font-bold text-white shadow-xs hover:opacity-90"
          >
            Thử lại
          </button>
        </div>
      )}
      {hasLoaded && (
        <StatTileRow
          tiles={[
            { icon: 'fact_check', label: 'Tổng đợt phân công', value: totalCount, hero: true, caption: 'Các đồ án được giao thẩm định.' },
            { icon: 'pending_actions', label: 'Đang chờ quyết định', value: assignments.filter(a => a.status === 'PENDING_REVIEW' || a.status === 'IN_REVIEW').length, tone: 'warning', caption: 'Cần xem minh chứng và kết luận trên trang này.' },
            { icon: 'verified', label: 'Đã đạt (Passed)', value: assignments.filter(a => a.latestDecision === 'PASSED').length, tone: 'success', caption: 'Đã thẩm định đạt trên trang này.' },
            { icon: 'edit_note', label: 'Yêu cầu chỉnh sửa', value: assignments.filter(a => a.latestDecision === 'REVISION_REQUIRED').length, tone: 'danger', caption: 'Nhóm cần bổ sung và nộp lại.' },
          ]}
        />
      )}
      {hasLoaded && <div aria-busy={loading}>
        <AssignedReviewQueue
          assignments={assignments}
          onVerifyEvidence={handleVerifyEvidence}
          onSubmitDecision={handleSubmitDecision}
          onReload={loadAssignments}
          loading={loading || error !== null}
        />
        {totalPages > 1 && <Pagination page={page} pages={totalPages} total={totalCount} pageSize={pageSize} busy={loading || error !== null}
          onPage={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1) }} />}
      </div>}
      </>}
    </WorkspacePage>
  )
}
