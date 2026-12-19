import { reportError } from './report-errors'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Avatar } from '../../components/ui/Avatar'
import { IconActionButton } from '../../components/ui/IconActionButton'
import { FilterToolbar } from '../../components/ui/FilterToolbar'
import type { FilterChipItem } from '../../components/ui/FilterChips'
import { useExecutionAccess } from '../execution/context/ExecutionAccessContext'
import * as api from '../../services/api/progress-reports.api'
import type { PagedResult } from '../../types/backend'
import { formatReportDate, reportStatusLabels, reportTypeLabels, type ProgressReport, type ReportStatus, type ReportType } from './report-types'
import { ReportBadge, ReportError, ReportLoading, ReportShell } from './report-ui'
import { formatMeetingTime } from '../meetings/meeting-utils'
import { utcTimestamp } from '../projects/utils/collaboration-workspace'
import {
  classifyMajorDiscipline,
  classifyTextDiscipline,
  DISCIPLINE_PILLS,
  isInterdisciplinaryMajors,
  resolveDefaultMentorDiscipline,
  type DisciplinePillKey,
} from '../../shared/discipline-filter'
import type { ProjectMajorDto, TeamMemberDto } from '../../types/backend'

type ReportSort = 'newest' | 'oldest'

export function ProgressReportsPage() {
  const { project, team, actor, supervisor, routeBase, executionCapabilities } = useExecutionAccess()
  const canCreate = actor === 'student' && executionCapabilities?.get('create_progress_report').allowed === true
  return (
    <ReportList
      key={`${project.id}:${actor}:${supervisor?.majorId ?? 0}`}
      projectId={project.id}
      projectTitle={project.title}
      projectMajors={project.majors ?? []}
      teamMembers={team?.members ?? []}
      mentorMajorId={supervisor?.majorId ?? null}
      actor={actor}
      routeBase={routeBase}
      canCreate={canCreate}
    />
  )
}

