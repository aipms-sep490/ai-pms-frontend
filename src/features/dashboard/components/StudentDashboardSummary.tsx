import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { HttpError } from '../../../services/http/http-client'
import { getStudentDashboard, type StudentDashboard } from '../api/dashboard-api'
import { getStudentReviewTimeline } from '../../review-gates/api/review-gates-api'
import type { StudentReviewTimelineDto } from '../../review-gates/types/review-gates.types'
import { getTaskBoardSummary, type TaskBoardStatusCount } from '../../../services/api/tasks.api'
import { projectStatusLabel } from '../../projects/utils/project-status'
import { PageLoading } from '../../../components/ui/PageLoading'
import { IconActionButton } from '../../../components/ui/IconActionButton'
import './student-home-v4.css'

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

export function StudentDashboardSummary({ fusedWithJourney = false }: { fusedWithJourney?: boolean } = {}) {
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

  if (loading) {
    return (
      <div className={fusedWithJourney ? 'sh-kpi-sheet sh-kpi-sheet--fused py-5' : undefined}>
        <PageLoading label="Đang tải tổng quan tiến độ đồ án…" />
      </div>
    )
  }

  if (error || !data) {
    return (
      <section role="alert" className="sh-notice-bar border border-status-error-border bg-status-error-bg text-status-error-text mt-4">
        <div className="min-w-0">
          <p className="font-semibold">Chưa tải được tổng quan cá nhân</p>
          <p className="mt-0.5 text-sm">{error ?? 'Không có dữ liệu trả về.'}</p>
        </div>
        <button
          type="button"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-status-error-border bg-card px-3 text-sm font-semibold text-status-error-text hover:bg-status-error-bg"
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

  const allRequirements = timeline?.gates.flatMap((g) => g.requirements) ?? []
  const acceptedRequirements = allRequirements.filter((r) => r.verificationStatus === 'ACCEPTED').length
  const totalRequirements = allRequirements.length

  const taskDeadlines = data.taskDeadlines ?? []
  const urgentTaskList = taskDeadlines.filter((t) => t.isOverdue || t.status === 'BLOCKED')
  const upcomingTaskList = taskDeadlines.filter((t) => !t.isOverdue && t.status !== 'BLOCKED')
  const effectiveTaskTab = taskTab === 'urgent' && urgentTaskList.length === 0 && upcomingTaskList.length > 0 ? 'upcoming' : taskTab
  const visibleTasks = effectiveTaskTab === 'urgent' ? urgentTaskList : effectiveTaskTab === 'upcoming' ? upcomingTaskList : taskDeadlines

  const updatedClock = data.asOfUtc && Number.isFinite(Date.parse(data.asOfUtc))
    ? new Date(data.asOfUtc).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' })
    : 'Vừa cập nhật'

  const milestoneItems = (data.milestoneDeadlines ?? []).map((item) => ({
    id: item.id,
    title: item.title,
    date: item.dueDate,
    overdue: item.isOverdue,
    href: project?.status === 'FINAL_SUBMISSION' ? '/project/final-submission' : `/project/milestones/${item.id}`,
  }))

  const boardDestination = project?.status === 'ACTIVE'
    ? { to: '/project/tasks', label: 'Mở bảng công việc', icon: 'open_in_new' }
    : project?.status === 'FINAL_SUBMISSION'
      ? { to: '/project/final-submission', label: 'Mở bàn giao cuối kỳ', icon: 'open_in_new' }
      : project?.status === 'REVISION_REQUIRED'
        ? { to: '/project/edit', label: 'Sửa đề cương', icon: 'edit_note' }
        : null

  return (
    <section className="sh-summary-root" aria-label="Tổng quan tiến độ đồ án sinh viên">
      {/* Unified KPI Band (seamlessly fused under Progress Track when inside OverviewPage) */}
      <div className={`sh-kpi-sheet ${fusedWithJourney ? 'sh-kpi-sheet--fused' : ''}`}>
        <div className="ws-metric-strip sh-metric-strip-flat" role="list" aria-label="Chỉ số tiến độ đồ án">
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
            <span className="ws-metric-strip__value ws-metric-strip__value--status">
              {isDefenseReady ? 'Đủ điều kiện' : 'Chưa đủ điều kiện'}
            </span>
            <span className="ws-metric-strip__sub">
              {blockingReasonsCount > 0 ? `Còn ${blockingReasonsCount} mục cần xử lý` : 'Theo 3 Chặng đánh giá'}
            </span>
          </div>
        </div>
      </div>

      {/* Spacious 65/35 Asymmetric Workbench (20px gap) */}
      <div className="ui-workbench-grid">
        {/* Left 65%: Công việc cần chú ý */}
        <section className="ui-sheet" aria-labelledby="flight-deck-heading">
          <div className="ui-sheet__bar">
            <div className="ui-sheet__bar-group">
              <h2 id="flight-deck-heading" className="ui-sheet__title">
                Công việc cần chú ý
              </h2>
              <div className="sh-segments" role="tablist" aria-label="Lọc công việc cần chú ý">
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
                    onClick={() => setTaskTab(key)}
                    className="sh-segment"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="ui-icon-group">
              <IconActionButton
                icon="refresh"
                label="Tải lại"
                onClick={() => void load()}
              />
              {boardDestination && (
                <IconActionButton
                  icon={boardDestination.icon}
                  label={boardDestination.label}
                  to={boardDestination.to}
                  tone="primary"
                />
              )}
            </div>
          </div>

          {visibleTasks.length === 0 ? (
            <div className="ui-empty-calm">
              <span className="material-symbols-outlined text-status-success-text" aria-hidden="true">check_circle</span>
              <span>
                {effectiveTaskTab === 'urgent'
                  ? 'Không có công việc quá hạn hoặc bị chặn.'
                  : 'Chưa có công việc sắp đến hạn.'}
              </span>
            </div>
          ) : (
            <ul className="sh-row-list">
              {visibleTasks.slice(0, 6).map((task) => {
                const taskHref = project?.status === 'FINAL_SUBMISSION' ? '/project/final-submission' : `/project/tasks/${task.id}`
                const dotTone = task.isOverdue
                  ? 'sh-status-dot--danger'
                  : task.status === 'BLOCKED'
                    ? 'sh-status-dot--warning'
                    : ''
                return (
                  <li key={task.id} className="sh-row-item">
                    <Link to={taskHref} className="sh-row-link">
                      <span className="sh-row-link__main">
                        <span className={`sh-status-dot ${dotTone}`} aria-hidden="true" />
                        <span className="sh-row-link__title">{task.title}</span>
                      </span>

                      <span className="sh-row-link__right">
                        {task.isOverdue && (
                          <span className="sh-row-link__tag sh-row-link__tag--danger">Quá hạn</span>
                        )}
                        {task.status === 'BLOCKED' && (
                          <span className="sh-row-link__tag sh-row-link__tag--warning">Bị chặn</span>
                        )}
                        <span className={task.isOverdue ? 'sh-row-link__due--overdue' : ''}>
                          {formatDate(task.dueAtUtc)}
                        </span>
                        <span className="material-symbols-outlined sh-row-link__chevron" aria-hidden="true">
                          chevron_right
                        </span>
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        {/* Right 35%: Mốc sắp đến hạn + Quiet Contribution Footer */}
        <section className="ui-sheet" aria-label="Mốc đồ án sắp đến hạn">
          <div className="ui-sheet__bar">
            <h2 className="ui-sheet__title">Mốc sắp đến hạn</h2>
            <IconActionButton
              icon="open_in_new"
              label="Mở danh sách mốc đồ án"
              to="/project/milestones"
              tone="primary"
            />
          </div>

          {milestoneItems.length === 0 ? (
            <div className="ui-empty-calm">
              <span className="material-symbols-outlined" aria-hidden="true">flag</span>
              <span>Chưa có mốc sắp đến hạn.</span>
            </div>
          ) : (
            <ul className="sh-row-list">
              {milestoneItems.map((item) => (
                <li key={item.id} className="sh-row-item">
                  <Link to={item.href} className="sh-row-link">
                    <span className="sh-row-link__title">{item.title}</span>
                    <span className="sh-row-link__right">
                      <span className={item.overdue ? 'sh-row-link__due--overdue' : ''}>
                        {formatDate(item.date)}
                        {item.overdue ? ' · Trễ' : ''}
                      </span>
                      <span className="material-symbols-outlined sh-row-link__chevron" aria-hidden="true">
                        chevron_right
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          <footer className="sh-sheet-footer">
            <span>
              {project ? (
                <>
                  <strong className="font-mono">{project.code}</strong> · {projectStatusLabel(project.status)} ·{' '}
                </>
              ) : null}
              Đóng góp: <strong>{contributionStatusLabel(data.contributionDataStatus)}</strong>
            </span>
            <span className="tabular-nums">{updatedClock}</span>
          </footer>
        </section>
      </div>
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
