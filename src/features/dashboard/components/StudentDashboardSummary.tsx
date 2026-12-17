import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { HttpError } from '../../../services/http/http-client'
import { getStudentDashboard, type StudentDashboard } from '../api/dashboard-api'
import { getStudentReviewTimeline } from '../../review-gates/api/review-gates-api'
import type { StudentReviewTimelineDto } from '../../review-gates/types/review-gates.types'
import { getTaskBoardSummary, type TaskBoardStatusCount } from '../../../services/api/tasks.api'
import { projectStatusLabel } from '../../projects/utils/project-status'
import { PageLoading } from '../../../components/ui/PageLoading'

export function computeActiveTaskProgressRatio(counts: TaskBoardStatusCount[] | null | undefined): number | null {
  if (!Array.isArray(counts) || counts.length === 0) return null
  const activeCounts = counts.filter((item) => (item.status ?? '').toUpperCase() !== 'CANCELLED')
  const totalActive = activeCounts.reduce((sum, item) => sum + Math.max(0, Number(item.count) || 0), 0)
  if (totalActive === 0) return null
  const doneActive = activeCounts
    .filter((item) => (item.status ?? '').toUpperCase() === 'DONE')
    .reduce((sum, item) => sum + Math.max(0, Number(item.count) || 0), 0)
  return Math.round((doneActive / totalActive) * 100)
}

