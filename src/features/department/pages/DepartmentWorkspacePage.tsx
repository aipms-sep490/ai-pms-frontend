import { displayLabel } from '../../../components/ui/display-label'
import { DepartmentWorkflowGuide } from '../components/DepartmentWorkflowGuide'
import { DepartmentPortfolioChart } from '../components/DepartmentPortfolioChart'
import { splitProjectDisplayTitle } from '../../../utils/projectDisplayTitle'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAcademicWorkflow } from '../../../app/context/useAcademicWorkflow'
import { Button } from '../../../components/ui/Button'
import { BulkActionBar } from '../../../components/ui/BulkActionBar'
import { EmbeddedWorkspaceProvider } from '../../../components/ui/EmbeddedWorkspaceContext'
import { FilterToolbar } from '../../../components/ui/FilterToolbar'
import { IconActionButton } from '../../../components/ui/IconActionButton'
import { ListLoading } from '../../../components/ui/ListLoading'
import { Pagination } from '../../../components/ui/Pagination'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../../components/ui/Table'
import { WorkspaceTabs } from '../../../components/ui/WorkspaceTabs'
import { useClientPagination } from '../../../components/ui/useClientPagination'
import { useDepartmentSection as useSection, type Section } from '../hooks/useDepartmentSection'
import { projectStatusLabel } from '../../projects/utils/project-status'
import { HttpError } from '../../../services/http/http-client'
import { getPortfolioDashboard, type PortfolioDashboard } from '../../dashboard/api/dashboard-api'
import { useAuthSession } from '../../auth/context/useAuthSession'
import { getReviewQueue, type ReviewQueuePage, type ReviewProjectSummary } from '../../projects/api/project-review-api'
import { list as listSupervisors, type Page as SupervisorPage, type Supervisor } from '../../supervisors/api/supervisor-api'
import { getDepartmentUrgentActions, type ActionAggregatorResponse } from '../../calendar/action-aggregators-api'
import { DepartmentExecutiveBriefPanel } from '../../ai-suite/DepartmentExecutiveBriefPanel'
import { getPreSemesterReadiness, type PreSemesterReadiness } from '../api/pre-semester-api'

const PortfolioDashboardPage = lazy(() =>
  import('../../dashboard/pages/PortfolioDashboardPage').then((m) => ({ default: m.PortfolioDashboardPage })),
)

const emptyReviews = (data: ReviewQueuePage<ReviewProjectSummary>) => data.items.length === 0
const emptyPortfolio = (data: PortfolioDashboard) => data.projects.items.length === 0
const emptySupervisors = (data: SupervisorPage<Supervisor>) => data.items.length === 0
const emptyUrgent = (data: ActionAggregatorResponse) => data.totalCount === 0

function statusTone(status: string): 'success' | 'info' | 'warning' | 'danger' | 'neutral' {
  const s = status.replaceAll('_', '').toUpperCase()
  if (s === 'ACTIVE' || s === 'APPROVED' || s === 'COMPLETED') return 'success'
  if (s === 'FINALSUBMISSION') return 'info'
  if (s === 'REJECTED') return 'danger'
  if (s === 'SUBMITTED' || s === 'UNDERREVIEW' || s === 'REVISIONREQUIRED' || s === 'SUPERVISORPENDING') return 'warning'
  return 'neutral'
}

function SectionState({ section, onRetry, children }: { section: Section<unknown>; onRetry: () => void; children: ReactNode }) {
  if (section.state === 'loading') return <ListLoading label="Đang tải dữ liệu…" />
  if (!['success', 'empty'].includes(section.state)) return <section role="alert" className="rounded-xl border border-status-warning-border bg-status-warning-bg p-4 text-sm text-status-warning-text"><p>{section.message}</p><Button className="mt-3" size="sm" variant="secondary" onClick={onRetry}>Thử lại</Button></section>
  if (section.state === 'empty') return <p className="rounded-xl border border-hairline bg-card p-4 text-sm text-ink-muted">Chưa có dữ liệu trong phạm vi bộ môn hiện tại.</p>
  return <>{children}</>
}

