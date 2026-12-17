import { projectStatusLabel } from '../../projects/utils/project-status'
import { displayLabel } from '../../../components/ui/display-label'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { HttpError } from '../../../services/http/http-client'
import { getSupervisorDashboard, type DashboardFilter, type DashboardProject, type SupervisorDashboard } from '../api/dashboard-api'
import { getSupervisorTriageQueue, type ActionAggregatorItem, type ActionAggregatorResponse } from '../../calendar/action-aggregators-api'
import { safeInternalDeepLink } from '../../calendar/action-aggregators'
import { env } from '../../../app/config/env'
import { WorkspacePage } from '../../../components/ui/WorkspacePage'
import { Button } from '../../../components/ui/Button'
import { FilterToolbar } from '../../../components/ui/FilterToolbar'
import { PageLoading } from '../../../components/ui/PageLoading'
import { Pagination } from '../../../components/ui/Pagination'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { StatTileRow } from '../../../components/ui/StatTileRow'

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
    ...(onlyAttention ? [{ id: 'attention', label: 'Ưu tiên', value: 'Cần chú ý / Rủi ro cao' }] : []),
  ]

  function clearFilters() {
    setFilter({ page: 1, pageSize: 10 })
    setQuickChip('ALL')
    setOnlyAttention(false)
    setRiskFilter('ALL')
    setSortBy('default')
  }

  return <WorkspacePage size="wide" className="mk-page-enter space-y-6" title="Hộp thư hành động" description="Theo dõi báo cáo chờ phản hồi, hồ sơ cần xác nhận và các đồ án phụ trách." action={<div className="flex flex-wrap items-center gap-2"><Link to="/lecturer/stage-reviews" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-hairline bg-card px-3 py-1.5 text-xs font-semibold text-ink hover:border-primary hover:text-primary"><span className="material-symbols-outlined text-[16px]" aria-hidden="true">rate_review</span><span>Phản biện Chặng</span></Link><Link to="/lecturer/projects" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-hairline bg-card px-3 py-1.5 text-xs font-semibold text-ink hover:border-primary hover:text-primary"><span className="material-symbols-outlined text-[16px]" aria-hidden="true">folder_managed</span><span>Đồ án phụ trách</span></Link><Button variant="secondary" size="sm" icon="refresh" aria-label="Tải lại" disabled={loading} onClick={() => void load()} /></div>}>
    {error && <div role="alert" className="rounded-lg border border-status-error-border bg-status-error-bg p-4 text-sm text-status-error-text"><p className="font-semibold">Chưa tải được tổng quan</p><p className="mt-1">{error}</p><button type="button" className="mt-2 min-h-11 font-semibold underline underline-offset-4" onClick={() => void load()}>Tải lại</button></div>}
    {loading && <PageLoading label="Đang tải tổng quan hướng dẫn…" />}
    {!loading && !error && data && <>
      <section aria-label="Chỉ số khối lượng" className="space-y-3">
        <StatTileRow tiles={[
          { icon: 'folder_managed', label: 'Đồ án được phân công', value: data.workload.assignedProjects, hero: true, caption: 'Phạm vi GVHD chính hiện tại.' },
          { icon: 'fact_check', label: 'Báo cáo chờ duyệt', value: data.pendingProgressReviews, tone: data.pendingProgressReviews > 0 ? 'warning' : 'neutral', caption: data.pendingProgressReviews > 0 ? 'Cần xem xét và gửi phản hồi.' : 'Không có báo cáo tồn đọng.' },
          { icon: 'event_busy', label: 'Công việc quá hạn', value: data.overdueTasks, tone: data.overdueTasks > 0 ? 'danger' : 'neutral', caption: data.overdueTasks > 0 ? 'Cần nhắc nhóm cập nhật tiến độ.' : 'Các công việc đang đúng hạn.' },
          {
            icon: 'assignment_ind',
            label: 'Đồ án / hạn mức',
            value: data.workload.profileMaxActiveProjects === null ? 'Chưa cấu hình' : `${data.workload.assignedProjects}/${data.workload.profileMaxActiveProjects}`,
            tone: !data.workload.hasProfile || !data.workload.isAvailable ? 'warning' : 'neutral',
            caption: !data.workload.hasProfile || !data.workload.isAvailable ? 'Hồ sơ hướng dẫn hiện chưa sẵn sàng nhận thêm.' : 'Sẵn sàng tiếp nhận phân công mới.',
          },
        ]} />
      </section>

      <section aria-label="Bộ lọc nhanh việc cần xử lý" className="ws-toolbar">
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
            <Link to="/lecturer/stage-reviews" className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-semibold text-white hover:bg-primary-hover">
              Mở Phản biện Chặng
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">arrow_forward</span>
            </Link>
          </div>
        )}
      </section>

      {(quickChip !== 'ALL' || (triageAvailable && activeTriageItems.length > 0)) && (
        <section aria-label="Hàng đợi phân loại theo nghiệp vụ" className="rounded-xl border border-hairline bg-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-ink">
              Hàng đợi: {({ ALL: 'Tất cả việc cần xử lý', MENTOR_CHECK: 'Check Mentor', FINAL_LOCK: 'Xác nhận cuối', WEEKLY_REPORT: 'Báo cáo tuần', STAGE_REVIEW: 'Phản biện Chặng', AI_RISK: 'Rủi ro AI' })[quickChip]}
            </h2>
            <span className="text-xs text-ink-muted">
              {triageAvailable
                ? `Nguồn: Hàng đợi công việc toàn cục${triageQueue?.hasMore ? ' (hiển thị các mục ưu tiên nhất)' : ''}`
                : 'Chưa đồng bộ được hàng đợi tổng hợp từ máy chủ.'}
            </span>
          </div>
          {!triageAvailable ? (
            <p className="text-xs text-ink-muted">Không thể tải hàng đợi công việc lúc này. Bạn vẫn có thể theo dõi từng đồ án trong danh sách bên dưới.</p>
          ) : activeTriageItems.length === 0 ? (
            <p className="text-xs text-ink-muted">
              {triageQueue?.hasMore
                ? 'Chưa có đầu việc thuộc nhóm này trong trang ưu tiên đầu của hàng đợi.'
                : 'Hiện không có đầu việc chờ xử lý thuộc nhóm này.'}
            </p>
          ) : (
            <ul className="divide-y divide-hairline">
              {activeTriageItems.map((item) => (
                <li key={`${item.kind}-${item.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">{item.title}</p>
                    <p className="mt-0.5 text-ink-muted">
                      {displayLabel(item.status)}
                      {item.dueAt ? ` · Hạn ${new Date(item.dueAt).toLocaleDateString('vi-VN')}` : ''}
                    </p>
                  </div>
                  <Link
                    to={triageFallbackHref(item)}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-hairline bg-canvas px-2.5 font-semibold text-primary hover:border-primary hover:bg-primary-subtle"
                  >
                    <span>Mở xử lý</span>
                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">arrow_forward</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {quickChip !== 'ALL' && data.projects.totalPages > 1 && (
            <p className="text-xs text-ink-muted">
              Lưu ý: Danh sách đồ án bên dưới đang áp dụng bộ lọc trên trang {data.projects.page}/{data.projects.totalPages}; chuyển trang để xem thêm đồ án khác.
            </p>
          )}
        </section>
      )}

      {(() => {
        const urgentProjects = data.projects.items.filter(
          p => p.pendingProgressReviews > 0 ||
               (p.analysis?.progressSummary?.overdueTasks ?? 0) > 0 ||
               (p.analysis?.progressSummary?.blockedTasks ?? 0) > 0 ||
               p.analysis?.riskLevel === 'HIGH' ||
               p.analysis?.riskLevel === 'CRITICAL'
        )
        if (!urgentProjects.length) return null
        return (
          <section aria-label="Hộp thư duyệt nhanh" className="rounded-xl border border-status-warning-border bg-card p-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-hairline pb-3">
              <div className="flex items-center gap-2.5">
                <span className="material-symbols-outlined text-status-warning-text text-xl" aria-hidden="true">
                  mark_email_unread
                </span>
                <div>
                  <h2 className="text-base font-bold text-ink">
                    Hộp thư duyệt nhanh &amp; Việc khẩn cấp
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Có {urgentProjects.length} đồ án đang có báo cáo tiến độ chờ góp ý hoặc công việc quá hạn/vướng mắc.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => { setOnlyAttention(false); setRiskFilter('ALL') }}
                  className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${!onlyAttention && riskFilter === 'ALL' ? 'border-primary bg-primary-subtle text-primary' : 'border-hairline bg-canvas text-ink-soft hover:text-ink'}`}
                >
                  Tất cả ({data.projects.items.length})
                </button>
                <button
                  type="button"
                  onClick={() => { setOnlyAttention(true); setRiskFilter('ALL') }}
                  className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${onlyAttention ? 'border-primary bg-primary-subtle text-primary' : 'border-hairline bg-canvas text-ink-soft hover:text-ink'}`}
                >
                  Cần xử lý ({urgentProjects.length})
                </button>
                <span className="inline-flex items-center rounded-full border border-status-warning-border bg-status-warning-bg px-2.5 py-1 text-xs font-semibold text-status-warning-text">
                  {data.pendingProgressReviews} báo cáo chờ góp ý
                </span>
              </div>
            </div>

            <div className="mt-3 grid items-stretch gap-3 sm:grid-cols-2">
              {urgentProjects.map(proj => (
                <div
                  key={proj.id}
                  className="flex h-full flex-col justify-between rounded-lg border border-hairline bg-canvas/50 p-4 shadow-2xs"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <strong className="font-mono text-sm font-bold text-ink">{proj.code}</strong>
                      {proj.pendingProgressReviews > 0 ? (
                        <StatusBadge tone="warning" label={`${proj.pendingProgressReviews} báo cáo chờ duyệt`} />
                      ) : proj.analysis?.riskLevel === 'HIGH' || proj.analysis?.riskLevel === 'CRITICAL' ? (
                        <StatusBadge tone="danger" label={`Rủi ro: ${displayLabel(proj.analysis.riskLevel)}`} />
                      ) : null}
                    </div>
                    <h3 className="mt-1 text-xs font-semibold text-ink line-clamp-1">{proj.title}</h3>
                    <p className="mt-1 text-xs text-ink-muted">
                      Bộ môn: {proj.departmentName ?? 'Chưa có bộ môn'}
                      {(proj.analysis?.progressSummary?.overdueTasks ?? 0) > 0 && (
                        <span className="ml-2 text-status-error-text font-semibold">
                          · {proj.analysis?.progressSummary?.overdueTasks} việc quá hạn
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-hairline pt-2.5">
                    <Link
                      to={`/supervisor/projects/${proj.id}/reports`}
                      className="inline-flex min-h-9 items-center gap-1 rounded-md bg-primary px-3 py-1 text-xs font-bold text-white shadow-2xs hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      <span className="material-symbols-outlined text-sm" aria-hidden="true">
                        assignment
                      </span>
                      Xem &amp; Duyệt báo cáo
                    </Link>
                    <Link
                      to={`/supervisor/projects/${proj.id}/workspace`}
                      className="inline-flex min-h-9 items-center gap-1 rounded-md border border-hairline bg-card px-2.5 py-1 text-xs font-semibold text-ink-soft hover:bg-canvas"
                    >
                      Vào không gian
                    </Link>
                  </div>
                </div>
              ))}
            </div>

            <p className="mt-3 text-xs text-ink-muted">
              Nhận xét báo cáo của GVHD đồng hành theo tiến độ tuần; kết luận Chặng đánh giá do Hội đồng phản biện Chặng ghi nhận độc lập.
            </p>
          </section>
        )
      })()}

      <section className="workspace-surface workspace-surface-padding mt-6 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-heading font-semibold text-ink">Đồ án phụ trách</h2>
            <p className="mt-1 text-sm text-ink-muted">Dữ liệu tại {formatAsOf(data.asOfUtc)}.</p>
          </div>
          <StatusCounts
            counts={data.projectStates}
            activeStatus={filter.status}
            onSelect={(st) => handleStatusChange(filter.status === st ? '' : st)}
          />
        </div>
        <FilterToolbar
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
        {visibleProjects.length === 0 ? (
          <p className="text-sm text-ink-muted">Không có đồ án phù hợp với bộ lọc hiện tại.</p>
        ) : (
          <ul className="divide-y divide-hairline">
            {visibleProjects.map(project => <ProjectRow key={project.id} project={project} />)}
          </ul>
        )}
      </section>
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
    </>}
  </WorkspacePage>
}

function StatusCounts({ counts, activeStatus, onSelect }: { counts: SupervisorDashboard['projectStates']; activeStatus?: string; onSelect: (status: string) => void }) {
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Phân bố trạng thái đồ án">
      {counts.map(item => {
        const selected = activeStatus === item.status
        return (
          <li key={item.status}>
            <button
              type="button"
              aria-pressed={selected}
              onClick={() => onSelect(item.status)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${selected ? 'border-primary bg-primary text-white' : 'border-primary/20 bg-primary-subtle text-primary hover:bg-primary/15'}`}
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
  return <li className="flex flex-wrap items-center justify-between gap-4 py-4 text-sm transition-colors hover:bg-canvas/50 rounded-lg px-3">
    <div className="min-w-0 flex-1">
      <p className="font-semibold text-ink text-base leading-snug">{project.code} · {project.title}</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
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
        <span>Bộ môn: <strong className="text-ink-soft">{project.departmentName ?? 'Chưa có bộ môn'}</strong></span>
        {hasPending ? (
          <span className="inline-flex items-center gap-1 rounded-md bg-status-warning-bg px-2 py-0.5 font-bold text-status-warning-text">
            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">pending_actions</span>
            {project.pendingProgressReviews} báo cáo chờ duyệt
          </span>
        ) : (
          <span className="text-ink-muted">· 0 báo cáo chờ duyệt</span>
        )}
      </div>
      {progressPct != null && (
        <div className="mt-2.5 flex items-center gap-3 max-w-xs">
          <div className="h-1.5 flex-1 rounded-full bg-canvas border border-hairline overflow-hidden">
            <div className="h-full bg-primary rounded-full transition-all duration-300" style={{ width: `${Math.min(100, Math.max(0, progressPct))}%` }} />
          </div>
          <span className="text-xs font-semibold tabular-nums text-ink-soft">{new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(progressPct)}% tiến độ</span>
        </div>
      )}
    </div>
    {normalized === 'ACTIVE' ? (
      <Link className="inline-flex min-h-11 items-center justify-center rounded-lg border border-primary bg-card px-4 text-xs font-bold text-primary hover:bg-primary-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors shadow-2xs" to={`/supervisor/projects/${project.id}/workspace`}>
        Mở không gian đồ án
      </Link>
    ) : normalized === 'FINALSUBMISSION' ? (
      <Link className="inline-flex min-h-11 items-center justify-center rounded-lg border border-hairline bg-card px-4 text-xs font-bold text-ink-soft hover:border-primary hover:text-primary hover:bg-primary-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors shadow-2xs" to={`/supervisor/projects/${project.id}/final-submission`}>
        Xem bàn giao cuối kỳ
      </Link>
    ) : normalized === 'COMPLETED' || normalized === 'ARCHIVED' ? (
      <Link className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-hairline bg-card px-4 text-xs font-semibold text-ink-soft hover:border-primary hover:text-primary hover:bg-primary-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors shadow-2xs" to={`/supervisor/projects/${project.id}/workspace`}>
        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">visibility</span>
        Xem hồ sơ (Chỉ xem)
      </Link>
    ) : null}
  </li>
}

function formatAsOf(value: string) { const date = new Date(value); return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(date) }