export function StudentDashboardSummary() {
  const [data, setData] = useState<StudentDashboard | null>(null)
  const [timeline, setTimeline] = useState<StudentReviewTimelineDto | null>(null)
  const [activeTaskRatio, setActiveTaskRatio] = useState<number | null>(null)
  const [taskTab, setTaskTab] = useState<'urgent' | 'upcoming' | 'all'>('urgent')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const dashboard = await getStudentDashboard()
      setData(dashboard)
      setError(null)

      if (dashboard.project?.id) {
        let resolvedTimeline: StudentReviewTimelineDto | null = null
        try {
          resolvedTimeline = await getStudentReviewTimeline(String(dashboard.project.id))
          setTimeline(resolvedTimeline)
        } catch {
          setTimeline(null)
        }

        if (resolvedTimeline?.taskProgress == null) {
          try {
            const counts = await getTaskBoardSummary(dashboard.project.id)
            setActiveTaskRatio(computeActiveTaskProgressRatio(counts))
          } catch {
            setActiveTaskRatio(null)
          }
        } else {
          setActiveTaskRatio(null)
        }
      } else {
        setTimeline(null)
        setActiveTaskRatio(null)
      }
    } catch (reason) {
      setError(
        reason instanceof HttpError && reason.status === 403
          ? 'Bạn không có quyền xem tổng quan cá nhân.'
          : 'Không thể tải chỉ số cá nhân.',
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  if (loading) return <PageLoading label="Đang tải tổng quan tiến độ đồ án…" />

  if (error || !data) {
    return (
      <section role="alert" className="rounded-xl border border-status-error-border bg-status-error-bg p-4 text-sm text-status-error-text">
        <p className="font-semibold">Chưa tải được tổng quan cá nhân</p>
        <p className="mt-1 text-xs">{error ?? 'Không có dữ liệu trả về.'}</p>
        <button
          type="button"
          className="mt-2 min-h-9 text-xs font-semibold underline underline-offset-4"
          onClick={() => void load()}
        >
          Tải lại
        </button>
      </section>
    )
  }

  const project = data.project
  const analysis = project?.analysis
  // Prefer timeline.taskProgress (excludes CANCELLED tasks, matching /project/stages) or active non-CANCELLED task board ratio
  const taskProgress =
    timeline?.taskProgress != null
      ? timeline.taskProgress
      : activeTaskRatio != null
        ? activeTaskRatio
        : analysis?.progressSummary?.progressPercentage
  const academicProgress = timeline?.academicProgress
  const blockingReasonsCount = timeline?.capabilities?.blockingReasons?.length ?? 0
  const isDefenseReady = timeline?.isDefenseReady === true && blockingReasonsCount === 0

  const allRequirements = timeline?.gates.flatMap(g => g.requirements) ?? []
  const acceptedRequirements = allRequirements.filter(r => r.verificationStatus === 'ACCEPTED').length
  const totalRequirements = allRequirements.length

  const taskDeadlines = data.taskDeadlines ?? []
  const urgentTaskList = taskDeadlines.filter(t => t.isOverdue || t.status === 'BLOCKED')
  const upcomingTaskList = taskDeadlines.filter(t => !t.isOverdue && t.status !== 'BLOCKED')
  const effectiveTaskTab = taskTab === 'urgent' && urgentTaskList.length === 0 && upcomingTaskList.length > 0 ? 'upcoming' : taskTab
  const visibleTasks = effectiveTaskTab === 'urgent' ? urgentTaskList : effectiveTaskTab === 'upcoming' ? upcomingTaskList : taskDeadlines

  const updatedClock = data.asOfUtc && Number.isFinite(Date.parse(data.asOfUtc))
    ? new Date(data.asOfUtc).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' })
    : 'Vừa cập nhật'

  const milestoneItems = (data.milestoneDeadlines ?? []).map(item => ({
    id: item.id,
    title: item.title,
    date: item.dueDate,
    overdue: item.isOverdue,
    href: project?.status === 'FINAL_SUBMISSION' ? '/project/final-submission' : `/project/milestones/${item.id}`,
  }))

  return (
    <section className="space-y-3.5" aria-label="Tổng quan tiến độ đồ án sinh viên">
      {/* Slim 4-column typographic stat bar (~56px) */}
      <div className="ws-metric-strip !mb-0" role="list" aria-label="Chỉ số tiến độ đồ án">
        <div className="ws-metric-strip__item" data-tone="primary" role="listitem">
          <span className="ws-metric-strip__label">Tiến độ công việc</span>
          <span className="ws-metric-strip__value">
            {taskProgress != null ? `${taskProgress.toFixed(0)}%` : '—'}
          </span>
          <span className="ws-metric-strip__sub">
            Mở: {data.assignedOpenTasks ?? 0} · Quá hạn: {data.assignedOverdueTasks ?? 0}
          </span>
        </div>

        <div className="ws-metric-strip__item" data-tone="success" role="listitem">
          <span className="ws-metric-strip__label">Đánh giá Chặng</span>
          <span className="ws-metric-strip__value">
            {academicProgress != null ? `${academicProgress.toFixed(0)}%` : '—'}
          </span>
          <span className="ws-metric-strip__sub" title={timeline?.academicProgressSource ?? undefined}>
            Chặng: {timeline?.currentGateCode?.trim() || 'Chưa mở'}
          </span>
        </div>

        <div className="ws-metric-strip__item" role="listitem">
          <span className="ws-metric-strip__label">Minh chứng đã duyệt</span>
          <span className="ws-metric-strip__value">
            {totalRequirements > 0 ? `${acceptedRequirements}/${totalRequirements}` : '—'}
          </span>
          <span className="ws-metric-strip__sub">
            {totalRequirements > 0 ? 'yêu cầu Chặng đạt' : 'Chưa có yêu cầu'}
          </span>
        </div>

        <div className="ws-metric-strip__item" data-tone={isDefenseReady ? 'success' : 'warning'} role="listitem">
          <span className="ws-metric-strip__label">Điều kiện bảo vệ</span>
          <span className="ws-metric-strip__value !text-sm">
            {isDefenseReady ? 'Đủ điều kiện' : 'Chưa đủ điều kiện'}
          </span>
          <span className="ws-metric-strip__sub">
            {blockingReasonsCount > 0 ? `Còn ${blockingReasonsCount} mục cần xử lý` : 'Theo 3 Chặng đánh giá'}
          </span>
        </div>
      </div>

      {/* Asymmetric 65/35 Flat Workbench */}
      <div className="ws-workbench-2col">
        {/* Left 65%: Actionable Tasks Flat List */}
        <section className="ws-section-flat" aria-labelledby="flight-deck-heading">
          <div className="ws-section-flat__head">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <h2 id="flight-deck-heading" className="ws-section-flat__title">
                Công việc cần chú ý
              </h2>
              <div className="ws-toolbar__segments" role="tablist" aria-label="Lọc công việc cần chú ý">
                {([
                  ['urgent', `Khẩn (${urgentTaskList.length})`],
                  ['upcoming', `Sắp hạn (${upcomingTaskList.length})`],
                  ['all', `Tất cả (${taskDeadlines.length})`],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={effectiveTaskTab === key}
                    aria-pressed={effectiveTaskTab === key}
                    onClick={() => setTaskTab(key)}
                    className="ws-toolbar__segment"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {project?.status === 'ACTIVE' ? (
                <Link
                  to="/project/tasks"
                  className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-primary hover:bg-primary-subtle"
                >
                  <span>Bảng Kanban</span>
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">arrow_forward</span>
                </Link>
              ) : project?.status === 'FINAL_SUBMISSION' ? (
                <Link
                  to="/project/final-submission"
                  className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-primary hover:bg-primary-subtle"
                >
                  <span>Bàn giao cuối kỳ</span>
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">arrow_forward</span>
                </Link>
              ) : project?.status === 'REVISION_REQUIRED' ? (
                <Link
                  to="/project/edit"
                  className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-primary hover:bg-primary-subtle"
                >
                  <span>Sửa đề cương</span>
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">arrow_forward</span>
                </Link>
              ) : null}
              <button
                type="button"
                onClick={() => void load()}
                className="ws-icon-btn"
                aria-label="Làm mới chỉ số tiến độ"
                title="Làm mới chỉ số tiến độ"
              >
                <span className="material-symbols-outlined" aria-hidden="true">refresh</span>
              </button>
            </div>
          </div>

          {visibleTasks.length === 0 ? (
            <div className="flex items-center gap-2.5 px-4 py-6 text-xs text-ink-muted">
              <span className="material-symbols-outlined text-[20px] text-status-success-text" aria-hidden="true">check_circle</span>
              <span>
                {effectiveTaskTab === 'urgent'
                  ? 'Không có công việc quá hạn hoặc bị chặn.'
                  : 'Chưa có công việc sắp đến hạn.'}
              </span>
            </div>
          ) : (
            <ul className="ws-flat-list">
              {visibleTasks.slice(0, 6).map((task) => {
                const taskHref = project?.status === 'FINAL_SUBMISSION' ? '/project/final-submission' : `/project/tasks/${task.id}`
                return (
                  <li key={task.id} className="ws-flat-row">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          task.isOverdue
                            ? 'bg-status-error-text'
                            : task.status === 'BLOCKED'
                              ? 'bg-status-warning-text'
                              : 'bg-primary'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <Link
                          to={taskHref}
                          className="block truncate text-xs font-semibold text-ink hover:text-primary"
                        >
                          {task.title}
                        </Link>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted tabular-nums">
                          <span className={task.isOverdue ? 'font-semibold text-status-error-text' : ''}>
                            Hạn: {formatDate(task.dueAtUtc)}
                            {task.isOverdue ? ' · Quá hạn' : ''}
                          </span>
                          {task.status === 'BLOCKED' && (
                            <span className="font-semibold text-status-warning-text">· Bị chặn</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <Link
                      to={taskHref}
                      aria-label={project?.status === 'FINAL_SUBMISSION' ? `Xem bàn giao cho ${task.title}` : `Mở công việc ${task.title}`}
                      title={project?.status === 'FINAL_SUBMISSION' ? 'Xem bàn giao' : 'Mở công việc'}
                      className="ws-icon-btn"
                    >
                      <span className="material-symbols-outlined" aria-hidden="true">arrow_forward</span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        {/* Right 35%: Upcoming Milestones Flat List */}
        <section className="ws-section-flat" aria-label="Mốc đồ án sắp đến hạn">
          <div className="ws-section-flat__head">
            <h2 className="ws-section-flat__title">Mốc sắp đến hạn</h2>
            <Link
              to="/project/milestones"
              aria-label="Mở danh sách mốc đồ án"
              title="Mở danh sách mốc đồ án"
              className="ws-icon-btn"
            >
              <span className="material-symbols-outlined" aria-hidden="true">open_in_new</span>
            </Link>
          </div>
          {milestoneItems.length === 0 ? (
            <p className="px-4 py-5 text-xs text-ink-muted">Chưa có mốc sắp đến hạn.</p>
          ) : (
            <ul className="ws-flat-list">
              {milestoneItems.map(item => (
                <li key={item.id} className="ws-flat-row">
                  <Link
                    to={item.href}
                    className="min-w-0 flex-1 truncate text-xs font-semibold text-ink hover:text-primary"
                  >
                    {item.title}
                  </Link>
                  <span className={`shrink-0 text-xs tabular-nums ${item.overdue ? 'font-bold text-status-error-text' : 'text-ink-muted'}`}>
                    {formatDate(item.date)}
                    {item.overdue ? ' · Trễ' : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Compact single-line status footer */}
      <footer className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-ink-muted">
        <span>
          {project ? <><strong className="font-mono text-ink-soft">{project.code}</strong> · {projectStatusLabel(project.status)} · </> : null}
          Chỉ số đóng góp: <strong className="font-medium text-ink-soft">{contributionStatusLabel(data.contributionDataStatus)}</strong> (chỉ mang tính tham khảo nhịp độ thực thi).
        </span>
        <span className="tabular-nums">Cập nhật lúc {updatedClock}</span>
      </footer>
    </section>
  )
}

function formatDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(date)
}

function contributionStatusLabel(value: string) {
  const normalized = value.trim().toUpperCase()
  return (
    ({
      CURRENT: 'Đã cập nhật',
      READY: 'Đủ dữ liệu tổng hợp',
      AVAILABLE: 'Đủ dữ liệu tổng hợp',
      COMPLETE: 'Đủ dữ liệu tổng hợp',
      SUFFICIENT: 'Đủ dữ liệu tổng hợp',
      SUFFICIENT_DATA: 'Đủ dữ liệu tổng hợp',
      INSUFFICIENT_DATA: 'Chưa đủ dữ liệu tổng hợp',
      INSUFFICIENT: 'Chưa đủ dữ liệu tổng hợp',
      UNAVAILABLE: 'Chưa có dữ liệu',
    } as Record<string, string>)[normalized] ?? value
  )
}
