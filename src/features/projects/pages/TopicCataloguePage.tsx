import { useCallback, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAcademicWorkflow } from '../../../app/context/useAcademicWorkflow'
import { useStudentJourney } from '../../../app/context/useStudentJourney'
import { useEmbeddedWorkspace } from '../../../components/ui/EmbeddedWorkspaceContext'
import { FilterToolbar } from '../../../components/ui/FilterToolbar'
import { Pagination } from '../../../components/ui/Pagination'
import { WorkspacePage } from '../../../components/ui/WorkspacePage'
import { useAuthSession } from '../../../features/auth/context/useAuthSession'
import { services } from '../../../services/service-gateway'
import { HttpError } from '../../../services/http/http-client'
import { isActionAllowed, type ProjectDto } from '../../../types/backend'
import { TopicDetailDrawer } from '../../registration/components/TopicDetailDrawer'
import { useTopicDiscovery } from '../../registration/hooks/useTopicDiscovery'
import { getTopic, type ProjectMode, type Topic } from '../../topics/api/topic-api'
import './student-profile-team.css'

const pageSize = 12
type TopicSort = 'default' | 'title_asc' | 'code_asc'

export function TopicCataloguePage() {
  const isEmbedded = useEmbeddedWorkspace()
  const navigate = useNavigate()
  const { session } = useAuthSession()
  const accessToken = session?.accessToken
  const { academic } = useAcademicWorkflow()
  const journey = useStudentJourney()
  const [search, setSearch] = useState('')
  const [projectMode, setProjectMode] = useState<ProjectMode | undefined>()
  const [departmentFilter, setDepartmentFilter] = useState('')
  const [compatibleOnly, setCompatibleOnly] = useState(false)
  const [sortBy, setSortBy] = useState<TopicSort>('default')
  const [page, setPage] = useState(1)
  const [selectedTopic, setSelectedTopic] = useState<Topic | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState<Error | null>(null)
  const [selectionProject, setSelectionProject] = useState<ProjectDto | null>(null)
  const [selectionError, setSelectionError] = useState<string | null>(null)
  const [selecting, setSelecting] = useState(false)

  const filters = useMemo(() => ({
    academicSemesterId: academic?.selectedSemester?.id,
    projectPeriodId: (
      academic?.periods.find((period) => period.periodType === 'REGISTRATION' && period.isOpen)
      ?? academic?.periods.find((period) => period.periodType === 'REGISTRATION')
      ?? academic?.periods.find((period) => period.isOpen)
    )?.id,
    projectMode,
    compatibleOnly,
    status: 'PUBLISHED' as const,
    search: search.trim() || undefined,
    page,
    pageSize,
  }), [academic?.periods, academic?.selectedSemester?.id, compatibleOnly, page, projectMode, search])
  const discovery = useTopicDiscovery(session?.accessToken, filters)
  const verifiedMajor = academic?.majors.find((m) => m.id === journey.profile?.majorId) ?? academic?.majors[0] ?? null
  const project = selectionProject?.id === journey.project?.id ? selectionProject : journey.project
  const projectStatus = project?.status.replaceAll('_', '').toUpperCase()
  const isLeader = Boolean(journey.team?.members.some((member) => member.userId === journey.profile?.id && member.isLeader))
  const canOneStepCreate = Boolean((!project || projectStatus === 'REJECTED') && isLeader && journey.team?.eligibility.canRegister)
  const canSelectExistingDraft = Boolean(project && (projectStatus === 'DRAFT' || projectStatus === 'REVISIONREQUIRED') && isLeader && isActionAllowed(journey.projectActions?.actions ?? [], 'edit_project_draft'))
  const canSelect = canSelectExistingDraft || canOneStepCreate

  const departmentOptions = useMemo(() => {
    const names = new Set<string>()
    discovery.topics.forEach((t) => { if (t.leadDepartmentName) names.add(t.leadDepartmentName) })
    return [...names].sort((a, b) => a.localeCompare(b, 'vi-VN'))
  }, [discovery.topics])

  const visibleTopics = useMemo(() => {
    const filtered = departmentFilter
      ? discovery.topics.filter((t) => t.leadDepartmentName === departmentFilter)
      : discovery.topics
    if (sortBy === 'default') return filtered
    return [...filtered].sort((a, b) =>
      sortBy === 'code_asc'
        ? a.code.localeCompare(b.code, 'vi-VN')
        : a.title.localeCompare(b.title, 'vi-VN'),
    )
  }, [discovery.topics, departmentFilter, sortBy])

  const hasFilters = Boolean(search.trim() || projectMode || departmentFilter || compatibleOnly || sortBy !== 'default')
  const clearAll = () => { setSearch(''); setProjectMode(undefined); setDepartmentFilter(''); setCompatibleOnly(false); setSortBy('default'); setPage(1) }

  const openDetail = useCallback(async (topicId: number) => {
    if (!accessToken) return
    setSelectedTopic(null)
    setDetailError(null)
    setDetailLoading(true)
    try { setSelectedTopic(await getTopic(topicId, accessToken)) }
    catch (reason: unknown) { setDetailError(reason instanceof Error ? reason : new Error('Không thể tải chi tiết đề tài.')) }
    finally { setDetailLoading(false) }
  }, [accessToken])

  const selectTopic = useCallback(async (topic: Topic) => {
    if (!canSelect) return
    setSelectionError(null)
    setSelecting(true)
    try {
      if (canOneStepCreate) {
        const created = await services.project.createProjectFromTopic(topic.id)
        setSelectionProject(created)
        await journey.refreshAll()
        navigate('/project/edit')
        return
      }
      if (!project) return
      const updated = await services.project.selectTopic(project.id, { topicId: topic.id, concurrencyToken: project.concurrencyToken })
      setSelectionProject(updated)
      await journey.refreshAll()
    } catch (reason) {
      if (reason instanceof HttpError) {
        if (reason.status === 409) {
          await Promise.all([journey.refreshAll(), discovery.retry()])
          setSelectionError(reason.problem?.detail ?? 'Thông tin đã thay đổi hoặc đề tài đã đủ suất. Đã tải lại hồ sơ và đề tài; hãy kiểm tra trước khi chọn lại.')
        } else if (reason.status === 403) setSelectionError('Bạn chưa có quyền chọn đề tài cho đồ án này.')
        else if (reason.status === 404) setSelectionError('Hồ sơ hoặc đề tài không còn khả dụng. Hãy tải lại danh sách.')
        else setSelectionError('Thông tin chưa hợp lệ hoặc chưa thể chọn đề tài. Kiểm tra hồ sơ rồi thử lại.')
      } else setSelectionError('Chưa chọn được đề tài. Hãy thử lại.')
    } finally { setSelecting(false) }
  }, [canOneStepCreate, canSelect, discovery, journey, navigate, project])

  const errorTitle = discovery.errorKind === 'authentication' ? 'Phiên đăng nhập cần được xác thực lại' : discovery.errorKind === 'forbidden' ? 'Bạn không có quyền xem danh mục đề tài này' : 'Không thể tải danh mục đề tài'
  const totalPages = Math.max(1, Math.ceil(discovery.totalCount / pageSize))

  return <WorkspacePage
    size="wide"
    className="space-y-4"
    title="Danh mục đề tài đã công bố"
    eyebrow="Danh mục học vụ"
    description={`Chuyên ngành của bạn: ${verifiedMajor ? `${verifiedMajor.code} · ${verifiedMajor.name}` : 'chưa có'}.`}
    action={
      isEmbedded ? undefined : (
        <button type="button" onClick={() => navigate('/project/source')} className="spt-propose-btn">
          <span className="material-symbols-outlined" aria-hidden="true">add_circle</span>
          <span>Đề xuất đề tài riêng</span>
        </button>
      )
    }
  >
    {project?.proposalSource === 'PUBLISHED_TOPIC' && project.selectedTopic ? (
      <div className="topic-selected-banner">
        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">check_circle</span>
        <span className="font-semibold">
          Đề tài đã chọn: {project.selectedTopic.code} · {project.selectedTopic.title}
        </span>
      </div>
    ) : null}
    <FilterToolbar
      tabs={[
        { value: '', label: 'Mọi chế độ' },
        { value: 'SINGLE_MAJOR', label: 'Đơn ngành' },
        { value: 'INTERDISCIPLINARY', label: 'Liên ngành' },
      ]}
      activeTab={projectMode ?? ''}
      onTabChange={(val) => { setProjectMode(val ? val as ProjectMode : undefined); setPage(1) }}
      search={search}
      onSearchChange={(val) => { setSearch(val); setPage(1) }}
      searchLabel="Tìm kiếm đề tài"
      searchPlaceholder="Tìm theo mã hoặc tên đề tài…"
      controls={
        <>
          {departmentOptions.length > 1 && (
            <select aria-label="Bộ môn chủ trì" value={departmentFilter} onChange={(e) => setDepartmentFilter(e.target.value)}>
              <option value="">Tất cả bộ môn</option>
              {departmentOptions.map((dept) => <option key={dept} value={dept}>{dept}</option>)}
            </select>
          )}
          <label className="flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-line-strong bg-card px-3 text-xs font-semibold text-ink-soft">
            <input type="checkbox" checked={compatibleOnly} onChange={(event) => { setCompatibleOnly(event.target.checked); setPage(1) }} className="accent-primary" />
            Phù hợp với ngành của tôi
          </label>
        </>
      }
      sort={{
        value: sortBy,
        onChange: (val) => setSortBy(val as TopicSort),
        options: [
          { value: 'default', label: 'Mặc định' },
          { value: 'title_asc', label: 'Tên A–Z' },
          { value: 'code_asc', label: 'Mã đề tài A–Z' },
        ],
      }}
      hasActiveFilters={hasFilters}
      onClearAll={clearAll}
      resultSummary={`${visibleTopics.length} / ${discovery.totalCount} đề tài`}
      pagination={discovery.totalCount > pageSize ? { page, pages: totalPages, total: discovery.totalCount, pageSize, busy: discovery.isLoading, onPage: setPage } : undefined}
    />
    {discovery.isLoading ? <TopicLoading /> : null}
    {discovery.error ? <TopicError title={errorTitle} error={discovery.error} onRetry={discovery.retry} /> : null}
    {selectionError ? <section role="alert" className="rounded-xl border border-status-error-border bg-status-error-bg p-4 text-sm text-status-error-text">{selectionError}</section> : null}
    {!discovery.isLoading && !discovery.error && visibleTopics.length === 0 ? <TopicEmpty /> : null}
    {!discovery.isLoading && !discovery.error && visibleTopics.length > 0 ? (
      <>
        <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visibleTopics.map((topic) => <TopicCard key={topic.id} topic={topic} onDetail={openDetail} />)}
        </div>
        {discovery.totalCount > pageSize ? (
          <Pagination
            page={page}
            pages={totalPages}
            total={discovery.totalCount}
            pageSize={pageSize}
            onPage={setPage}
          />
        ) : null}
      </>
    ) : null}
    <TopicDetailDrawer topic={selectedTopic} isLoading={detailLoading} error={detailError} onClose={() => { setSelectedTopic(null); setDetailError(null) }} canSelect={canSelect} isOneStepCreate={canOneStepCreate} selecting={selecting} onSelectTopic={(topic) => void selectTopic(topic)} />
  </WorkspacePage>
}