function ReportList({
  projectId,
  projectTitle,
  projectMajors,
  teamMembers,
  mentorMajorId,
  actor,
  routeBase,
  canCreate,
}: {
  projectId: number
  projectTitle: string
  projectMajors: readonly ProjectMajorDto[]
  teamMembers: readonly TeamMemberDto[]
  mentorMajorId: number | null
  actor: string
  routeBase: string
  canCreate: boolean
}) {
  const [params, setParams] = useSearchParams()
  const rawStatus = params.get('status') ?? ''
  const rawType = params.get('reportType') ?? ''
  const isStudent = actor === 'student'
  const showDisciplineFilter = isInterdisciplinaryMajors(projectMajors) || actor === 'mentor'
  const defaultDiscipline = useMemo<DisciplinePillKey>(
    () => (actor === 'mentor' ? resolveDefaultMentorDiscipline(projectMajors, mentorMajorId) : 'ALL'),
    [actor, projectMajors, mentorMajorId],
  )
  const [disciplineFilter, setDisciplineFilter] = useState<DisciplinePillKey>(defaultDiscipline)
  const memberById = useMemo(() => new Map(teamMembers.map(member => [member.userId, member])), [teamMembers])
  const status = Object.hasOwn(reportStatusLabels, rawStatus) && (isStudent || rawStatus !== 'DRAFT')
    ? rawStatus as ReportStatus
    : undefined
  const reportType = Object.hasOwn(reportTypeLabels, rawType) ? rawType as ReportType : undefined
  const rawPage = Number(params.get('page') ?? 1)
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1

  const [search, setSearch] = useState('')
  const [lateOnly, setLateOnly] = useState(false)
  const [sortBy, setSortBy] = useState<ReportSort>('newest')
  const [data, setData] = useState<PagedResult<ProgressReport> | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    api.getProgressReports(projectId, { status, reportType, page, pageSize: 10 }, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setData(result) })
      .catch((reason: unknown) => { if (!controller.signal.aborted) setError(reportError(reason)) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [projectId, status, reportType, page, revision])

  function filter(key: string, value: string) {
    setParams((previous) => {
      const next = new URLSearchParams(previous)
      if (value) next.set(key, value)
      else next.delete(key)
      if (key !== 'page') next.delete('page')
      return next
    })
  }

  function clearAll() {
    setSearch('')
    setLateOnly(false)
    setSortBy('newest')
    setDisciplineFilter('ALL')
    setParams({})
  }

  const visibleItems = useMemo(() => {
    const list = data?.items ?? []
    const needle = search.trim().toLowerCase()
    const filtered = list.filter((report) => {
      if (lateOnly && report.isLate !== true) return false
      if (showDisciplineFilter && disciplineFilter !== 'ALL') {
        const textDiscipline = classifyTextDiscipline(
          `${report.summary} ${report.completedWork ?? ''} ${report.inProgressWork ?? ''} ${report.plannedWork ?? ''}`,
        )
        const submitter = memberById.get(report.submittedBy)
        const submitterDiscipline = classifyMajorDiscipline(submitter)
        const matched = textDiscipline === disciplineFilter
          || (textDiscipline === 'INTEGRATION' && submitterDiscipline === disciplineFilter)
        if (!matched) return false
      }
      if (!needle) return true
      const periodText = `${formatReportDate(report.periodStart)} – ${formatReportDate(report.periodEnd)}`.toLowerCase()
      return (
        report.summary.toLowerCase().includes(needle) ||
        report.submittedByName.toLowerCase().includes(needle) ||
        periodText.includes(needle)
      )
    })
    return [...filtered].sort((a, b) =>
      sortBy === 'oldest'
        ? utcTimestamp(a.periodStart) - utcTimestamp(b.periodStart)
        : utcTimestamp(b.periodStart) - utcTimestamp(a.periodStart),
    )
  }, [data, search, lateOnly, sortBy, showDisciplineFilter, disciplineFilter, memberById])

  const activeChips = useMemo<FilterChipItem[]>(() => {
    const chips: FilterChipItem[] = []
    if (status) chips.push({ id: 'status', label: 'Trạng thái', value: reportStatusLabels[status] })
    if (reportType) chips.push({ id: 'reportType', label: 'Loại', value: reportTypeLabels[reportType] })
    if (showDisciplineFilter && disciplineFilter !== 'ALL') {
      const label = DISCIPLINE_PILLS.find(p => p.key === disciplineFilter)?.label ?? disciplineFilter
      chips.push({ id: 'discipline', label: 'Chuyên ngành', value: label })
    }
    if (search.trim()) chips.push({ id: 'search', label: 'Từ khóa', value: search.trim() })
    if (lateOnly) chips.push({ id: 'lateOnly', label: 'Nộp hạn', value: 'Chỉ nộp trễ hạn' })
    return chips
  }, [status, reportType, showDisciplineFilter, disciplineFilter, search, lateOnly])

  const hasActiveFilters = activeChips.length > 0 || sortBy !== 'newest'
  const pageReports = data?.items ?? []
  const reviewedCount = pageReports.filter((r) => r.status === 'REVIEWED').length
  const submittedCount = pageReports.filter((r) => r.status === 'SUBMITTED').length
  const draftCount = pageReports.filter((r) => r.status === 'DRAFT').length
  const lateCount = pageReports.filter((r) => r.isLate === true).length

  const isMultiPage = Boolean(data && data.totalPages > 1)
  const pageScopeHint = isMultiPage ? ' · trang này' : ''

  return (
    <ReportShell
      title="Báo cáo tiến độ tuần"
      projectTitle={projectTitle}
      backTo={actor === 'student' ? undefined : `${routeBase}/workspace`}
      description={actor === 'student' ? 'Ghi nhận tiến độ từng tuần, đính kèm minh chứng và theo dõi nhận xét của giảng viên hướng dẫn.' : 'Theo dõi kết quả từng kỳ và gửi nhận xét để nhóm triển khai bước tiếp theo.'}
      action={
        <div className="flex flex-wrap items-center gap-2">
          {canCreate && (
            <Link className="report-button" to={`${routeBase}/reports/new`}>
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
              <span>Tạo báo cáo</span>
            </Link>
          )}
          <IconActionButton
            icon="refresh"
            label="Làm mới"
            bordered
            disabled={loading}
            onClick={() => setRevision((value) => value + 1)}
          />
        </div>
      }
    >
      <ul
        className={`ws-metric-strip ${isStudent ? 'ws-metric-strip--5' : 'ws-metric-strip--4'} ws-metric-strip--unified`}
        aria-label="Chỉ số báo cáo tiến độ"
      >
        <li className="ws-metric-strip__item" data-hero="true" data-tone="primary">
          <div className="ws-metric-strip__head">
            <span className="ws-metric-strip__label-wrap">
              <span aria-hidden="true" className="material-symbols-outlined ws-metric-strip__icon is-hero">description</span>
              <span className="ws-metric-strip__label">Tổng báo cáo</span>
            </span>
          </div>
          <strong className="ws-metric-strip__value">{data ? data.totalCount.toLocaleString('vi-VN') : '—'}</strong>
          <p className="ws-metric-strip__sub">Theo bộ lọc hiện tại</p>
        </li>
        <li className="ws-metric-strip__item" data-tone={submittedCount > 0 ? 'warning' : undefined}>
          <div className="ws-metric-strip__head">
            <span className="ws-metric-strip__label-wrap">
              <span aria-hidden="true" className="material-symbols-outlined ws-metric-strip__icon">hourglass_top</span>
              <span className="ws-metric-strip__label">Chờ nhận xét</span>
            </span>
          </div>
          <strong className="ws-metric-strip__value">{data ? submittedCount.toLocaleString('vi-VN') : '—'}</strong>
          <p className="ws-metric-strip__sub">Đã nộp cho GVHD{pageScopeHint}</p>
        </li>
        <li className="ws-metric-strip__item" data-tone="success">
          <div className="ws-metric-strip__head">
            <span className="ws-metric-strip__label-wrap">
              <span aria-hidden="true" className="material-symbols-outlined ws-metric-strip__icon">task_alt</span>
              <span className="ws-metric-strip__label">Đã có nhận xét</span>
            </span>
          </div>
          <strong className="ws-metric-strip__value">{data ? reviewedCount.toLocaleString('vi-VN') : '—'}</strong>
          <p className="ws-metric-strip__sub">GVHD đã phản hồi{pageScopeHint}</p>
        </li>
        {isStudent && (
          <li className="ws-metric-strip__item">
            <div className="ws-metric-strip__head">
              <span className="ws-metric-strip__label-wrap">
                <span aria-hidden="true" className="material-symbols-outlined ws-metric-strip__icon">edit_note</span>
                <span className="ws-metric-strip__label">Bản nháp</span>
              </span>
            </div>
            <strong className="ws-metric-strip__value">{data ? draftCount.toLocaleString('vi-VN') : '—'}</strong>
            <p className="ws-metric-strip__sub">Chưa gửi GVHD{pageScopeHint}</p>
          </li>
        )}
        <li className="ws-metric-strip__item" data-tone={lateCount > 0 ? 'danger' : undefined}>
          <div className="ws-metric-strip__head">
            <span className="ws-metric-strip__label-wrap">
              <span aria-hidden="true" className="material-symbols-outlined ws-metric-strip__icon">schedule</span>
              <span className="ws-metric-strip__label">Trễ hạn</span>
            </span>
          </div>
          <strong className="ws-metric-strip__value">{data ? lateCount.toLocaleString('vi-VN') : '—'}</strong>
          <p className="ws-metric-strip__sub">Nộp sau hạn kỳ{pageScopeHint}</p>
        </li>
      </ul>

      <section className="ui-tactile-card overflow-hidden report-panel" aria-label="Danh sách báo cáo">
        <FilterToolbar
          embedded
          layout={showDisciplineFilter ? 'stacked' : 'auto'}
          tabs={[
            { value: '', label: 'Tất cả' },
            ...Object.entries(reportStatusLabels)
              .filter(([key]) => isStudent || key !== 'DRAFT')
              .map(([key, label]) => ({ value: key, label })),
          ]}
          activeTab={status ?? ''}
          onTabChange={(val) => filter('status', val)}
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Tìm báo cáo…"
          controls={
            <>
              {showDisciplineFilter && (
                <div className="ws-toolbar__segments" role="group" aria-label="Lọc theo chuyên ngành">
                  {DISCIPLINE_PILLS.map((pill) => (
                    <button
                      key={pill.key}
                      type="button"
                      className="ws-toolbar__segment"
                      aria-pressed={disciplineFilter === pill.key}
                      onClick={() => setDisciplineFilter(pill.key)}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>
              )}
              <select aria-label="Loại báo cáo" value={reportType ?? ''} onChange={(event) => filter('reportType', event.target.value)}>
                <option value="">Tuần & tháng</option>
                {Object.entries(reportTypeLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
              <button
                type="button"
                className={`ft-btn ${lateOnly ? 'is-active' : ''}`}
                aria-pressed={lateOnly}
                onClick={() => setLateOnly(prev => !prev)}
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">schedule</span>
                <span>Nộp trễ</span>
              </button>
            </>
          }
          sort={{
            value: sortBy,
            onChange: (val) => setSortBy(val as ReportSort),
            options: [
              { value: 'newest', label: 'Kỳ mới nhất' },
              { value: 'oldest', label: 'Kỳ cũ nhất' },
            ],
          }}
          activeChips={activeChips}
          onRemoveChip={(id) => {
            if (id === 'search') setSearch('')
            else if (id === 'lateOnly') setLateOnly(false)
            else if (id === 'discipline') setDisciplineFilter('ALL')
            else filter(id, '')
          }}
          hasActiveFilters={hasActiveFilters}
          onClearAll={clearAll}
          resultSummary={data ? `${visibleItems.length} / ${data.totalCount} báo cáo` : undefined}
          pagination={data ? { page, pages: Math.max(1, data.totalPages), total: data.totalCount, pageSize: data.pageSize, busy: loading, onPage: (next) => filter('page', String(next)) } : undefined}
        />

        {loading ? (
          <ReportLoading />
        ) : error ? (
          <ReportError message={error} retry={() => setRevision((value) => value + 1)} />
        ) : data && (
          <>
            <h2 className="sr-only">Lịch sử báo cáo</h2>
            {visibleItems.length === 0 ? (
              <div className="report-empty">
                <span className="material-symbols-outlined" aria-hidden="true">description</span>
                <h3>{hasActiveFilters ? 'Chưa có báo cáo phù hợp' : 'Bắt đầu kỳ báo cáo đầu tiên'}</h3>
                <p>{hasActiveFilters ? 'Thử thay đổi bộ lọc để xem những báo cáo khác.' : 'Kết quả và phản hồi của từng kỳ sẽ được lưu lại tại đây.'}</p>
                {hasActiveFilters && <button type="button" className="report-button report-button--secondary mt-3" onClick={clearAll}>Xóa bộ lọc</button>}
                {page > 1 && <button type="button" className="report-button report-button--secondary mt-3" onClick={() => filter('page', '1')}>Về trang đầu</button>}
              </div>
            ) : (
              <ul className="report-list">
                {visibleItems.map((report) => {
                  const startFmt = formatReportDate(report.periodStart)
                  const endFmt = formatReportDate(report.periodEnd)
                  const shortRange = `${startFmt.slice(0, 5)} – ${endFmt.slice(0, 5)}`
                  const yearText = endFmt.slice(-4)
                  return (
                    <li key={report.id}>
                      <Link to={`${routeBase}/reports/${report.id}`} className="report-row">
                        <div className="report-period-tile">
                          <span className="report-type-pill">{reportTypeLabels[report.reportType]}</span>
                          <strong>{shortRange}</strong>
                          <small>{yearText}</small>
                        </div>
                        <div className="report-row-main">
                          <p className="report-row-summary">{report.summary || `${startFmt} – ${endFmt}`}</p>
                          <div className="report-row-sub">
                            <span>Kỳ {startFmt} – {endFmt}</span>
                            {report.dueAt && (
                              <span className="report-due-meta">Hạn nộp: {formatMeetingTime(report.dueAt)}</span>
                            )}
                            {(report.attachmentCount ?? 0) > 0 && (
                              <span className="report-attachment-pill">
                                <span className="material-symbols-outlined text-[13px]" aria-hidden="true">folder_zip</span>
                                <span>{report.attachmentCount} tệp minh chứng</span>
                              </span>
                            )}
                            {report.isLate === true && <span className="report-late-pill">Nộp trễ hạn</span>}
                          </div>
                        </div>
                        <div className="report-row-author">
                          <Avatar name={report.submittedByName} size="xs" shape="circle" />
                          <div className="min-w-0">
                            <strong className="block truncate">{report.submittedByName}</strong>
                            <span>{report.status === 'DRAFT' ? 'Người tạo' : 'Người nộp'}</span>
                          </div>
                        </div>
                        <div className="report-row-state">
                          <ReportBadge status={report.status} />
                          <span className="report-row-chevron material-symbols-outlined" aria-hidden="true">chevron_right</span>
                        </div>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
            {data.totalPages > 1 && (
              <nav className="report-pagination" aria-label="Phân trang báo cáo">
                <span>Trang {page} / {Math.max(1, data.totalPages)}</span>
                <div>
                  <button type="button" className="report-button report-button--secondary" disabled={page <= 1} onClick={() => filter('page', String(page - 1))}>Trang trước</button>
                  <button type="button" className="report-button report-button--secondary" disabled={page >= data.totalPages} onClick={() => filter('page', String(page + 1))}>Trang sau</button>
                </div>
              </nav>
            )}
          </>
        )}
      </section>
    </ReportShell>
  )
}