/** Department-only foundation. It composes published reads and never derives an academic decision. */
export function DepartmentWorkspacePage() {
  const { session } = useAuthSession()
  const academic = useAcademicWorkflow()
  const [searchParams, setSearchParams] = useSearchParams()
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const urlTabParam = searchParams.get('tab')
  const activeTab: 'all' | 'queue' | 'portfolio' | 'periods' =
    urlTabParam === 'portfolio'
      ? 'portfolio'
      : urlTabParam === 'queue'
        ? 'queue'
        : urlTabParam === 'periods'
          ? 'periods'
          : 'all'
  const setActiveTab = (nextTab: 'all' | 'queue' | 'portfolio' | 'periods') => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev)
      if (nextTab === 'all') next.delete('tab')
      else next.set('tab', nextTab)
      return next
    }, { replace: true })
  }
  const [preSemReadiness, setPreSemReadiness] = useState<PreSemesterReadiness | null>(null)
  const [portfolioSort, setPortfolioSort] = useState<'default' | 'title_asc' | 'code_asc'>('default')
  const [portfolioPageSize, setPortfolioPageSize] = useState(10)
  const search = searchParams.get('q') ?? ''
  const status = searchParams.get('status') ?? ''

  // Debounce backend queries when typing while keeping URL state synchronized immediately.
  const [debouncedSearch, setDebouncedSearch] = useState(search)
  const isFirstSearch = useRef(true)
  useEffect(() => {
    if (isFirstSearch.current) {
      isFirstSearch.current = false
      setDebouncedSearch(search)
      return
    }
    const timer = window.setTimeout(() => setDebouncedSearch(search), 250)
    return () => window.clearTimeout(timer)
  }, [search])

  const token = session?.accessToken
  const semesterId = academic.academic?.selectedSemester?.id
  useEffect(() => {
    if (!token) return
    let active = true
    void getPreSemesterReadiness(semesterId)
      .then(data => { if (active) setPreSemReadiness(data) })
      .catch(() => { if (active) setPreSemReadiness(null) })
    return () => { active = false }
  }, [token, semesterId])
  const [pageState, setPageState] = useState<{ semesterId: number | undefined; page: number }>({ semesterId, page: 1 })
  const portfolioPage = pageState.semesterId === semesterId ? pageState.page : 1
  const setPortfolioPage = (page: number) => setPageState({ semesterId, page })
  const departmentIds = (academic.academic?.departments ?? []).map(department => department.id).filter(id => Number.isSafeInteger(id) && id > 0).join(',')
  const urgentRead = useCallback(async (): Promise<ActionAggregatorResponse> => {
    const ids = departmentIds.split(',').map(Number).filter(id => id > 0)
    if (!ids.length) throw new Error('Department scope unavailable')
    const results = await Promise.all(ids.map(id => getDepartmentUrgentActions(id)))
    return { asOfUtc: results[0].asOfUtc, totalCount: results.reduce((sum, result) => sum + result.totalCount, 0), hasMore: results.some(result => result.hasMore), items: results.flatMap(result => result.items) }
  }, [departmentIds])
  const reviewRead = useCallback(() => token ? getReviewQueue({ page: 1, pageSize: 10 }, token) : Promise.reject(new HttpError('Unauthenticated', 401)), [token])
  const attentionRead = useCallback(() => getPortfolioDashboard('department', { page: 1, pageSize: 10, semesterId }), [semesterId])
  const portfolioRead = useCallback(() => getPortfolioDashboard('department', { page: portfolioPage, pageSize: portfolioPageSize, semesterId, search: debouncedSearch.trim() || undefined, status: status || undefined }), [portfolioPage, portfolioPageSize, semesterId, debouncedSearch, status])
  const supervisorRead = useCallback(async (): Promise<SupervisorPage<Supervisor>> => {
    if (!token) throw new HttpError('Unauthenticated', 401)
    const ids = departmentIds.split(',').map(Number).filter(id => id > 0)
    if (!ids.length) throw new Error('Department scope unavailable')
    const results = await Promise.all(ids.map(departmentId => listSupervisors(token, { departmentId, page: 1, pageSize: 5 })))
    return {
      items: results.flatMap(result => result.items).slice(0, 5),
      page: 1,
      pageSize: 5,
      totalCount: results.reduce((total, result) => total + result.totalCount, 0),
    }
  }, [departmentIds, token])
  const reviews = useSection<ReviewQueuePage<ReviewProjectSummary>>(reviewRead, emptyReviews)
  const urgent = useSection<ActionAggregatorResponse>(urgentRead, emptyUrgent)
  const attentionPortfolio = useSection<PortfolioDashboard>(attentionRead, emptyPortfolio)
  const portfolio = useSection<PortfolioDashboard>(portfolioRead, emptyPortfolio)
  const supervisors = useSection<SupervisorPage<Supervisor>>(supervisorRead, emptySupervisors)
  const periods = academic.academic?.periods ?? []
  const departmentName = academic.academic?.departments.map(department => department.name).join(', ') || 'Bộ môn hiện tại'
  const attention = useMemo(() => attentionPortfolio.data?.projects.items.filter((project) => project.pendingProgressReviews > 0 || (project.analysis?.progressSummary.blockedTasks ?? 0) > 0 || (project.analysis?.progressSummary.overdueTasks ?? 0) > 0) ?? [], [attentionPortfolio.data])
  const reviewPager = useClientPagination(reviews.data?.items ?? [], 5)
  const attentionPager = useClientPagination(attention, 5)
  const periodPager = useClientPagination(periods, 12)
  const sortedPortfolioItems = useMemo(() => {
    const items = portfolio.data?.projects.items ?? []
    if (portfolioSort === 'title_asc') return [...items].sort((a, b) => a.title.localeCompare(b.title, 'vi'))
    if (portfolioSort === 'code_asc') return [...items].sort((a, b) => a.code.localeCompare(b.code, 'vi'))
    return items
  }, [portfolio.data?.projects.items, portfolioSort])
  const portfolioClientPager = useClientPagination(sortedPortfolioItems, portfolioPageSize)
  const visibleSelected = portfolioClientPager.paginatedItems.filter(project => selectedIds.includes(project.id))
  const statusOptions = [...(portfolio.data?.summary?.projectStates?.map(item => item.status) ?? [])]
  if (status && !statusOptions.includes(status)) statusOptions.push(status)

  function updateFilter(key: 'q' | 'status', value: string) {
    setSearchParams(previous => { const next = new URLSearchParams(previous); if (value) next.set(key, value); else next.delete(key); return next }, { replace: true })
    setPortfolioPage(1)
    setSelectedIds([])
  }
  function clearMiniFilters() {
    setSearchParams(prev => { const next = new URLSearchParams(prev); next.delete('q'); next.delete('status'); return next }, { replace: true })
    setPortfolioSort('default')
    setPortfolioPage(1)
    setSelectedIds([])
  }
  function toggleProject(id: number) { setSelectedIds(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id]) }

  const miniActiveChips = [
    ...(search.trim() ? [{ id: 'q', label: 'Từ khóa', value: search.trim() }] : []),
    ...(status ? [{ id: 'status', label: 'Trạng thái', value: projectStatusLabel(status) }] : []),
  ]

  return (
    <div className="workspace-page workspace-flat workspace-page--wide space-y-6 pb-10">
      {/* Sunlit Light-Mode Studio 2-Tier Command Hero */}
      <header className="ui-command-hero overflow-hidden">
        <div className="flex flex-col gap-5 px-6 py-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <span className="ui-code-pill">Điều hành Khoa</span>
              <span className="font-medium text-ink-soft">{departmentName}</span>
              {academic.academic?.selectedSemester?.name && (
                <span className="inline-flex items-center rounded-full border border-[var(--studio-border)] bg-card/90 px-2.5 py-0.5 text-xs font-medium text-ink-soft">
                  {academic.academic.selectedSemester.name}
                </span>
              )}
            </div>
            <h1 className="font-heading text-2xl font-bold tracking-tight text-ink">Quản lý đồ án bộ môn</h1>
            <p className="max-w-2xl text-sm leading-relaxed text-ink-soft">
              Theo dõi danh mục đồ án, hồ sơ đề cương chờ thẩm định và nguồn lực hướng dẫn trong học kỳ.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              to="/department/projects/review"
            >
              <span>Thẩm định đề cương</span>
              <span className="material-symbols-outlined text-[17px]" aria-hidden="true">arrow_forward</span>
            </Link>
            <IconActionButton
              icon="view_timeline"
              label="Ma trận tiến độ kiểm duyệt"
              to="/department/projects/progress-matrix"
              tone="primary"
              bordered
            />
          </div>
        </div>

        <ul
          className="grid grid-cols-2 border-t border-[var(--studio-border)] bg-card/85 px-6 py-4 sm:grid-cols-4 sm:divide-x sm:divide-hairline"
          role="list"
          aria-label="Chỉ số tổng quan"
        >
          <li className="min-w-0 py-1 pr-4 sm:py-0 sm:pr-5">
            <span className={`block font-heading text-2xl font-bold tabular-nums ${(urgent.data?.totalCount ?? 0) > 0 ? 'text-status-warning-text' : 'text-ink'}`}>
              {urgent.data?.totalCount ?? '—'}
            </span>
            <span className="mt-0.5 block text-xs font-semibold text-ink-soft">Việc cần xử lý</span>
            <span className="mt-0.5 block text-xs text-ink-muted">
              {urgent.data?.hasMore ? 'Còn trang tiếp theo' : 'Theo phạm vi bộ môn'}
            </span>
          </li>
          <li className="min-w-0 py-1 pl-4 sm:px-5 sm:py-0">
            <span className={`block font-heading text-2xl font-bold tabular-nums ${(reviews.data?.totalCount ?? 0) > 0 ? 'text-status-warning-text' : 'text-ink'}`}>
              {reviews.data?.totalCount ?? '—'}
            </span>
            <span className="mt-0.5 block text-xs font-semibold text-ink-soft">Chờ thẩm định</span>
            <span className="mt-0.5 block text-xs text-ink-muted">Hồ sơ đề cương mới</span>
          </li>
          <li className="min-w-0 py-1 pr-4 sm:px-5 sm:py-0">
            <span className="block font-heading text-2xl font-bold tabular-nums text-primary">
              {portfolio.data?.summary.totalProjects ?? '—'}
            </span>
            <span className="mt-0.5 block text-xs font-semibold text-ink-soft">Đồ án quản lý</span>
            <span className="mt-0.5 block text-xs text-ink-muted">{academic.academic?.selectedSemester?.name ?? 'Học kỳ hiện tại'}</span>
          </li>
          <li className="min-w-0 py-1 pl-4 sm:py-0 sm:pl-5">
            <span className="block font-heading text-2xl font-bold tabular-nums text-status-success-text">
              {supervisors.data?.totalCount ?? '—'}
            </span>
            <span className="mt-0.5 block text-xs font-semibold text-ink-soft">Giảng viên trong bộ môn</span>
            <span className="mt-0.5 block text-xs text-ink-muted">Nguồn lực hướng dẫn</span>
          </li>
        </ul>
      </header>

      <div className="space-y-3">
        <WorkspaceTabs
          activeId={activeTab}
          onChange={setActiveTab}
          ariaLabel="Điều hướng khu vực quản trị bộ môn"
          tabs={[
            { id: 'all' as const, label: 'Tổng quan SLA', icon: 'dashboard' },
            { id: 'portfolio' as const, label: 'Danh mục đồ án', icon: 'folder_managed', count: portfolio.data?.summary.totalProjects ?? null },
            { id: 'queue' as const, label: 'Việc cần xử lý', icon: 'bolt', count: urgent.data?.totalCount ?? reviews.data?.totalCount ?? null, badgeTone: (urgent.data?.totalCount ?? 0) > 0 ? 'warning' : 'default' },
            { id: 'periods' as const, label: 'Kỳ đồ án & Quy chế', icon: 'tune', count: academic.status === 'ready' ? periods.length : null },
          ]}
        />
        <DepartmentWorkflowGuide />
      </div>

      {preSemReadiness && preSemReadiness.readyCount < preSemReadiness.totalRelevantCount && (
        <section
          aria-label="Chuẩn bị đầu kỳ"
          className="ui-tactile-card flex flex-wrap items-center justify-between gap-4 border-primary/25 bg-primary-subtle/50 px-5 py-4"
        >
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-primary">
              Chuẩn bị đầu kỳ · {preSemReadiness.semesterName} ({preSemReadiness.semesterCode})
            </p>
            <p className="text-sm font-semibold text-ink">
              Đã hoàn thiện {preSemReadiness.readyCount}/{preSemReadiness.totalRelevantCount} hạng mục đầu kỳ — bạn có thể kế thừa nhanh từ kỳ trước hoặc dùng AI soạn bản nháp.
            </p>
          </div>
          <Link
            to="/department/pre-semester-setup"
            className="inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-4 text-xs font-semibold text-white transition-colors hover:bg-primary-hover"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">rocket_launch</span>
            Mở Trung tâm Chuẩn bị Đầu kỳ
          </Link>
        </section>
      )}

      {!departmentIds ? <p role="alert" className="rounded-lg border border-status-warning-border bg-status-warning-bg p-3 text-sm text-status-warning-text">Chưa xác định được bộ môn từ phiên đăng nhập. Không truy vấn phạm vi khác.</p> : !['success', 'empty', 'loading'].includes(urgent.state) && <SectionState section={urgent} onRetry={urgent.refresh}><span /></SectionState>}
      {!['success', 'empty', 'loading'].includes(supervisors.state) && <SectionState section={supervisors} onRetry={supervisors.refresh}><span /></SectionState>}

      {activeTab === 'all' && (
        <>
          <DepartmentPortfolioChart
            summary={attentionPortfolio.data?.summary}
            loading={attentionPortfolio.state === 'loading'}
            error={
              !['success', 'empty', 'loading'].includes(attentionPortfolio.state)
                ? attentionPortfolio.message
                : null
            }
            onRetry={attentionPortfolio.refresh}
            semesterName={academic.academic?.selectedSemester?.name}
          />
          <DepartmentExecutiveBriefPanel
            departmentId={academic.academic?.departments?.[0]?.id}
            semesterId={semesterId}
          />
        </>
      )}

      {/* TIER 1: URGENT ACTION QUEUE */}
      {(activeTab === 'all' || activeTab === 'queue') && (
      <section id="action-queue" aria-labelledby="urgent-actions-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="urgent-actions-heading" className="font-heading text-lg font-bold text-ink">
              Việc cần xử lý
            </h2>
            <p className="mt-0.5 text-sm text-ink-muted">
              Tập trung các đề cương chờ duyệt và đồ án có tín hiệu nguy cơ trễ hạn hoặc bị chặn.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-2">
          <div className="ui-tactile-card flex h-full flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-hairline px-5 py-4">
              <h3 className="font-heading text-base font-bold text-ink flex items-center gap-2">
                <span className="material-symbols-outlined text-[19px] text-primary" aria-hidden="true">fact_check</span>
                Đề cương chờ thẩm định
              </h3>
              <span className="ui-code-pill">
                {reviews.data?.totalCount ?? '—'} hồ sơ
              </span>
            </div>

            <div className="flex-1 p-4 sm:p-5">
              <SectionState section={reviews} onRetry={reviews.refresh}>
                <div className="divide-y divide-hairline">
                  {reviewPager.paginatedItems.map((project) => {
                    const displayTitle = splitProjectDisplayTitle(project.title)
                    return (
                      <article key={project.id} className="py-3.5 first:pt-0 last:pb-0">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="ui-code-pill">{project.code}</span>
                              <StatusBadge tone={statusTone(project.status)} label={projectStatusLabel(project.status)} />
                            </div>
                            <h4 className="truncate font-semibold text-ink text-sm leading-snug" title={displayTitle.fullTitle}>
                              {displayTitle.shortTitle}
                            </h4>
                            {displayTitle.subtitle && (
                              <p className="m-0 line-clamp-1 text-xs text-ink-muted" title={displayTitle.fullTitle}>
                                {displayTitle.subtitle}
                              </p>
                            )}
                            <p className="text-xs text-ink-muted truncate">
                              {project.teamName} · {project.majors.map((major) => major.majorCode).join(', ') || 'Chưa xác định ngành'}
                            </p>
                          </div>
                          <Link className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-primary/25 bg-primary-subtle px-3 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-white" to={`/department/projects/review/${project.id}`}>
                            Xem thẩm định
                            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">arrow_forward</span>
                          </Link>
                        </div>
                      </article>
                    )
                  })}
                  {reviewPager.showPagination && (
                    <div className="pt-3">
                      <Pagination
                        page={reviewPager.page}
                        pages={reviewPager.pages}
                        total={reviewPager.total}
                        pageSize={reviewPager.pageSize}
                        pageSizeOptions={[5, 10, 12]}
                        onPage={reviewPager.setPage}
                        onPageSizeChange={reviewPager.setPageSize}
                      />
                    </div>
                  )}
                </div>
              </SectionState>
            </div>
          </div>

          <div id="attention" className="ui-tactile-card flex h-full flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-hairline px-5 py-4">
              <h3 className="font-heading text-base font-bold text-ink flex items-center gap-2">
                <span className="material-symbols-outlined text-[19px] text-status-warning-text" aria-hidden="true">warning</span>
                Đồ án có tín hiệu cần chú ý
              </h3>
              {attention.length > 0 && (
                <StatusBadge tone="warning" label={`${attention.length} đồ án`} />
              )}
            </div>

            <div className="flex-1 p-4 sm:p-5">
              <SectionState section={attentionPortfolio} onRetry={attentionPortfolio.refresh}>
                {attention.length ? (
                  <div className="divide-y divide-hairline">
                    {attentionPager.paginatedItems.map((project) => {
                      const displayTitle = splitProjectDisplayTitle(project.title)
                      return (
                        <article key={project.id} className="py-3.5 first:pt-0 last:pb-0">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="ui-code-pill">{project.code}</span>
                                <h4 className="truncate font-semibold text-ink text-sm" title={displayTitle.fullTitle}>
                                  {displayTitle.shortTitle}
                                </h4>
                              </div>
                              {displayTitle.subtitle && (
                                <p className="m-0 line-clamp-1 text-xs text-ink-muted" title={displayTitle.fullTitle}>
                                  {displayTitle.subtitle}
                                </p>
                              )}
                              <div className="flex flex-wrap gap-3 text-xs text-ink-muted">
                                <Signal label="Báo cáo chờ duyệt" value={project.pendingProgressReviews} />
                                <Signal label="Bị chặn" value={project.analysis?.progressSummary.blockedTasks ?? 0} />
                                <Signal label="Quá hạn" value={project.analysis?.progressSummary.overdueTasks ?? 0} />
                              </div>
                            </div>
                            <IconActionButton
                              icon="open_in_new"
                              label={`Mở hồ sơ ${project.code}`}
                              to={`/department/projects/${project.id}/governance`}
                              tone="primary"
                              bordered
                              size="sm"
                            />
                          </div>
                        </article>
                      )
                    })}
                    {attentionPager.showPagination && (
                      <div className="pt-3">
                        <Pagination
                          page={attentionPager.page}
                          pages={attentionPager.pages}
                          total={attentionPager.total}
                          pageSize={attentionPager.pageSize}
                          pageSizeOptions={[5, 10, 12]}
                          onPage={attentionPager.setPage}
                          onPageSizeChange={attentionPager.setPageSize}
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center gap-2.5 rounded-xl border border-status-success-border bg-status-success-bg/60 p-4 text-sm font-medium text-status-success-text">
                    <span className="material-symbols-outlined shrink-0 text-[19px]" aria-hidden="true">check_circle</span>
                    <span>Không có đồ án nào có tín hiệu cần chú ý ở thời điểm hiện tại.</span>
                  </div>
                )}
              </SectionState>
            </div>
          </div>
        </div>
      </section>
      )}

      {/* TIER 2: FULL PORTFOLIO TAB (with CSV/XLSX/PDF export, archiving & advanced filters) */}
      {activeTab === 'portfolio' && (
        <Suspense fallback={<ListLoading label="Đang tải danh mục đồ án đầy đủ…" />}>
          <EmbeddedWorkspaceProvider>
            <PortfolioDashboardPage />
          </EmbeddedWorkspaceProvider>
        </Suspense>
      )}

      {/* TIER 2: PROGRESS MONITORING (Summary in Overview tab) */}
      {activeTab === 'all' && (
      <section id="monitoring" aria-labelledby="monitoring-heading" className="space-y-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-md border border-primary/20 bg-primary-subtle px-2 py-0.5 text-xs font-bold uppercase tracking-wider text-primary">
            Khu vực 2: Vận hành &amp; Giám sát
          </span>
          <h2 id="monitoring-heading" className="mt-1 font-heading text-xl font-bold text-ink">
            Giám sát tiến độ và danh mục đồ án
          </h2>
          <p className="mt-1 text-xs text-ink-muted">
            Theo dõi khối lượng đồ án bộ môn quản lý, đội ngũ giảng viên và đề tài đang triển khai.
          </p>
        </div>

        <section aria-labelledby="portfolio-heading" className="ui-tactile-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline px-5 py-4">
            <div>
              <h3 id="portfolio-heading" className="font-heading text-base font-bold text-ink">Danh mục đồ án gần đây</h3>
              <p className="text-sm text-ink-muted">{departmentName} · {academic.academic?.selectedSemester?.name ?? 'Kỳ đang chọn'}</p>
            </div>
            <Link to="/department/control-tower?tab=portfolio" className="workspace-action-link">Mở danh mục đầy đủ →</Link>
          </div>

          <FilterToolbar
            embedded
            debounceMs={0}
            search={search}
            onSearchChange={(val) => updateFilter('q', val)}
            searchPlaceholder="Mã hoặc tên đồ án…"
            searchLabel="Tìm đồ án"
            controls={
              <label className="ft-select-wrap">
                <span className="sr-only">Trạng thái</span>
                <select aria-label="Trạng thái" value={status} onChange={event => updateFilter('status', event.target.value)} className="ft-select">
                  <option value="">Tất cả trạng thái</option>
                  {statusOptions.map(value => <option key={value} value={value}>{projectStatusLabel(value)}</option>)}
                </select>
              </label>
            }
            sort={{
              value: portfolioSort,
              onChange: (val) => setPortfolioSort(val as 'default' | 'title_asc' | 'code_asc'),
              options: [
                { value: 'default', label: 'Mặc định' },
                { value: 'title_asc', label: 'Tên đồ án A–Z' },
                { value: 'code_asc', label: 'Mã đồ án A–Z' },
              ],
            }}
            rightActions={
              <IconActionButton
                icon="refresh"
                label="Tải lại"
                bordered
                size="sm"
                loading={portfolio.state === 'loading'}
                onClick={() => portfolio.refresh()}
              />
            }
            activeChips={miniActiveChips}
            onRemoveChip={(id) => updateFilter(id as 'q' | 'status', '')}
            onClearAll={clearMiniFilters}
            hasActiveFilters={miniActiveChips.length > 0 || portfolioSort !== 'default'}
            resultSummary={portfolio.data ? `${portfolioClientPager.paginatedItems.length} / ${portfolio.data.projects.totalCount} đồ án` : undefined}
            pagination={
              portfolio.state === 'success' && portfolio.data
                ? portfolio.data.projects.totalPages > 1
                  ? { page: portfolio.data.projects.page, pages: portfolio.data.projects.totalPages, total: portfolio.data.projects.totalCount, pageSize: portfolioPageSize, onPage: (nextPage) => { setSelectedIds([]); setPortfolioPage(nextPage) } }
                  : portfolioClientPager.showPagination
                    ? { page: portfolioClientPager.page, pages: portfolioClientPager.pages, total: portfolioClientPager.total, pageSize: portfolioClientPager.pageSize, onPage: (nextPage) => { setSelectedIds([]); portfolioClientPager.setPage(nextPage) } }
                    : undefined
                : undefined
            }
          />

          <div className="p-4 sm:p-5">
            {portfolio.state === 'empty' ? <p className="rounded-lg bg-canvas p-4 text-sm text-ink-muted">{search || status ? 'Không có đồ án khớp bộ lọc hiện tại.' : 'Chưa có đồ án trong phạm vi bộ môn hiện tại.'}</p> : portfolio.state === 'success' && portfolio.data ? <>
              <BulkActionBar
                count={visibleSelected.length}
                noun="đồ án"
                blocked={visibleSelected.filter(project => project.status === 'ARCHIVED').map(project => ({ id: project.id, label: project.code, reason: 'Đã lưu trữ; chỉ có thể xem hồ sơ.' }))}
                onClear={() => setSelectedIds([])}
              >
                {visibleSelected.length === 1 ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <Link to={`/department/projects/${visibleSelected[0].id}/governance`} className="workspace-action-link">Điều phối đồ án</Link>
                    <Link to={`/department/projects/${visibleSelected[0].id}/result`} className="workspace-action-link">Xem kết quả</Link>
                  </div>
                ) : (
                  <Link to="/department/portfolio" className="workspace-action-link">Mở toàn bộ danh mục để thao tác chi tiết →</Link>
                )}
              </BulkActionBar>
              <Table stack aria-label="Danh mục đồ án">
                <TableHead><TableRow head><TableHeaderCell>Chọn</TableHeaderCell><TableHeaderCell>Đồ án</TableHeaderCell><TableHeaderCell>Trạng thái</TableHeaderCell><TableHeaderCell align="right">Thao tác</TableHeaderCell></TableRow></TableHead>
                <TableBody>{portfolioClientPager.paginatedItems.map(project => {
                  const displayTitle = splitProjectDisplayTitle(project.title)
                  return (
                    <TableRow key={project.id}>
                      <TableCell label="Chọn">
                        <input type="checkbox" aria-label={`Chọn ${project.code}`} checked={selectedIds.includes(project.id)} onChange={() => toggleProject(project.id)} />
                      </TableCell>
                      <TableCell label="Đồ án">
                        <strong className="block max-w-md truncate text-sm font-semibold text-ink" title={displayTitle.fullTitle}>
                          {displayTitle.shortTitle}
                        </strong>
                        {displayTitle.subtitle && (
                          <span className="mt-0.5 block max-w-md truncate text-xs text-ink-muted" title={displayTitle.fullTitle}>
                            {displayTitle.subtitle}
                          </span>
                        )}
                        <span className="mt-1 inline-flex items-center gap-2 text-xs text-ink-muted">
                          <span className="ui-code-pill">{project.code}</span>
                          <span>{project.departmentName ?? departmentName}</span>
                        </span>
                      </TableCell>
                      <TableCell label="Trạng thái" className="whitespace-nowrap">
                        <StatusBadge tone={statusTone(project.status)} label={projectStatusLabel(project.status)} />
                      </TableCell>
                      <TableCell label="Thao tác" align="right" className="whitespace-nowrap">
                        <div className="ui-icon-group">
                          <IconActionButton icon="visibility" label={`Xem hồ sơ ${project.code}`} to={`/department/projects/${project.id}/governance`} tone="primary" size="sm" />
                          <IconActionButton icon="grading" label={`Kết quả ${project.code}`} to={`/department/projects/${project.id}/result`} size="sm" />
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}</TableBody>
              </Table>
              {portfolio.data.projects.totalPages > 1 ? (
                <div className="mt-4">
                  <Pagination
                    page={portfolio.data.projects.page}
                    pages={portfolio.data.projects.totalPages}
                    total={portfolio.data.projects.totalCount}
                    pageSize={portfolioPageSize}
                    onPage={(nextPage) => { setSelectedIds([]); setPortfolioPage(nextPage) }}
                    onPageSizeChange={(nextSize) => { setSelectedIds([]); setPortfolioPageSize(nextSize); setPortfolioPage(1) }}
                  />
                </div>
              ) : portfolioClientPager.showPagination ? (
                <div className="mt-4">
                  <Pagination
                    page={portfolioClientPager.page}
                    pages={portfolioClientPager.pages}
                    total={portfolioClientPager.total}
                    pageSize={portfolioClientPager.pageSize}
                    onPage={(nextPage) => { setSelectedIds([]); portfolioClientPager.setPage(nextPage) }}
                    onPageSizeChange={(nextSize) => { setSelectedIds([]); portfolioClientPager.setPageSize(nextSize) }}
                  />
                </div>
              ) : null}
            </> : <SectionState section={portfolio} onRetry={portfolio.refresh}><span /></SectionState>}
          </div>
        </section>

        <nav aria-label="Lối tắt giám sát bộ môn" className="ui-tactile-card grid items-stretch overflow-hidden sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-hairline">
          <Link className="flex h-full min-h-14 items-center gap-3 px-4 py-3 text-xs font-semibold text-ink-soft transition-colors hover:bg-primary-subtle hover:text-primary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary" to="/department/supervisors">
            <span className="material-symbols-outlined text-[20px] shrink-0 text-primary" aria-hidden="true">supervisor_account</span>
            Giảng viên hướng dẫn
          </Link>
          <Link className="flex h-full min-h-14 items-center gap-3 px-4 py-3 text-xs font-semibold text-ink-soft transition-colors hover:bg-primary-subtle hover:text-primary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary" to="/department/topics">
            <span className="material-symbols-outlined text-[20px] shrink-0 text-primary" aria-hidden="true">lightbulb</span>
            Quản lý đề tài
          </Link>
          <Link className="flex h-full min-h-14 items-center gap-3 px-4 py-3 text-xs font-semibold text-ink-soft transition-colors hover:bg-primary-subtle hover:text-primary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary" to="/department/student-qualifications">
            <span className="material-symbols-outlined text-[20px] shrink-0 text-primary" aria-hidden="true">verified</span>
            Xác minh điều kiện sinh viên
          </Link>
          <Link className="flex h-full min-h-14 items-center gap-3 px-4 py-3 text-xs font-semibold text-ink-soft transition-colors hover:bg-primary-subtle hover:text-primary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary" to="/department/projects/archived">
            <span className="material-symbols-outlined text-[20px] shrink-0 text-primary" aria-hidden="true">inventory_2</span>
            Kho lưu trữ đồ án
          </Link>
        </nav>
      </section>
      )}

      {/* TIER 3: ACADEMIC CONFIGURATION */}
      {(activeTab === 'all' || activeTab === 'periods') && (
      <section id="configuration" aria-labelledby="academic-configuration-heading" className="space-y-4 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-6">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-md bg-tag-ai-bg px-2 py-0.5 text-xs font-bold text-tag-ai uppercase tracking-wider">
              Khu vực 3: Cấu hình &amp; Quy chế
            </span>
            <h2 id="academic-configuration-heading" className="mt-1 font-heading text-xl font-bold text-ink">
              Kế hoạch học vụ và chính sách đào tạo
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              Quản trị thời gian mở các kỳ đồ án, thiết lập mẫu Chặng đánh giá theo ngành và bộ tiêu chí đánh giá.
            </p>
          </div>
        </div>

        <div className="grid items-stretch gap-6 lg:grid-cols-3">
          <div id="periods" className="flex h-full flex-col space-y-3 lg:col-span-2">
            <h3 className="text-sm font-bold text-ink flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">date_range</span>
              Kỳ đồ án trong học kỳ
            </h3>

            {academic.status === 'loading' || academic.status === 'idle' ? (
              <p role="status" className="rounded-xl border border-hairline bg-card p-4 text-xs text-ink-muted">
                Đang tải kỳ đồ án…
              </p>
            ) : academic.status === 'ready' ? (
              periods.length ? (
                <div className="flex flex-1 flex-col gap-3">
                  <div className="grid flex-1 items-stretch gap-3 sm:grid-cols-2">
                    {periodPager.paginatedItems.map((period) => (
                      <article key={period.id} className="ui-tactile-card flex h-full flex-col justify-between gap-2 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="font-mono text-xs font-semibold uppercase text-primary">
                              {displayLabel(period.periodType)}
                            </p>
                            <h4 className="mt-0.5 font-bold text-ink text-sm">{period.name}</h4>
                          </div>
                          <StatusBadge
                            className="shrink-0"
                            tone={period.isOpen ? 'success' : period.status === 'ACTIVE' ? 'neutral' : 'info'}
                            label={period.isOpen ? 'Đang mở' : period.status === 'ACTIVE' ? 'Ngoài thời gian mở' : displayLabel(period.status)}
                          />
                        </div>
                        <p className="font-mono text-xs text-ink-muted">
                          {formatPeriodDate(period.startAtUtc)} → {formatPeriodDate(period.endAtUtc)}
                        </p>
                      </article>
                    ))}
                  </div>
                  {periodPager.showPagination && (
                    <Pagination
                      page={periodPager.page}
                      pages={periodPager.pages}
                      total={periodPager.total}
                      pageSize={periodPager.pageSize}
                      onPage={periodPager.setPage}
                      onPageSizeChange={periodPager.setPageSize}
                    />
                  )}
                </div>
              ) : (
                <p className="rounded-xl border border-hairline bg-card p-4 text-xs text-ink-muted">
                  Chưa có kỳ đồ án trong học kỳ hiện tại.
                </p>
              )
            ) : (
              <p role="alert" className="rounded-xl border border-status-warning-border bg-status-warning-bg p-4 text-xs text-status-warning-text">
                Không thể tải thông tin kỳ đồ án. Các khu vực khác vẫn hoạt động bình thường.
              </p>
            )}
          </div>

          <div className="flex h-full flex-col space-y-3">
            <h3 className="text-sm font-bold text-ink flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">rule_settings</span>
              Thiết lập chính sách
            </h3>
            <div className="ui-tactile-card flex flex-col gap-1.5 p-3">
              <Link className="flex min-h-11 items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold text-ink transition-colors hover:bg-primary-subtle hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" to="/academic/review-gates">
                <span className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">rule_settings</span>
                  Chính sách Chặng đánh giá
                </span>
                <span className="material-symbols-outlined text-[16px] text-ink-muted" aria-hidden="true">arrow_forward</span>
              </Link>
              <Link className="flex min-h-11 items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold text-ink transition-colors hover:bg-primary-subtle hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" to="/academic">
                <span className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">account_balance</span>
                  Cấu trúc đào tạo
                </span>
                <span className="material-symbols-outlined text-[16px] text-ink-muted" aria-hidden="true">arrow_forward</span>
              </Link>
              <Link className="flex min-h-11 items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold text-ink transition-colors hover:bg-primary-subtle hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" to="/academic/governance">
                <span className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">date_range</span>
                  Học kỳ và chính sách
                </span>
                <span className="material-symbols-outlined text-[16px] text-ink-muted" aria-hidden="true">arrow_forward</span>
              </Link>
              <Link className="flex min-h-11 items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold text-ink transition-colors hover:bg-primary-subtle hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" to="/academic/rubrics">
                <span className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">grading</span>
                  Bộ tiêu chí đánh giá
                </span>
                <span className="material-symbols-outlined text-[16px] text-ink-muted" aria-hidden="true">arrow_forward</span>
              </Link>
            </div>
          </div>
        </div>
      </section>
      )}
    </div>
  )
}

function Signal({ label, value }: { label: string; value: number }) {
  return <span>{label}: <strong className="font-mono text-ink">{value}</strong></span>
}

function formatPeriodDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' })
}
