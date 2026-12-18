import { projectStatusLabel } from '../../projects/utils/project-status'
import { displayLabel } from '../../../components/ui/display-label'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { HttpError } from '../../../services/http/http-client'
import { getSupervisorDashboard, type DashboardFilter, type DashboardProject, type SupervisorDashboard } from '../api/dashboard-api'
import { getSupervisorTriageQueue, type ActionAggregatorItem, type ActionAggregatorResponse } from '../../calendar/action-aggregators-api'
import { aggregatorAttention, safeInternalDeepLink } from '../../calendar/action-aggregators'
import { env } from '../../../app/config/env'
import { FilterToolbar } from '../../../components/ui/FilterToolbar'
import { IconActionButton } from '../../../components/ui/IconActionButton'
import { PageLoading } from '../../../components/ui/PageLoading'
import { Pagination } from '../../../components/ui/Pagination'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { classifyMajorDiscipline, isInterdisciplinaryMajors } from '../../../shared/discipline-filter'
import { formatGateDisplayTitle, humanizeDisciplineTag, splitProjectDisplayTitle } from '../../../utils/projectDisplayTitle'

const statuses = ['DRAFT', 'UNDER_REVIEW', 'APPROVED', 'ACTIVE', 'FINAL_SUBMISSION', 'COMPLETED', 'ARCHIVED']
type SortKey = 'default' | 'risk' | 'pending' | 'progress-asc'
type InboxQuickChip = 'ALL' | 'MENTOR_CHECK' | 'FINAL_LOCK' | 'WEEKLY_REPORT' | 'STAGE_REVIEW' | 'AI_RISK'

const riskOrder: Record<string, number> = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1 }

function matchTriageKind(kind: string, chip: Exclude<InboxQuickChip, 'ALL'>): boolean {
  const k = kind.toUpperCase()
  if (chip === 'MENTOR_CHECK') return k === 'FINAL_MENTOR_CHECK'
  if (chip === 'FINAL_LOCK') return k === 'FINAL_LOCK_APPROVAL'
  if (chip === 'WEEKLY_REPORT') return k === 'PROGRESS_REPORT' || k === 'PROGRESS_REVIEW'
  if (chip === 'STAGE_REVIEW') return k === 'GATE_REVIEW_ASSIGNMENT' || k === 'REVIEWER_ASSIGNMENT' || k === 'REVIEW_GATE'
  if (chip === 'AI_RISK') return k === 'TASK_BLOCKED_48H'
  return false
}

function triageFallbackHref(item: ActionAggregatorItem): string {
  const safeDeepLink = safeInternalDeepLink(item.deepLink)
  if (safeDeepLink) return safeDeepLink
  const k = item.kind.toUpperCase()
  if (k === 'GATE_REVIEW_ASSIGNMENT' || k === 'REVIEWER_ASSIGNMENT' || k === 'REVIEW_GATE') return '/lecturer/stage-reviews'
  if (k === 'FINAL_MENTOR_CHECK') return '/lecturer/projects?role=mentor'
  if (item.projectId) {
    if (k === 'FINAL_LOCK_APPROVAL') return `/supervisor/projects/${item.projectId}/final-submission`
    if (k === 'PROGRESS_REPORT' || k === 'PROGRESS_REVIEW') return `/supervisor/projects/${item.projectId}/reports`
    return `/supervisor/projects/${item.projectId}/workspace`
  }
  return '/lecturer/projects'
}