function TopicCard({ topic, onDetail }: { topic: Topic; onDetail: (id: number) => Promise<void> }) {
  const isInterdisciplinary = topic.projectMode === 'INTERDISCIPLINARY'
  const maxTeams = topic.maxTeams ?? 1
  const selectedCount = topic.selectedTeamCount ?? 0
  const remaining = Math.max(0, maxTeams - selectedCount)
  return (
    <article className="topic-card">
      <div className="topic-card__body">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="rounded-md border border-primary/20 bg-primary-subtle px-2 py-0.5 font-mono text-xs font-bold text-primary">{topic.code}</span>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${remaining > 0 ? 'border-status-success-border bg-status-success-bg text-status-success-text' : 'border-status-error-border bg-status-error-bg text-status-error-text'}`}>
              {remaining > 0 ? `Còn ${remaining}/${maxTeams} suất` : 'Đã đủ suất'}
            </span>
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${isInterdisciplinary ? 'border-tag-mkt/20 bg-tag-mkt-bg text-tag-mkt' : 'border-hairline bg-canvas text-ink-soft'}`}>
              {isInterdisciplinary ? 'Liên ngành' : 'Đơn ngành'}
            </span>
          </div>
        </div>
        <h3 className="topic-card__title">{topic.title}</h3>
        <p className="topic-card__desc">{topic.description ?? 'Chưa có mô tả.'}</p>
        {topic.matchesMyMajor === false ? (
          <div className="topic-card__warn">
            <span className="material-symbols-outlined" aria-hidden="true">warning</span>
            <span>Đề tài này chưa phù hợp với chuyên ngành hoặc điều kiện đăng ký của bạn.</span>
          </div>
        ) : null}
      </div>

      <div className="topic-card__footer">
        <p className="topic-card__dept" title={`Bộ môn chủ trì: ${topic.leadDepartmentName}`}>
          <span className="material-symbols-outlined" aria-hidden="true">apartment</span>
          <span className="topic-card__dept-name">{topic.leadDepartmentName}</span>
        </p>
        <button
          type="button"
          onClick={() => void onDetail(topic.id)}
          aria-label="Xem chi tiết"
          title={`Xem chi tiết ${topic.title}`}
          className="topic-card__detail-btn"
        >
          <span>Chi tiết</span>
          <span aria-hidden="true" className="material-symbols-outlined">arrow_forward</span>
        </button>
      </div>
    </article>
  )
}
function TopicLoading() { return <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-2 xl:grid-cols-3" aria-label="Đang tải đề tài"><div className="h-52 rounded-xl border border-hairline bg-canvas motion-safe:animate-pulse"/><div className="h-52 rounded-xl border border-hairline bg-canvas motion-safe:animate-pulse"/><div className="h-52 rounded-xl border border-hairline bg-canvas motion-safe:animate-pulse"/></div> }
function TopicEmpty() { return <section className="rounded-xl border border-dashed border-hairline bg-card p-12 text-center"><h3 className="font-bold text-ink">Không có đề tài phù hợp</h3><p className="mt-1 text-xs text-ink-muted">Thay đổi bộ lọc hoặc kiểm tra lại bối cảnh học vụ.</p></section> }
function TopicError({ title, error, onRetry }: { title: string; error: Error; onRetry: () => void }) { const isNotFound = error instanceof HttpError && error.status === 404; return <section role="alert" className="rounded-xl border border-status-error-border bg-status-error-bg p-8 text-center"><h3 className="font-bold text-status-error-text">{isNotFound ? 'Không tìm thấy đề tài hoặc phạm vi học vụ' : title}</h3><p className="mt-1 text-xs text-status-error-text">{error.message}</p><button type="button" onClick={onRetry} className="mt-4 inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-primary-hover">Thử lại</button></section> }
