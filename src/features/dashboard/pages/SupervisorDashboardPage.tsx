import { projectStatusLabel } from '../../projects/utils/project-status'
import { displayLabel } from '../../../components/ui/display-label'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { HttpError } from '../../../services/http/http-client'
import { getSupervisorDashboard, type DashboardFilter, type DashboardProject, type SupervisorDashboard } from '../api/dashboard-api'
import { getSupervisorTriageQueue, type ActionAggregatorItem, type ActionAggregatorResponse } from '../../calendar/action-aggregators-api'
import { safeInternalDeepLink } from '../../calendar/action-aggregators'
import { env } from '../../../app/config/env'
import { FilterToolbar } from '../../../components/ui/FilterToolbar'
import { PageLoading } from '../../../components/ui/PageLoading'
import { Pagination } from '../../../components/ui/Pagination'
import { StatusBadge } from '../../../components/ui/StatusBadge'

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

  const chipCounts = useMemo(() => {
    const formatTriage = (count: number) => (triageAvailable ? `${count}${triageQueue?.hasMore ? '+' : ''}` : '—')
    return {
      ALL: triageAvailable
        ? `${triageQueue?.totalCount ?? triageItems.length}${triageQueue?.hasMore ? '+' : ''}`
        : '—',
      MENTOR_CHECK: formatTriage(triageItems.filter(item => matchTriageKind(item.kind, 'MENTOR_CHECK')).length),
      FINAL_LOCK: formatTriage(triageItems.filter(item => matchTriageKind(item.kind, 'FINAL_LOCK')).length),
      WEEKLY_REPORT: formatTriage(triageItems.filter(item => matchTriageKind(item.kind, 'WEEKLY_REPORT')).length),
      STAGE_REVIEW: formatTriage(triageItems.filter(item => matchTriageKind(item.kind, 'STAGE_REVIEW')).length),
      AI_RISK: formatTriage(triageItems.filter(item => matchTriageKind(item.kind, 'AI_RISK')).length),
    }
  }, [triageAvailable, triageItems, triageQueue?.hasMore, triageQueue?.totalCount])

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
    ...(quickChip !== 'ALL' ? [{ id: 'quickChip', label: 'Hàng đợi', value: ({ MENTOR_CHECK: 'Check Mentor', FINAL_LOCK: 'Xác nhận cuối', WEEKLY_REPORT: 'Báo cáo tuần', STAGE_REVIEW: 'Phản biện Chặng', AI_RISK: 'Rủi ro AI' })[quickChip] }] : []),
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

  return (
    <div className="workspace-page workspace-flat workspace-page--wide space-y-3.5">
      {/* Compact single-strip page header (<= 48px) */}
      <header className="ws-page-header !mb-0">
        <div className="ws-page-header__main">
          <h1 className="ws-page-header__title">Hộp thư hành động</h1>
          {data && (
            <span className="ws-page-header__pill">
              Cập nhật {formatAsOf(data.asOfUtc)}
            </span>
          )}
        </div>
        <div className="ws-page-header__actions">
          <Link
            to="/lecturer/stage-reviews"
            className="inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-hairline bg-card px-3 text-xs font-semibold text-ink hover:border-primary hover:text-primary"
          >
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">rate_review</span>
            <span>Phản biện Chặng</span>
          </Link>
          <Link
            to="/lecturer/projects"
            aria-label="Đồ án phụ trách"
            title="Đồ án phụ trách"
            className="ws-icon-btn ws-icon-btn--bordered"
          >
            <span className="material-symbols-outlined" aria-hidden="true">folder_managed</span>
          </Link>
          <button
            type="button"
            className="ws-icon-btn ws-icon-btn--bordered"
            aria-label="Tải lại"
            title="Tải lại hộp thư"
            disabled={loading}
            onClick={() => void load()}
          >
            <span className="material-symbols-outlined" aria-hidden="true">refresh</span>
          </button>
        </div>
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
          {/* Slim 4-column typographic stat bar (~56px) */}
          <section aria-label="Chỉ số khối lượng">
            <div className="ws-metric-strip !mb-0" role="list" aria-label="Chỉ số tổng quan">
              <div className="ws-metric-strip__item" data-tone="primary" data-hero="true" role="listitem">
                <span className="ws-metric-strip__label">Đồ án được phân công</span>
                <span className="ws-metric-strip__value">{data.workload.assignedProjects}</span>
                <span className="ws-metric-strip__sub">GVHD chính hiện tại</span>
              </div>
              <div className="ws-metric-strip__item" data-tone={data.pendingProgressReviews > 0 ? 'warning' : undefined} role="listitem">
                <span className="ws-metric-strip__label">Báo cáo chờ duyệt</span>
                <span className="ws-metric-strip__value">{data.pendingProgressReviews}</span>
                <span className="ws-metric-strip__sub">{data.pendingProgressReviews > 0 ? 'Cần xem xét và phản hồi' : 'Không tồn đọng'}</span>
              </div>
              <div className="ws-metric-strip__item" data-tone={data.overdueTasks > 0 ? 'danger' : undefined} role="listitem">
                <span className="ws-metric-strip__label">Công việc quá hạn</span>
                <span className="ws-metric-strip__value">{data.overdueTasks}</span>
                <span className="ws-metric-strip__sub">{data.overdueTasks > 0 ? 'Cần nhắc nhóm' : 'Đang đúng hạn'}</span>
              </div>
              <div className="ws-metric-strip__item" data-tone={!data.workload.hasProfile || !data.workload.isAvailable ? 'warning' : undefined} role="listitem">
                <span className="ws-metric-strip__label">Đồ án / hạn mức</span>
                <span className="ws-metric-strip__value">
                  {data.workload.profileMaxActiveProjects === null ? 'Chưa cấu hình' : `${data.workload.assignedProjects}/${data.workload.profileMaxActiveProjects}`}
                </span>
                <span className="ws-metric-strip__sub">
                  {!data.workload.hasProfile || !data.workload.isAvailable ? 'Chưa mở nhận thêm' : 'Sẵn sàng tiếp nhận'}
                </span>
              </div>
            </div>
          </section>

          {/* 6 V5.2 Quick Filter Chips */}
          <section aria-label="Bộ lọc nhanh việc cần xử lý" className="ws-toolbar !mb-0">
            <div className="ws-toolbar__segments" role="group" aria-label="Phân loại nhanh theo nghiệp vụ V5.2">
              {([
                ['ALL', 'Tất cả'],
                ['MENTOR_CHECK', 'Check Mentor'],
                ['FINAL_LOCK', 'Xác nhận cuối'],
                ['WEEKLY_REPORT', 'Báo cáo tuần'],
                ['STAGE_REVIEW', 'Phản biện Chặng'],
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
            {quickChip === 'STAGE_REVIEW' && (
              <div className="ws-toolbar__end">
                <Link to="/lecturer/stage-reviews" className="inline-flex h-8 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-semibold text-white hover:bg-primary-hover">
                  <span>Mở Phản biện Chặng</span>
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">arrow_forward</span>
                </Link>
              </div>
            )}
          </section>

          {/* Compact 1-row/item Global Triage Queue */}
          {(quickChip !== 'ALL' || (triageAvailable && activeTriageItems.length > 0)) && (
            <section aria-label="Hàng đợi phân loại theo nghiệp vụ" className="ws-section-flat">
              <div className="ws-section-flat__head">
                <h2 className="ws-section-flat__title">
                  Hàng đợi: {({ ALL: 'Tất cả việc cần xử lý', MENTOR_CHECK: 'Check Mentor', FINAL_LOCK: 'Xác nhận cuối', WEEKLY_REPORT: 'Báo cáo tuần', STAGE_REVIEW: 'Phản biện Chặng', AI_RISK: 'Rủi ro AI' })[quickChip]}
                </h2>
                <span className="ws-meta">
                  {triageAvailable
                    ? `${activeTriageItems.length} mục${triageQueue?.hasMore ? ' (ưu tiên nhất)' : ''}`
                    : 'Chưa đồng bộ hàng đợi'}
                </span>
              </div>
              {!triageAvailable ? (
                <p className="px-4 py-3 text-xs text-ink-muted">Không thể tải hàng đợi công việc lúc này. Bạn vẫn có thể xử lý từ danh sách bên dưới.</p>
              ) : activeTriageItems.length === 0 ? (
                <p className="px-4 py-3 text-xs text-ink-muted">
                  {triageQueue?.hasMore
                    ? 'Chưa có đầu việc thuộc nhóm này trong trang ưu tiên đầu.'
                    : 'Hiện không có đầu việc chờ xử lý thuộc nhóm này.'}
                </p>
              ) : (
                <ul className="ws-flat-list">
                  {activeTriageItems.map((item) => (
                    <li key={`${item.kind}-${item.id}`} className="ws-flat-row text-xs">
                      <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${item.severity === 'HIGH' ? 'bg-status-error-text' : 'bg-primary'}`}
                          aria-hidden="true"
                        />
                        <strong className="truncate font-semibold text-ink">{item.title}</strong>
                        <span className="ws-page-header__pill">{displayLabel(item.status)}</span>
                        {item.dueAt && (
                          <span className="text-ink-muted tabular-nums">
                            Hạn {new Date(item.dueAt).toLocaleDateString('vi-VN')}
                          </span>
                        )}
                      </div>
                      <Link
                        to={triageFallbackHref(item)}
                        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-semibold text-white hover:bg-primary-hover"
                      >
                        <span>Mở xử lý</span>
                        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">arrow_forward</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {quickChip !== 'ALL' && data.projects.totalPages > 1 && (
                <p className="border-t border-hairline px-4 py-2 text-xs text-ink-muted">
                  Danh sách đồ án bên dưới đang lọc trên trang {data.projects.page}/{data.projects.totalPages}.
                </p>
              )}
            </section>
          )}

          {/* Compact 1-row/item Urgent Projects Inbox (replaces giant nested yellow cards) */}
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
              <section aria-label="Hộp thư duyệt nhanh" className="ws-section-flat">
                <div className="ws-section-flat__head">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="material-symbols-outlined text-[18px] text-status-warning-text" aria-hidden="true">mark_email_unread</span>
                    <h2 className="ws-section-flat__title">Hộp thư duyệt nhanh &amp; Việc khẩn cấp</h2>
                    <span className="ws-page-header__pill border-status-warning-border bg-status-warning-bg text-status-warning-text">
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
                  {urgentProjects.map((proj) => (
                    <li key={proj.id} className="ws-flat-row text-xs">
                      <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                        <strong className="font-mono font-bold text-ink shrink-0">{proj.code}</strong>
                        <span className="truncate font-semibold text-ink">{proj.title}</span>
                        {proj.pendingProgressReviews > 0 ? (
                          <StatusBadge tone="warning" label={`${proj.pendingProgressReviews} báo cáo chờ duyệt`} />
                        ) : proj.analysis?.riskLevel === 'HIGH' || proj.analysis?.riskLevel === 'CRITICAL' ? (
                          <StatusBadge tone="danger" label={`Rủi ro: ${displayLabel(proj.analysis.riskLevel)}`} />
                        ) : null}
                        {(proj.analysis?.progressSummary?.overdueTasks ?? 0) > 0 && (
                          <span className="font-semibold text-status-error-text tabular-nums">
                            {proj.analysis?.progressSummary?.overdueTasks} quá hạn
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Link
                          to={`/supervisor/projects/${proj.id}/reports`}
                          className="inline-flex h-8 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-semibold text-white hover:bg-primary-hover"
                        >
                          <span className="material-symbols-outlined text-[15px]" aria-hidden="true">assignment</span>
                          <span>Xem &amp; Duyệt báo cáo</span>
                        </Link>
                        <Link
                          to={`/supervisor/projects/${proj.id}/workspace`}
                          aria-label={`Vào không gian ${proj.code}`}
                          title="Vào không gian đồ án"
                          className="ws-icon-btn ws-icon-btn--bordered"
                        >
                          <span className="material-symbols-outlined" aria-hidden="true">open_in_new</span>
                        </Link>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )
          })()}

          {/* Flat Assigned Projects Table/List */}
          <section className="ws-section-flat">
            <div className="ws-section-flat__head">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="ws-section-flat__title">Đồ án phụ trách</h2>
                <StatusCounts
                  counts={data.projectStates}
                  activeStatus={filter.status}
                  onSelect={(st) => handleStatusChange(filter.status === st ? '' : st)}
                />
              </div>
            </div>
            <div className="ws-section-flat__body space-y-3">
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
              <p className="px-4 py-6 text-xs text-ink-muted">Không có đồ án phù hợp với bộ lọc hiện tại.</p>
            ) : (
              <ul className="ws-flat-list border-t border-hairline">
                {visibleProjects.map(project => <ProjectRow key={project.id} project={project} />)}
              </ul>
            )}

            {(data.projects.totalPages > 1 || data.projects.totalCount > data.projects.pageSize) && (
              <Pagination
                page={filter.page ?? 1}
                pages={data.projects.totalPages}
                total={data.projects.totalCount}
                pageSize={filter.pageSize ?? data.projects.pageSize}
                busy={loading}
                onPage={(page) => setFilter(current => ({ ...current, page }))}
                onPageSizeChange={(pageSize) => setFilter(current => ({ ...current, page: 1, pageSize }))}
              />
            )}
          </section>
        </>
      )}
    </div>
  )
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
  return (
    <li className="ws-flat-row text-xs">
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="m-0 font-semibold text-sm text-ink">{project.code} · {project.title}</p>
          <StatusBadge
            tone={normalized === 'ACTIVE' ? 'success' : normalized === 'FINALSUBMISSION' ? 'info' : 'neutral'}
            label={displayLabel(project.status)}
          />
          {env.aiAdvisoryEnabled && risk && (
            <StatusBadge
              tone={risk === 'HIGH' || risk === 'CRITICAL' ? 'danger' : risk === 'LOW' ? 'success' : 'warning'}
              label={`Rủi ro: ${displayLabel(risk)}`}
            />
          )}
        </div>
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

      <div className="shrink-0">
        {normalized === 'ACTIVE' ? (
          <Link
            className="inline-flex h-8.5 items-center justify-center rounded-lg border border-primary bg-card px-3 text-xs font-semibold text-primary hover:bg-primary-subtle transition-colors"
            to={`/supervisor/projects/${project.id}/workspace`}
          >
            Mở không gian đồ án
          </Link>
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