export function SupervisorDashboardPage() {
  const [data, setData] = useState<SupervisorDashboard | null>(null)
  const [triageQueue, setTriageQueue] = useState<ActionAggregatorResponse | null>(null)
  const [triageAvailable, setTriageAvailable] = useState<boolean>(false)
  const [filter, setFilter] = useState<DashboardFilter>({ page: 1, pageSize: 10 })
  const [quickChip, setQuickChip] = useState<InboxQuickChip>('ALL')
  const [onlyAttention, setOnlyAttention] = useState(false)
  const [riskFilter, setRiskFilter] = useState<string>('ALL')
  const [sortBy, setSortBy] = useState<SortKey>('default')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const request = useRef(0)

  const load = useCallback(async () => {
    const current = ++request.current
    setLoading(true); setError(null)
    try {
      const [result, triageResult] = await Promise.all([
        getSupervisorDashboard(filter),
        getSupervisorTriageQueue().catch(() => null),
      ])
      if (request.current === current) {
        setData(result)
        setTriageQueue(triageResult)
        setTriageAvailable(Boolean(triageResult))
      }
    } catch (reason) {
      if (request.current !== current) return
      setData(null)
      setError(reason instanceof HttpError && reason.status === 403
        ? 'Bạn chưa có quyền xem tổng quan hướng dẫn này.'
        : 'Chưa tải được tổng quan hướng dẫn. Hãy thử lại.')
    } finally { if (request.current === current) setLoading(false) }
  }, [filter])

  useEffect(() => {
    const pending = request
    void load()
    return () => { pending.current++ }
  }, [load])

  const handleSearchChange = useCallback((value: string) => {
    const trimmed = value.trim() || undefined
    setFilter((current) => {
      if (current.search === trimmed) return current
      const next: DashboardFilter = { ...current, page: 1 }
      if (trimmed) next.search = trimmed
      else delete next.search
      return next
    })
  }, [])

  const handleStatusChange = useCallback((status: string) => {
    setFilter((current) => {
      const next: DashboardFilter = { ...current, page: 1 }
      if (status) next.status = status
      else delete next.status
      return next
    })
  }, [])

  const triageItems = useMemo(() => triageQueue?.items ?? [], [triageQueue?.items])

  const stageReviewCount = useMemo(
    () => triageItems.filter(item => matchTriageKind(item.kind, 'STAGE_REVIEW')).length,
    [triageItems],
  )

  const highRiskCount = useMemo(
    () => (data?.projects.items ?? []).filter(
      p => p.analysis?.riskLevel === 'HIGH' || p.analysis?.riskLevel === 'CRITICAL',
    ).length,
    [data?.projects.items],
  )

  const chipCounts = useMemo(() => {
    const formatTriage = (count: number) => (triageAvailable ? `${count}${triageQueue?.hasMore ? '+' : ''}` : '—')
    return {
      ALL: triageAvailable
        ? `${triageQueue?.totalCount ?? triageItems.length}${triageQueue?.hasMore ? '+' : ''}`
        : '—',
      MENTOR_CHECK: formatTriage(triageItems.filter(item => matchTriageKind(item.kind, 'MENTOR_CHECK')).length),
      FINAL_LOCK: formatTriage(triageItems.filter(item => matchTriageKind(item.kind, 'FINAL_LOCK')).length),
      WEEKLY_REPORT: formatTriage(triageItems.filter(item => matchTriageKind(item.kind, 'WEEKLY_REPORT')).length),
      STAGE_REVIEW: formatTriage(stageReviewCount),
      AI_RISK: formatTriage(triageItems.filter(item => matchTriageKind(item.kind, 'AI_RISK')).length),
    }
  }, [stageReviewCount, triageAvailable, triageItems, triageQueue?.hasMore, triageQueue?.totalCount])

  const activeTriageItems = useMemo(() => {
    if (quickChip === 'ALL') return triageItems
    return triageItems.filter(item => matchTriageKind(item.kind, quickChip))
  }, [quickChip, triageItems])

  const visibleProjects = useMemo(() => {
    const raw = data?.projects.items ?? []
    const matchedTriageProjectIds = new Set(
      activeTriageItems.map(item => item.projectId).filter((pid): pid is number => typeof pid === 'number' && pid > 0),
    )
    const list = raw.filter((p) => {
      if (quickChip !== 'ALL') {
        if (!triageAvailable) return false
        if (!matchedTriageProjectIds.has(p.id)) return false
      }
      if (riskFilter !== 'ALL' && (p.analysis?.riskLevel ?? 'NONE') !== riskFilter) return false
      if (onlyAttention) {
        return (
          p.pendingProgressReviews > 0
          || (p.analysis?.progressSummary?.overdueTasks ?? 0) > 0
          || (p.analysis?.progressSummary?.blockedTasks ?? 0) > 0
          || p.analysis?.riskLevel === 'HIGH'
          || p.analysis?.riskLevel === 'CRITICAL'
        )
      }
      return true
    })

    if (sortBy === 'risk') {
      return [...list].sort((a, b) => (riskOrder[b.analysis?.riskLevel ?? ''] ?? 0) - (riskOrder[a.analysis?.riskLevel ?? ''] ?? 0))
    }
    if (sortBy === 'pending') {
      return [...list].sort((a, b) => b.pendingProgressReviews - a.pendingProgressReviews)
    }
    if (sortBy === 'progress-asc') {
      return [...list].sort((a, b) => (a.analysis?.progressSummary?.progressPercentage ?? 101) - (b.analysis?.progressSummary?.progressPercentage ?? 101))
    }
    return list
  }, [activeTriageItems, data?.projects.items, onlyAttention, quickChip, riskFilter, sortBy, triageAvailable])

  const activeChips = [
    ...(quickChip !== 'ALL' ? [{ id: 'quickChip', label: 'Hàng đợi', value: ({ MENTOR_CHECK: 'Kiểm tra chuyên ngành', FINAL_LOCK: 'Xác nhận cuối', WEEKLY_REPORT: 'Báo cáo tuần', STAGE_REVIEW: 'Thẩm định Chặng', AI_RISK: 'Rủi ro AI' })[quickChip] }] : []),
    ...(filter.search ? [{ id: 'search', label: 'Từ khóa', value: filter.search }] : []),
    ...(filter.status ? [{ id: 'status', label: 'Trạng thái', value: projectStatusLabel(filter.status) }] : []),
    ...(riskFilter !== 'ALL' ? [{ id: 'risk', label: 'Rủi ro', value: displayLabel(riskFilter) }] : []),
    ...(onlyAttention ? [{ id: 'attention', label: 'Ưu tiên', value: 'Cần chú ý' }] : []),
  ]

  function clearFilters() {
    setFilter({ page: 1, pageSize: 10 })
    setQuickChip('ALL')
    setOnlyAttention(false)
    setRiskFilter('ALL')
    setSortBy('default')
  }

  const totalActionDisplay = triageAvailable
    ? `${triageQueue?.totalCount ?? triageItems.length}${triageQueue?.hasMore ? '+' : ''}`
    : '—'
  const isFilteredOrPaginatedProjects = Boolean(
    filter.search || filter.status || (data?.projects.totalPages ?? 1) > 1,
  )

  return (
    <div className="workspace-page workspace-flat workspace-page--wide space-y-5">
      {/* Sunlit Light-Mode Studio 2-Tier Command Hero */}
      <header className="ui-command-hero overflow-hidden">
        <div className="flex flex-col gap-5 px-6 py-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2.5 text-xs text-ink-muted">
              <span className="ui-code-pill">Giảng viên</span>
              {data && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                    !data.workload.hasProfile || !data.workload.isAvailable
                      ? 'border-status-warning-border bg-status-warning-bg text-status-warning-text'
                      : 'border-status-success-border bg-status-success-bg text-status-success-text'
                  }`}
                >
                  {!data.workload.hasProfile || !data.workload.isAvailable ? 'Chưa mở nhận thêm' : 'Sẵn sàng tiếp nhận'}
                </span>
              )}
              {data && (
                <span className="text-xs font-medium text-ink-muted tabular-nums">
                  Cập nhật {formatAsOf(data.asOfUtc)}
                </span>
              )}
            </div>
            <h1 className="font-heading text-2xl font-bold tracking-tight text-ink">Hộp thư hành động</h1>
            <p className="max-w-2xl text-sm leading-relaxed text-ink-soft">
              Tập trung việc cần xử lý, thẩm định Chặng, báo cáo tuần và theo dõi rủi ro các đồ án phụ trách.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              to="/lecturer/stage-reviews"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <span>Thẩm định Chặng</span>
              <span className="material-symbols-outlined text-[17px]" aria-hidden="true">arrow_forward</span>
            </Link>
            <IconActionButton
              icon="folder_managed"
              label="Đồ án phụ trách"
              to="/lecturer/projects"
              tone="primary"
              bordered
            />
            <IconActionButton
              icon="refresh"
              label="Tải lại"
              loading={loading}
              onClick={() => void load()}
              bordered
            />
          </div>
        </div>

        {!loading && !error && data && (
          <div
            className="grid grid-cols-2 border-t border-[var(--studio-border)] bg-card/85 px-6 py-4 sm:grid-cols-4 sm:divide-x sm:divide-hairline"
            role="list"
            aria-label="Chỉ số tổng quan"
          >
            <div className="min-w-0 py-1 pr-4 sm:py-0 sm:pr-5" data-hero="true" role="listitem">
              <span className="block font-heading text-2xl font-bold tabular-nums text-ink">{totalActionDisplay}</span>
              <span className="mt-0.5 block text-xs font-semibold text-ink-soft">
                {triageAvailable ? 'Tổng việc cần xử lý' : 'Hàng đợi chưa đồng bộ'}
              </span>
              <span className="mt-0.5 block text-xs text-ink-muted">
                <span>Đồ án được phân công</span>:{' '}
                <strong className="font-mono text-ink">
                  {data.workload.profileMaxActiveProjects === null
                    ? `${data.workload.assignedProjects} (chưa đặt hạn mức)`
                    : `${data.workload.assignedProjects}/${data.workload.profileMaxActiveProjects}`}
                </strong>
              </span>
            </div>
            <div className="min-w-0 py-1 pl-4 sm:px-5 sm:py-0" role="listitem">
              <span className="block font-heading text-2xl font-bold tabular-nums text-primary">
                {triageAvailable ? `${stageReviewCount}${triageQueue?.hasMore ? '+' : ''}` : '—'}
              </span>
              <span className="mt-0.5 block text-xs font-semibold text-ink-soft">Thẩm định Chặng</span>
              <span className="mt-0.5 block text-xs text-ink-muted">
                {!triageAvailable
                  ? 'Chưa đồng bộ hàng đợi'
                  : stageReviewCount > 0
                    ? triageQueue?.hasMore
                      ? 'Trong trang ưu tiên đầu'
                      : 'Phiên đang phân công'
                    : triageQueue?.hasMore
                      ? 'Chưa rõ ở trang tiếp theo'
                      : 'Không có phiên chờ'}
              </span>
            </div>
            <div className="min-w-0 py-1 pr-4 sm:px-5 sm:py-0" role="listitem">
              <span
                className={`block font-heading text-2xl font-bold tabular-nums ${
                  data.pendingProgressReviews > 0 ? 'text-status-warning-text' : 'text-status-success-text'
                }`}
              >
                {data.pendingProgressReviews}
              </span>
              <span className="mt-0.5 block text-xs font-semibold text-ink-soft">Báo cáo tuần</span>
              <span className="mt-0.5 block text-xs text-ink-muted">
                {data.pendingProgressReviews > 0 ? 'Cần xem xét & góp ý' : 'Không tồn đọng'}
              </span>
            </div>
            <div className="min-w-0 py-1 pl-4 sm:py-0 sm:pl-5" role="listitem">
              <span
                className={`block font-heading text-2xl font-bold tabular-nums ${
                  data.overdueTasks > 0 ? 'text-status-error-text' : 'text-ink'
                }`}
              >
                {data.overdueTasks}
              </span>
              <span className="mt-0.5 block text-xs font-semibold text-ink-soft">Quá hạn / Rủi ro</span>
              <span className="mt-0.5 block text-xs text-ink-muted">
                {highRiskCount > 0
                  ? `${highRiskCount} đồ án rủi ro cao (trang này)`
                  : data.overdueTasks > 0
                    ? 'Công việc quá hạn cần nhắc'
                    : isFilteredOrPaginatedProjects
                      ? '0 quá hạn · rủi ro xem theo trang'
                      : '0 công việc quá hạn'}
              </span>
            </div>
          </div>
        )}
      </header>

      {error && (
        <div role="alert" className="ws-inline-notice border border-status-error-border bg-status-error-bg text-status-error-text">
          <span><strong>Chưa tải được tổng quan:</strong> {error}</span>
          <button type="button" className="min-h-8 font-semibold underline underline-offset-4" onClick={() => void load()}>
            Tải lại
          </button>
        </div>
      )}

      {loading && <PageLoading label="Đang tải tổng quan hướng dẫn…" />}

      {!loading && !error && data && (
        <>
          {/* Unified Priority Queue Tactile Card with 6 Quick Filter Chips */}
          <section aria-label="Bộ lọc nhanh việc cần xử lý" className="ui-tactile-card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline px-5 py-3.5">
              <div className="ws-toolbar__segments" role="group" aria-label="Phân loại nhanh theo nghiệp vụ">
                {([
                  ['ALL', 'Tất cả'],
                  ['MENTOR_CHECK', 'Kiểm tra chuyên ngành'],
                  ['FINAL_LOCK', 'Xác nhận cuối'],
                  ['WEEKLY_REPORT', 'Báo cáo tuần'],
                  ['STAGE_REVIEW', 'Thẩm định Chặng'],
                  ['AI_RISK', 'Rủi ro AI'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className="ws-toolbar__segment"
                    aria-pressed={quickChip === key}
                    onClick={() => setQuickChip(key)}
                  >
                    <span>{label}</span>
                    <span className="font-mono text-xs text-ink-muted">({chipCounts[key]})</span>
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-ink-muted">
                  {triageAvailable
                    ? `${activeTriageItems.length} mục${triageQueue?.hasMore ? ' (ưu tiên nhất)' : ''}`
                    : 'Chưa đồng bộ hàng đợi'}
                </span>
                {quickChip === 'STAGE_REVIEW' && (
                  <Link to="/lecturer/stage-reviews" className="inline-flex h-8 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-semibold text-white hover:bg-primary-hover">
                    <span>Mở Thẩm định Chặng</span>
                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">arrow_forward</span>
                  </Link>
                )}
              </div>
            </div>

            {(quickChip !== 'ALL' || (triageAvailable && activeTriageItems.length > 0)) && (
              <div role="region" aria-label="Hàng đợi phân loại theo nghiệp vụ">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-canvas/60 px-5 py-2.5">
                  <h2 className="font-heading text-sm font-bold text-ink">
                    Hàng đợi: {({ ALL: 'Tất cả việc cần xử lý', MENTOR_CHECK: 'Kiểm tra chuyên ngành', FINAL_LOCK: 'Xác nhận cuối', WEEKLY_REPORT: 'Báo cáo tuần', STAGE_REVIEW: 'Thẩm định Chặng', AI_RISK: 'Rủi ro AI' })[quickChip]}
                  </h2>
                </div>
                {!triageAvailable ? (
                  <p className="px-5 py-4 text-sm text-ink-muted">Không thể tải hàng đợi công việc lúc này. Bạn vẫn có thể xử lý từ danh sách bên dưới.</p>
                ) : activeTriageItems.length === 0 ? (
                  <p className="px-5 py-4 text-sm text-ink-muted">
                    {triageQueue?.hasMore
                      ? 'Chưa có đầu việc thuộc nhóm này trong trang ưu tiên đầu.'
                      : 'Hiện không có đầu việc chờ xử lý thuộc nhóm này.'}
                  </p>
                ) : (
                  <ul className="ws-flat-list">
                    {activeTriageItems.map((item) => {
                      const targetHref = triageFallbackHref(item)
                      const kindUpper = item.kind.toUpperCase()
                      const isPrimarySupervisorItem =
                        kindUpper === 'FINAL_LOCK_APPROVAL'
                        || kindUpper === 'PROGRESS_REPORT'
                        || kindUpper === 'PROGRESS_REVIEW'
                        || kindUpper === 'TASK_BLOCKED_48H'
                      const workspaceHref =
                        isPrimarySupervisorItem && item.projectId
                          ? `/supervisor/projects/${item.projectId}/workspace`
                          : null
                      return (
                        <li key={`${item.kind}-${item.id}`} className="ws-flat-row">
                          <div className="flex flex-wrap items-center gap-2.5 min-w-0 flex-1">
                            <span
                              className={`h-2.5 w-2.5 shrink-0 rounded-full ${item.severity === 'HIGH' ? 'bg-status-error-text' : 'bg-primary'}`}
                              aria-hidden="true"
                            />
                            <span className="ui-code-pill">{triageKindLabel(item)}</span>
                            <strong className="truncate text-sm font-semibold text-ink">{formatTriageTitle(item)}</strong>
                            <StatusBadge
                              tone={item.severity === 'HIGH' ? 'warning' : 'info'}
                              label={displayLabel(item.status)}
                            />
                            {item.dueAt && (
                              <span className="text-xs font-medium text-ink-muted tabular-nums">
                                Hạn {new Date(item.dueAt).toLocaleDateString('vi-VN')}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <Link
                              to={targetHref}
                              className="inline-flex h-8.5 shrink-0 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-semibold text-white transition-colors hover:bg-primary-hover"
                            >
                              <span>Mở xử lý</span>
                              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">arrow_forward</span>
                            </Link>
                            {workspaceHref && workspaceHref !== targetHref && (
                              <IconActionButton
                                icon="open_in_new"
                                label={`Vào nhanh không gian · ${item.title}`}
                                to={workspaceHref}
                                tone="primary"
                                bordered
                                size="sm"
                              />
                            )}
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}
                {quickChip !== 'ALL' && data.projects.totalPages > 1 && (
                  <p className="border-t border-hairline px-5 py-2.5 text-xs text-ink-muted">
                    Danh sách đồ án bên dưới đang lọc trên trang {data.projects.page}/{data.projects.totalPages}.
                  </p>
                )}
              </div>
            )}
          </section>

          {/* Compact 1-row/item Urgent Projects Inbox */}
          {(() => {
            const urgentProjects = data.projects.items.filter(
              p => p.pendingProgressReviews > 0
                || (p.analysis?.progressSummary?.overdueTasks ?? 0) > 0
                || (p.analysis?.progressSummary?.blockedTasks ?? 0) > 0
                || p.analysis?.riskLevel === 'HIGH'
                || p.analysis?.riskLevel === 'CRITICAL',
            )
            if (!urgentProjects.length) return null
            return (
              <section aria-label="Hộp thư duyệt nhanh" className="ui-tactile-card overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline px-5 py-4">
                  <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                    <span className="material-symbols-outlined text-[20px] text-status-warning-text" aria-hidden="true">mark_email_unread</span>
                    <h2 className="font-heading text-base font-bold text-ink">Hộp thư duyệt nhanh &amp; Việc khẩn cấp</h2>
                    <span className="inline-flex items-center rounded-full border border-status-warning-border bg-status-warning-bg px-2.5 py-0.5 text-xs font-semibold text-status-warning-text">
                      {data.pendingProgressReviews} báo cáo chờ góp ý
                    </span>
                  </div>
                  <div className="ws-toolbar__segments">
                    <button
                      type="button"
                      onClick={() => { setOnlyAttention(false); setRiskFilter('ALL') }}
                      aria-pressed={!onlyAttention && riskFilter === 'ALL'}
                      className="ws-toolbar__segment"
                    >
                      Tất cả ({data.projects.items.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => { setOnlyAttention(true); setRiskFilter('ALL') }}
                      aria-pressed={onlyAttention}
                      className="ws-toolbar__segment"
                    >
                      Cần xử lý ({urgentProjects.length})
                    </button>
                  </div>
                </div>

                <ul className="ws-flat-list">
                  {urgentProjects.map((proj) => {
                    const displayTitle = splitProjectDisplayTitle(proj.title)
                    return (
                      <li key={proj.id} className="ws-flat-row hover:bg-[var(--studio-surface-soft)]/70">
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="ui-code-pill">{proj.code}</span>
                            <span className="truncate text-sm font-semibold text-ink" title={displayTitle.fullTitle}>
                              {displayTitle.shortTitle}
                            </span>
                            {proj.pendingProgressReviews > 0 ? (
                              <StatusBadge tone="warning" label={`${proj.pendingProgressReviews} báo cáo chờ duyệt`} />
                            ) : proj.analysis?.riskLevel === 'HIGH' || proj.analysis?.riskLevel === 'CRITICAL' ? (
                              <StatusBadge tone="danger" label={`Rủi ro: ${displayLabel(proj.analysis.riskLevel)}`} />
                            ) : null}
                            {(proj.analysis?.progressSummary?.overdueTasks ?? 0) > 0 && (
                              <span className="text-xs font-semibold text-status-error-text tabular-nums">
                                {proj.analysis?.progressSummary?.overdueTasks} quá hạn
                              </span>
                            )}
                          </div>
                          {displayTitle.subtitle && (
                            <p className="m-0 line-clamp-1 text-xs text-ink-muted" title={displayTitle.fullTitle}>
                              {displayTitle.subtitle}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Link
                            to={`/supervisor/projects/${proj.id}/reports`}
                            className="inline-flex h-8.5 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-white transition-colors hover:bg-primary-hover"
                          >
                            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">assignment</span>
                            <span>Xem &amp; Duyệt báo cáo</span>
                          </Link>
                          <IconActionButton
                            icon="open_in_new"
                            label={`Vào không gian ${proj.code}`}
                            to={`/supervisor/projects/${proj.id}/workspace`}
                            tone="primary"
                            bordered
                            size="sm"
                          />
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )
          })()}

          {/* Assigned Projects Tactile Sheet */}
          <section className="ui-tactile-card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline px-5 py-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-heading text-base font-bold text-ink">Đồ án phụ trách</h2>
                <StatusCounts
                  counts={data.projectStates}
                  activeStatus={filter.status}
                  onSelect={(st) => handleStatusChange(filter.status === st ? '' : st)}
                />
              </div>
            </div>
            <div className="px-5 py-3.5">
              <FilterToolbar
                embedded
                search={filter.search ?? ''}
                onSearchChange={handleSearchChange}
                searchPlaceholder="Tìm theo mã hoặc tên đồ án…"
                searchLabel="Tìm đồ án"
                controls={
                  <>
                    <label className="ft-select-wrap" htmlFor="supervisor-dashboard-status">
                      <span className="sr-only">Trạng thái</span>
                      <select
                        id="supervisor-dashboard-status"
                        aria-label="Trạng thái"
                        value={filter.status ?? ''}
                        onChange={event => handleStatusChange(event.target.value)}
                        className="ft-select"
                      >
                        <option value="">Tất cả trạng thái</option>
                        {statuses.map(status => <option key={status} value={status}>{projectStatusLabel(status)}</option>)}
                      </select>
                    </label>
                    {env.aiAdvisoryEnabled && (
                      <label className="ft-select-wrap">
                        <span className="sr-only">Mức rủi ro</span>
                        <select
                          aria-label="Mức rủi ro"
                          className="ft-select"
                          value={riskFilter}
                          onChange={(event) => setRiskFilter(event.target.value)}
                        >
                          <option value="ALL">Mọi mức rủi ro</option>
                          <option value="CRITICAL">{displayLabel('CRITICAL')}</option>
                          <option value="HIGH">{displayLabel('HIGH')}</option>
                          <option value="MEDIUM">{displayLabel('MEDIUM')}</option>
                          <option value="LOW">{displayLabel('LOW')}</option>
                        </select>
                      </label>
                    )}
                    <button
                      type="button"
                      aria-pressed={onlyAttention}
                      onClick={() => setOnlyAttention((v) => !v)}
                      className={`ft-btn ${onlyAttention ? 'is-active' : ''}`}
                    >
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">priority_high</span>
                      Cần chú ý
                    </button>
                  </>
                }
                sort={{
                  value: sortBy,
                  onChange: (value) => setSortBy(value as SortKey),
                  options: [
                    { value: 'default', label: 'Mặc định' },
                    { value: 'pending', label: 'Nhiều báo cáo chờ duyệt' },
                    { value: 'risk', label: 'Rủi ro cao nhất' },
                    { value: 'progress-asc', label: 'Tiến độ thấp trước' },
                  ],
                }}
                activeChips={activeChips}
                onRemoveChip={(id) => {
                  if (id === 'quickChip') setQuickChip('ALL')
                  if (id === 'search') handleSearchChange('')
                  if (id === 'status') handleStatusChange('')
                  if (id === 'risk') setRiskFilter('ALL')
                  if (id === 'attention') setOnlyAttention(false)
                }}
                onClearAll={clearFilters}
                hasActiveFilters={activeChips.length > 0 || sortBy !== 'default'}
                resultSummary={`Hiển thị ${visibleProjects.length} / ${data.projects.totalCount} đồ án`}
                pagination={(data.projects.totalPages > 1 || data.projects.totalCount > data.projects.pageSize) ? { page: filter.page ?? 1, pages: data.projects.totalPages, total: data.projects.totalCount, pageSize: filter.pageSize ?? data.projects.pageSize, busy: loading, onPage: (page) => setFilter(current => ({ ...current, page })) } : undefined}
              />
            </div>

            {visibleProjects.length === 0 ? (
              <p className="border-t border-hairline px-5 py-8 text-center text-sm text-ink-muted">Không có đồ án phù hợp với bộ lọc hiện tại.</p>
            ) : (
              <ul className="ws-flat-list border-t border-hairline">
                {visibleProjects.map(project => <ProjectRow key={project.id} project={project} />)}
              </ul>
            )}

            {(data.projects.totalPages > 1 || data.projects.totalCount > data.projects.pageSize) && (
              <div className="border-t border-hairline px-5 py-3">
                <Pagination
                  page={filter.page ?? 1}
                  pages={data.projects.totalPages}
                  total={data.projects.totalCount}
                  pageSize={filter.pageSize ?? data.projects.pageSize}
                  busy={loading}
                  onPage={(page) => setFilter(current => ({ ...current, page }))}
                  onPageSizeChange={(pageSize) => setFilter(current => ({ ...current, page: 1, pageSize }))}
                />
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}

function formatTriageTitle(item: ActionAggregatorItem): string {
  if (!matchTriageKind(item.kind, 'STAGE_REVIEW')) return item.title
  const normalized = item.title.replace(/Phản biện Chặng/gi, 'Thẩm định Chặng')
  const trimmed = normalized.trim()
  if (/^(?:review\s*gate|gate)\s*\d*$/i.test(trimmed)) {
    const num = trimmed.match(/(\d+)$/)?.[1]
    return formatGateDisplayTitle(num ? `G${num}` : undefined, trimmed)
  }
  return normalized.replace(/\bReview\s+Gate\b/gi, 'Thẩm định Chặng')
}

function triageKindLabel(item: ActionAggregatorItem): string {
  const k = item.kind.toUpperCase()
  if (k === 'FINAL_MENTOR_CHECK') return 'Kiểm tra chuyên ngành'
  if (k === 'FINAL_LOCK_APPROVAL') return 'Chốt bản cuối'
  if (k === 'PROGRESS_REPORT' || k === 'PROGRESS_REVIEW') return 'Báo cáo tuần'
  if (k === 'GATE_REVIEW_ASSIGNMENT' || k === 'REVIEWER_ASSIGNMENT' || k === 'REVIEW_GATE') return 'Thẩm định Chặng'
  if (k === 'TASK_BLOCKED_48H') return 'Rủi ro'
  if (k === 'SUPERVISOR_REQUEST') return 'Lời mời GVHD'
  return aggregatorAttention(item).description
}

function projectDisciplineBadges(majors: DashboardProject['majors']): Array<{ key: string; label: string; toneClass: string }> {
  if (!majors || majors.length === 0) return []
  const normalized = majors.map(m => ({ majorId: m.id, majorCode: m.code, majorName: m.name }))
  const hasCntt = normalized.some(m => classifyMajorDiscipline(m) === 'CNTT')
  const hasMkt = normalized.some(m => classifyMajorDiscipline(m) === 'MKT')
  const badges: Array<{ key: string; label: string; toneClass: string }> = []
  if (hasCntt) badges.push({ key: 'CNTT', label: 'CNTT', toneClass: 'border-tag-se/25 bg-tag-se-bg text-tag-se' })
  if (hasMkt) badges.push({ key: 'MKT', label: 'Marketing', toneClass: 'border-tag-mkt/25 bg-tag-mkt-bg text-tag-mkt' })
  if (isInterdisciplinaryMajors(normalized) || (hasCntt && hasMkt)) {
    badges.push({ key: 'INTEGRATION', label: humanizeDisciplineTag('INTEGRATION'), toneClass: 'border-tag-qa/25 bg-tag-qa-bg text-tag-qa' })
  }
  return badges
}

function StatusCounts({ counts, activeStatus, onSelect }: { counts: SupervisorDashboard['projectStates']; activeStatus?: string; onSelect: (status: string) => void }) {
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Phân bố trạng thái đồ án">
      {counts.map(item => {
        const selected = activeStatus === item.status
        return (
          <li key={item.status}>
            <button
              type="button"
              aria-pressed={selected}
              onClick={() => onSelect(item.status)}
              className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors ${selected ? 'border-primary bg-primary text-white' : 'border-hairline bg-canvas text-ink-soft hover:border-primary hover:text-primary'}`}
            >
              {displayLabel(item.status)}: {item.count}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function ProjectRow({ project }: { project: DashboardProject }) {
  const risk = project.analysis?.riskLevel
  const progressPct = project.analysis?.progressSummary?.progressPercentage
  const hasPending = project.pendingProgressReviews > 0
  const normalized = project.status.replaceAll('_', '').toUpperCase()
  const disciplines = projectDisciplineBadges(project.majors)
  const displayTitle = splitProjectDisplayTitle(project.title)
  return (
    <li className="ws-flat-row hover:bg-[var(--studio-surface-soft)]/70">
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="m-0 max-w-full truncate font-semibold text-sm text-ink" title={displayTitle.fullTitle}>
            {project.code} · {displayTitle.shortTitle}
          </p>
          <StatusBadge
            tone={normalized === 'ACTIVE' ? 'success' : normalized === 'FINALSUBMISSION' ? 'info' : 'neutral'}
            label={displayLabel(project.status)}
          />
          {disciplines.map(pill => (
            <span
              key={pill.key}
              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold ${pill.toneClass}`}
            >
              {pill.label}
            </span>
          ))}
          {env.aiAdvisoryEnabled && risk && (
            <StatusBadge
              tone={risk === 'HIGH' || risk === 'CRITICAL' ? 'danger' : risk === 'LOW' ? 'success' : 'warning'}
              label={`Rủi ro: ${displayLabel(risk)}`}
            />
          )}
        </div>
        {displayTitle.subtitle && (
          <p className="m-0 line-clamp-1 text-xs text-ink-muted" title={displayTitle.fullTitle}>
            {displayTitle.subtitle}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted tabular-nums">
          <span>Bộ môn: <strong className="text-ink-soft">{project.departmentName ?? 'Chưa có bộ môn'}</strong></span>
          {hasPending ? (
            <span className="font-semibold text-status-warning-text">· {project.pendingProgressReviews} báo cáo chờ duyệt</span>
          ) : (
            <span>· 0 báo cáo chờ duyệt</span>
          )}
          {progressPct != null && (
            <span>· Tiến độ <strong className="text-ink-soft">{new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(progressPct)}%</strong></span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {normalized === 'ACTIVE' ? (
          <>
            <IconActionButton
              icon="description"
              label={`Báo cáo tuần ${project.code}`}
              to={`/supervisor/projects/${project.id}/reports`}
              bordered
              size="sm"
            />
            <IconActionButton
              icon="videocam"
              label={`Lịch họp ${project.code}`}
              to={`/supervisor/projects/${project.id}/meetings`}
              bordered
              size="sm"
            />
            <Link
              className="inline-flex h-8.5 items-center justify-center rounded-lg border border-primary bg-card px-3 text-xs font-semibold text-primary hover:bg-primary-subtle transition-colors"
              to={`/supervisor/projects/${project.id}/workspace`}
            >
              Mở không gian đồ án
            </Link>
          </>
        ) : normalized === 'FINALSUBMISSION' ? (
          <Link
            className="inline-flex h-8.5 items-center justify-center rounded-lg border border-hairline bg-card px-3 text-xs font-semibold text-ink-soft hover:border-primary hover:text-primary hover:bg-primary-subtle transition-colors"
            to={`/supervisor/projects/${project.id}/final-submission`}
          >
            Xem bàn giao cuối kỳ
          </Link>
        ) : normalized === 'COMPLETED' || normalized === 'ARCHIVED' ? (
          <Link
            className="inline-flex h-8.5 items-center justify-center gap-1 rounded-lg border border-hairline bg-card px-3 text-xs font-semibold text-ink-soft hover:border-primary hover:text-primary hover:bg-primary-subtle transition-colors"
            to={`/supervisor/projects/${project.id}/workspace`}
          >
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">visibility</span>
            <span>Xem hồ sơ (Chỉ xem)</span>
          </Link>
        ) : null}
      </div>
    </li>
  )
}

function formatAsOf(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(date)
}
